import type { HTMLAttributes, ReactNode } from 'react';

export type AlertTone = 'info' | 'success' | 'conflict' | 'error';

export interface AlertBannerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'> {
  tone?: AlertTone;
  title?: string;
  action?: ReactNode;
  onDismiss?: () => void;
  children: ReactNode;
}

const TONE_CLASSES: Record<AlertTone, string> = {
  info: 'border-blue-300 bg-blue-50 text-blue-900',
  success: 'border-green-300 bg-green-50 text-green-900',
  conflict: 'border-amber-600 bg-amber-50 text-amber-900',
  error: 'border-red-600 bg-red-50 text-red-900',
};

export function AlertBanner({
  tone = 'info',
  title,
  action,
  onDismiss,
  children,
  className = '',
  ...props
}: AlertBannerProps) {
  const isUrgent = tone === 'error' || tone === 'conflict';

  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      className={[
        'flex flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm',
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        <div className={title ? 'mt-0.5' : ''}>{children}</div>
      </div>

      {(action || onDismiss) && (
        <div className="flex shrink-0 items-center gap-2">
          {action}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-md border border-current/25 text-base font-bold leading-none hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <span aria-hidden="true">&times;</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}