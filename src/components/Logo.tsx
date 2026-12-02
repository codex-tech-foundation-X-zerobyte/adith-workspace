// The ADITH mark, redrawn as a vector from the supplied logo: an A with an orbit swoosh and a lighter foot.
// The A follows the page's text colour and the swoosh follows the accent colour, so it works in light and dark.
export default function Logo({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size * 1.8} height={size} viewBox="360 110 790 430" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} style={{ display: 'block', flex: 'none' }}>
      <path d="M771 120 L908 313 L835 339 L773 252 L665 401 L533 446 Z" fill="currentColor" />
      <path d="M370 527 C520 465 690 415 830 366 C990 310 1100 270 1128 232 C1148 205 1130 188 1060 187 C1000 186 930 195 884 207 C985 204 1078 206 1076 244 C1060 300 930 360 830 398 C740 432 686 480 633 527 Z" style={{ fill: 'var(--ac)' }} />
      <path d="M962 387 L1065 527 L946 527 L877 421 Z" style={{ fill: 'var(--ac)', opacity: 0.8 }} />
    </svg>
  );
}
