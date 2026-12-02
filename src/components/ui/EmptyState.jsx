/**
 * Trạng thái rỗng dùng chung — thay các khối "Chưa có tháng nào" đang lặp
 * với ba kiểu trình bày khác nhau.
 */
export default function EmptyState({ icon = '📭', title, description, action }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
      {icon ? <div aria-hidden="true" className="text-3xl mb-2">{icon}</div> : null}
      {title ? <div className="text-base font-semibold text-slate-800 mb-1">{title}</div> : null}
      {description ? <p className="text-sm text-slate-600">{description}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}
