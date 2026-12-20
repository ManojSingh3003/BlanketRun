import { useId, type HTMLAttributes, type ReactNode } from 'react';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: string;
  subtitle?: string;
  headerAction?: ReactNode;
  children: ReactNode;
}

export function Card({
  title,
  subtitle,
  headerAction,
  children,
  className = '',
  ...props
}: CardProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={[
        'rounded-xl border border-sky-200/90 bg-white p-4 shadow-sm shadow-sky-950/5 transition-shadow hover:shadow-md hover:shadow-sky-950/10',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {(title || subtitle || headerAction) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            {title && (
              <h2 id={headingId} className="text-base font-bold text-slate-900">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-600">{subtitle}</p>
            )}
          </div>
          {headerAction && (
            <div className="flex shrink-0 items-center gap-2">{headerAction}</div>
          )}
        </div>
      )}
      {children}
    </section>
  );
}