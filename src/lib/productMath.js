import { parseDienGiaiForStats } from './giftHelper.js';

/**
 * Nguồn công thức DUY NHẤT cho mọi con số tiền/số lượng của một sản phẩm.
 *
 * Quy tắc: không component, route, virtual hay file export nào được tự viết
 * lại các phép nhân/chia dưới đây. Mọi nơi tiêu thụ phải gọi hàm trong file này.
 *
 * Công thức (chốt 2026-12-01):
 *   effectiveSlBan = slBan - min(giftQty, slBan)      // SL tặng không tính doanh thu
 *   tongVon  = sl      * giaMua
 *   vonCon   = slCon   * giaMua
 *   tongBan  = effectiveSlBan * giaBan - totalDiscount
 *   tongChi  = slChi   * giaMua
 *   tongLai  = effectiveSlBan * giaBan - totalDiscount - slBan * giaMua - giamCuoc
 *
 * totalDiscount lấy từ cột "Diễn giải" (dạng "-20", "-50k"). Chi phí vẫn tính
 * hết slBan vì hàng tặng vẫn mất vốn.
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
 * @param {object} p - document sản phẩm (thô, có thể là chuỗi từ Excel/API)
 * @returns {{tongVon:number, vonCon:number, tongBan:number, tongLai:number, tongChi:number}}
 */
export function computeProductTotals(p = {}) {
  const { giftQty, totalDiscount } = parseDienGiaiForStats(p.dienGiai);
  const sl = num(p.sl);
  const slBan = num(p.slBan);
  const slChi = num(p.slChi);
  const giaMua = num(p.giaMua);
  const giaBan = num(p.giaBan);
  const giamCuoc = num(p.giamCuoc);

  const effectiveSlBan = slBan - Math.min(giftQty, slBan);

  return {
    tongVon: round2(sl * giaMua),
    vonCon: round2(num(p.slCon) * giaMua),
    tongBan: round2(effectiveSlBan * giaBan - totalDiscount),
    tongLai: round2(effectiveSlBan * giaBan - totalDiscount - slBan * giaMua - giamCuoc),
    tongChi: round2(slChi * giaMua),
  };
}

/** SL còn theo công thức sl - slBan - slChi (kẹp >= 0). Chỉ là GỢI Ý, không tự ghi đè. */
export function deriveSlCon(row = {}) {
  const con = num(row.sl) - num(row.slBan) - num(row.slChi);
  return con >= 0 ? con : 0;
}

/**
 * Kẹp SL bán / SL chi vào khoảng [0, sl]. Trả kèm lý do để UI báo cho người dùng
 * thay vì âm thầm nuốt số đã gõ.
 */
export function clampSoldQty(row = {}) {
  const sl = num(row.sl);
  let slBan = num(row.slBan);
  let slChi = num(row.slChi);
  const reasons = [];

  if (slBan < 0) { slBan = 0; reasons.push('SL bán không thể âm'); }
  if (slChi < 0) { slChi = 0; reasons.push('SL chi không thể âm'); }
  if (slBan > sl) { reasons.push(`SL bán vượt SL (${sl})`); slBan = sl; }
  if (slChi > sl) { reasons.push(`SL chi vượt SL (${sl})`); slChi = sl; }

  return { slBan, slChi, clamped: reasons.length > 0, reason: reasons.join(' · ') };
}

const QTY_KEYS = ['sl', 'slBan', 'slChi'];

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
