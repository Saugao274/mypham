import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyPurpose,
  dienGiaiToEntries,
  entriesToDienGiai,
  reconcile,
  sanitizeEntries,
  inferPurposes,
} from '../src/lib/dienGiaiEntries.js';

// ---------- Đoán mục đích từ chữ cũ ----------

test('classifyPurpose nhận diện tặng / chi / lỗi', () => {
  assert.equal(classifyPurpose('Hoa tặng 1'), 'tang');
  assert.equal(classifyPurpose('Mai 2 (chi)'), 'chi');
  assert.equal(classifyPurpose('Chi nội bộ 2'), 'chi');
  assert.equal(classifyPurpose('Lan 1 (lỗi)'), 'loi');
  assert.equal(classifyPurpose('Phương 2'), 'ban');
});

test('classifyPurpose không nhầm tên người là "chi"', () => {
  // "Chi" là tên người; chỉ marker rõ ràng mới là chi nội bộ
  assert.equal(classifyPurpose('Chi 2'), 'ban');
  assert.equal(classifyPurpose('Chị Hoa 1'), 'ban');
});

// ---------- Đọc ----------

test('dienGiaiToEntries tách tên, số lượng, mục đích, giảm giá', () => {
  const list = dienGiaiToEntries('Phương 2, Hoa tặng 1, Lan 1 (chi), Mai 2 -20');
  assert.equal(list.length, 4);

  assert.deepEqual(list[0], { rawName: 'Phương', qty: 2, purpose: 'ban', discount: 0 });
  assert.equal(list[1].purpose, 'tang');
  assert.equal(list[1].qty, 1);
  assert.equal(list[2].purpose, 'chi');
  assert.equal(list[3].discount, 20);
});

test('dienGiaiToEntries cộng số lượng dạng 1+1', () => {
  const list = dienGiaiToEntries('Phương 1+1');
  assert.equal(list[0].qty, 2);
});

test('nhãn "Chi nội bộ" không bị tạo thành khách tên "Chi nội bộ"', () => {
  const list = dienGiaiToEntries('Chi nội bộ 3');
  assert.equal(list[0].rawName, '');
  assert.equal(list[0].purpose, 'chi');
  assert.equal(list[0].qty, 3);
});

// ---------- Ghi ----------

test('entriesToDienGiai sinh câu đọc được', () => {
  const text = entriesToDienGiai([
    { rawName: 'Phương', qty: 2, purpose: 'ban', discount: 0 },
    { rawName: 'Hoa', qty: 1, purpose: 'tang', discount: 0 },
    { rawName: '', qty: 1, purpose: 'chi', discount: 0 },
  ]);
  assert.match(text, /Phương 2/);
  assert.match(text, /Hoa tặng 1/);
  assert.match(text, /Chi nội bộ 1/);
});

test('đi vòng: ban và tang giữ nguyên nghĩa', () => {
  const original = [
    { rawName: 'Phương', qty: 2, purpose: 'ban', discount: 0 },
    { rawName: 'Hoa', qty: 1, purpose: 'tang', discount: 0 },
  ];
  const back = dienGiaiToEntries(entriesToDienGiai(original));
  assert.equal(back[0].rawName, 'Phương');
  assert.equal(back[0].purpose, 'ban');
  assert.equal(back[1].purpose, 'tang');
});

// ---------- Đối soát THEO NHÓM ----------

test('reconcile cân khi bán và chi khớp', () => {
  const r = reconcile(
    [
      { qty: 2, purpose: 'ban' },
      { qty: 1, purpose: 'chi' },
    ],
    { slBan: 2, slChi: 1 }
  );
  assert.equal(r.ok, true);
  assert.deepEqual(r.gaps, []);
});

test('reconcile BẮT được lệch nhóm dù tổng trùng — ca mà cảnh báo cũ bỏ sót', () => {
  // Tổng = 4 = slBan(3) + slChi(1) → cách so tổng cũ nói "đúng".
  // Thực tế bán chỉ 2 (thiếu 1) và chi 2 (thừa 1).
  const r = reconcile(
    [
      { qty: 2, purpose: 'ban' },
      { qty: 2, purpose: 'chi' },
    ],
    { slBan: 3, slChi: 1 }
  );
  assert.equal(r.ok, false);
  assert.equal(r.gaps.length, 2);
  assert.deepEqual(r.gaps.find(g => g.group === 'ban'), { group: 'ban', expected: 3, actual: 2 });
  assert.deepEqual(r.gaps.find(g => g.group === 'chi'), { group: 'chi', expected: 1, actual: 2 });
});

test('reconcile tách ba nhóm: bán / tặng / chi', () => {
  const r = reconcile(
    [
      { qty: 2, purpose: 'ban' },
      { qty: 1, purpose: 'tang' },
      { qty: 1, purpose: 'chi' },
      { qty: 1, purpose: 'loi' },
    ],
    { slBan: 2, slTang: 1, slChi: 2 }
  );
  assert.equal(r.ok, true);
  assert.equal(r.soldQty, 2);
  assert.equal(r.giftQty, 1);
  assert.equal(r.internalQty, 2);
});

test('reconcile bắt lệch khi tặng bị ghi lẫn vào SL bán', () => {
  // Người dùng gõ bán 3 (đã gồm 1 tặng) nhưng trong bảng ghi rõ bán 2 + tặng 1.
  const r = reconcile(
    [
      { qty: 2, purpose: 'ban' },
      { qty: 1, purpose: 'tang' },
    ],
    { slBan: 3, slTang: 0, slChi: 0 }
  );
  assert.equal(r.ok, false);
  assert.deepEqual(r.gaps.find(g => g.group === 'ban'), { group: 'ban', expected: 3, actual: 2 });
  assert.deepEqual(r.gaps.find(g => g.group === 'tang'), { group: 'tang', expected: 0, actual: 1 });
});

test('reconcile không đòi hỏi SL tặng khi nơi gọi cũ bỏ trống', () => {
  const r = reconcile([{ qty: 2, purpose: 'ban' }], { slBan: 2, slChi: 0 });
  assert.equal(r.ok, true);
});

// ---------- Validate entries ----------

test('sanitizeEntries từ chối qty không phải số', () => {
  const r = sanitizeEntries([{ qty: 'abc', purpose: 'ban' }]);
  assert.equal(r.ok, false);
  assert.equal(r.index, 0);
});

test('sanitizeEntries từ chối purpose lạ', () => {
  const r = sanitizeEntries([{ qty: 1, purpose: 'xyz' }]);
  assert.equal(r.ok, false);
});

test('sanitizeEntries từ chối mảng quá lớn', () => {
  const r = sanitizeEntries(new Array(101).fill({ qty: 1, purpose: 'ban' }));
  assert.equal(r.ok, false);
});

test('sanitizeEntries chấp nhận dữ liệu hợp lệ và giữ nguyên qty', () => {
  const r = sanitizeEntries([{ customerId: null, rawName: ' Phương ', qty: 2, purpose: 'ban', discount: 0 }]);
  assert.equal(r.ok, true);
  assert.equal(r.value[0].rawName, 'Phương');
  assert.equal(r.value[0].qty, 2);
});

// ---------- Suy luận mục đích từ SL bán / SL chi ----------
// Các ca dưới đây lấy từ DỮ LIỆU THẬT của người dùng (xem trước 2026-12-02),
// nơi 14/18 dòng lệch đều có dạng "SL bán = 0, SL chi = N".

test('inferPurposes: SL bán = 0 thì mọi tên là chi nội bộ, không phải người mua', () => {
  // "Mặt nạ Sena Derma" — SL bán 0, SL chi 7, Diễn giải "Gái yêu 7"
  const parsed = dienGiaiToEntries('Gái yêu 7');
  assert.equal(parsed[0].purpose, 'ban'); // parser thô đọc sai

  const fixed = inferPurposes(parsed, { slBan: 0, slChi: 7 });
  assert.equal(fixed[0].purpose, 'chi');
  assert.equal(reconcile(fixed, { slBan: 0, slChi: 7 }).ok, true);
});

test('inferPurposes: ca "Mẹ Vân 10" với SL bán 0, SL chi 10', () => {
  const parsed = dienGiaiToEntries('Mẹ Vân 10');
  const fixed = inferPurposes(parsed, { slBan: 0, slChi: 10 });
  assert.equal(fixed[0].purpose, 'chi');
  assert.equal(reconcile(fixed, { slBan: 0, slChi: 10 }).ok, true);
});

test('inferPurposes: SL chi = 0 thì mọi thứ là bán', () => {
  const parsed = dienGiaiToEntries('Phương 2 (chi)');
  const fixed = inferPurposes(parsed, { slBan: 2, slChi: 0 });
  assert.equal(fixed[0].purpose, 'ban');
  assert.equal(reconcile(fixed, { slBan: 2, slChi: 0 }).ok, true);
});

test('inferPurposes GIỮ NGUYÊN "lỗi" khi đổi sang chi', () => {
  const parsed = [
    { rawName: 'Gái yêu', qty: 3, purpose: 'ban', discount: 0 },
    { rawName: 'Lan', qty: 1, purpose: 'loi', discount: 0 },
  ];
  const fixed = inferPurposes(parsed, { slBan: 0, slChi: 4 });
  assert.equal(fixed[0].purpose, 'chi');
  assert.equal(fixed[1].purpose, 'loi');
  assert.equal(reconcile(fixed, { slBan: 0, slChi: 4 }).ok, true);
});

test('inferPurposes KHÔNG đoán khi cả bán và chi đều > 0', () => {
  // "kem đr hồng sâm nano" — SL bán 1, SL chi 1, "Phan Long 1, thầy Nam 1"
  // Không biết ai là chi → để nguyên, người dùng tự chọn.
  const parsed = dienGiaiToEntries('Phan Long 1, thầy Nam 1');
  const fixed = inferPurposes(parsed, { slBan: 1, slChi: 1 });
  assert.deepEqual(fixed.map(e => e.purpose), ['ban', 'ban']);
  assert.equal(reconcile(fixed, { slBan: 1, slChi: 1 }).ok, false);
});

test('inferPurposes KHÔNG sửa khi tổng số lượng không khớp', () => {
  // "kem bb who gói mini" — SL bán 2, SL chi 1, nhưng "Dì Lợi 20" bị đọc thành 20
  const parsed = dienGiaiToEntries('Dì Lợi 20, Gái yêu 1');
  const fixed = inferPurposes(parsed, { slBan: 2, slChi: 1 });
  assert.deepEqual(fixed.map(e => e.purpose), ['ban', 'ban']);
  assert.equal(reconcile(fixed, { slBan: 2, slChi: 1 }).ok, false);
});
