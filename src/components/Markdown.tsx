import type { ReactNode } from 'react';

// A small, safe Markdown renderer. It builds React elements only (never raw HTML), and links must be https, http or mailto.
// Supports: ## headings, paragraphs, - lists, 1. lists, > quotes, ``` code, --- rules, **bold**, *italic*, `code`, [text](url).

const INLINE = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
const safeHref = (u: string) => (/^(https?:\/\/|mailto:)/i.test(u) ? u : null);

function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, i) => {
    const k = `${key}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={k}>{part.slice(1, -1)}</code>;
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={k}>{part.slice(1, -1)}</em>;
    const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (m) { const href = safeHref(m[2]); return href ? <a key={k} href={href} rel="noopener noreferrer" style={{ color: 'var(--ac)' }}>{m[1]}</a> : <span key={k}>{m[1]}</span>; }
    return <span key={k}>{part}</span>;
  });
}

export const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export default function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const out: ReactNode[] = [];
  let i = 0, n = 0;
  const key = () => `b${n++}`;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith('```')) {
      const code: string[] = []; i++;
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]);
      i++;
      out.push(<pre key={key()} style={{ overflowX: 'auto', padding: 16, borderRadius: 12, background: 'var(--card)', border: '1px solid var(--bd)' }}><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const h = /^(#{1,3})\s+(.+)$/.exec(line);
    if (h) { const level = h[1].length; const Tag = (level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4') as 'h2' | 'h3' | 'h4'; out.push(<Tag key={key()} id={slugify(h[2])} style={{ margin: '1.6em 0 .5em' }}>{inline(h[2], `h${n}`)}</Tag>); i++; continue; }
    if (/^---+$/.test(line.trim())) { out.push(<hr key={key()} style={{ border: 0, borderTop: '1px solid var(--bd)', margin: '2em 0' }} />); i++; continue; }
    if (/^>\s?/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ''));
      out.push(<blockquote key={key()} style={{ margin: '1.2em 0', paddingLeft: 16, borderLeft: '3px solid var(--ac)' }} className="mut">{inline(q.join(' '), `q${n}`)}</blockquote>);
      continue;
    }
    const ul = /^[-*]\s+/.test(line), ol = /^\d+\.\s+/.test(line);
    if (ul || ol) {
      const items: string[] = [], re = ul ? /^[-*]\s+/ : /^\d+\.\s+/;
      while (i < lines.length && re.test(lines[i])) items.push(lines[i++].replace(re, ''));
      const Tag = ul ? 'ul' : 'ol';
      out.push(<Tag key={key()} style={{ paddingLeft: 22 }}>{items.map((t, j) => <li key={j}>{inline(t, `l${n}-${j}`)}</li>)}</Tag>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|>|[-*]\s|\d+\.\s|---+$)/.test(lines[i])) para.push(lines[i++]);
    out.push(<p key={key()} style={{ lineHeight: 1.75 }}>{inline(para.join(' '), `p${n}`)}</p>);
  }
  return <div>{out}</div>;
}
