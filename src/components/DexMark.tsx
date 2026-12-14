// Dex by ADITH mark (approved 2026-12-14): white "D" with keyhole on black.
// Black and white only. The ADITH parent logo stays in Logo.tsx.
export default function DexMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Dex by ADITH" style={{ display: 'block', flex: 'none', borderRadius: size * 0.19 }}>
      <rect width="64" height="64" rx="12" fill="#000000" />
      <path fillRule="evenodd" fill="#ffffff" d="M14 10h20a22 22 0 0 1 0 44H14V10zm10 10v24h9a12 12 0 0 0 0-24h-9z" />
      <circle cx="34.5" cy="29" r="3.6" fill="#ffffff" />
      <path fill="#ffffff" d="M32.9 31.4h3.2l1.2 9.6h-5.6l1.2-9.6z" />
    </svg>
  );
}
