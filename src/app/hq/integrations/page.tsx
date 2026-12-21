import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { PageHead } from '@/components/ws/Bits';

// Integrations (design view 23): what is connected, read from settings on the server. Values are never shown, only whether they are set.
export default async function Integrations() {
  const supabase = await createClient();
  const [{ count: streams }, { count: tokens }] = await Promise.all([
    supabase.from('live_stream_ingest').select('stream_id', { count: 'exact', head: true }),
    supabase.from('api_tokens').select('id', { count: 'exact', head: true }).is('revoked_at', null),
  ]);
  const cards = [
    { n: 'Supabase', p: 'Database, sign in and file storage.', on: !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, sc: 'Full project', href: '' },
    { n: 'GitHub', p: 'The ADITH HQ organisation (adith-hq): every repository, assigned to companies. Pull requests and CI stay in the Developer centre.', on: true, sc: process.env.GITHUB_TOKEN ? 'Read-only token (GITHUB_TOKEN) set: private repositories included' : 'Public repositories connected; add GITHUB_TOKEN in Vercel settings for private ones', href: '/hq/github' },
    { n: 'Live streaming', p: 'Cloudflare Stream, Mux, YouTube or Vimeo for the Live studio.', on: (streams ?? 0) > 0, sc: `${streams ?? 0} stream${streams === 1 ? '' : 's'} with an ingest address`, href: '/hq/live', off: 'No stream set up yet' },
    { n: 'AI assistants and MCP', p: 'Tokens that let assistants read or act with your permissions.', on: (tokens ?? 0) > 0, sc: `${tokens ?? 0} active token${tokens === 1 ? '' : 's'}`, href: '/account/ai', off: 'No tokens yet' },
    { n: 'Site address', p: 'Used for links inside invite and reset emails.', on: !!process.env.NEXT_PUBLIC_SITE_URL, sc: 'NEXT_PUBLIC_SITE_URL', href: '', off: 'Not set; the request address is used' },
  ];
  return (
    <>
      <PageHead title="Integrations" sub="Connect tools. Credentials stay on the server and can be revoked at any time." />
      <div className="g3 stg">
        {cards.map((c) => (
          <div key={c.n} className="gl cd">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3 style={{ fontSize: 20 }}>{c.n}</h3><span className="chip" style={{ color: c.on ? 'var(--cb)' : 'var(--mut)' }}>{c.on ? 'Connected' : 'Not set'}</span></div>
            <p className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: '12px 0' }}>{c.p}</p>
            <div className="mut" style={{ fontSize: 12 }}>{c.on ? c.sc : c.off ?? c.sc}</div>
            {c.href && <Link href={c.href} className="pb" style={{ marginTop: 14, display: 'inline-flex' }}>Open</Link>}
          </div>))}
      </div>
    </>
  );
}
