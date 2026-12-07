/** Potted's mark: a sprout in a wooden pot. Decorative beside the wordmark. */
export function PotMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 13V6.5" stroke="#8fc488" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M12 9.6C9.3 9.8 7.5 8.6 6.9 6.1c2.7-.3 4.5.9 5.1 3.5Z" fill="#8fc488" />
      <path d="M12 7.8c.4-2.6 2.4-4 5-3.9-.4 2.6-2.4 4-5 3.9Z" fill="#8fc488" />
      <rect x="4.5" y="12.4" width="15" height="2.6" rx="0.6" fill="#dcb994" />
      <path d="M6 15h12l-1.5 6.2a1 1 0 0 1-1 .8H8.5a1 1 0 0 1-1-.8L6 15Z" fill="#c39466" />
    </svg>
  );
}
