/**
 * Mục đích của một dòng ghi — quyết định cách tính tiền.
 *
 * Thêm mục đích mới = thêm một phần tử. Không phải sửa component nào:
 * dropdown trong EntryEditor đọc từ hằng số này.
 */

export const PURPOSES = [
  { key: 'ban', label: 'Bán', countsAsSale: true },
  { key: 'tang', label: 'Tặng', countsAsSale: false },
  { key: 'chi', label: 'Chi nội bộ', countsAsSale: false },
  { key: 'loi', label: 'Hỏng / lỗi', countsAsSale: false },
];

export const PURPOSE_MAP = Object.fromEntries(PURPOSES.map(p => [p.key, p]));

export const DEFAULT_PURPOSE = 'ban';

/** Thuộc cột "SL bán" của bảng sản phẩm — chỉ hàng bán thật. */
export const STOCK_SOLD = ['ban'];

/** Thuộc cột "SL tặng" — hàng cho đi, không thu tiền, nhưng vẫn mất vốn. */
export const STOCK_GIFT = ['tang'];

/** Thuộc cột "SL chi" (dùng nội bộ + hỏng). */
export const STOCK_INTERNAL = ['chi', 'loi'];

/**
 * Dữ liệu CŨ không có cột SL tặng: hàng tặng bị ghi lẫn trong SL bán.
 * Dùng riêng cho bước chuyển đổi dữ liệu cũ (inferPurposes), không dùng để
 * đối soát bảng mới.
 */
export const LEGACY_SOLD = ['ban', 'tang'];

/** Chỉ nhóm này mới là doanh thu / chi tiêu của khách. */
export const SALE_PURPOSES = ['ban'];

export function isPurpose(k) {
  return Boolean(PURPOSE_MAP[k]);
}

export function purposeLabel(k) {
  return PURPOSE_MAP[k]?.label || k;
}

/** 'chi' / 'loi' không phải giao dịch của khách — đưa sang nhóm nội bộ. */
export function isInternalPurpose(k) {
  return STOCK_INTERNAL.includes(k);
}
