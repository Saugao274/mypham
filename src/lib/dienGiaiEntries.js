import { LEGACY_SOLD, STOCK_GIFT, STOCK_INTERNAL, DEFAULT_PURPOSE, PURPOSES } from './purposes.js';

const PURPOSE_KEYS = PURPOSES.map(p => p.key);
const MONGO_ID_RE = /^[a-f\d]{24}$/i;

/**
 * Đọc / ghi cột "Diễn giải" hai chiều, có mục đích.
 *
 * ĐÂY LÀ CHỖ SUY ĐOÁN — chỉ dùng khi chuyển đổi dữ liệu CŨ.
 * Dữ liệu mới đi qua `entries` (có purpose tường minh), không qua parser này.
 *
 * Định dạng ghi ra:
 *   ban: "Phương 2"        / "Mai 2 -20"
 *   tang: "Hoa tặng 1"
 *   chi: "Gái yêu 2 (chi)" / "Chi nội bộ 2"
 *   loi: "Lan 1 (lỗi)"     / "Hàng lỗi 1"
 */

const LABEL_CHI = 'Chi nội bộ';
const LABEL_LOI = 'Hàng lỗi';

/**
 * Đoán mục đích từ chữ tự do. Trả về key trong PURPOSES.
 * Lưu ý: "chi" trong tiếng Việt còn là "chị" — nên đây là ĐOÁN,
 * người dùng phải duyệt ở màn hình chuyển đổi.
 */
export function classifyPurpose(text) {
  const s = String(text || '');
  if (/\(chi\)\s*$/i.test(s)) return 'chi';
  if (/\(lỗi\)\s*$/i.test(s)) return 'loi';
  if (/tặng/i.test(s)) return 'tang';
  if (/(chi nội bộ|noi bo|dùng nội bộ|\bdùng\b|\bdung\b)/i.test(s)) return 'chi';
  if (/(hàng lỗi|hang loi|\bhỏng\b|\bhong\b|\blỗi\b|\bloi\b)/i.test(s)) return 'loi';
  return DEFAULT_PURPOSE;
}

/** Tách số lượng ở cuối: "Phương 2" hoặc "Phương 1+1". */
function splitQty(str) {
  const m = str.match(/^(.*?)\s+([\d+]+)$/);
  if (!m) return { name: str, qty: 1 };
  const qty = m[2].split('+').reduce((s, n) => s + parseInt(n || 0, 10), 0);
  return { name: m[1].trim(), qty };
}

const sumQty = (list, keys) =>
  list.reduce((s, e) => (keys.includes(e.purpose) ? s + (Number(e.qty) || 0) : s), 0);

/**
 * Sửa mục đích bằng SỰ THẬT TỒN KHO, không bằng đoán từ chữ.
 *
 * Vì sao cần: dữ liệu thật cho thấy rất nhiều dòng có SL bán = 0, SL chi = 7,
 * và Diễn giải ghi "Gái yêu 7". Parser đọc chữ → hiểu là 7 bán → lệch.
 * Nhưng nếu KHÔNG BÁN GÌ (SL bán = 0) thì không thể có người mua — cả 7 cái
 * đều là chi nội bộ. Đó là suy luận chắc chắn, không phải phỏng đoán.
 *
 * Chỉ áp dụng khi kết quả là DUY NHẤT:
 *   - SL bán = 0, và tổng số đọc được vừa khớp SL chi  → tất cả là chi
 *   - SL chi = 0, và tổng số đọc được vừa khớp SL bán  → tất cả là bán
 *
 * Trường hợp cả hai > 0 (không biết ai là chi) thì KHÔNG tự sửa — để người
 * dùng quyết, vì mọi cách gán đều là đoán.
 */
export function inferPurposes(entries, { slBan, slChi }) {
  const list = Array.isArray(entries) ? entries : [];
  if (list.length === 0) return list;

  const soldNeed = Number(slBan) || 0;
  const internalNeed = Number(slChi) || 0;

  const soldHave = sumQty(list, LEGACY_SOLD);
  const internalHave = sumQty(list, STOCK_INTERNAL);

  // Không bán gì → mọi thứ là chi nội bộ (giữ 'loi' vì hỏng vẫn là hỏng).
  //
  // Điều kiện khớp là TỔNG cả hai nhóm: dòng 'loi' vẫn nằm trong SL chi, nên
  // đòi hỏi `internalHave === 0` sẽ loại trừ chính các dòng mà nhánh dưới muốn
  // giữ lại — nhánh đó không bao giờ chạy được.
  if (
    soldNeed === 0 &&
    internalNeed > 0 &&
    soldHave + internalHave === internalNeed
  ) {
    return list.map(e => (e.purpose === 'loi' ? e : { ...e, purpose: 'chi' }));
  }

  // Không chi gì → mọi thứ là bán (giữ 'tang' vì tặng vẫn là tặng).
  if (
    internalNeed === 0 &&
    soldNeed > 0 &&
    internalHave === soldNeed &&
    soldHave === 0
  ) {
    return list.map(e => (e.purpose === 'tang' ? e : { ...e, purpose: 'ban' }));
  }

  return list;
}

/**
 * Phân tích cột Diễn giải thành danh sách entry (chưa có customerId).
 * @returns {{rawName: string, qty: number, purpose: string, discount: number}[]}
 */
export function dienGiaiToEntries(text) {
  const out = [];
  if (!text) return out;

  for (let part of String(text).split(/[,\n]/)) {
    part = part.trim();
    if (!part) continue;

    const purpose = classifyPurpose(part);
    let str = part;

    // bỏ marker mục đích khỏi chữ trước khi lấy số lượng
    str = str.replace(/\((chi|lỗi)\)\s*$/i, '').trim();
    if (purpose === 'tang') {
      str = str.replace(/\(?tặng\)?/gi, ' ').replace(/\s+/g, ' ').trim();
    }

    let discount = 0;
    if (purpose === 'ban') {
      const disc = str.match(/(?:-|\()\s*(\d+)[kK]?\s*\)?$/);
      if (disc) {
        discount = parseInt(disc[1], 10);
        str = str.substring(0, disc.index).trim();
      }
    }

    const { name, qty } = splitQty(str);

    // "Chi nội bộ 2" → tên là nhãn, không phải người
    const isLabel = /^(chi nội bộ|hàng lỗi|chi|loi|lỗi)$/i.test(name);
    const rawName = isLabel ? '' : name;

    out.push({ rawName, qty, purpose, discount });
  }

  return out;
}

function oneLine(e) {
  const qty = Number(e.qty) || 0;
  const name = String(e.rawName || '').trim();

  switch (e.purpose) {
    case 'tang':
      return name ? `${name} tặng ${qty}` : `Tặng ${qty}`;
    case 'chi':
      return name ? `${name} ${qty} (chi)` : `${LABEL_CHI} ${qty}`;
    case 'loi':
      return name ? `${name} ${qty} (lỗi)` : `${LABEL_LOI} ${qty}`;
    case 'ban':
    default: {
      const disc = Number(e.discount) || 0;
      const base = name ? `${name} ${qty}` : `${qty}`;
      return disc > 0 ? `${base} -${disc}` : base;
    }
  }
}

/** Sinh cột Diễn giải từ entries — dùng để hiển thị và để export Excel. */
export function entriesToDienGiai(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return '';
  return entries.map(oneLine).filter(Boolean).join(', ');
}

/**
 * Đối soát: entries có cân với ba cột tồn kho không?
 *
 * Ba nhóm độc lập: bán (SL bán), tặng (SL tặng), chi (SL chi = chi nội bộ + hỏng).
 * Kiểm tra THEO NHÓM, không chỉ so tổng — nên "Phương 2, chi 2" với
 * slBan=3, slChi=1 bị bắt là lệch (bán thiếu 1, chi thừa 1) thay vì lọt vì 4 = 4.
 *
 * `slTang` bỏ trống thì coi như 0 — dùng cho nơi gọi cũ chưa biết cột này.
 */
export function reconcile(entries, { slBan, slChi, slTang = 0 }) {
  const list = Array.isArray(entries) ? entries : [];
  let soldQty = 0;
  let giftQty = 0;
  let internalQty = 0;

  for (const e of list) {
    const q = Number(e.qty) || 0;
    if (STOCK_GIFT.includes(e.purpose)) giftQty += q;
    else if (STOCK_INTERNAL.includes(e.purpose)) internalQty += q;
    else soldQty += q;
  }

  const expectedSold = Number(slBan) || 0;
  const expectedGift = Number(slTang) || 0;
  const expectedInternal = Number(slChi) || 0;

  const gaps = [];
  if (soldQty !== expectedSold) {
    gaps.push({ group: 'ban', expected: expectedSold, actual: soldQty });
  }
  if (giftQty !== expectedGift) {
    gaps.push({ group: 'tang', expected: expectedGift, actual: giftQty });
  }
  if (internalQty !== expectedInternal) {
    gaps.push({ group: 'chi', expected: expectedInternal, actual: internalQty });
  }

  return { ok: gaps.length === 0, soldQty, giftQty, internalQty, gaps };
}

/** Tổng hợp để hiển thị nhanh: tổng giảm giá của các entry bán. */
export function sumDiscount(entries) {
  return (Array.isArray(entries) ? entries : []).reduce((s, e) => {
    if (e.purpose !== 'ban') return s;
    const d = Number(e.discount);
    return s + (Number.isFinite(d) && d > 0 ? d : 0);
  }, 0);
}

/**
 * Kiểm tra + làm sạch `entries` nhận từ client.
 *
 * Không tin số từ client: `Number('abc')` là NaN, và NaN lọt vào DB sẽ làm
 * bất biến đối soát báo lệch vô nghĩa.
 *
 * @returns {{ok: true, value: any[]|undefined} | {ok: false, error: string, index?: number}}
 */
export function sanitizeEntries(list) {
  if (list === undefined || list === null) return { ok: true, value: undefined };
  if (!Array.isArray(list)) return { ok: false, error: 'entries phải là mảng' };
  if (list.length > 100) return { ok: false, error: 'Quá 100 dòng ghi trong một sản phẩm' };

  const out = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i] || {};
    const qty = Number(e.qty);
    const discount = e.discount === undefined || e.discount === null ? 0 : Number(e.discount);

    if (!Number.isFinite(qty) || qty < 0) {
      return { ok: false, error: 'qty phải là số >= 0', index: i };
    }
    if (!Number.isFinite(discount) || discount < 0) {
      return { ok: false, error: 'discount phải là số >= 0', index: i };
    }
    if (!PURPOSE_KEYS.includes(e.purpose)) {
      return { ok: false, error: `purpose không hợp lệ: ${e.purpose}`, index: i };
    }
    if (e.customerId) {
      const cid = String(e.customerId);
      if (!MONGO_ID_RE.test(cid)) {
        return { ok: false, error: 'customerId không hợp lệ', index: i };
      }
    }

    out.push({
      customerId: e.customerId || null,
      rawName: String(e.rawName || '').trim().slice(0, 120),
      qty,
      purpose: e.purpose,
      discount,
    });
  }

  return { ok: true, value: out };
}
