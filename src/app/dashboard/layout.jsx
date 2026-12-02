'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import MonthSelector from '@/components/MonthSelector';

const NAV = [
  {
    group: 'Bán hàng',
    items: [
      { href: '/dashboard', label: 'Tổng hợp', icon: '📊' },
      { href: '/dashboard/products', label: 'Sản phẩm', icon: '📦' },
      { href: '/dashboard/customers', label: 'Khách hàng', icon: '👥' },
      { href: '/dashboard/debts', label: 'Sổ nợ', icon: '💳' },
    ],
  },
  {
    group: 'Nội dung',
    items: [
      { href: '/dashboard/content', label: 'Viết bài AI', icon: '✍️' },
    ],
  },
  {
    group: 'Sổ sách',
    items: [
      { href: '/dashboard/yearly', label: 'Báo cáo năm', icon: '📅' },
      { href: '/dashboard/history', label: 'Lịch sử', icon: '🕒' },
      { href: '/dashboard/manage', label: 'Tháng & dữ liệu', icon: '⚙️' },
    ],
  },
];

export default function DashboardLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => { setOpen(false); }, [pathname]);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  function isActive(href) {
    return pathname === href;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="w-full mx-auto px-3 py-2.5 flex items-center gap-3">
          <button
            type="button"
            className="md:hidden btn-ghost !p-2"
            onClick={() => setOpen(v => !v)}
            aria-label={open ? 'Đóng menu' : 'Mở menu'}
            aria-expanded={open}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 6h18M3 12h18M3 18h18" />
            </svg>
          </button>

          <Link href="/dashboard" className="font-bold text-brand-700 text-lg shrink-0">
            <span aria-hidden="true">💄</span> Mỹ phẩm
          </Link>

          <nav className="hidden md:flex items-center gap-1 ml-2" aria-label="Điều hướng chính">
            {NAV.map((section, si) => (
              <div key={section.group} className="flex items-center gap-1">
                {si > 0 && <span aria-hidden="true" className="mx-1 h-5 w-px bg-slate-200" />}
                {section.items.map(l => {
                  const active = isActive(l.href);
                  return (
                    <Link
                      key={l.href}
                      href={l.href}
                      aria-current={active ? 'page' : undefined}
                      className={`px-2.5 py-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-brand-600 text-white'
                          : 'text-slate-700 hover:bg-brand-50 hover:text-brand-800'
                      }`}
                    >
                      <span aria-hidden="true" className="mr-1">{l.icon}</span>
                      {l.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <MonthSelector />
            <button type="button" onClick={logout} className="btn-ghost">Đăng xuất</button>
          </div>
        </div>

        {open && (
          <nav className="md:hidden border-t border-slate-100 bg-white pb-2" aria-label="Điều hướng chính (di động)">
            {NAV.map(section => (
              <div key={section.group} className="pt-2">
                <div className="px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {section.group}
                </div>
                {section.items.map(l => {
                  const active = isActive(l.href);
                  return (
                    <Link
                      key={l.href}
                      href={l.href}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-2 px-4 min-h-[44px] text-sm ${
                        active ? 'bg-brand-50 text-brand-800 font-semibold' : 'text-slate-700'
                      }`}
                    >
                      <span aria-hidden="true">{l.icon}</span>
                      {l.label}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        )}
      </header>

      <main id="main" tabIndex={-1} className="flex-1 w-full mx-auto px-3 md:px-6 py-4 md:py-6 outline-none">
        {children}
      </main>
    </div>
  );
}
