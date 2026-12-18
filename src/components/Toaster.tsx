import { X } from 'lucide-react';
import { useToasts } from '@/store/toast';
import { cn } from '@/lib/cn';

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  const dismiss = useToasts((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-32 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'animate-in pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl px-4 py-3 text-sm shadow-xl ring-1',
            t.tone === 'error' ? 'bg-[#2a1712] text-[#f5c9b8] ring-[#e0866a]/30' : 'bg-[#1d1b18] text-[#efe6d2] ring-white/10',
          )}
        >
          <span className="flex-1">{t.text}</span>
          {t.action && (
            <button type="button" className="font-medium text-[#d6a256]" onClick={() => { t.action!.run(); dismiss(t.id); }}>
              {t.action.label}
            </button>
          )}
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="opacity-60 hover:opacity-100">
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
