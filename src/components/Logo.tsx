export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <path d="M18 52V26a14 14 0 0 1 28 0v26z" fill="#1f2a3a" />
      <path d="M18 40c6-4 10-5 14-3s9 1 14-2v17H18z" fill="#34472e" />
      <circle cx="38" cy="24" r="4" fill="#d6a256" />
      <path d="M18 52V26a14 14 0 0 1 28 0v26" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M32 12v40M18 34h28" stroke="currentColor" strokeWidth="2" opacity=".55" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 text-text">
      <LogoMark />
      <span className="font-display text-[19px] tracking-tight">WindowEscape</span>
    </span>
  );
}
