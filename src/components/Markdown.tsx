import type { CSSProperties, ReactNode } from 'react';

// A small, safe text renderer for everything people type in the workspace.
// It builds React elements only (never raw HTML), and links must be https, http or mailto.
// Samuel's rule (21 Dec): a list typed one by one must SHOW one by one — never
// collapse into one run-on line. So single line breaks are kept as line breaks,
// and every common list style renders as a real list:
//   - item   * item   + item   • item   – item
//   1. item  1) item  (1) item  a) item
//   - [ ] todo   - [x] done
// Plus ## headings, > quotes, ``` code, --- rules, **bold**, *italic*, `code`,
// [text](url) and bare https:// links.

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s<]+)/g;
const safeHref = (u: string) => (/^(https?:\/\/|mailto:)/i.test(u) ? u : null);

function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, i) => {
    const k = `${key}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={k}>{part.slice(1, -1)}</code>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={k}>{part.slice(1, -1)}</em>;
    const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (m) { const href = safeHref(m[2]); return href ? <a key={k} href={href} rel="noopener noreferrer" style={{ color: 'var(--ac)', overflowWrap: 'anywhere' }}>{m[1]}</a> : <span key={k}>{m[1]}</span>; }
    if (/^https?:\/\//.test(part)) {
      const trail = /[.,;:!?)]+$/.exec(part)?.[0] ?? '';
      const url = trail ? part.slice(0, -trail.length) : part;
      return <span key={k}><a href={url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ac)', overflowWrap: 'anywhere' }}>{url}</a>{trail}</span>;
    }
    return <span key={k}>{part}</span>;
  });
}

export const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

type Item = { text: string; indent: number; checked: boolean | null };
const UL = /^(\s*)[-*+•·–—]\s+(?:\[([ xX])\]\s+)?(.*)$/;
const OL = /^(\s*)(?:\d{1,3}[.)]|\(\d{1,3}\)|[a-zA-Z][)])\s+(?:\[([ xX])\]\s+)?(.*)$/;
const CHECK = /^(\s*)\[([ xX])\]\s+(.*)$/;
const isList = (l: string) => UL.test(l) || OL.test(l) || CHECK.test(l);
const isBlock = (l: string) => /^(#{1,4}\s|```|>|---+$)/.test(l.trim()) || isList(l);

export default function Markdown({ source, compact = false, style }: { source: string; compact?: boolean; style?: CSSProperties }) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0, n = 0;
  const key = () => `b${n++}`;
  const pStyle: CSSProperties = compact ? { margin: '0 0 .5em', lineHeight: 1.6 } : { lineHeight: 1.75 };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.trim().startsWith('```')) {
      const code: string[] = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) code.push(lines[i++]);
      i++;
      out.push(<pre key={key()} style={{ overflowX: 'auto', padding: compact ? 12 : 16, borderRadius: 12, background: 'var(--card, var(--gh))', border: '1px solid var(--bd, var(--gb))', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const h = /^(#{1,4})\s+(.+)$/.exec(line.trim());
    if (h) {
      const level = h[1].length;
      const Tag = (level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4') as 'h2' | 'h3' | 'h4';
      out.push(<Tag key={key()} id={slugify(h[2])} style={compact ? { margin: '.8em 0 .35em', fontSize: level === 1 ? 19 : level === 2 ? 17 : 15 } : { margin: '1.6em 0 .5em' }}>{inline(h[2], `h${n}`)}</Tag>);
      i++; continue;
    }
    if (/^---+$/.test(line.trim())) { out.push(<hr key={key()} style={{ border: 0, borderTop: '1px solid var(--bd, var(--gb))', margin: compact ? '1em 0' : '2em 0' }} />); i++; continue; }
    if (/^>\s?/.test(line.trim())) {
      const q: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) q.push(lines[i++].trim().replace(/^>\s?/, ''));
      out.push(<blockquote key={key()} style={{ margin: compact ? '.5em 0' : '1.2em 0', paddingLeft: 14, borderLeft: '3px solid var(--ac)', lineHeight: 1.65 }} className="mut">
        {q.map((t, j) => <span key={j}>{j > 0 && <br />}{inline(t, `q${n}-${j}`)}</span>)}
      </blockquote>);
      continue;
    }
    if (isList(line)) {
      const ordered = OL.test(line) && !UL.test(line);
      const items: Item[] = [];
      while (i < lines.length) {
        const l = lines[i];
        const m = UL.exec(l) ?? OL.exec(l) ?? CHECK.exec(l);
        if (m && items.length && (OL.test(l) && !UL.test(l)) !== ordered) break;
        if (m) {
          const checked = m[2] === undefined ? null : m[2].toLowerCase() === 'x';
          items.push({ indent: Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), checked, text: m[3] });
          i++; continue;
        }
        // A wrapped/continued line under an item stays with that item.
        if (l.trim() && /^\s{2,}\S/.test(l) && items.length && !isBlock(l)) { items[items.length - 1].text += `\n${l.trim()}`; i++; continue; }
        break;
      }
      const Tag = ordered ? 'ol' : 'ul';
      out.push(
        <Tag key={key()} className="rt-list" style={{ margin: compact ? '.3em 0 .6em' : '.4em 0 1em', paddingLeft: '1.4em', lineHeight: 1.6 }}>
          {items.map((it, j) => (
            <li key={j} style={{ margin: '.22em 0', marginLeft: it.indent ? `${it.indent * 1.1}em` : undefined, listStyle: it.checked === null ? undefined : 'none', overflowWrap: 'anywhere' }}>
              {it.checked !== null && <span aria-hidden="true" style={{ display: 'inline-grid', placeItems: 'center', width: 17, height: 17, borderRadius: 5, border: '1.5px solid var(--gb, var(--bd))', background: it.checked ? 'var(--ac)' : 'transparent', color: 'var(--acink, #fff)', fontSize: 12, lineHeight: 1, marginRight: 8, verticalAlign: '-3px' }}>{it.checked ? '✓' : ''}</span>}
              <span style={it.checked ? { textDecoration: 'line-through', opacity: .65 } : undefined}>
                {it.text.split('\n').map((t, x) => <span key={x}>{x > 0 && <br />}{inline(t, `l${n}-${j}-${x}`)}</span>)}
              </span>
            </li>
          ))}
        </Tag>,
      );
      continue;
    }
    // Plain paragraph: every typed line stays on its own line.
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !isBlock(lines[i])) para.push(lines[i++].trim());
    out.push(
      <p key={key()} style={pStyle}>
        {para.map((t, j) => <span key={j}>{j > 0 && <br />}{inline(t, `p${n}-${j}`)}</span>)}
      </p>,
    );
  }
  return <div className="rt" style={{ overflowWrap: 'anywhere', minWidth: 0, ...style }}>{out}</div>;
}

// Short name for workspace surfaces: same renderer, compact spacing.
export function RichText({ text, style }: { text: string | null | undefined; style?: CSSProperties }) {
  if (!text?.trim()) return null;
  return <Markdown source={text} compact style={style} />;
}
