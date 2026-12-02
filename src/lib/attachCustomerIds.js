import Customer from '@/models/Customer';
import { canonicalKey } from '@/lib/customerName';

/**
 * Gắn `customerId` cho mọi entry có tên nhưng chưa có id.
 *
 * Vì sao cần: giao diện nói "Khách mới — sẽ được tạo khi bạn duyệt".
 * Nếu chỉ lưu `rawName` mà không tạo Customer, lời hứa đó sai và trang
 * Gộp tên sẽ không thấy người này.
 *
 * Dùng `findOrCreateByName` nên:
 *  - Không tạo trùng khi hai dòng cùng tên.
 *  - Không ném E11000 (unique index trên `key`) khi chạy song song.
 *
 * @param {Array} entries - đã qua sanitizeEntries
 * @returns {Promise<Array>} entries có customerId đầy đủ
 */
export async function attachCustomerIds(entries) {
  if (!Array.isArray(entries) || entries.length === 0) return entries || [];

  const cache = new Map(); // canonicalKey -> _id
  const out = [];

  for (const e of entries) {
    const raw = String(e.rawName || '').trim();

    if (e.customerId) {
      out.push(e);
      continue;
    }
    if (!raw || !canonicalKey(raw)) {
      out.push({ ...e, customerId: null });
      continue;
    }

    const key = canonicalKey(raw);
    if (cache.has(key)) {
      out.push({ ...e, customerId: cache.get(key) });
      continue;
    }

    try {
      const { doc } = await Customer.findOrCreateByName(raw);
      cache.set(key, doc._id);
      out.push({ ...e, customerId: doc._id, rawName: doc.name });
    } catch {
      // Không chặn việc lưu sản phẩm chỉ vì tạo khách lỗi.
      out.push({ ...e, customerId: null });
    }
  }

  return out;
}
