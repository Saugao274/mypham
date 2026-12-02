'use client';
import { useEffect, useState } from 'react';
import { useCurrentMonth } from '@/lib/useCurrentMonth';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

export default function ManagePage() {
  const { monthId, months, setMonthId, reload } = useCurrentMonth();

  useEffect(() => { reload(); }, []);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <MonthManager months={months} onChange={reload} onSelect={setMonthId} activeId={monthId} />
      <div className="space-y-4">
        <ImportPanel months={months} activeId={monthId} onImported={reload} />
        <ShippingFeePanel months={months} activeId={monthId} onChange={reload} />
      </div>
      <div className="space-y-4">
        <CarryDebtPanel months={months} activeId={monthId} onImported={reload} />
        <ExportPanel months={months} activeId={monthId} />
      </div>
      <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-600">
        <h3 className="font-semibold text-brand-700 mb-2">💡 Mẹo dùng</h3>
        <ul className="space-y-1.5 list-disc pl-5">
          <li>Tạo tháng mới rồi bấm <b>"Kết chuyển"</b> để chép tồn kho từ tháng trước sang.</li>
          <li>Có thể nhập từ file Excel máy tính, hoặc dán link Google Sheet đã chia sẻ công khai.</li>
          <li>Chọn <b>"Xoá và ghi đè"</b> khi nhập nếu muốn thay thế dữ liệu tháng đó.</li>
          <li>Xuất Excel giữ đúng cấu trúc sheet như file gốc — mở lại được bằng Excel/Google Sheets.</li>
        </ul>
      </div>
    </div>
  );
}

function MonthManager({ months, onChange, onSelect, activeId }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [carryFromId, setCarryFromId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);

  useEffect(() => {
    if (!carryFromId && months.length) setCarryFromId(months[0]._id);
  }, [months, carryFromId]);

  async function createMonth() {
    setBusy(true); setMsg('');
    try {
      const res = await fetch('/api/months', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ year: Number(year), month: Number(month), carryFromId: carryFromId || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi');
      setMsg(`Đã tạo ${data.label}`);
      onSelect(data._id);
      onChange();
    } catch (e) { setMsg('❌ ' + e.message); }
    finally { setBusy(false); }
  }

  async function delMonth(id, label) {
    setPendingDelete({ id, label });
  }

  async function doDeleteMonth() {
    if (!pendingDelete) return;
    const { id } = pendingDelete;
    setPendingDelete(null);
    await fetch(`/api/months/${id}`, { method: 'DELETE' });
    onChange();
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <h3 className="font-semibold text-brand-700 mb-3">Quản lý tháng</h3>

      <div className="grid grid-cols-2 gap-2 mb-3">
        <label className="text-sm">
          <span className="block text-xs text-slate-500 mb-1">Tháng</span>
          <select value={month} onChange={e => setMonth(e.target.value)} className="w-full border rounded-md px-2 py-1.5">
            {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-xs text-slate-500 mb-1">Năm</span>
          <input type="number" value={year} onChange={e => setYear(e.target.value)} className="w-full border rounded-md px-2 py-1.5" />
        </label>
      </div>
      <label className="text-sm block mb-3">
        <span className="block text-xs text-slate-500 mb-1">Kết chuyển tồn kho từ tháng (tuỳ chọn)</span>
        <select value={carryFromId} onChange={e => setCarryFromId(e.target.value)} className="w-full border rounded-md px-2 py-1.5">
          <option value="">— Không kết chuyển (tháng trống) —</option>
          {months.map(m => <option key={m._id} value={m._id}>{m.label}</option>)}
        </select>
      </label>

      <button className="btn w-full justify-center" onClick={createMonth} disabled={busy}>
        {busy ? 'Đang tạo…' : 'Tạo tháng'}
      </button>
      {msg && <div className="mt-2 text-sm text-slate-600">{msg}</div>}

      <div className="mt-4 pt-4 border-t border-slate-100">
        <div className="text-xs text-slate-500 mb-2">Các tháng hiện có:</div>
        <ul className="space-y-1 max-h-64 overflow-auto">
          {months.map(m => (
            <li key={m._id} className={`flex items-center justify-between px-2 py-1.5 rounded-md ${m._id === activeId ? 'bg-brand-50' : ''}`}>
              <button className={`text-sm text-left flex-1 ${m._id === activeId ? 'font-semibold text-brand-700' : ''}`} onClick={() => onSelect(m._id)}>
                {m.label}
              </button>
              <button
                type="button"
                className="icon-btn-danger"
                onClick={() => delMonth(m._id, m.label)}
                aria-label={`Xoá tháng ${m.label}`}
                title="Xoá tháng"
              >
                ✕
              </button>
            </li>
          ))}
          {!months.length && <li className="text-sm text-slate-500 italic px-2">Chưa có tháng nào</li>}
        </ul>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Xoá tháng"
        message={pendingDelete ? `Xoá ${pendingDelete.label}? Toàn bộ sản phẩm và nợ của tháng này sẽ bị xoá vĩnh viễn.` : ''}
        confirmLabel="Xoá"
        danger
        onConfirm={doDeleteMonth}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

function ImportPanel({ months, activeId, onImported }) {
  const [tab, setTab] = useState('file');
  const [targetMonthId, setTargetMonthId] = useState('');
  const [replace, setReplace] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [newYear, setNewYear] = useState(new Date().getFullYear());
  const [newMonth, setNewMonth] = useState(new Date().getMonth() + 1);
  const [createNew, setCreateNew] = useState(false);
  const [file, setFile] = useState(null);
  const [gUrl, setGUrl] = useState('');

  useEffect(() => { if (activeId) setTargetMonthId(activeId); }, [activeId]);

  async function doImport() {
    setBusy(true); setMsg('');
    try {
      if (tab === 'file') {
        if (!file) throw new Error('Chọn file .xlsx trước đã');
        const fd = new FormData();
        fd.append('file', file);
        if (createNew) { fd.append('year', newYear); fd.append('month', newMonth); }
        else { if (!targetMonthId) throw new Error('Chọn tháng đích'); fd.append('monthId', targetMonthId); }
        const res = await fetch(`/api/import/file?replace=${replace ? 1 : 0}`, { method: 'POST', body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Lỗi khi nhập');
        setMsg(`✓ Đã nhập ${data.imported.products} sản phẩm, ${data.imported.debts} khoản nợ`);
      } else {
        if (!gUrl.trim()) throw new Error('Dán link Google Sheet vào');
        const body = { url: gUrl, replace };
        if (createNew) { body.year = Number(newYear); body.month = Number(newMonth); }
        else { if (!targetMonthId) throw new Error('Chọn tháng đích'); body.monthId = targetMonthId; }
        const res = await fetch('/api/import/gdrive', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Lỗi khi nhập');
        setMsg(`✓ Đã nhập ${data.imported.products} sản phẩm, ${data.imported.debts} khoản nợ`);
      }
      onImported();
    } catch (e) { setMsg('❌ ' + e.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <h3 className="font-semibold text-brand-700 mb-3">Nhập dữ liệu</h3>

      <div className="flex gap-1 mb-3">
        <button className={`flex-1 py-1.5 rounded-md text-sm font-medium ${tab === 'file' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`} onClick={() => setTab('file')}>Từ máy tính</button>
        <button className={`flex-1 py-1.5 rounded-md text-sm font-medium ${tab === 'gdrive' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`} onClick={() => setTab('gdrive')}>Google Sheet</button>
      </div>

      {tab === 'file' ? (
        <label className="block mb-3">
          <span className="block text-xs text-slate-500 mb-1">Chọn file .xlsx</span>
          <input type="file" accept=".xlsx,.xls" onChange={e => setFile(e.target.files?.[0] || null)}
            className="block w-full text-sm file:mr-3 file:px-3 file:py-1.5 file:rounded-md file:border-0 file:bg-brand-600 file:text-white file:cursor-pointer" />
        </label>
      ) : (
        <label className="block mb-3">
          <span className="block text-xs text-slate-500 mb-1">Link Google Sheet (đã bật "Bất kỳ ai có link đều xem được")</span>
          <input value={gUrl} onChange={e => setGUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/..."
            className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm" />
        </label>
      )}

      <div className="mb-3 p-3 bg-slate-50 rounded-md border border-slate-100 space-y-2">
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={!createNew} onChange={() => setCreateNew(false)} />
          <span>Nhập vào tháng đang chọn:</span>
          <select value={targetMonthId} onChange={e => setTargetMonthId(e.target.value)}
            className="text-sm border rounded-md px-2 py-1 flex-1" disabled={createNew}>
            <option value="">— Chọn —</option>
            {months.map(m => <option key={m._id} value={m._id}>{m.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="radio" checked={createNew} onChange={() => setCreateNew(true)} />
          <span>Tạo tháng mới:</span>
          <select value={newMonth} onChange={e => setNewMonth(e.target.value)}
            className="text-sm border rounded-md px-1 py-1" disabled={!createNew}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>T{m}</option>)}
          </select>
          <input type="number" value={newYear} onChange={e => setNewYear(e.target.value)} disabled={!createNew}
            className="text-sm border rounded-md px-2 py-1 w-24" />
        </label>
      </div>

      <label className="flex items-center gap-2 text-sm mb-3">
        <input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)} />
        Xoá dữ liệu cũ của tháng đó rồi ghi đè
      </label>

      <button className="btn w-full justify-center" onClick={doImport} disabled={busy}>
        {busy ? 'Đang nhập dữ liệu…' : 'Bắt đầu nhập'}
      </button>
      {msg && <div className="mt-2 text-sm">{msg}</div>}
    </div>
  );
}

function ExportPanel({ months, activeId }) {
  const [id, setId] = useState('');
  useEffect(() => { if (activeId) setId(activeId); }, [activeId]);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <h3 className="font-semibold text-brand-700 mb-3">Xuất Excel</h3>
      <label className="block mb-3">
        <span className="block text-xs text-slate-500 mb-1">Tháng cần xuất</span>
        <select value={id} onChange={e => setId(e.target.value)} className="w-full border border-slate-300 rounded-md px-2 py-1.5 text-sm">
          <option value="">— Chọn —</option>
          {months.map(m => <option key={m._id} value={m._id}>{m.label}</option>)}
        </select>
      </label>
      <a href={id ? `/api/export/${id}` : '#'} onClick={e => { if (!id) e.preventDefault(); }}
        className={`btn w-full justify-center ${!id ? 'opacity-50 pointer-events-none' : ''}`}>
        ⬇ Tải file .xlsx
      </a>
      <p className="text-xs text-slate-500 mt-2">
        File xuất có đầy đủ các sheet: mỗi danh mục + sheet Nợ + sheet Tổng hợp — giống file gốc.
      </p>
    </div>
  );
}

function ShippingFeePanel({ months, activeId, onChange }) {
  const [fees, setFees] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const [newName, setNewName] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [pendingRemoveIdx, setPendingRemoveIdx] = useState(null);

  useEffect(() => {
    const m = months.find(x => x._id === activeId);
    if (m) {
      if (m.shippingFees && m.shippingFees.length > 0) {
        setFees(m.shippingFees);
      } else if (m.shippingFee) { // fallback cho dữ liệu cũ (chỉ có 1 số tổng)
        setFees([{ name: 'Cước vận chuyển chung', date: '', amount: m.shippingFee }]);
      } else {
        setFees([]);
      }
    }
    setMsg('');
  }, [months, activeId]);

  async function saveFees(newFees) {
    if (!activeId) return;
    setBusy(true); setMsg('');
    try {
      const res = await fetch(`/api/months/${activeId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ shippingFees: newFees, shippingFee: 0 })
      });
      if (!res.ok) throw new Error('Lỗi');
      setFees(newFees);
      setMsg('✓ Đã lưu thay đổi');
      onChange();
    } catch(e) {
      setMsg('❌ Lỗi lưu dữ liệu');
    } finally {
      setBusy(false);
    }
  }

  function handleAdd(e) {
    e.preventDefault();
    if (!newName.trim() || !newAmount) return;
    const item = {
      name: newName.trim(),
      date: newDate.trim(),
      amount: Number(newAmount) || 0
    };
    const updated = [...fees, item];
    setNewName(''); setNewDate(''); setNewAmount('');
    saveFees(updated);
  }

  function handleRemove(idx) {
    setPendingRemoveIdx(idx);
  }

  function doRemove() {
    if (pendingRemoveIdx === null) return;
    const updated = fees.filter((_, i) => i !== pendingRemoveIdx);
    setPendingRemoveIdx(null);
    saveFees(updated);
  }

  const fmt = n => (n || n === 0) ? Number(n).toLocaleString('vi-VN') : '';
  const fmtMoney = n => (n || n === 0) ? (Number(n) * 1000).toLocaleString('vi-VN') + ' ₫' : '';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
      <ConfirmDialog
        open={pendingRemoveIdx !== null}
        title="Xoá khoản cước"
        message="Xoá khoản cước này?"
        confirmLabel="Xoá"
        danger
        busy={busy}
        onConfirm={doRemove}
        onCancel={() => { if (!busy) setPendingRemoveIdx(null); }}
      />
      <h3 className="font-semibold text-brand-700 mb-3 text-sm flex items-center gap-1.5">
        <span>🚚</span> Danh sách cước vận chuyển đơn hàng (Tháng này)
      </h3>
      
      {fees.length > 0 && (
        <div className="mb-4 bg-slate-50 border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th className="p-2 w-1/3">Tên / Đơn hàng</th>
                <th className="p-2 w-1/4">Ngày</th>
                <th className="p-2 text-right w-1/4">Số tiền</th>
                <th className="p-2 w-12 text-center">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fees.map((f, idx) => (
                <tr key={idx} className="hover:bg-white transition-colors">
                  <td className="p-2 font-medium text-slate-700">{f.name}</td>
                  <td className="p-2 text-slate-500">{f.date || '-'}</td>
                  <td className="p-2 text-right font-semibold text-rose-600">{fmtMoney(f.amount)}</td>
                  <td className="p-2 text-center">
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      disabled={busy}
                      className="icon-btn-danger"
                      aria-label="Xoá đợt nhập"
                      title="Xoá đợt nhập"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form onSubmit={handleAdd} className="flex gap-2 flex-col sm:flex-row">
        <input type="text" value={newName} onChange={e => setNewName(e.target.value)} 
          placeholder="Tên đơn hàng..." required disabled={busy || !activeId}
          className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm outline-none focus:border-brand-500" />
        <div className="flex gap-2 w-full sm:w-auto">
          <input type="text" value={newDate} onChange={e => setNewDate(e.target.value)} 
            placeholder="Ngày (Tùy chọn)" disabled={busy || !activeId}
            className="w-1/3 sm:w-24 border border-slate-300 rounded-md px-3 py-1.5 text-sm outline-none focus:border-brand-500" />
          <input type="number" value={newAmount} onChange={e => setNewAmount(e.target.value)} 
            placeholder="Số tiền..." required disabled={busy || !activeId}
            className="w-2/3 sm:w-32 border border-slate-300 rounded-md px-3 py-1.5 text-sm outline-none focus:border-brand-500" />
        </div>
        <button type="submit" disabled={busy || !activeId} className="btn shrink-0 text-sm py-1.5">
          {busy ? 'Đang thêm...' : 'Thêm'}
        </button>
      </form>

      {msg && <p className={`text-xs mt-2 font-medium ${msg.includes('❌') ? 'text-rose-600' : 'text-emerald-600'}`}>{msg}</p>}
      <p className="text-xs text-slate-500 mt-2 leading-relaxed">
        * Tổng số tiền này sẽ tự động được cộng dồn và trừ đi vào <b>Tổng lãi</b> trên trang Tổng hợp.
      </p>
    </div>
  );
}

function CarryDebtPanel({ months, activeId, onImported }) {
  const [sourceId, setSourceId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (activeId) setTargetId(activeId);
  }, [activeId]);

  async function handleCarryDebt() {
    if (!sourceId || !targetId) {
      setMsg('Vui lòng chọn đủ tháng nguồn và đích');
      return;
    }
    if (sourceId === targetId) {
      setMsg('Tháng nguồn và đích phải khác nhau');
      return;
    }
    setBusy(true); setMsg('');
    try {
      const res = await fetch('/api/debts/carry-over', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceId, targetId })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi kết chuyển');
      setMsg(`✓ Đã kết chuyển ${data.count} khoản nợ`);
      if (onImported) onImported();
    } catch(e) {
      setMsg('❌ ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <h3 className="font-semibold text-brand-700 mb-2">Kết chuyển Nợ</h3>
      <p className="text-xs text-slate-500 mb-3">Chép nợ (chưa trả hết) từ tháng cũ sang.</p>
      
      <div className="flex gap-2 mb-3">
        <label className="flex-1">
          <span className="block text-xs text-slate-500 mb-1">Từ tháng:</span>
          <select value={sourceId} onChange={e => setSourceId(e.target.value)} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm">
            <option value="">— Chọn —</option>
            {months.map(m => <option key={m._id} value={m._id}>{m.label}</option>)}
          </select>
        </label>
        <label className="flex-1">
          <span className="block text-xs text-slate-500 mb-1">Sang tháng:</span>
          <select value={targetId} onChange={e => setTargetId(e.target.value)} className="w-full border border-slate-300 rounded px-2 py-1.5 text-sm">
            <option value="">— Chọn —</option>
            {months.map(m => <option key={m._id} value={m._id}>{m.label}</option>)}
          </select>
        </label>
      </div>

      <button className="btn w-full justify-center" onClick={handleCarryDebt} disabled={busy}>
        {busy ? 'Đang chuyển...' : 'Bắt đầu chuyển'}
      </button>
      {msg && <div className="mt-2 text-sm font-medium">{msg}</div>}
    </div>
  );
}
