/** Monogram: a basil leaf over a brass baseline. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="8" fill="#2c6a4d" />
      <path d="M8.5 17.5c0-5.2 4-9 10.5-9.5-.4 6.4-4.2 10.3-9.4 10.3" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M9.6 18.3l5.2-5.1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="7" y="21" width="14" height="1.8" rx=".9" fill="#c39a3c" />
    </svg>
  );
}
