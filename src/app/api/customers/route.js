import { NextResponse } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import Product from '@/models/Product';
import Customer from '@/models/Customer';
import { canonicalKey } from '@/lib/customerName';
import { dienGiaiToEntries } from '@/lib/dienGiaiEntries';
import { SALE_PURPOSES, isInternalPurpose, purposeLabel } from '@/lib/purposes';

export const dynamic = 'force-dynamic';

function round2(n) { return Math.round(n * 100) / 100; }

// ============ POST: tạo khách (phase-01) ============
export async function POST(req) {
  await connectDB();
  const body = await req.json().catch(() => ({}));
  const rawName = String(body.name || '').trim();

  if (!canonicalKey(rawName)) {
    return NextResponse.json({ error: 'Tên khách không hợp lệ' }, { status: 400 });
  }

  const { doc, existed } = await Customer.findOrCreateByName(rawName);

  // Chỉ khác dấu nhưng khác danh tính → trả để UI HỎI, không tự gộp.
  const similar = existed ? [] : await Customer.findSimilar(rawName, doc.key);

  return NextResponse.json({
    _id: doc._id,
    name: doc.name,
    aliases: doc.aliases || [],
    existed,
    similar: similar.map(c => ({ _id: c._id, name: c.name })),
  });
}

// ============ GET: thống kê khách hàng (phase-03) ============
/**
 * Chỉ 'ban' mới là chi tiêu của khách.
 * 'tang'  → hiện trong lịch sử với thành tiền 0, KHÔNG cộng totalSpent.
 * 'chi' | 'loi' → không phải giao dịch của khách; sang nhóm `internal`.
 *
 * Lưu ý: chi phí của tặng và chi nội bộ VẪN nằm trong thống kê của shop
 * (productMath đã trừ vốn cho toàn bộ slBan và slChi) — chỉ không tính là
 * tiền khách phải trả.
 */
export async function GET(req) {
  await connectDB();
  const { searchParams } = new URL(req.url);
  const monthId = searchParams.get('monthId');

  const query = {
    $or: [{ dienGiai: { $ne: '' } }, { 'entries.0': { $exists: true } }],
  };
  if (monthId && monthId !== 'all') query.monthId = monthId;

  const products = await Product.find(query).populate('monthId').lean();

  // Nạp một lần các khách được tham chiếu
  const idSet = new Set();
  for (const p of products) {
    for (const e of p.entries || []) {
      if (e.customerId) idSet.add(String(e.customerId));
    }
  }
  const docs = idSet.size
    ? await Customer.find({ _id: { $in: Array.from(idSet) } }).lean()
    : [];
  const byId = new Map(docs.map(c => [String(c._id), c]));

  // Một khách có thể đã bị GỘP vào khách khác (`mergedInto`). Nếu chỉ đọc bản ghi
  // được trỏ tới, tên hiển thị sẽ là tên cũ — sai với ý người dùng khi họ đã gộp.
  // Nạp thêm các đích gộp (tối đa 3 tầng) rồi đi theo chuỗi.
  for (let depth = 0; depth < 3; depth++) {
    const need = [];
    for (const c of byId.values()) {
      const t = c.mergedInto ? String(c.mergedInto) : null;
      if (t && !byId.has(t)) need.push(t);
    }
    if (!need.length) break;
    const more = await Customer.find({ _id: { $in: need } }).lean();
    for (const c of more) byId.set(String(c._id), c);
  }

  function canonicalCustomer(c) {
    let cur = c;
    let hops = 0;
    while (cur?.mergedInto && hops < 5) {
      const next = byId.get(String(cur.mergedInto));
      if (!next || next === cur) break;
      cur = next;
      hops++;
    }
    return cur;
  }

  const map = new Map();
  let legacy = false;
  let internalQty = 0;
  let internalCost = 0;
  const internalByPurpose = {};

  function bucket(key, name) {
    if (!map.has(key)) {
      map.set(key, { _id: key, name, purchases: [], totalSpent: 0 });
    }
    return map.get(key);
  }

  for (const p of products) {
    const hasEntries = Array.isArray(p.entries) && p.entries.length > 0;
    if (!hasEntries) legacy = true;

    // Có entries → dùng entries. Không → đọc chữ cũ (vẫn phân loại mục đích
    // để 'tặng' không bị tính tiền và 'chi' không bị tính là doanh thu).
    const list = hasEntries
      ? p.entries.map(e => ({
          customerId: e.customerId ? String(e.customerId) : null,
          rawName: e.rawName || '',
          qty: Number(e.qty) || 0,
          purpose: e.purpose || 'ban',
          discount: Number(e.discount) || 0,
        }))
      : dienGiaiToEntries(p.dienGiai).map(e => ({
          customerId: null,
          rawName: e.rawName,
          qty: e.qty,
          purpose: e.purpose,
          discount: e.discount,
        }));

    const price = p.giaBan || 0;
    const cost = p.giaMua || 0;
    const monthDoc = p.monthId || null;

    for (const e of list) {
      if (!e.qty) continue;

      // --- Nhóm nội bộ: không phải khách ---
      if (isInternalPurpose(e.purpose)) {
        internalQty += e.qty;
        internalCost += e.qty * cost;
        internalByPurpose[e.purpose] = (internalByPurpose[e.purpose] || 0) + e.qty;
        continue;
      }

      const who = e.customerId ? canonicalCustomer(byId.get(e.customerId)) : null;
      const name = (who && who.name) || e.rawName || 'Khách lẻ';
      const key = who ? `id:${who._id}` : `name:${canonicalKey(name)}`;

      const cust = bucket(key, name);

      const isGift = e.purpose === 'tang';
      const discount = isGift ? 0 : (e.discount || 0);
      let total = isGift ? 0 : (e.qty * price) - discount;
      if (total < 0) total = 0;

      cust.purchases.push({
        _id: `${p._id}_${cust.purchases.length}`,
        productName: p.ten,
        categoryKey: p.categoryKey,
        monthId: monthDoc ? String(monthDoc._id) : null,
        monthLabel: monthDoc ? monthDoc.label : 'Không rõ',
        date: p.date,
        qty: e.qty,
        price,
        discount,
        total: round2(total),
        purpose: e.purpose,
        purposeLabel: purposeLabel(e.purpose),
        isGift,
      });

      // Chỉ 'ban' mới vào chi tiêu của khách.
      if (SALE_PURPOSES.includes(e.purpose)) {
        cust.totalSpent += total;
      }
    }
  }

  const customers = Array.from(map.values()).map(c => ({
    ...c,
    totalSpent: round2(c.totalSpent),
  }));
  customers.sort((a, b) => b.totalSpent - a.totalSpent);

  return NextResponse.json({
    customers,
    internal: {
      totalQty: internalQty,
      totalCost: round2(internalCost),
      byPurpose: internalByPurpose,
    },
    legacy,
  });
}
