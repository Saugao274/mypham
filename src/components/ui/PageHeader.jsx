/**
 * Tiêu đề trang dùng chung — để mọi trang có cùng cỡ chữ, cùng khoảng cách.
 */
export default function PageHeader({ icon, title, description, actions }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          {icon ? <span aria-hidden="true">{icon}</span> : null}
          <span className="truncate">{title}</span>
        </h1>
        {description ? (
          <p className="text-sm text-slate-600 mt-1">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-2 flex-wrap">{actions}</div> : null}
    </div>
  );
}
