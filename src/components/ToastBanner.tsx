import { X } from 'lucide-react';
import type { ToastNotice } from '../types';

interface ToastBannerProps {
  notice: ToastNotice | null;
  onDismiss: () => void;
}

export function ToastBanner({ notice, onDismiss }: ToastBannerProps) {
  if (!notice) return null;

  const dotColor =
    notice.tone === 'teal'
      ? 'bg-teal'
      : notice.tone === 'terracotta'
        ? 'bg-terracotta'
        : notice.tone === 'amber'
          ? 'bg-amber-tone'
          : 'bg-muted';

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-toast-enter inline-flex items-center gap-2.5 pl-3.5 pr-2 py-2 rounded-full bg-card-glass backdrop-blur-xl border border-hairline text-ink max-w-full"
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} aria-hidden="true" />
      <span className="text-[13px] font-medium tracking-[-0.01em] truncate tabular-nums">
        {notice.message}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="w-6 h-6 rounded-full text-tertiary hover:text-ink inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
