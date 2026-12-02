import { parseDienGiaiForStats } from './giftHelper.js';

/**
 * Nguồn công thức DUY NHẤT cho mọi con số tiền/số lượng của một sản phẩm.
 *
 * Quy tắc: không component, route, virtual hay file export nào được tự viết
 * lại các phép nhân/chia dưới đây. Mọi nơi tiêu thụ phải gọi hàm trong file này.
 *
 * Công thức (chốt 2026-12-02):
 *   giftQty        = số lượng tặng (cột SL tặng, hoặc tổng entries mục đích 'tang')
 *   tongVon  = sl      * giaMua
 *   vonCon   = slCon   * giaMua
 *   tongBan  = (slBan - tặng nằm trong SL bán) * giaBan - totalDiscount
 *   tongChi  = slChi   * giaMua
 *   tongTang = giftQty * giaMua          // tiền vốn của hàng đem tặng
 *   tongLai  = doanh thu - vốn của (hàng bán + hàng tặng)
 *
 * Quan hệ tiền: lãi ròng = tongLai - tongChi. `tongTang` ĐÃ nằm trong tongLai
 * (hàng tặng vẫn mất vốn), nên chỉ để nhìn, KHÔNG trừ thêm lần nữa.
 *
 * Nguồn số tặng, theo thứ tự ưu tiên:
 *   1. cột `slTang` > 0          → số tường minh người dùng gõ
 *   2. `entries` có mục đích tang → cộng lại
 *   3. không có cả hai (dòng CŨ)  → đọc chữ "Diễn giải" ("Hoa tặng 1")
 *
 * Với (1) và (2), SL bán KHÔNG bao gồm hàng tặng. Với (3), hàng tặng nằm lẫn
 * trong SL bán nên phải trừ ra — giữ nguyên số của dữ liệu cũ.
 *
 * Đọc chữ là đoán: dễ sai khi gõ không dấu ("tang"). Vì thế dữ liệu mới dùng
 * cột SL tặng / entries, không dựa vào chữ nữa.
 */

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function round2(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
}

/**
 * Số lượng tặng và tổng giảm giá của một dòng sản phẩm.
 *
 * `explicitGift` = null nghĩa là dòng CŨ: chưa có cột SL tặng, chưa có entries,
 * nên hàng tặng chỉ tồn tại trong chữ "Diễn giải" và nằm lẫn trong SL bán.
 * Mọi trường hợp khác là số tường minh: SL bán chỉ tính hàng bán thật.
 *
 * @returns {{giftQty:number, totalDiscount:number, explicitGift:boolean}}
 */
export function giftAndDiscountFor(p = {}) {
  const entries = Array.isArray(p.entries) ? p.entries : [];
  const colGift = p.slTang === undefined || p.slTang === null || p.slTang === ''
    ? null
    : num(p.slTang);

  let fromEntries = 0;
  let discountFromEntries = 0;
  for (const e of entries) {
    if (!e) continue;
    if (e.purpose === 'tang') fromEntries += num(e.qty);
    else if (e.purpose === 'ban') discountFromEntries += num(e.discount);
  }

  // Cột SL tặng thắng entries: đó là con số người dùng gõ thẳng vào bảng.
  if (colGift !== null && colGift > 0) {
    return { giftQty: colGift, totalDiscount: discountFromEntries, explicitGift: true };
  }
  if (entries.length > 0) {
    return { giftQty: fromEntries, totalDiscount: discountFromEntries, explicitGift: true };
  }

  const legacy = parseDienGiaiForStats(p.dienGiai);
  return { giftQty: legacy.giftQty, totalDiscount: legacy.totalDiscount, explicitGift: false };
}

/**
 * @param {object} p - document sản phẩm (thô, có thể là chuỗi từ Excel/API)
 * @returns {{tongVon:number, vonCon:number, tongBan:number, tongLai:number, tongChi:number, tongTang:number}}
 */
export function computeProductTotals(p = {}) {
  const { totalDiscount } = giftAndDiscountFor(p);
  const { giftQty, giftInBan } = giftBreakdown(p);
  const sl = num(p.sl);
  const slBan = num(p.slBan);
  const slChi = num(p.slChi);
  const giaMua = num(p.giaMua);
  const giaBan = num(p.giaBan);

  // Dòng CŨ: hàng tặng nằm lẫn trong SL bán → phải trừ ra, và không được vượt quá SL bán.
  // Dữ liệu mới: SL bán chỉ là hàng bán thật, số tặng đứng riêng ở cột của nó.
  const effectiveSlBan = slBan - giftInBan;

  return {
    tongVon: round2(sl * giaMua),
    vonCon: round2(num(p.slCon) * giaMua),
    tongBan: round2(effectiveSlBan * giaBan - totalDiscount),
    // Vốn của cả hàng bán và hàng tặng đều bị trừ — tặng vẫn mất tiền.
    tongLai: round2(
      effectiveSlBan * giaBan - totalDiscount - (effectiveSlBan + giftQty) * giaMua
    ),
    tongChi: round2(slChi * giaMua),
    tongTang: round2(giftQty * giaMua),
  };
}

/**
 * Số lượng tặng thực tế của một dòng, đã xử lý khác biệt cũ/mới.
 *
 * @returns {{giftQty:number, giftInBan:number, explicitGift:boolean}}
 *   giftInBan > 0 chỉ xảy ra với dòng CŨ, khi số tặng nằm lẫn trong SL bán.
 */
export function giftBreakdown(p = {}) {
  const { giftQty: rawGift, explicitGift } = giftAndDiscountFor(p);
  const slBan = num(p.slBan);
  const giftInBan = explicitGift ? 0 : Math.min(rawGift, slBan);
  return { giftQty: explicitGift ? rawGift : giftInBan, giftInBan, explicitGift };
}

/** Số lượng tặng để hiển thị ở cột "SL tặng". */
export function giftQtyFor(p = {}) {
  return giftBreakdown(p).giftQty;
}

/** SL còn theo công thức sl - slBan - slTang - slChi (kẹp >= 0). Chỉ là GỢI Ý, không tự ghi đè. */
export function deriveSlCon(row = {}) {
  const con = num(row.sl) - num(row.slBan) - num(row.slTang) - num(row.slChi);
  return con >= 0 ? con : 0;
}

/**
 * Kẹp SL bán / SL chi vào khoảng [0, sl]. Trả kèm lý do để UI báo cho người dùng
 * thay vì âm thầm nuốt số đã gõ.
 */
export function clampSoldQty(row = {}) {
  const sl = num(row.sl);
  let slBan = num(row.slBan);
  let slTang = num(row.slTang);
  let slChi = num(row.slChi);
  const reasons = [];

  if (slBan < 0) { slBan = 0; reasons.push('SL bán không thể âm'); }
  if (slTang < 0) { slTang = 0; reasons.push('SL tặng không thể âm'); }
  if (slChi < 0) { slChi = 0; reasons.push('SL chi không thể âm'); }
  if (slBan > sl) { reasons.push(`SL bán vượt SL (${sl})`); slBan = sl; }
  if (slTang > sl) { reasons.push(`SL tặng vượt SL (${sl})`); slTang = sl; }
  if (slChi > sl) { reasons.push(`SL chi vượt SL (${sl})`); slChi = sl; }

  return { slBan, slTang, slChi, clamped: reasons.length > 0, reason: reasons.join(' · ') };
}

const QTY_KEYS = ['sl', 'slBan', 'slTang', 'slChi'];

/**
 * Áp một thao tác sửa vào dòng sản phẩm. Hàm THUẦN: không setState, không timer,
 * không fetch — nhờ vậy dùng được cả trong component lẫn trong test.
 *
 * - Không tự đặt slCon: giữ tồn kho thật của tháng carry-over / dòng import.
 *   Chỉ điền slCon = sl khi dòng chưa có giá trị.
 * - slBan/slChi bị kẹp theo sl, và lý do được ghi vào _clampReason.
 *
 * @returns {object} dòng mới (không mutate đầu vào)
 */
export function applyProductEdit(row, key, value) {
  const next = { ...row, [key]: value, _clampField: '', _clampReason: '' };

  if (QTY_KEYS.includes(key)) {
    const c = clampSoldQty(next);
    next.slBan = c.slBan;
    next.slTang = c.slTang;
    next.slChi = c.slChi;
    next._clampField = c.clamped ? key : '';
    next._clampReason = c.clamped ? c.reason : '';

    const con = next.slCon;
    if (con === undefined || con === null || con === '') {
      next.slCon = num(next.sl);
    }
  }

  return next;
}
