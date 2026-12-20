import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

const BASE_CLASSES =
  'inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-lg border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 disabled:cursor-not-allowed disabled:opacity-55';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'border-orange-700 bg-orange-700 text-white shadow-xs hover:bg-orange-800',
  secondary: 'border-slate-400 bg-white text-slate-900 hover:bg-sky-50',
  danger: 'border-red-700 bg-red-50 text-red-700 hover:bg-red-100',
};

export function Button({
  variant = 'secondary',
  type = 'button',
  className = '',
  ...props
}: ButtonProps) {
  const classes = [BASE_CLASSES, VARIANT_CLASSES[variant], className]
    .filter(Boolean)
    .join(' ');

  return <button type={type} className={classes} {...props} />;
}