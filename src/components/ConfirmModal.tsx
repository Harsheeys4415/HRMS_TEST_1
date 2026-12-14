import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0 no-print">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl shadow-lg p-3.5 flex items-start gap-3 transition-all duration-150"
        >
          {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#6B8F3A] mt-0.5 shrink-0" />}
          {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-[#A3251E] mt-0.5 shrink-0" />}
          {toast.type === 'info' && <Info className="w-4 h-4 text-[#9A5B12] mt-0.5 shrink-0" />}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-[#1E241B] dark:text-[#ECEDE4]">{toast.title}</p>
            {toast.message && (
              <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] mt-0.5 leading-relaxed">{toast.message}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="text-[#5B6352] hover:text-[#1E241B] dark:hover:text-[#ECEDE4] p-0.5 rounded"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  loading = false,
  onConfirm,
  onCancel,
  children,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/40 backdrop-blur-[1px] p-4">
      <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl shadow-xl max-w-md w-full p-5">
        <h3 className="font-display text-base font-bold text-[#1E241B] dark:text-[#ECEDE4]">{title}</h3>
        <p className="text-sm text-[#5B6352] dark:text-[#A8B29D] mt-1.5 leading-relaxed">{description}</p>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium text-[#1E241B] dark:text-[#ECEDE4] bg-white dark:bg-[#26301B] border border-[#DCE3D2] dark:border-[#30382B] hover:bg-[#F7F5EC] rounded-lg transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 ${
              tone === 'danger' ? 'bg-[#A3251E] hover:bg-[#8A1E18]' : 'bg-[#6B8F3A] hover:bg-[#5A7B2F]'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
