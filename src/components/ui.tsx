import { forwardRef, useEffect, useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'ghost' | 'subtle' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-amber text-amber-ink hover:brightness-110',
  ghost: 'border border-line-strong text-text hover:bg-surface',
  subtle: 'bg-surface text-text hover:bg-surface-2',
  danger: 'border border-ember/50 text-ember hover:bg-ember/10',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }>(
  function Button({ variant = 'subtle', size = 'md', className, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-full font-medium transition disabled:cursor-not-allowed disabled:opacity-45',
          size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
          variants[variant],
          className,
        )}
        {...rest}
      />
    );
  },
);

/** Round icon button. `label` is required: it is the accessible name and tooltip. */
export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean; size?: 'sm' | 'md' | 'lg'; tone?: 'stage' | 'plain' }
>(function IconButton({ label, active, size = 'md', tone = 'plain', className, type = 'button', children, ...rest }, ref) {
  const dims = size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-40',
        dims,
        tone === 'stage'
          ? active
            ? 'bg-text text-bg-raise'
            : 'text-text hover:bg-white/10'
          : active
            ? 'bg-text text-bg'
            : 'text-text hover:bg-surface',
        className,
      )}
      style={tone === 'stage' && active ? { color: '#1a1916' } : undefined}
      {...rest}
    >
      {children}
    </button>
  );
});

export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
  disabled,
  format,
  hideLabel,
  className,
  icon,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  format?: (v: number) => string;
  hideLabel?: boolean;
  className?: string;
  icon?: ReactNode;
}) {
  const id = useId();
  const fill = ((value - min) / (max - min)) * 100;
  const text = format ? format(value) : `${Math.round(((value - min) / (max - min)) * 100)}%`;
  return (
    <div className={cn('flex items-center gap-3', className)}>
      {icon}
      {!hideLabel && (
        <label htmlFor={id} className="w-28 shrink-0 text-[13px] text-dim">
          {label}
        </label>
      )}
      <input
        id={id}
        type="range"
        className="we-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={hideLabel ? label : undefined}
        aria-valuetext={text}
        style={{ ['--fill' as string]: `${fill}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="w-10 shrink-0 text-right text-[12px] tabular-nums text-mute">{text}</span>
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm text-text">
          {label}
        </label>
        {hint && <p className="mt-0.5 text-[13px] leading-snug text-mute">{hint}</p>}
      </div>
      <button
        id={id}
        role="switch"
        type="button"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition disabled:opacity-40',
          checked ? 'bg-moss' : 'bg-surface-2 ring-1 ring-line-strong',
        )}
      >
        <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-text shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex flex-wrap gap-1 rounded-full bg-surface p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 rounded-full px-3 text-[13px] transition disabled:opacity-35',
            value === o.value ? 'bg-text text-bg font-medium' : 'text-dim hover:text-text',
          )}
          style={value === o.value ? { color: 'var(--bg-raise)' } : undefined}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4">
      <h2 id={id} className="font-display text-xl text-text md:text-[22px]">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="font-display text-lg text-text">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-sm text-mute">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A destructive button that asks once more before acting. */
export function ConfirmButton({ children, confirmLabel, onConfirm, disabled }: { children: ReactNode; confirmLabel: string; onConfirm: () => Promise<void> | void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(t);
  }, [armed]);
  if (!armed)
    return (
      <Button variant="danger" size="sm" disabled={disabled} onClick={() => setArmed(true)}>
        {children}
      </Button>
    );
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        variant="danger"
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onConfirm();
          } finally {
            setBusy(false);
            setArmed(false);
          }
        }}
      >
        {busy ? 'Working…' : confirmLabel}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setArmed(false)}>
        Cancel
      </Button>
    </span>
  );
}

