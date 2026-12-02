'use client';
import { useEffect, useMemo, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import EmptyState from '@/components/ui/EmptyState';
import { useToast } from '@/components/ui/ToastProvider';

/**
 * Gộp / tách tên khách.
 *
 * KHÔNG tự đề xuất cặp "gần giống": Phương và Hương là hai tên khác nhau,
 * và Phan Hương vs Phương không chia sẻ gì để máy đoán được.
 * Người dùng chọn, hệ thống thi hành; tách lại được bất cứ lúc nào.
 */
export default function MergeCustomersPage() {
  const toast = useToast();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [keepId, setKeepId] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch(`/api/customers/all?includeMerged=1&t=${Date.now()}`);
      const data = await res.json();
      setList(Array.isArray(data) ? data : []);
    } catch {
      toast.error('Không tải được danh sách khách.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);

  const active = useMemo(() => list.filter(c => !c.mergedInto), [list]);
  const merged = useMemo(() => list.filter(c => c.mergedInto), [list]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return active;
    const norm = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    return active.filter(c => {
      const n = c.name.toLowerCase();
      const nn = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
      return n.includes(q) || nn.includes(norm);
    });
  }, [active, search]);

  function toggle(id) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function doMerge() {
    if (selected.size < 2) {
      toast.info('Chọn ít nhất 2 tên để gộp.');
      return;
    }
    if (!keepId || !selected.has(keepId)) {
      toast.info('Chọn tên nào sẽ là tên chuẩn (giữ lại).');
      return;
    }
    const others = Array.from(selected).filter(id => id !== keepId);
    const keepName = active.find(c => c._id === keepId)?.name || '';
    const ok = window.confirm(
      `Gộp ${others.length} tên vào «${keepName}»?\n\nCác tên kia sẽ thành cách viết khác của «${keepName}». Tách lại được.`
    );
    if (!ok) return;

    setBusy(true);
    try {
      const res = await fetch('/api/customers/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keepId, mergeIds: others }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gộp thất bại');
      toast.success(`Đã gộp ${others.length} tên vào «${keepName}».`);
      setSelected(new Set());
      setKeepId('');
      await load();
    } catch (e) {
      toast.error(e.message || 'Không gộp được.');
    } finally {
      setBusy(false);
    }
  }

  async function doUnmerge(id) {
    setBusy(true);
    try {
      const res = await fetch('/api/customers/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unmergeId: id }),
      });
      if (!res.ok) throw new Error('Tách thất bại');
      toast.success('Đã tách.');
      await load();
    } catch (e) {
      toast.error(e.message || 'Không tách được.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <PageHeader
        icon="🔗"
        title="Gộp / tách tên khách"
        description="Một người có thể được ghi bằng nhiều cách. Gộp chúng lại — vẫn tách được nếu nhầm."
        actions={<a href="/dashboard/customers" className="btn-ghost">← Về thống kê</a>}
      />

      <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-sm text-blue-900">
        Hệ thống <b>không</b> tự đoán cặp tên gần giống, vì <b>Dũng</b> và <b>Dung</b> là hai người khác nhau.
        Bạn chọn, hệ thống gộp.
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Tìm tên khách…"
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
        />

        {loading ? (
          <div className="py-8 text-center text-slate-500 text-sm">Đang tải…</div>
        ) : active.length === 0 ? (
          <EmptyState
            icon="👥"
            title="Chưa có khách nào"
            description="Khách tự có khi bạn ghi tên khách vào cột Diễn giải, hoặc khi chuyển đổi dữ liệu cũ."
          />
        ) : (
          <div className="max-h-[45vh] overflow-y-auto divide-y divide-slate-100">
            {filtered.map(c => {
              const checked = selected.has(c._id);
              return (
                <div key={c._id} className="flex items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggle(c._id)}
                    aria-label={`Chọn ${c.name}`}
                    className="h-4 w-4"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-800 truncate">{c.name}</div>
                    {c.aliases?.length > 0 && (
                      <div className="text-hint truncate">còn gọi: {c.aliases.join(', ')}</div>
                    )}
                  </div>
                  {checked && (
                    <label className="flex items-center gap-1 text-xs text-slate-600 shrink-0">
                      <input
                        type="radio"
                        name="keep"
                        checked={keepId === c._id}
                        onChange={() => setKeepId(c._id)}
                      />
                      giữ tên này
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 flex-wrap">
          <span className="text-sm text-slate-600">Đã chọn {selected.size} tên</span>
          <button type="button" className="btn" onClick={doMerge} disabled={busy || selected.size < 2}>
            {busy ? 'Đang gộp…' : 'Gộp các tên đã chọn'}
          </button>
        </div>
      </div>

      {merged.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h2 className="text-base font-bold text-slate-800 mb-2">Đã gộp ({merged.length})</h2>
          <div className="divide-y divide-slate-100">
            {merged.map(c => {
              const into = list.find(x => String(x._id) === String(c.mergedInto));
              return (
                <div key={c._id} className="flex items-center justify-between gap-2 py-2">
                  <div className="text-sm text-slate-700 truncate">
                    <b>{c.name}</b> → {into?.name || '(không rõ)'}
                  </div>
                  <button
                    type="button"
                    className="btn-ghost !py-1 !px-2 text-xs"
                    onClick={() => doUnmerge(c._id)}
                    disabled={busy}
                  >
                    Tách ra
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
