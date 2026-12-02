'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useCurrentMonth } from '@/lib/useCurrentMonth';

export default function MonthSelector() {
  const { monthId, setMonthId, months, reload } = useCurrentMonth();
  useEffect(() => { reload(); }, []);

  if (!months.length) {
    return (
      <Link
        href="/dashboard/manage"
        className="text-xs text-brand-700 underline font-medium hidden sm:inline"
      >
        Chưa có tháng nào — tạo ngay
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-1.5">
      <label htmlFor="month-select" className="text-xs font-medium text-slate-600 hidden sm:inline">
        Kỳ:
      </label>
      <select
        id="month-select"
        aria-label="Tháng đang xem"
        value={monthId || ''}
        onChange={e => setMonthId(e.target.value)}
        className="border border-slate-300 rounded-md px-2 py-1.5 text-sm bg-white"
      >
        {months.map(m => (
          <option key={m._id} value={m._id}>{m.label}</option>
        ))}
      </select>
    </div>
  );
}
