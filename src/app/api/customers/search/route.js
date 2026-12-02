import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Customer from '@/models/Customer';
import { canonicalKey, looseKey } from '@/lib/customerName';

export const dynamic = 'force-dynamic';

/**
 * Gợi ý khách khi đang gõ.
 *
 * Xếp hạng:
 *   exact  — trùng canonicalKey (chắc chắn cùng người)
 *   alias  — trùng một alias đã xác nhận
 *   loose  — trùng khoá BỎ DẤU (gợi ý, KHÔNG phải kết luận: Dũng ≠ Dung)
 *
 * Không dùng $regex với input thô — lấy theo looseKeys rồi lọc prefix trong JS.
 */
export async function GET(req) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').trim();
  if (!q) return NextResponse.json([]);

  const key = canonicalKey(q);
  const loose = looseKey(q);

  const found = new Map();

  const exact = await Customer.find({ key, mergedInto: null }).limit(5).lean();
  for (const c of exact) found.set(String(c._id), { ...c, matchedBy: 'exact' });

  if (loose) {
    const looseMatches = await Customer.find({ looseKeys: loose, mergedInto: null })
      .limit(10)
      .lean();

    for (const c of looseMatches) {
      const id = String(c._id);
      if (found.has(id)) continue;
      const isAlias = (c.aliases || []).some(a => looseKey(a) === loose);
      if (isAlias) {
        found.set(id, { ...c, matchedBy: 'alias' });
      } else if (c.key !== key) {
        // khác danh tính thật nhưng cùng bỏ dấu → chỉ là gợi ý
        found.set(id, { ...c, matchedBy: 'loose' });
      }
    }
  }

  const list = Array.from(found.values()).slice(0, 10).map(c => ({
    _id: c._id,
    name: c.name,
    aliases: c.aliases || [],
    matchedBy: c.matchedBy,
  }));

  return NextResponse.json(list);
}
