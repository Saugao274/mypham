'use client';
import { useEffect, useMemo, useState } from 'react';
import { useCurrentMonth } from '@/lib/useCurrentMonth';
import PageHeader from '@/components/ui/PageHeader';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/ToastProvider';
import { PURPOSES } from '@/lib/purposes';
import { reconcile } from '@/lib/dienGiaiEntries';

/**
 * Duyệt chuyển đổi dữ liệu cũ — TỪNG SẢN PHẨM.
 *
 * Vì sao không phải "xem báo cáo rồi bấm chuyển hết":
 *   Người dùng cần biết CHÍNH XÁC sản phẩm nào đang được gán cho ai, và
 *   quyết từng dòng. Một nút ghi tất cả thì không ai kiểm được gì.
 *
 * Nguyên tắc màn hình này:
 *   - Mỗi dòng = một sản phẩm. Nhìn là biết: ai, mấy cái, để làm gì.
 *   - Không dòng nào bị ghi mà người dùng chưa thấy.
 *   - Lệch thì nói rõ lệch cái gì, bằng tiếng Việt, ngay cạnh dòng đó.
 *   - Sửa được tại chỗ, không phải mở trang khác.
 */

const PURPOSE_STYLE = {
  ban: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  tang: 'bg-sky-50 text-sky-800 border-sky-300',
  chi: 'bg-slate-100 text-slate-700 border-slate-300',
  loi: 'bg-red-50 text-red-800 border-red-300',
};

const PURPOSE_HINT = {
  ban: 'tính tiền khách',
  tang: 'không tính tiền',
  chi: 'không tính tiền',
  loi: 'không tính tiền',
};

export default function MigrateEntriesPage() {
  const toast = useToast();
  const { monthId, months, reload } = useCurrentMonth();

  const [allMonths, setAllMonths] = useState(false);
  const [targetMonth, setTargetMonth] = useState('');
  const [items, setItems] = useState(null);       // null = chưa tải
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [approved, setApproved] = useState(() => new Set());
  const [skipped, setSkipped] = useState(() => new Set());
  const [drafts, setDrafts] = useState({});       // id -> entries đã sửa tại chỗ
  const [saving, setSaving] = useState(false);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [confirmBulk, setConfirmBulk] = useState(false);

  useEffect(() => { reload(); }, []);
  useEffect(() => {
    if (!targetMonth && (monthId || months[0]?._id)) setTargetMonth(monthId || months[0]._id);
  }, [monthId, months, targetMonth]);

  const monthLabel = (id) => months.find(m => m._id === id)?.label || '—';

  // ---------- Tải danh sách để duyệt ----------
  async function load() {
    if (!allMonths && !targetMonth) return toast.info('Chọn tháng trước.');
    setLoading(true);
    setItems(null);
    setApproved(new Set());
    setSkipped(new Set());
    setDrafts({});
    try {
      const res = await fetch('/api/admin/migrate-entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          allMonths
            ? { dryRun: true, scope: 'all', full: true }
            : { dryRun: true, monthId: targetMonth, full: true }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Không tải được danh sách');

      const list = Array.isArray(data.items) ? data.items : [];
      setItems(list);
      // Chọn dòng đầu tiên cần xử lý: ưu tiên dòng lệch (cần quyết), rồi dòng thường.
      const first = list.find(x => x.status === 'gap') || list[0] || null;
      setSelectedId(first ? first._id : null);
      toast.success(`Đã tải ${list.length} sản phẩm cần duyệt. Chưa ghi gì.`);
    } catch (e) {
      toast.error(e.message || 'Lỗi tải danh sách.');
    } finally {
      setLoading(false);
    }
  }

  // ---------- Dữ liệu hiển thị của một dòng ----------
  const rowsById = useMemo(() => {
    const m = new Map();
    for (const it of items || []) {
      m.set(it._id, { ...it, entries: drafts[it._id] || it.entries });
    }
    return m;
  }, [items, drafts]);

  const current = selectedId ? rowsById.get(selectedId) : null;

  function balanceOf(item) {
    return reconcile(item.entries, { slBan: item.slBan, slChi: item.slChi });
  }

  function setEntry(productId, index, patch) {
    const item = rowsById.get(productId);
    if (!item) return;
    const next = item.entries.map((e, i) => (i === index ? { ...e, ...patch } : e));
    setDrafts(prev => ({ ...prev, [productId]: next }));
  }

  function addEntry(productId) {
    const item = rowsById.get(productId);
    if (!item) return;
    const next = [...item.entries, { customerId: null, rawName: '', resolvedName: '', qty: 1, purpose: 'ban', discount: 0 }];
    setDrafts(prev => ({ ...prev, [productId]: next }));
  }

  function removeEntry(productId, index) {
    const item = rowsById.get(productId);
    if (!item) return;
    const next = item.entries.filter((_, i) => i !== index);
    setDrafts(prev => ({ ...prev, [productId]: next }));
  }

  // ---------- Lưu một sản phẩm ----------
  async function approveOne(item) {
    const bal = balanceOf(item);
    if (!bal.ok) {
      const gaps = bal.gaps
        .map(g => `${g.group === 'ban' ? 'Bán' : 'Chi'} cần ${g.expected}, đang có ${g.actual}`)
        .join(' · ');
      toast.error(`Chưa cân: ${gaps}. Sửa cho khớp rồi duyệt.`);
      return false;
    }
    setSaving(true);
    try {
      const payload = item.entries.map(e => ({
        customerId: e.customerId || null,
        rawName: (e.resolvedName || e.rawName || '').trim(),
        qty: Number(e.qty) || 0,
        purpose: e.purpose,
        discount: e.purpose === 'ban' ? Number(e.discount) || 0 : 0,
      }));
      const res = await fetch(`/api/products/${item._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Không lưu được');
      setApproved(prev => new Set(prev).add(item._id));
      setSkipped(prev => { const n = new Set(prev); n.delete(item._id); return n; });
      setSelectedId(null);
      return true;
    } catch (e) {
      toast.error(e.message || 'Lỗi lưu sản phẩm.');
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function approveAndNext(item) {
    const ok = await approveOne(item);
    if (!ok) return;
    const list = items || [];
    const idx = list.findIndex(x => x._id === item._id);
    const next = list.slice(idx + 1).find(x => !approved.has(x._id) && !skipped.has(x._id));
    setSelectedId(next ? next._id : null);
    toast.success(`Đã duyệt «${item.ten}».`);
  }

  // ---------- Duyệt hàng loạt: chỉ những dòng đã cân ----------
  const bulkCandidates = useMemo(() => {
    return (items || []).filter(it => {
      if (approved.has(it._id)) return false;
      if (skipped.has(it._id)) return false;
      // Dùng bản trong rowsById để tính cả phần người dùng đã sửa tại chỗ.
      const row = rowsById.get(it._id) || it;
      return reconcile(row.entries, { slBan: row.slBan, slChi: row.slChi }).ok;
    });
  }, [items, approved, skipped, rowsById]);

  async function approveBulk() {
    setConfirmBulk(false);
    setSaving(true);
    let ok = 0, fail = 0;
    try {
      for (const it of bulkCandidates) {
        const item = rowsById.get(it._id);
        // eslint-disable-next-line no-await-in-loop
        const done = await approveOne(item);
        if (done) ok++; else fail++;
      }
      toast.success(`Đã duyệt ${ok} sản phẩm${fail ? `, ${fail} lỗi` : ''}.`);
    } finally {
      setSaving(false);
    }
  }

  async function undo() {
    setConfirmUndo(false);
    setSaving(true);
    try {
      const url = allMonths
        ? '/api/admin/migrate-entries?all=1'
        : `/api/admin/migrate-entries?monthId=${targetMonth}`;
      const res = await fetch(url, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Hoàn tác thất bại');
      toast.success(`Đã hoàn tác ${data.cleared} sản phẩm.`);
      setItems(null);
      setApproved(new Set());
      setSkipped(new Set());
      setDrafts({});
    } catch (e) {
      toast.error(e.message || 'Lỗi hoàn tác.');
    } finally {
      setSaving(false);
    }
  }

  const total = items?.length || 0;
  const done = approved.size;
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      <PageHeader
        icon="🔄"
        title="Duyệt dữ liệu cũ"
        description="Xem từng sản phẩm: ai mua, mấy cái, để làm gì. Duyệt từng dòng — không có gì bị ghi mà bạn chưa thấy."
        actions={<a href="/dashboard/customers" className="btn-ghost">← Về thống kê</a>}
      />

      {/* ---------- Bước 1: chọn phạm vi ---------- */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={allMonths}
              onChange={e => setAllMonths(e.target.checked)}
              className="h-4 w-4"
            />
            Tất cả các tháng
          </label>

          <label className="flex-1 min-w-[180px]">
            <span className="block text-xs text-slate-600 mb-1">Hoặc chọn một tháng</span>
            <select
              value={targetMonth}
              disabled={allMonths}
              onChange={e => setTargetMonth(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400"
            >
              {months.map(m => (
                <option key={m._id} value={m._id}>{m.label}</option>
              ))}
            </select>
          </label>

          <button type="button" className="btn" onClick={load} disabled={loading || (!allMonths && !targetMonth)}>
            {loading ? 'Đang tải…' : items ? '↻ Tải lại' : 'Bắt đầu duyệt'}
          </button>

          <button
            type="button"
            className="btn-ghost !text-red-700 !border-red-200"
            onClick={() => setConfirmUndo(true)}
            disabled={saving}
          >
            Hoàn tác đã ghi
          </button>
        </div>
        <p className="text-hint">
          Chưa ghi gì cho tới khi bạn bấm <b>Duyệt</b> ở từng sản phẩm.
        </p>
      </div>

      {items && items.length === 0 && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center text-emerald-900">
          <div className="text-2xl mb-1">✓</div>
          <div className="font-semibold">Không còn sản phẩm nào cần chuyển</div>
          <p className="text-sm mt-1">Tất cả đã có dữ liệu khách, hoặc ô Diễn giải đang trống.</p>
        </div>
      )}

      {items && items.length > 0 && (
        <>
          {/* ---------- Tiến độ + duyệt hàng loạt ---------- */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-sm font-semibold text-slate-800">
                Đã duyệt {done}/{total} sản phẩm
                {skipped.size > 0 && <span className="text-slate-500 font-normal"> · bỏ qua {skipped.size}</span>}
              </div>
              <button
                type="button"
                className="btn-ghost text-xs"
                onClick={() => setConfirmBulk(true)}
                disabled={saving || bulkCandidates.length === 0}
                title="Chỉ những sản phẩm đã cân với SL bán / SL chi"
              >
                Duyệt nhanh {bulkCandidates.length} dòng đã cân
              </button>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)] gap-3">
            {/* ---------- Danh sách ---------- */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-100 text-xs font-semibold text-slate-600 bg-slate-50">
                Sản phẩm ({items.length})
              </div>
              <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100">
                {items.map(it => {
                  const isDone = approved.has(it._id);
                  const isSkipped = skipped.has(it._id);
                  const row = rowsById.get(it._id);
                  const bal = balanceOf(row);
                  const isSel = it._id === selectedId;
                  return (
                    <button
                      key={it._id}
                      type="button"
                      onClick={() => setSelectedId(it._id)}
                      className={`w-full text-left px-3 py-2.5 transition-colors ${
                        isSel ? 'bg-brand-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <span className="text-sm leading-5 shrink-0" aria-hidden="true">
                          {isDone ? '✅' : isSkipped ? '⏭️' : bal.ok ? '🟢' : '🔴'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className={`text-sm truncate ${isDone ? 'text-slate-400 line-through' : 'text-slate-800 font-medium'}`}>
                            {it.ten}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {allMonths ? `${monthLabel(it.monthId)} · ` : ''}
                            bán {it.slBan} · chi {it.slChi}
                          </div>
                          {!bal.ok && !isDone && (
                            <div className="text-xs text-red-700 font-medium mt-0.5">
                              lệch: {bal.gaps.map(g => `${g.group === 'ban' ? 'bán' : 'chi'} ${g.actual}/${g.expected}`).join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ---------- Chi tiết ---------- */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {!current ? (
                <div className="p-10 text-center text-slate-500 text-sm">
                  Chọn một sản phẩm ở danh sách bên trái.
                </div>
              ) : (
                <ItemDetail
                  item={current}
                  saving={saving}
                  isApproved={approved.has(current._id)}
                  balance={balanceOf(current)}
                  onSetEntry={(i, patch) => setEntry(current._id, i, patch)}
                  onAdd={() => addEntry(current._id)}
                  onRemove={i => removeEntry(current._id, i)}
                  onApprove={() => approveAndNext(current)}
                  onSkip={() => {
                    setSkipped(prev => new Set(prev).add(current._id));
                    setApproved(prev => { const n = new Set(prev); n.delete(current._id); return n; });
                    const list = items || [];
                    const idx = list.findIndex(x => x._id === current._id);
                    const next = list.slice(idx + 1).find(x => !approved.has(x._id) && !skipped.has(x._id));
                    setSelectedId(next ? next._id : null);
                  }}
                />
              )}
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirmBulk}
        title="Duyệt nhanh"
        message={`Duyệt ${bulkCandidates.length} sản phẩm đã cân sẵn với SL bán / SL chi?\n\nChỉ những dòng này được ghi. Dòng lệch vẫn để bạn xử lý.`}
        confirmLabel={`Duyệt ${bulkCandidates.length}`}
        busy={saving}
        onConfirm={approveBulk}
        onCancel={() => setConfirmBulk(false)}
      />

      <ConfirmDialog
        open={confirmUndo}
        title="Hoàn tác"
        message={
          allMonths
            ? 'Xoá dữ liệu khách đã ghi ở TẤT CẢ các tháng? Cột Diễn giải vẫn còn, nên không mất chữ gốc.'
            : 'Xoá dữ liệu khách đã ghi của tháng này? Cột Diễn giải vẫn còn, nên không mất chữ gốc.'
        }
        confirmLabel="Hoàn tác"
        danger
        busy={saving}
        onConfirm={undo}
        onCancel={() => setConfirmUndo(false)}
      />
    </div>
  );
}

/** Chi tiết một sản phẩm: ghi chú gốc + bảng khách, sửa được tại chỗ. */
function ItemDetail({ item, saving, isApproved, balance, onSetEntry, onAdd, onRemove, onApprove, onSkip }) {
  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-slate-100">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-bold text-slate-800 leading-snug">{item.ten}</h3>
          {isApproved && <span className="chip bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">đã duyệt</span>}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5">
            <div className="text-xs text-emerald-700">SL bán (cần)</div>
            <div className="font-bold text-emerald-900">{item.slBan}</div>
          </div>
          <div className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-1.5">
            <div className="text-xs text-slate-600">SL chi (cần)</div>
            <div className="font-bold text-slate-800">{item.slChi}</div>
          </div>
        </div>

        <div className="mt-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5">
          <div className="text-xs text-slate-500 mb-0.5">Chữ gốc trong cột Diễn giải</div>
          <div className="text-sm text-slate-800 break-words">{item.dienGiai || '(trống)'}</div>
        </div>
      </div>

      {/* Từng người */}
      <div className="p-4 flex-1 overflow-y-auto space-y-2 max-h-[38vh]">
        <div className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
          Đã tách thành {item.entries.length} dòng
        </div>

        {item.entries.map((e, i) => {
          const name = e.resolvedName || e.rawName || '';
          return (
            <div key={i} className="rounded-lg border border-slate-200 p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={name}
                  onChange={ev => onSetEntry(i, { resolvedName: ev.target.value, rawName: ev.target.value, customerId: null })}
                  placeholder="Tên khách"
                  className="flex-1 border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  value={e.qty}
                  onChange={ev => onSetEntry(i, { qty: ev.target.value === '' ? '' : Number(ev.target.value) })}
                  aria-label="Số lượng"
                  className="w-16 border border-slate-300 rounded-md px-2 py-1.5 text-sm text-right"
                />
                <button
                  type="button"
                  onClick={() => onRemove(i)}
                  className="icon-btn-danger"
                  aria-label={`Xoá ${name || 'dòng này'}`}
                >
                  ✕
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {PURPOSES.map(p => {
                  const active = e.purpose === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSetEntry(i, { purpose: p.key })}
                      className={`px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${
                        active ? PURPOSE_STYLE[p.key] : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
                <span className="text-xs text-slate-500 ml-1">
                  → {PURPOSE_HINT[e.purpose] || ''}
                </span>
              </div>

              {e.purpose === 'ban' && Number(e.discount) > 0 && (
                <div className="text-xs text-slate-600">Giảm giá: {e.discount}</div>
              )}

              {e.isNew && name && (
                <div className="text-xs text-sky-800 bg-sky-50 border border-sky-200 rounded px-2 py-1">
                  Khách mới — sẽ được tạo khi bạn duyệt
                </div>
              )}
            </div>
          );
        })}

        <button type="button" onClick={onAdd} className="btn-ghost w-full justify-center text-sm">
          + Thêm người
        </button>
      </div>

      {/* Trạng thái cân */}
      <div className={`px-4 py-2.5 text-sm border-t ${balance.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'}`}>
        {balance.ok ? (
          <>✓ Cân: bán {balance.soldQty}/{item.slBan} · chi {balance.internalQty}/{item.slChi}</>
        ) : (
          <>
            ⚠ Chưa khớp —{' '}
            {balance.gaps.map(g => (
              <span key={g.group} className="font-semibold">
                {g.group === 'ban' ? 'Bán' : 'Chi'} cần {g.expected}, đang có {g.actual}
                {g.group !== 'chi' ? ' · ' : ''}
              </span>
            ))}
            <span className="block text-xs mt-0.5">
              Sửa số lượng hoặc đổi mục đích cho khớp rồi mới duyệt được.
            </span>
          </>
        )}
      </div>

      <div className="p-3 border-t border-slate-100 flex gap-2 justify-end">
        <button type="button" className="btn-ghost" onClick={onSkip} disabled={saving}>
          Bỏ qua
        </button>
        <button type="button" className="btn" onClick={onApprove} disabled={saving || !balance.ok}>
          {saving ? 'Đang lưu…' : 'Duyệt & sang dòng tiếp'}
        </button>
      </div>
    </div>
  );
}
