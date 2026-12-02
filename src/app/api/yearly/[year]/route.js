import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Month from '@/models/Month';
import Product from '@/models/Product';
import { computeProductTotals } from '@/lib/productMath';

function round2(n) { return Math.round(n * 100) / 100; }

export async function GET(req, { params }) {
  await connectDB();
  const year = parseInt(params.year, 10);
  
  if (!year || isNaN(year)) {
    return NextResponse.json({ error: 'Năm không hợp lệ' }, { status: 400 });
  }

  // Lấy tất cả các tháng trong năm được chọn
  const months = await Month.find({ year }).sort({ month: 1 });
  
  const result = [];
  
  for (const m of months) {
    // Lấy toàn bộ sản phẩm của tháng này
    const products = await Product.find({ monthId: m._id.toString() });
    
    let tongBan = 0;
    let tongLai = 0;
    let tongChi = 0;
    let tongTang = 0;
    let vonCon = 0;
    
    for (const p of products) {
      const c = computeProductTotals(p);
      tongBan += c.tongBan;
      tongLai += c.tongLai;
      tongChi += c.tongChi;
      tongTang += c.tongTang;
      vonCon += c.vonCon;
    }
    
    // Tính tổng mua trong tháng từ mảng purchases
    const purchases = m.purchases || [];
    let tongMua = purchases.reduce((sum, p) => sum + (p.amount || 0), 0);
    
    // Cước vận chuyển của tháng
    const shippingFees = m.shippingFees || [];
    const shippingFee = shippingFees.reduce((sum, f) => sum + (f.amount || 0), 0) || (m.shippingFee || 0);
    tongLai -= shippingFee;
    
    // Chênh lệch (lợi nhuận ròng) = Tổng lãi gộp - Tổng chi phí (hàng lỗi/biếu)
    const chenhLech = tongLai - tongChi;
    
    result.push({
      _id: m._id,
      month: m.month,
      label: m.label,
      tongBan: round2(tongBan),
      tongLai: round2(tongLai),
      tongChi: round2(tongChi),
      tongTang: round2(tongTang),
      chenhLech: round2(chenhLech),
      vonCon: round2(vonCon),
      tongMua: round2(tongMua),
      purchases: purchases,
    });
  }
  
  return NextResponse.json(result);
}
