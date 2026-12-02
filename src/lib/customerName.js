/**
 * Chuẩn hoá tên khách hàng — HAI khoá, HAI mục đích khác nhau.
 *
 * Vì sao phải hai:
 *   Trong tiếng Việt, DẤU là một phần của tên, không phải lỗi chính tả.
 *   "Dung" / "Dũng" / "Dưng" → cùng "dung" nếu bỏ dấu.
 *   "Hạnh" / "Hanh"          → cùng "hanh" nếu bỏ dấu.
 *   Đó là NHỮNG NGƯỜI KHÁC NHAU.
 *
 *   Nếu dùng khoá bỏ dấu để chống trùng, hệ thống sẽ gộp im lặng hai khách
 *   và doanh số của họ nhập làm một. Đúng loại lỗi mà tính năng này sinh ra
 *   để sửa, chỉ ngược chiều.
 *
 * Vì vậy:
 *   canonicalKey()  — GIỮ DẤU. Đây là danh tính. Dùng để chống trùng.
 *   looseKey()      — BỎ DẤU. Chỉ để GỢI Ý. Không bao giờ dùng để gộp.
 */

/** Danh tính thật. Giữ nguyên dấu. Dùng để chống trùng / unique index. */
export function canonicalKey(s) {
  return String(s || '')
    .normalize('NFC')            // cùng chữ, khác dạng Unicode → cùng khoá
    .toLowerCase()
    .replace(/[.,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Khoá "dễ đọc" để gợi ý. KHÔNG BAO GIỜ dùng để gộp hay chống trùng.
 * "phương" và "phuong" ra cùng khoá → UI gợi ý. Nhưng "Dũng" và "Dung"
 * cũng ra cùng khoá → vì thế nó chỉ được dùng để HỎI, không để QUYẾT.
 */
export function looseKey(s) {
  return canonicalKey(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')  // bỏ dấu tổ hợp
    .replace(/đ/g, 'd')               // NFD KHÔNG tách được đ — phải làm tay
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tên hiển thị: gộp khoảng trắng, viết hoa chữ đầu mỗi từ. Giữ dấu. */
export function displayName(s) {
  const cleaned = String(s || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map(w => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** Có phải cùng một người theo danh tính thật (giữ dấu)? */
export function isSamePerson(a, b) {
  const ka = canonicalKey(a);
  return ka !== '' && ka === canonicalKey(b);
}

/**
 * Có nên HỎI người dùng "hai tên này có phải một người không?"
 * Chỉ dựa trên looseKey — đây là gợi ý, không phải kết luận.
 */
export function maybeSamePerson(a, b) {
  const la = looseKey(a);
  const lb = looseKey(b);
  if (!la || !lb) return false;
  if (la !== lb) return false;
  // Cùng khoá bỏ dấu nhưng khác danh tính thật → cần người xác nhận.
  return canonicalKey(a) !== canonicalKey(b);
}
