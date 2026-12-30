import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { toast as sonnerToast } from 'sonner';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error';
  text: string;
}

/**
 * Triggers shadcn/ui Sonner toast notifications cleanly.
 * Also supports legacy <Toast toast={...} onDismiss={...} /> usage.
 */
export function Toast({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!toast) return;
    if (toast.type === 'success') {
      sonnerToast.success(toast.text, { id: toast.id });
    } else {
      sonnerToast.error(toast.text, { id: toast.id });
    }
    const timer = window.setTimeout(onDismiss, 4000);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] glass-enter sr-only">
      <div className="flex items-start gap-3 px-4 py-3 bg-card text-foreground border border-border rounded-lg shadow-md">
        {toast.type === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        ) : (
          <AlertCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
        )}
        <p className="text-sm leading-snug flex-1">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="text-muted-foreground hover:text-foreground shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
