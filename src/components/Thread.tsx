import { when } from '@/lib/names';
import { RichText } from '@/components/Markdown';

export type ThreadMsg = { id: string; who: string; body: string; at: string };

// A simple conversation: the first message plus replies, oldest first.
export default function Thread({ items }: { items: ThreadMsg[] }) {
  return (
    <div style={{ display: 'grid', gap: 12, margin: '20px 0', maxWidth: 720 }}>
      {items.map((m) => (
        <div key={m.id} className="card" style={{ padding: 16, borderRadius: 12 }}>
          <div style={{ fontSize: 13 }}><b style={{ fontWeight: 500 }}>{m.who}</b> <span className="mut">· {when(m.at)}</span></div>
          <div style={{ marginTop: 6 }}><RichText text={m.body} /></div>
        </div>))}
    </div>
  );
}
