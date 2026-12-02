import mongoose from 'mongoose';
import { computeProductTotals } from '@/lib/productMath';

// Bám sát các cột trong sheet gốc:
// TT | TÊN SP | Loại hàng | Sl | Giá mua | Tổng vốn | SL còn | Vốn còn |
// Giá bán | Sl bán | Tổng bán | Tổng lãi | Sl chi | Tổng chi |
// Date | Diễn giải | Giảm/Tặng | Nhập
//
// Các cột "Tổng vốn / Vốn còn / Tổng bán / Tổng lãi / Tổng chi" được TÍNH TỰ ĐỘNG
// (không lưu trong DB) để tránh sai lệch dữ liệu.
const ProductSchema = new mongoose.Schema(
  {
    monthId: { type: mongoose.Schema.Types.ObjectId, ref: 'Month', required: true, index: true },
    categoryKey: { type: String, required: true, index: true },
    order: { type: Number, default: 0 },

    ten: { type: String, required: true, trim: true },
    loaiHang: { type: String, default: '' },

    sl: { type: Number, default: 0 },       // Nhập vào tổng số lượng ban đầu
    giaMua: { type: Number, default: 0 },
    giaBan: { type: Number, default: 0 },
    slCon: { type: Number, default: 0 },    // Số lượng còn lại
    slBan: { type: Number, default: 0 },    // Số đã bán (KHÔNG gồm hàng tặng, với dữ liệu mới)
    slTang: { type: Number, default: 0 },   // Số đã tặng — hàng ra khỏi kho, không thu tiền
    slChi: { type: Number, default: 0 },    // Số đã dùng / chi

    date: { type: String, default: '' },    // Giữ dạng chuỗi vì gốc có "3/26", "9/26"
    baoDongMonths: { type: Number, default: 6 }, // Số tháng cảnh báo hết hạn
    // Bản hiển thị của `entries`. Dữ liệu mới: chỉ đọc, sinh từ entries.
    // Dữ liệu cũ: nguồn duy nhất (fallback khi entries rỗng).
    dienGiai: { type: String, default: '' },
    nhap: { type: String, default: '' },
    // Văn xuôi tự do — chỗ sống của chữ người dùng từng gõ vào Diễn giải
    note: { type: String, default: '' },

    // Ghi có cấu trúc: ai · bao nhiêu · để làm gì. Xem src/lib/purposes.js
    entries: {
      type: [
        new mongoose.Schema(
          {
            customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', default: null },
            rawName: { type: String, default: '' },
            qty: { type: Number, default: 0 },
            purpose: { type: String, default: 'ban' },
            discount: { type: Number, default: 0 },
          },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

ProductSchema.index({ monthId: 1, categoryKey: 1, order: 1 });

// Virtual computed fields — gọi lại nguồn công thức duy nhất, không tự tính.
ProductSchema.virtual('tongVon').get(function () {
  return computeProductTotals(this).tongVon;
});
ProductSchema.virtual('vonCon').get(function () {
  return computeProductTotals(this).vonCon;
});
ProductSchema.virtual('tongBan').get(function () {
  return computeProductTotals(this).tongBan;
});
ProductSchema.virtual('tongChi').get(function () {
  return computeProductTotals(this).tongChi;
});
ProductSchema.virtual('tongTang').get(function () {
  return computeProductTotals(this).tongTang;
});
ProductSchema.virtual('tongLai').get(function () {
  return computeProductTotals(this).tongLai;
});

ProductSchema.set('toJSON', { virtuals: true });
ProductSchema.set('toObject', { virtuals: true });

export default mongoose.models.Product || mongoose.model('Product', ProductSchema);
