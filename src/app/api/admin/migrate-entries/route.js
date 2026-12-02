import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectDB } from '@/lib/mongodb';
import Product from '@/models/Product';
import Customer from '@/models/Customer';
import { dienGiaiToEntries, entriesToDienGiai, reconcile, inferPurposes } from '@/lib/dienGiaiEntries';
import { canonicalKey, looseKey, displayName } from '@/lib/customerName';

export const dynamic = 'force-dynamic';

/**
 * Chuyển đổi cột Diễn giải cũ thành `entries` có cấu trúc.
 *
 * An toàn:
 *  - dryRun mặc định TRUE, không ghi gì.
 *  - Ghi thật phải kèm `confirm` = số product đã báo ở lần xem trước.
 *  - Ghi MỘT tháng: cần `monthId`. Ghi TẤT CẢ: cần thêm `allMonths: true`
 *    (phải cố ý, không xảy ra do bấm nhầm một nút).
 *  - Chỉ ghi product KHÔNG lệch đối soát; product lệch để người dùng xử lý tay.
 *  - Không sửa sl / slBan / slChi / slCon — tồn kho là sự thật.
 *  - Hoàn tác = xoá `entries` (dienGiai vẫn còn).
 *
 * Tốc độ: khách được tra theo LÔ (1 truy vấn + 1 insert) thay vì mỗi tên một
 * truy vấn. Với nhiều tháng, đây là khác biệt lớn: 1000 tên khách × 12 tháng
 * không còn là 12000 lượt đi-về database.
 */
export async function POST(req) {
  await connectDB();
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false;

  const scope = body.allMonths === true || body.scope === 'all' ? 'all' : 'one';
  const monthId = body.monthId ? String(body.monthId) : null;

  if (scope === 'one' && monthId && !mongoose.Types.ObjectId.isValid(monthId)) {
    return NextResponse.json({ error: 'monthId không hợp lệ' }, { status: 400 });
  }

  if (!dryRun) {
    if (scope === 'one' && (!monthId || !mongoose.Types.ObjectId.isValid(monthId))) {
      return NextResponse.json(
        { error: 'Ghi thật một tháng cần `monthId` hợp lệ.' },
        { status: 400 }
      );
    }
    if (scope === 'all' && body.allMonths !== true) {
      return NextResponse.json(
        { error: 'Ghi thật tất cả các tháng cần `allMonths: true` (phải cố ý).' },
        { status: 400 }
      );
    }
  }

  // ---------- 1. Lấy product cần xét ----------
  const query = { $or: [{ dienGiai: { $ne: '' } }, { 'entries.0': { $exists: true } }] };
  if (scope === 'one' && monthId) query.monthId = monthId;

  const products = await Product.find(query).lean();

  // ---------- 2. Phân tích, chưa đụng database ----------
  const planned = [];      // { p, parsed, preview }
  const mismatched = [];
  const items = [];        // dữ liệu ĐẦY ĐỦ cho màn hình duyệt từng sản phẩm
  const perMonth = new Map(); // monthId -> { convertible, mismatched, scanned }

  function bumpMonth(mid, field) {
    const k = String(mid || 'unknown');
    if (!perMonth.has(k)) perMonth.set(k, { monthId: k, scanned: 0, convertible: 0, mismatched: 0 });
    perMonth.get(k)[field] += 1;
  }

  for (const p of products) {
    bumpMonth(p.monthId, 'scanned');

    if (Array.isArray(p.entries) && p.entries.length > 0) continue; // đã chuyển rồi

    const parsed = dienGiaiToEntries(p.dienGiai);
    if (parsed.length === 0) continue;

    // Dùng SL bán / SL chi làm sự thật để sửa mục đích khi kết quả là duy nhất.
    // (Rất nhiều dòng có SL bán = 0 nhưng Diễn giải ghi tên người → phải là chi.)
    const inferred = inferPurposes(parsed, { slBan: p.slBan, slChi: p.slChi });

    const preview = entriesToDienGiai(inferred);
    const rec = reconcile(inferred, { slBan: p.slBan, slChi: p.slChi });

    if (!rec.ok) {
      const parsedTotal = inferred.reduce((s, e) => s + (Number(e.qty) || 0), 0);
      const needTotal = (Number(p.slBan) || 0) + (Number(p.slChi) || 0);
      items.push({
        _id: p._id,
        ten: p.ten,
        monthId: String(p.monthId || ''),
        slBan: Number(p.slBan) || 0,
        slChi: Number(p.slChi) || 0,
        dienGiai: p.dienGiai,
        entries: inferred,
        entryPreview: preview,
        gaps: rec.gaps,
        status: 'gap',
        qtyOverread: parsedTotal > needTotal ? { parsedTotal, needTotal } : null,
      });
      mismatched.push({ _id: p._id, ten: p.ten, gaps: rec.gaps });
      bumpMonth(p.monthId, 'mismatched');
      continue;
    }

    items.push({
      _id: p._id,
      ten: p.ten,
      monthId: String(p.monthId || ''),
      slBan: Number(p.slBan) || 0,
      slChi: Number(p.slChi) || 0,
      dienGiai: p.dienGiai,
      entries: inferred,
      entryPreview: preview,
      gaps: [],
      status: 'ok',
    });
    planned.push({ p, parsed: inferred, preview });
    bumpMonth(p.monthId, 'convertible');
  }

  // ---------- 3. Tra khách theo LÔ ----------
  const wantNames = new Map(); // key -> displayName
  for (const { parsed } of planned) {
    for (const e of parsed) {
      const raw = String(e.rawName || '').trim();
      if (!raw) continue;
      const k = canonicalKey(raw);
      if (k && !wantNames.has(k)) wantNames.set(k, displayName(raw));
    }
  }

  const byKey = new Map();
  const keys = Array.from(wantNames.keys());
  const CHUNK = 500;
  for (let i = 0; i < keys.length; i += CHUNK) {
    const slice = keys.slice(i, i + CHUNK);
    const found = await Customer.find({ key: { $in: slice } }).select('_id name key').lean();
    for (const c of found) byKey.set(c.key, c);
  }

  const newCustomers = [];
  const missing = keys.filter(k => !byKey.has(k));
  if (!dryRun && missing.length) {
    const docs = missing.map(k => {
      const name = wantNames.get(k);
      const lk = looseKey(name);
      return { name, key: k, looseKeys: lk ? [lk] : [], aliases: [] };
    });
    for (let i = 0; i < docs.length; i += CHUNK) {
      try {
        const created = await Customer.insertMany(docs.slice(i, i + CHUNK), { ordered: false });
        for (const c of created) byKey.set(c.key, c);
      } catch (err) {
        // Có thể đua nhau tạo — đọc lại phần đã tồn tại, không bỏ cả lô.
        const slice = docs.slice(i, i + CHUNK).map(d => d.key);
        const again = await Customer.find({ key: { $in: slice } }).select('_id name key').lean();
        for (const c of again) byKey.set(c.key, c);
      }
    }
  }
  for (const k of missing) newCustomers.push(wantNames.get(k));

  // ---------- 4. Chạy thử: chỉ báo cáo ----------
  const dedup = arr => Array.from(new Set(arr));
  const months = Array.from(perMonth.values()).sort((a, b) => a.monthId.localeCompare(b.monthId));
  const wantFull = body.full === true;

  if (dryRun) {
    return NextResponse.json({
      dryRun: true,
      scope,
      monthId,
      months,
      counts: {
        scanned: products.length,
        convertible: planned.length,
        mismatched: mismatched.length,
        newCustomers: dedup(newCustomers).length,
      },
      // `confirm` dùng đúng con số này khi gọi ghi thật
      confirmToken: planned.length,
      // Dữ liệu đầy đủ để màn hình duyệt từng sản phẩm — kèm tên khách đã tra.
      items: wantFull
        ? items.slice(0, 2000).map(it => ({
            ...it,
            entries: it.entries.map(e => {
              const raw = String(e.rawName || '').trim();
              const doc = raw ? byKey.get(canonicalKey(raw)) : null;
              return {
                ...e,
                customerId: doc ? doc._id : null,
                resolvedName: doc ? doc.name : (raw || ''),
                isNew: doc ? false : Boolean(raw),
              };
            }),
          }))
        : undefined,
      itemsTotal: items.length,
      mismatched: mismatched.slice(0, 200),
      mismatchedTotal: mismatched.length,
      newCustomers: dedup(newCustomers).slice(0, 50),
      previews: planned.slice(0, 20).map(x => ({
        _id: x.p._id,
        ten: x.p.ten,
        preview: x.preview,
      })),
    });
  }

  // ---------- 5. Ghi thật ----------
  if (Number(body.confirm) !== planned.length) {
    return NextResponse.json(
      {
        error: 'Số sản phẩm cần chuyển đã thay đổi so với lần xem trước. Bấm "Xem trước" lại.',
        expected: planned.length,
        got: body.confirm,
      },
      { status: 409 }
    );
  }

  // Ghi theo lô để nhanh và để tiến trình không mất hết nếu lỗi giữa đường.
  const ops = [];
  for (const { p, parsed, preview } of planned) {
    const entries = parsed.map(e => {
      const raw = String(e.rawName || '').trim();
      const doc = raw ? byKey.get(canonicalKey(raw)) : null;
      return {
        customerId: doc ? doc._id : null,
        rawName: raw,
        qty: e.qty,
        purpose: e.purpose,
        discount: e.discount,
      };
    });
    ops.push({
      updateOne: {
        filter: { _id: p._id },
        update: { $set: { entries, dienGiai: preview } },
      },
    });
  }

  let written = 0;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const res = await Product.bulkWrite(ops.slice(i, i + CHUNK), { ordered: false });
    written += res.modifiedCount ?? 0;
  }

  return NextResponse.json({
    dryRun: false,
    scope,
    written,
    skippedMismatched: mismatched.length,
    newCustomers: dedup(newCustomers).length,
    months,
  });
}

/**
 * Hoàn tác: xoá `entries` → quay về đọc dienGiai như trước.
 *   ?monthId=<id>   → một tháng
 *   ?all=1          → tất cả các tháng (phải cố ý)
 */
export async function DELETE(req) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const monthId = searchParams.get('monthId');
  const all = searchParams.get('all') === '1';

  if (all) {
    const res = await Product.updateMany({}, { $set: { entries: [] } });
    return NextResponse.json({ ok: true, cleared: res.modifiedCount ?? res.n ?? 0 });
  }

  if (!monthId || !mongoose.Types.ObjectId.isValid(monthId)) {
    return NextResponse.json({ error: 'Cần monthId hợp lệ, hoặc all=1' }, { status: 400 });
  }

  const res = await Product.updateMany({ monthId }, { $set: { entries: [] } });
  return NextResponse.json({ ok: true, cleared: res.modifiedCount ?? res.n ?? 0 });
}
