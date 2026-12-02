'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PURPOSES, DEFAULT_PURPOSE } from '@/lib/purposes';
import { reconcile } from '@/lib/dienGiaiEntries';
import { useToast } from '@/components/ui/ToastProvider';

const emptyEntry = () => ({
  customerId: null,
  rawName: '',
  qty: 1,
  purpose: DEFAULT_PURPOSE,
  discount: 0,
});

/**
 * Sửa "ai · bao nhiêu · để làm gì" cho một dòng sản phẩm.
 *
 * Mục tiêu tốc độ: ca phổ biến nhất ("Phương mua 2") phải không nhiều thao tác
 * hơn cách gõ chữ tự do cũ — gõ tên → Enter → số lượng → xong.
 */
export default function EntryEditor({ entries, slBan = 0, slTang = 0, slChi = 0, onSave, onClose }) {
  const toast = useToast();
  const [rows, setRows] = useState(() =>
    (Array.isArray(entries) && entries.length ? entries : [emptyEntry()]).map(e => ({ ...emptyEntry(), ...e }))
  );
  const [allCustomers, setAllCustomers] = useState(null);
  const boxRef = useRef(null);
  const [mounted, setMounted] = useState(false);

  // Render qua portal: editor được gọi từ trong <td> của bảng, nên phải
  // thoát khỏi cấu trúc bảng để DOM hợp lệ và không tạo dòng rỗng.
  useEffect(() => { setMounted(true); }, []);

  // Escape để đóng
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape') onClose?.();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rec = useMemo(() => reconcile(rows, { slBan, slTang, slChi }), [rows, slBan, slTang, slChi]);

  function upd(i, patch) {
    setRows(prev => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  function addRow() {
    setRows(prev => [...prev, emptyEntry()]);
  }

  function removeRow(i) {
    setRows(prev => (prev.length <= 1 ? [emptyEntry()] : prev.filter((_, idx) => idx !== i)));
  }

  /** Lấy danh sách khách một lần, lọc tại chỗ cho nhanh. */
  async function ensureCustomers() {
    if (allCustomers) return allCustomers;
    try {
      const res = await fetch('/api/customers/all');
      const data = await res.json();
      const list = Array.isArray(data) ? data : [];
      setAllCustomers(list);
      return list;
    } catch {
      setAllCustomers([]);
      return [];
    }
  }

  function suggestionsFor(text) {
    const q = String(text || '').trim();
    if (!allCustomers) return [];
    if (!q) return allCustomers.slice(0, 6);
    const lower = q.toLowerCase();
    const norm = lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    return allCustomers
      .filter(c => {
        const n = c.name.toLowerCase();
        const nn = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
        return n.includes(lower) || nn.includes(norm);
      })
      .slice(0, 6);
  }

  function pickCustomer(i, c) {
    upd(i, { customerId: c._id, rawName: c.name });
  }

  async function createCustomer(i) {
    const name = String(rows[i].rawName || '').trim();
    if (!name) return;
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Không tạo được khách.');
        return;
      }
      upd(i, { customerId: data._id, rawName: data.name });
      setAllCustomers(prev => (prev ? [...prev, { _id: data._id, name: data.name }] : prev));

      // Cùng khoá bỏ dấu nhưng khác danh tính → HỎI, không tự gộp.
      if (Array.isArray(data.similar) && data.similar.length > 0) {
        const names = data.similar.map(s => s.name).join(', ');
        const useIt = window.confirm(
          `Đã có khách viết khác dấu: ${names}.\nCùng một người với «${data.name}» không?\n\nOK = dùng khách cũ. Huỷ = giữ khách mới «${data.name}».`
        );
        if (useIt) {
          const first = data.similar[0];
          upd(i, { customerId: first._id, rawName: first.name });
        }
      }
      toast.success(`Đã dùng khách «${data.name}».`);
    } catch {
      toast.error('Không kết nối được máy chủ.');
    }
  }

  function handleSave() {
    const cleaned = rows
      .filter(r => (r.customerId || String(r.rawName || '').trim()) && Number(r.qty) > 0)
      .map(r => ({
        customerId: r.customerId || null,
        rawName: String(r.rawName || '').trim(),
        qty: Number(r.qty) || 0,
        purpose: r.purpose || DEFAULT_PURPOSE,
        discount: r.purpose === 'ban' ? Number(r.discount) || 0 : 0,
      }));
    onSave?.(cleaned);
  }

  const overlay = (
    <div
      ref={boxRef}
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Khách mua hàng"
        className="w-full sm:max-w-2xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[90vh] flex flex-col"
      >
        <div className="px-4 pt-4 pb-2 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-800">Khách mua hàng</h3>
          <p className="text-hint mt-0.5">Ghi ai mua, mấy cái, và để làm gì. Mục đích quyết định có tính tiền cho khách hay không.</p>
        </div>

        <div className="p-4 overflow-y-auto space-y-3">
          {rows.map((r, i) => {
            const sugg = suggestionsFor(r.rawName);
            const showSugg = sugg.length > 0 && !r.customerId;
            return (
              <div key={i} className="border border-slate-200 rounded-lg p-3 bg-slate-50/60">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_70px_130px_80px_40px] gap-2 items-start">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor={`e-name-${i}`}>
                      Tên khách
                    </label>
                    <input
                      id={`e-name-${i}`}
                      type="text"
                      value={r.rawName}
                      onFocus={ensureCustomers}
                      onChange={e => upd(i, { rawName: e.target.value, customerId: null })}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && showSugg) {
                          e.preventDefault();
                          pickCustomer(i, sugg[0]);
                        }
                      }}
                      placeholder="Gõ tên…"
                      className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                    />
                    {showSugg && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {sugg.map(c => (
                          <button
                            key={c._id}
                            type="button"
                            onClick={() => pickCustomer(i, c)}
                            className="text-xs bg-white border border-slate-300 rounded-full px-2 py-0.5 hover:bg-brand-50"
                          >
                            {c.name}
                          </button>
                        ))}
                        {String(r.rawName || '').trim() && (
                          <button
                            type="button"
                            onClick={() => createCustomer(i)}
                            className="text-xs bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-full px-2 py-0.5 hover:bg-emerald-100 font-medium"
                          >
                            + Tạo «{r.rawName.trim()}»
                          </button>
                        )}
                      </div>
                    )}
                    {r.customerId && (
                      <div className="mt-1 text-xs text-emerald-700 font-medium">✓ {r.rawName}</div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor={`e-qty-${i}`}>SL</label>
                    <input
                      id={`e-qty-${i}`}
                      type="number"
                      min="0"
                      value={r.qty}
                      onChange={e => upd(i, { qty: e.target.value === '' ? '' : Number(e.target.value) })}
                      className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm text-right"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor={`e-purpose-${i}`}>
                      Mục đích
                    </label>
                    <select
                      id={`e-purpose-${i}`}
                      value={r.purpose}
                      onChange={e => upd(i, { purpose: e.target.value })}
                      className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm"
                    >
                      {PURPOSES.map(p => (
                        <option key={p.key} value={p.key}>{p.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor={`e-disc-${i}`}>
                      Giảm
                    </label>
                    <input
                      id={`e-disc-${i}`}
                      type="number"
                      min="0"
                      value={r.purpose === 'ban' ? r.discount : ''}
                      disabled={r.purpose !== 'ban'}
                      onChange={e => upd(i, { discount: e.target.value === '' ? 0 : Number(e.target.value) })}
                      className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm text-right disabled:bg-slate-100"
                    />
                  </div>

                  <div className="flex sm:pt-6">
                    <button
                      type="button"
                      onClick={() => removeRow(i)}
                      className="icon-btn-danger"
                      aria-label="Xoá khách này"
                      title="Xoá khách này"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          <button type="button" onClick={addRow} className="btn-ghost w-full justify-center">
            + Thêm dòng
          </button>
        </div>

        <div className={`px-4 py-2 text-sm border-t ${rec.ok ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-900 border-amber-200'}`}>
          {rec.ok ? (
            <>✓ Cân: bán {rec.soldQty}/{slBan} · tặng {rec.giftQty}/{slTang} · chi {rec.internalQty}/{slChi}</>
          ) : (
            <>
              ⚠️ Lệch:{' '}
              {rec.gaps.map(g => `${g.group === 'ban' ? 'bán' : g.group === 'tang' ? 'tặng' : 'chi'} ${g.actual}/${g.expected}`).join(' · ')}
            </>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Huỷ</button>
          <button type="button" className="btn" onClick={handleSave}>Lưu</button>
        </div>
      </div>
    </div>
  );

  if (!mounted) return null;
  return createPortal(overlay, document.body);
}
