import type { ButtonHTMLAttributes } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
}

const VARIANTS = {
  // Solid chalk: the one action that matters most on a screen.
  primary: 'bg-chalk text-board hover:bg-chalk/90',
  // Chalk outline: everything else.
  secondary: 'border-2 border-chalk/70 text-chalk hover:border-chalk hover:bg-chalk/10',
} as const;

export function Button({ variant = 'primary', className = '', type, ...props }: ButtonProps) {
  return (
    <button
      type={type === 'submit' || type === 'reset' ? type : 'button'}
      className={`inline-flex min-h-12 items-center justify-center rounded-md px-5 text-base font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
