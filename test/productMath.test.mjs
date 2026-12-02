import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

import {
  computeProductTotals,
  deriveSlCon,
  clampSoldQty,
  applyProductEdit,
} from '../src/lib/productMath.js';
import { buildWorkbook } from '../src/lib/excel.js';
import { CATEGORIES } from '../src/lib/categories.js';

const fixtures = JSON.parse(readFileSync(new URL('./fixtures/products.json', import.meta.url), 'utf8'));

// ---------- 1. Công thức chuẩn ----------

for (const f of fixtures) {
  test(`computeProductTotals — ${f.name}`, () => {
    const c = computeProductTotals(f.product);
    // So từng khoản để fixture cũ không phải biết tới các cột mới.
    for (const [k, v] of Object.entries(f.expected)) {
      assert.equal(c[k], v, `${k} — ${f.name}`);
    }
    assert.equal(typeof c.tongTang, 'number', 'luôn có tongTang');
  });
}

test('tongTang tính tiền vốn của hàng tặng (dòng cũ, đọc từ Diễn giải)', () => {
  const p = { sl: 10, slCon: 6, slBan: 4, slChi: 0, giaMua: 50, giaBan: 90, dienGiai: 'Hoa tặng 2' };
  assert.equal(computeProductTotals(p).tongTang, 100); // 2 × 50
});

test('tongTang cho dòng mới lấy từ cột slTang, không đụng doanh thu', () => {
  const p = { sl: 10, slCon: 5, slBan: 4, slTang: 1, slChi: 0, giaMua: 50, giaBan: 90 };
  const c = computeProductTotals(p);
  assert.equal(c.tongBan, 360);   // 4 × 90, hàng tặng không tính
  assert.equal(c.tongTang, 50);   // 1 × 50
  assert.equal(c.tongLai, 110);   // 360 − (4+1)×50
});

// ---------- 2. Một nguồn công thức: bảng sản phẩm == file Excel export ----------

const CAT = CATEGORIES.find(c => c.key === 'tap_hoa');
const SHEET_NAME = CAT.name.slice(0, 31);

test('Excel export dùng đúng công thức của bảng sản phẩm', () => {
  for (const f of fixtures) {
    const buf = buildWorkbook({
      label: 'Test',
      productsByCat: { [CAT.key]: [f.product] },
      debts: [],
    });
    const wb = XLSX.read(buf, { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[SHEET_NAME], { header: 1, defval: null });
    const header = rows[0];
    const row = rows[1];

    const cell = (label) => Number(row[header.indexOf(label)]);

    assert.equal(cell('Tổng vốn'), f.expected.tongVon, `Tổng vốn — ${f.name}`);
    assert.equal(cell('Vốn còn'), f.expected.vonCon, `Vốn còn — ${f.name}`);
    assert.equal(cell('Tổng bán'), f.expected.tongBan, `Tổng bán — ${f.name}`);
    assert.equal(cell('Tổng lãi'), f.expected.tongLai, `Tổng lãi — ${f.name}`);
    assert.equal(cell('Tổng chi'), f.expected.tongChi, `Tổng chi — ${f.name}`);
  }
});

// ---------- 3. Kẹp số lượng: không âm thầm nuốt số đã gõ ----------

test('SL bán vượt SL bị kẹp và báo lý do', () => {
  const r = clampSoldQty({ sl: 5, slBan: 9, slChi: 0 });
  assert.equal(r.slBan, 5);
  assert.equal(r.clamped, true);
  assert.match(r.reason, /SL bán vượt SL/);
});

test('dòng có sl = 0: SL bán bị kẹp về 0 nhưng có cảnh báo', () => {
  const r = clampSoldQty({ sl: 0, slBan: 3, slChi: 0 });
  assert.equal(r.slBan, 0);
  assert.equal(r.clamped, true);
});

test('giá trị hợp lệ không bị đánh dấu kẹp', () => {
  const r = clampSoldQty({ sl: 10, slBan: 3, slTang: 1, slChi: 2 });
  assert.deepEqual(r, { slBan: 3, slTang: 1, slChi: 2, clamped: false, reason: '' });
});

// ---------- 4. applyProductEdit: thuần, không ghi đè SL còn ----------

test('sửa SL của dòng carry-over KHÔNG ghi đè SL còn', () => {
  const row = { sl: 7, slCon: 7, slBan: 0, slChi: 0, giaMua: 50, giaBan: 90 };
  const next = applyProductEdit(row, 'sl', 20);
  assert.equal(next.sl, 20);
  assert.equal(next.slCon, 7);
});

test('dòng mới (slCon rỗng) lấy SL còn = SL', () => {
  const next = applyProductEdit({ sl: 0, slCon: '', slBan: 0, slChi: 0 }, 'sl', 4);
  assert.equal(next.slCon, 4);
});

test('applyProductEdit ghi lý do kẹp khi sửa SL bán', () => {
  const next = applyProductEdit({ sl: 5, slCon: 5, slBan: 0, slChi: 0 }, 'slBan', 9);
  assert.equal(next.slBan, 5);
  assert.equal(next._clampField, 'slBan');
  assert.match(next._clampReason, /SL bán vượt SL/);
});

test('applyProductEdit không mutate dòng gốc', () => {
  const row = { sl: 5, slCon: 5, slBan: 1, slChi: 0 };
  applyProductEdit(row, 'slBan', 99);
  assert.deepEqual(row, { sl: 5, slCon: 5, slBan: 1, slChi: 0 });
});

test('SL còn gợi ý theo công thức, kẹp >= 0', () => {
  assert.equal(deriveSlCon({ sl: 10, slBan: 3, slChi: 2 }), 5);
  assert.equal(deriveSlCon({ sl: 10, slBan: 9, slChi: 8 }), 0);
});

// ---------- 5. entries là nguồn tính tiền, chữ "Diễn giải" chỉ là fallback ----------

const baseRow = { sl: 10, slBan: 5, slChi: 0, slCon: 5, giaMua: 10, giaBan: 20 };

// Dòng MỚI: SL bán chỉ là hàng bán thật, tặng đứng riêng.
const newRow = { ...baseRow, slBan: 4 };

test('có entries: tặng lấy từ mục đích, không phụ thuộc chữ có dấu', () => {
  const row = {
    ...newRow,
    // Chữ cố tình viết không dấu — đúng kiểu người dùng hay gõ.
    dienGiai: 'Khach A 4, Hoa tang 1',
    entries: [
      { rawName: 'Khach A', qty: 4, purpose: 'ban', discount: 0 },
      { rawName: 'Hoa', qty: 1, purpose: 'tang', discount: 0 },
    ],
  };
  const c = computeProductTotals(row);
  assert.equal(c.tongBan, 80, 'hàng tặng không được tính doanh thu (4 × 20)');
  assert.equal(c.tongLai, 30, 'vốn của hàng tặng vẫn bị trừ vào lãi');
  assert.equal(c.tongTang, 10, 'tiền tặng hiện riêng ở Tổng tặng');
});

test('có entries: giảm giá lấy từ dòng bán, bỏ qua dòng tặng/chi', () => {
  const row = {
    ...newRow,
    entries: [
      { rawName: 'Mai', qty: 4, purpose: 'ban', discount: 20 },
      { rawName: 'Hoa', qty: 1, purpose: 'tang', discount: 99 },
      { rawName: 'Lan', qty: 1, purpose: 'chi', discount: 50 },
    ],
  };
  // slBan 4, tặng 1: 4*20 - 20 = 60
  assert.equal(computeProductTotals(row).tongBan, 60);
});

test('không có entries (dòng cũ): vẫn đọc chữ Diễn giải như trước', () => {
  const c = computeProductTotals({ ...baseRow, dienGiai: 'Hoa tặng 1' });
  assert.equal(c.tongBan, 80);
  assert.equal(c.tongLai, 30);
});

test('SL chi KHÔNG tự suy ra từ entries — vẫn do cột SL chi quyết định', () => {
  const row = {
    ...baseRow,
    entries: [
      { rawName: 'Khach A', qty: 4, purpose: 'ban', discount: 0 },
      { rawName: 'Lan', qty: 1, purpose: 'chi', discount: 0 },
    ],
  };
  assert.equal(computeProductTotals(row).tongChi, 0);
  assert.equal(computeProductTotals({ ...row, slChi: 1 }).tongChi, 10);
});
