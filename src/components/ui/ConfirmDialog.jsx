'use client';
import { useEffect, useRef } from 'react';

/**
 * Hộp thoại xác nhận thay cho confirm().
 * - Esc = huỷ
 * - Focus vào nút huỷ khi mở, trả về nơi gọi khi đóng
 */
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Huỷ',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null);
  const returnFocusRef = useRef(null);
  const titleIdRef = useRef(`confirm-${Math.random().toString(36).slice(2)}`);

  useEffect(() => {
    if (!open) return undefined;

    returnFocusRef.current = document.activeElement;
    // Đợi paint xong rồi focus, tránh trường hợp nút chưa mount.
    const id = setTimeout(() => cancelRef.current?.focus(), 0);

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel?.();
      }
    }
    document.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(id);
      document.removeEventListener('keydown', onKeyDown);
      const back = returnFocusRef.current;
      if (back && typeof back.focus === 'function' && document.contains(back)) {
        back.focus();
      }
    };
  }, [open, onCancel]);

  if (!open) return null;

  function handleBackdrop(e) {
    if (e.target === e.currentTarget && !busy) onCancel?.();
  }

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/45 p-4"
      onMouseDown={handleBackdrop}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleIdRef.current}
        className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl"
      >
        <h2 id={titleIdRef.current} className="text-base font-bold text-slate-800">
          {title}
        </h2>
        {message ? (
          <p className="mt-2 text-sm text-slate-600 whitespace-pre-line">{message}</p>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            className="btn-ghost"
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'btn-danger' : 'btn'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Đang xử lý…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
