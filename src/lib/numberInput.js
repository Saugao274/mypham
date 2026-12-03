/**
 * Chuẩn hoá chữ người dùng gõ trong các ô số của bảng.
 *
 * Ô số thường hiện sẵn "0". Khi trình duyệt không bôi đen nội dung lúc focus
 * (Safari/iOS bỏ qua select() trên input[type=number]), gõ "20" sẽ ra "020".
 * Bỏ các số 0 vô nghĩa ở đầu ngay trong lúc gõ để ô luôn hiện đúng số.
 */

/** "020" → "20", "00" → "0", "-020" → "-20"; "0.5" và "1e3" giữ nguyên. */
export function stripLeadingZeros(raw) {
  const text = raw === null || raw === undefined ? '' : String(raw);
  const m = /^([+-]?)0+(?=\d)/.exec(text);
  if (!m) return text;
  return m[1] + text.slice(m[0].length);
}

/** Ô đang chỉ chứa số 0 ("0", "00", "0.0") — xoá trắng khi focus để gõ số mới. */
export function isZeroNumberText(raw) {
  const text = raw === null || raw === undefined ? '' : String(raw).trim();
  if (text === '') return false;
  return /^[+-]?0+([.,]0+)?$/.test(text);
}
