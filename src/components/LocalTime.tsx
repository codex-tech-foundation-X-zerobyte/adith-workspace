'use client';
// Shows a stored time in the visitor's own time zone.
export default function LocalTime({ iso }: { iso: string }) {
  const t = new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  return <time dateTime={iso} suppressHydrationWarning>{t}</time>;
}
