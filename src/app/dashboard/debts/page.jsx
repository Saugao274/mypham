'use client';
import { useEffect, useState } from 'react';
import { useCurrentMonth } from '@/lib/useCurrentMonth';
import DebtTable from '@/components/DebtTable';
import EmptyState from '@/components/ui/EmptyState';

export default function DebtsPage() {
  const { monthId, months, reload } = useCurrentMonth();
  const [debts, setDebts] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { reload(); }, []);

  async function loadDebts() {
    if (!monthId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/debts?monthId=${monthId}`);
      const data = await res.json();
      setDebts(Array.isArray(data) ? data : []);
    } finally { setLoading(false); }
  }
  useEffect(() => { loadDebts(); }, [monthId]);

  if (!months.length) {
    return (
      <EmptyState
        icon="📭"
        title="Chưa có tháng nào"
        description={
          <>
            Tạo tháng ở mục{' '}
            <a href="/dashboard/manage" className="text-brand-700 font-medium hover:underline">
              Tháng &amp; dữ liệu
            </a>
            .
          </>
        }
      />
    );
  }
  return <DebtTable monthId={monthId} debts={debts} loading={loading} onChanged={loadDebts} />;
}
