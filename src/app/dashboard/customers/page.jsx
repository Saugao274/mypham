'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

import { useCurrentMonth } from '@/lib/useCurrentMonth';
import { useToast } from '@/components/ui/ToastProvider';
import ConfirmDialog from '@/components/ui/ConfirmDialog';

const fmt = n => (n || n === 0) ? Number(n).toLocaleString('vi-VN') : '';
const fmtMoney = n => (n || n === 0) ? (Number(n) * 1000).toLocaleString('vi-VN') : '';

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [filterMonth, setFilterMonth] = useState('all');
  const [hideDiscount, setHideDiscount] = useState(false);
  const [isTransferring, setIsTransferring] = useState(false);
  const [transferConfirm, setTransferConfirm] = useState(null);
  const [internal, setInternal] = useState(null);
  const [legacy, setLegacy] = useState(false);
  const toast = useToast();
  
  const { monthId: globalMonthId, months, reload: reloadMonths } = useCurrentMonth();

  const handleTransferToDebt = async () => {
    if (!selectedCustomer) return;
    const targetMonth = filterMonth !== 'all' ? filterMonth : globalMonthId;
    if (!targetMonth) {
      toast.error('Vui lòng chọn hoặc tạo một tháng trước khi ghi nợ.');
      return;
    }

    let message = `Chuyển khách "${selectedCustomer.name}" với số nợ ${fmtMoney(selectedCustomer.totalSpent)} ₫ vào sổ nợ?`;

    try {
      const checkRes = await fetch(`/api/debts?monthId=${targetMonth}`);
      if (checkRes.ok) {
        const debts = await checkRes.json();
        const existing = debts.find(d => (d.khach || '').toLowerCase() === selectedCustomer.name.toLowerCase());
        if (existing) {
          message = `Khách "${selectedCustomer.name}" ĐÃ CÓ trong sổ nợ tháng này (${fmtMoney(existing.soTien)} ₫).\nVẫn tạo thêm một khoản nợ nữa?`;
        }
      }
    } catch {
      // Không chặn luồng chuyển nợ chỉ vì bước kiểm tra trùng lỗi mạng.
    }

    setTransferConfirm({ message, targetMonth });
  };

  const doTransferToDebt = async () => {
    if (!transferConfirm || !selectedCustomer) return;
    const { targetMonth } = transferConfirm;

    setIsTransferring(true);
    try {
      const targetMonthDoc = months.find(m => m._id === targetMonth);
      const noTuLabel = targetMonthDoc ? targetMonthDoc.label : '';

      const res = await fetch('/api/debts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthId: targetMonth,
          khach: selectedCustomer.name,
          soTien: selectedCustomer.totalSpent,
          daThanhToan: 0,
          noTu: noTuLabel,
          dienGiai: 'Chuyển từ Thống kê khách hàng',
        }),
      });
      if (res.ok) {
        toast.success('Đã chuyển vào Sổ Nợ.');
      } else {
        const data = await res.json();
        toast.error(data.error || 'Không thể chuyển vào sổ nợ.');
      }
    } catch {
      toast.error('Lỗi mạng, vui lòng thử lại.');
    } finally {
      setIsTransferring(false);
      setTransferConfirm(null);
    }
  };

  useEffect(() => {
    reloadMonths();
    setLoading(true);
    fetch(`/api/customers?t=${Date.now()}&monthId=${filterMonth}`)
      .then(r => r.json())
      .then(data => {
        // Shape mới: { customers, internal, legacy }
        const list = Array.isArray(data) ? data : (data?.customers || []);
        setCustomers(list);
        setInternal(Array.isArray(data) ? null : (data?.internal || null));
        setLegacy(Boolean(data?.legacy));
        setLoading(false);
        if (selectedCustomer) {
          const updated = list.find(c => c._id === selectedCustomer._id || c.name === selectedCustomer.name);
          setSelectedCustomer(updated || null);
        }
      })
      .catch(e => {
        console.error(e);
        setLoading(false);
      });
  }, [filterMonth]);

  const filtered = customers.filter(c => 
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row flex-wrap justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <span>👥</span> Thống kê Khách hàng
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Từ tên khách ghi trong bảng sản phẩm. Chỉ <b>Bán</b> mới tính vào chi tiêu của khách — Tặng và Chi nội bộ không tính.
          </p>
          <a href="/dashboard/customers/merge" className="inline-block mt-2 text-sm font-semibold text-brand-700 underline">
            Gộp / tách tên khách →
          </a>
        </div>

        {legacy && (
          <div className="mt-3 w-full text-sm bg-amber-50 border border-amber-300 text-amber-900 rounded-lg px-3 py-2">
            Tháng này còn dữ liệu <b>chưa chuyển đổi</b> (đọc từ cột Diễn giải) — tên khách có thể chưa gộp đúng. Vào{' '}
            <a href="/dashboard/customers/migrate" className="underline font-semibold">chuyển đổi dữ liệu cũ</a> để duyệt.
          </div>
        )}

        {internal && internal.totalQty > 0 && (
          <div className="mt-3 w-full text-sm bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-700">
            <b>Chi nội bộ:</b> {internal.totalQty} sản phẩm · giá vốn {fmtMoney(internal.totalCost)} ₫
            <span className="text-slate-500"> — tính vào thống kê của shop, không tính cho khách.</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setHideDiscount(!hideDiscount)}
            className={`border rounded-md px-3 py-1.5 text-sm font-medium transition-colors hidden sm:block ${hideDiscount ? 'bg-brand-100 text-brand-700 border-brand-300' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}`}
            title="Ẩn giá trị Giảm/Tặng và Đơn giá để chụp màn hình gửi khách"
          >
            {hideDiscount ? '📸 Đang bật Chế độ chụp ảnh' : '📸 Chế độ chụp ảnh'}
          </button>
          <span className="text-sm font-medium text-slate-600 ml-2">Lọc theo:</span>
          <select 
            value={filterMonth}
            onChange={e => setFilterMonth(e.target.value)}
            className="border border-slate-300 rounded-md px-3 py-1.5 text-sm font-semibold text-brand-700 outline-none focus:ring-2 focus:ring-brand-500 bg-white"
          >
            <option value="all">Tất cả các tháng</option>
            {months.map(m => (
              <option key={m._id} value={m._id}>{m.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-6">
        {/* Left Sidebar: List of customers */}
        <div className="w-full md:w-1/3 flex flex-col gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col h-[600px]">
            <input 
              type="text" 
              placeholder="Tìm khách hàng..." 
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 mb-4"
            />
            
            {loading ? (
              <div className="text-center text-sm text-slate-500 py-10">Đang tải dữ liệu...</div>
            ) : filtered.length === 0 ? (
              <div className="text-center text-sm text-slate-500 py-10">Không tìm thấy khách hàng nào.</div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-1 pr-2 custom-scrollbar">
                {filtered.map((c, idx) => {
                  const isSelected = selectedCustomer?.name === c.name;
                  return (
                    <button
                      key={idx}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedCustomer(c)}
                      className={`w-full text-left p-3 rounded-lg cursor-pointer transition-colors flex justify-between items-center ${
                        isSelected ? 'bg-brand-50 border border-brand-200' : 'hover:bg-slate-50 border border-transparent'
                      }`}
                    >
                      <span className={`font-medium ${isSelected ? 'text-brand-800' : 'text-slate-700'}`}>
                        {c.name}
                      </span>
                      <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-1 rounded-full">
                        {fmtMoney(c.totalSpent)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Content: Customer Details */}
        <div className="w-full md:w-2/3">
          {selectedCustomer ? (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden flex flex-col h-full min-h-[600px]">
              <div className="p-6 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-800">Khách hàng: <span className="text-brand-600">{selectedCustomer.name}</span></h2>
                  <p className="text-sm text-slate-500 mt-1">Đã mua tổng cộng {selectedCustomer.purchases.length} mã sản phẩm.</p>
                </div>
                <div className="text-right flex flex-col items-end">
                  <div className="text-xs text-slate-500 font-medium uppercase tracking-wider mb-1">Tổng chi tiêu</div>
                  <div className="text-2xl font-bold text-emerald-600 mb-2">{fmtMoney(selectedCustomer.totalSpent)} ₫</div>
                  {!hideDiscount && (
                    <button
                      onClick={handleTransferToDebt}
                      disabled={isTransferring || selectedCustomer.totalSpent === 0}
                      className="text-xs px-3 py-1.5 bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 rounded-md font-semibold transition-colors disabled:opacity-50"
                    >
                      {isTransferring ? 'Đang kiểm tra...' : 'Ghi vào Sổ Nợ 💸'}
                    </button>
                  )}
                </div>
              </div>
              
              <div className="flex-1 overflow-y-auto custom-scrollbar">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-100 sticky top-0 shadow-sm">
                    <tr className="text-slate-600">
                      <th className="p-4 font-semibold w-1/4">Tên sản phẩm</th>
                      <th className="p-4 font-semibold w-1/6">Tháng</th>
                      <th className="p-4 font-semibold text-right w-1/12">SL</th>
                      <th className="p-4 font-semibold text-right w-1/6">Đơn giá</th>
                      <th className="p-4 font-semibold text-right w-1/6">Giảm/Tặng</th>
                      <th className="p-4 font-semibold text-right w-1/6">Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedCustomer.purchases.map((p, i) => {
                      const isGift = p.isGift ?? (p.total === 0);
                      const hideGiftValue = hideDiscount && isGift;
                      return (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="p-4 font-medium text-slate-800">
                            <Link 
                              href={`/dashboard/products?monthId=${p.monthId || ''}&cat=${p.categoryKey || ''}&search=${encodeURIComponent(p.productName)}`}
                              className="hover:text-brand-600 hover:underline transition-colors block"
                              title="Bấm để xem sản phẩm này"
                            >
                              {p.productName}
                            </Link>
                          </td>
                          <td className="p-4 text-slate-500">
                            {p.monthLabel}
                            {p.date && <div className="text-xs text-slate-500">Ngày: {p.date}</div>}
                          </td>
                          <td className="p-4 text-right font-medium text-slate-700">{fmt(p.qty)}</td>
                          <td className="p-4 text-right text-slate-600">
                            {hideGiftValue ? '' : fmtMoney(p.price)}
                          </td>
                          <td className="p-4 text-right text-rose-500 text-xs">
                            {hideGiftValue ? '' : (p.discount > 0 ? `-${fmtMoney(p.discount)}` : '')}
                          </td>
                          <td className="p-4 text-right font-semibold text-emerald-600">
                            {hideGiftValue ? (
                              <span className="text-brand-600 italic">🎁 Tặng</span>
                            ) : (
                              fmtMoney(p.total)
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm h-full min-h-[600px] flex flex-col items-center justify-center text-slate-500">
              <span className="text-5xl mb-4">👈</span>
              <p>Chọn một khách hàng ở danh sách bên trái để xem chi tiết.</p>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(transferConfirm)}
        title="Ghi vào Sổ Nợ"
        message={transferConfirm?.message || ''}
        confirmLabel="Chuyển"
        busy={isTransferring}
        onConfirm={doTransferToDebt}
        onCancel={() => { if (!isTransferring) setTransferConfirm(null); }}
      />
    </div>
  );
}
