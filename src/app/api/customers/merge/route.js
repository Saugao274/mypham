import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Customer from '@/models/Customer';
import { looseKey } from '@/lib/customerName';

export const dynamic = 'force-dynamic';

/**
 * Gộp / tách khách.
 *
 * Gộp là MỀM: set `mergedInto`, không xoá document — nên tách lại được.
 * Không có "tự phát hiện gần giống": người dùng chọn cặp, hệ thống chỉ thi hành.
 */
export async function POST(req) {
  await connectDB();
  const body = await req.json().catch(() => ({}));

  // ---- Tách ----
  if (body.unmergeId) {
    const doc = await Customer.findByIdAndUpdate(
      body.unmergeId,
      { $set: { mergedInto: null } },
      { new: true }
    );
    if (!doc) return NextResponse.json({ error: 'Không tìm thấy khách' }, { status: 404 });
    return NextResponse.json({ ok: true, unmerged: doc.toObject() });
  }

  // ---- Gộp ----
  const { keepId, mergeIds, addAliases } = body;
  if (!keepId || !Array.isArray(mergeIds) || mergeIds.length === 0) {
    return NextResponse.json(
      { error: 'Thiếu keepId hoặc mergeIds' },
      { status: 400 }
    );
  }
  if (mergeIds.map(String).includes(String(keepId))) {
    return NextResponse.json({ error: 'Không thể gộp một khách vào chính nó' }, { status: 400 });
  }

  const keep = await Customer.findById(keepId);
  if (!keep) return NextResponse.json({ error: 'Không tìm thấy khách giữ lại' }, { status: 404 });

  const others = await Customer.find({ _id: { $in: mergeIds } });
  if (others.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy khách để gộp' }, { status: 404 });
  }

  // Gom alias + looseKey, dùng Set để gọi lại 2 lần không nhân đôi.
  const aliasSet = new Set(keep.aliases || []);
  const looseSet = new Set(keep.looseKeys || []);

  for (const extra of addAliases || []) {
    const t = String(extra || '').trim();
    if (!t) continue;
    aliasSet.add(t);
    const lk = looseKey(t);
    if (lk) looseSet.add(lk);
  }

  const mergedNames = [];
  for (const o of others) {
    if (String(o._id) === String(keep._id)) continue;
    if (o.name) {
      aliasSet.add(o.name);
      mergedNames.push(o.name);
    }
    const lk = looseKey(o.name);
    if (lk) looseSet.add(lk);
    for (const a of o.aliases || []) {
      aliasSet.add(a);
      const alk = looseKey(a);
      if (alk) looseSet.add(alk);
    }
    for (const lk2 of o.looseKeys || []) looseSet.add(lk2);
  }

  keep.aliases = Array.from(aliasSet);
  keep.looseKeys = Array.from(looseSet);
  await keep.save();

  await Customer.updateMany(
    { _id: { $in: others.map(o => o._id) } },
    { $set: { mergedInto: keep._id } }
  );

  // Giữ chuỗi gộp NÔNG (1 tầng): nếu trước đó A đã gộp vào B, và giờ B gộp vào C,
  // thì A phải trỏ thẳng C — nếu không, đọc tên sẽ phải đi nhiều bước và dễ sai.
  await Customer.updateMany(
    { mergedInto: { $in: others.map(o => o._id) }, _id: { $ne: keep._id } },
    { $set: { mergedInto: keep._id } }
  );

  // Đếm product sẽ trỏ lại — phase-02 mới ghi thật vào entries.
  let repointed = 0;
  try {
    const Product = (await import('@/models/Product')).default;
    repointed = await Product.countDocuments({ 'entries.rawName': { $in: mergedNames } });
  } catch {
    // Chưa migrate xong thì bỏ qua, không chặn việc gộp tên.
  }

  return NextResponse.json({
    ok: true,
    kept: keep.toObject(),
    merged: mergedNames,
    repointed,
  });
}
