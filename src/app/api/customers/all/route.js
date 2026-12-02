import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Customer from '@/models/Customer';

export const dynamic = 'force-dynamic';

/**
 * Danh sách khách dạng ENTITY (không phải thống kê).
 * Dùng cho màn hình gộp tên và cho editor chọn khách.
 */
export async function GET(req) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const includeMerged = searchParams.get('includeMerged') === '1';

  const q = includeMerged ? {} : { mergedInto: null };
  const list = await Customer.find(q).sort({ name: 1 }).lean();

  return NextResponse.json(
    list.map(c => ({
      _id: c._id,
      name: c.name,
      aliases: c.aliases || [],
      looseKeys: c.looseKeys || [],
      note: c.note || '',
      mergedInto: c.mergedInto || null,
    }))
  );
}
