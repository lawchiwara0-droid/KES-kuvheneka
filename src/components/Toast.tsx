import { CheckCircle2, Info } from 'lucide-react';

interface ToastProps {
  message: string | null;
  variant?: 'success' | 'info';
}

export function Toast({ message, variant = 'success' }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-lg border border-[#2A3D5A] bg-[#142238] px-4 py-3 text-sm font-medium text-[#F4F1EA] shadow-xl shadow-black/40"
    >
      {variant === 'success' ? (
        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
      ) : (
        <Info className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
      )}
      <span>{message}</span>
    </div>
  );
}
