import mongoose from 'mongoose';
import { canonicalKey, looseKey, displayName } from '@/lib/customerName';

/**
 * Khách hàng là DỮ LIỆU, không phải suy ra từ cột ghi chú.
 *
 * `key` là danh tính thật (giữ dấu) và có unique index — đây là chốt chặn
 * để "Dũng" không bao giờ bị gộp vào "Dung".
 * `looseKeys` bỏ dấu, chỉ dùng để gợi ý trong ô nhập.
 */
const CustomerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    // canonicalKey(name) — GIỮ DẤU, duy nhất. Index khai ở schema.index bên dưới.
    key: { type: String, required: true },
    // khoá bỏ dấu, để gợi ý; chứa cả looseKey của aliases
    looseKeys: { type: [String], default: [] },
    // tên khác đã được người dùng xác nhận gộp
    aliases: { type: [String], default: [] },
    note: { type: String, default: '' },
    // gộp MỀM: không xoá document, để còn tách lại được
    mergedInto: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
  },
  { timestamps: true }
);

CustomerSchema.index({ key: 1 }, { unique: true });
CustomerSchema.index({ looseKeys: 1 });
CustomerSchema.index({ mergedInto: 1 });

/**
 * Tìm hoặc tạo khách theo tên, an toàn với unique index.
 *
 * Dùng chung cho POST /api/customers và cho migrate — KHÔNG dùng
 * Customer.create() trần: hai product cùng tên khách trong một lô sẽ ném
 * E11000 duplicate key và dừng giữa chừng.
 *
 * @returns {Promise<{doc: object, existed: boolean}>}
 */
CustomerSchema.statics.findOrCreateByName = async function findOrCreateByName(rawName) {
  const name = displayName(rawName);
  const key = canonicalKey(name);
  if (!key) throw new Error('Tên khách rỗng');

  const existing = await this.findOne({ key, mergedInto: null });
  if (existing) return { doc: existing, existed: true };

  const loose = looseKey(name);
  try {
    const doc = await this.create({
      name,
      key,
      looseKeys: loose ? [loose] : [],
      aliases: [],
    });
    return { doc, existed: false };
  } catch (err) {
    // Đua nhau tạo cùng lúc → đọc lại bản đã có.
    if (err && err.code === 11000) {
      const again = await this.findOne({ key });
      if (again) return { doc: again, existed: true };
    }
    throw err;
  }
};

/** Các khách chỉ khác dấu nhưng khác danh tính — để UI HỎI, không tự gộp. */
CustomerSchema.statics.findSimilar = async function findSimilar(rawName, excludeKey) {
  const loose = looseKey(rawName);
  if (!loose) return [];
  const list = await this.find({ looseKeys: loose, mergedInto: null }).limit(5).lean();
  return list.filter(c => c.key !== excludeKey);
};

export default mongoose.models.Customer || mongoose.model('Customer', CustomerSchema);
