import type { HTMLAttributes } from 'react';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warn' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  mono?: boolean;
}

const BASE_CLASSES =
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'border-slate-300 bg-slate-100 text-slate-900',
  info: 'border-blue-300 bg-blue-50 text-blue-800',
  success: 'border-green-300 bg-green-50 text-green-800',
  warn: 'border-amber-300 bg-amber-50 text-amber-900',
  danger: 'border-red-300 bg-red-50 text-red-700',
};

export function Badge({
  tone = 'neutral',
  mono = false,
  className = '',
  ...props
}: BadgeProps) {
  const classes = [
    BASE_CLASSES,
    TONE_CLASSES[tone],
    mono ? 'font-mono' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return <span className={classes} {...props} />;
}