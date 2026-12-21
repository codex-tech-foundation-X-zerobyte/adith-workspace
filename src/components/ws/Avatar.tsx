import { initials } from './Bits';

// A person's picture wherever they appear (sidebar, people, chat, meetings,
// presence), with initials when they have not uploaded one. The picture is
// their own upload in the avatars bucket (migration 0056).
export default function Avatar({ name, url, size = 30, fontSize, presence }: {
  name: string; url?: string | null; size?: number; fontSize?: number;
  presence?: 'online' | 'busy' | 'break' | 'offline' | string | null;
}) {
  const dot = presence && presence !== 'offline'
    ? presence === 'online' ? '#22C55E' : presence === 'busy' ? 'var(--no)' : 'var(--warn)'
    : null;
  return (
    <span className="av avwrap" style={{ width: size, height: size, fontSize: fontSize ?? Math.max(10, Math.round(size * 0.36)) }} aria-hidden="true">
      {url
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={url} alt="" loading="lazy" />
        : initials(name)}
      {dot && <i className="avdot" style={{ background: dot }} title={presence ?? undefined} />}
    </span>
  );
}
