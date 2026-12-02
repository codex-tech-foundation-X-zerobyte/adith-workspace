import { createClient } from '@/lib/supabase/server';
import LocalTime from '@/components/LocalTime';
import DateTimeField from '@/components/DateTimeField';
import { approveQuestion, createStream, deleteStream, removeQuestion, setStatus } from './actions';

export default async function LiveStudio({ searchParams }: { searchParams: Promise<{ error?: string; created?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: streams }, { data: ingest }, { data: pending }] = await Promise.all([
    supabase.from('live_streams').select('id, title, status, scheduled_at, started_at, playback_url').order('created_at', { ascending: false }).limit(50),
    supabase.from('live_stream_ingest').select('stream_id, ingest_url, stream_key'),
    supabase.from('live_questions').select('id, stream_id, name, body').eq('approved', false).order('created_at').limit(50),
  ]);
  const ing = new Map((ingest ?? []).map((i) => [i.stream_id, i]));
  const list = streams ?? [];
  const live = list.filter((s) => s.status === 'live');
  return (
    <>
      <h1 style={{ fontSize: 36 }}>Live studio</h1>
      <p className="mut">Run product launches and presentations. Visitors watch on the public <a href="/live" style={{ color: 'var(--ac)' }}>Live page</a>.</p>
      {live.length > 0 && <p role="status" className="tag livepulse" style={{ display: 'inline-block', color: 'var(--no)', borderColor: 'var(--no)' }}>● On air: {live.map((s) => s.title).join(', ')}</p>}
      {sp.created && <p role="status" style={{ color: 'var(--ac)' }}>Stream created.</p>}
      {sp.error && <p role="alert" style={{ color: 'var(--no)' }}>{sp.error === 'ingest' ? 'The ingest address must start with rtmp://, rtmps:// or srt://.' : 'That did not work. Check the details. The player address must come from Cloudflare Stream, Mux, YouTube or Vimeo.'}</p>}

      <h2 style={{ fontSize: 20, marginTop: 28 }}>How cameras connect</h2>
      <ol className="mut" style={{ lineHeight: 1.7, maxWidth: 680, paddingLeft: 20 }}>
        <li>Create a live input with your streaming provider (Cloudflare Stream, Mux, YouTube or Vimeo). It gives you an ingest address, a stream key and a player address.</li>
        <li>Point your cameras at an encoder such as OBS or a hardware switcher (HDMI or SDI cameras, ATEM, or an IP camera over RTSP). Choose scenes there.</li>
        <li>In the encoder, paste the ingest address and stream key. Start a test, and check the picture before you go live.</li>
        <li>Create the stream below with the player address, then press Go live when you are ready.</li>
      </ol>

      <form action={createStream} style={{ margin: '24px 0 32px', maxWidth: 720 }}>
        <label htmlFor="title" className="mut" style={{ fontSize: 13 }}>New stream</label>
        <input id="title" name="title" required minLength={3} maxLength={160} placeholder="Title, for example Product launch" />
        <label htmlFor="description" className="mut" style={{ fontSize: 13 }}>Description (optional)</label>
        <textarea id="description" name="description" rows={2} maxLength={2000} />
        <div className="row2" style={{ marginBottom: 16 }}>
          <DateTimeField name="when" label="Planned start (optional)" />
        </div>
        <label htmlFor="playback" className="mut" style={{ fontSize: 13 }}>Player address (what visitors watch)</label>
        <input id="playback" name="playback" type="url" placeholder="https://player.mux.com/..." />
        <label htmlFor="ingest" className="mut" style={{ fontSize: 13 }}>Ingest address (where cameras send, optional)</label>
        <input id="ingest" name="ingest" placeholder="rtmps://..." autoComplete="off" />
        <label htmlFor="key" className="mut" style={{ fontSize: 13 }}>Stream key (kept private, HQ only)</label>
        <input id="key" name="key" type="password" maxLength={300} autoComplete="off" />
        <button className="btn pri" type="submit">Create stream</button>
      </form>

      <h2 style={{ fontSize: 20 }}>Streams</h2>
      {list.length === 0 ? <p className="mut">No streams yet.</p> : list.map((s) => {
        const i = ing.get(s.id);
        return (
          <article key={s.id} className="card" style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <b style={{ fontWeight: 500 }}>{s.title}</b>
              <span className="tag" style={{ color: s.status === 'live' ? 'var(--no)' : 'var(--mut)', borderColor: s.status === 'live' ? 'var(--no)' : undefined }}>{s.status === 'live' ? '● Live' : s.status === 'ended' ? 'Ended' : 'Scheduled'}</span>
            </div>
            {s.scheduled_at && <p className="mut" style={{ fontSize: 13 }}>Planned: <LocalTime iso={s.scheduled_at} /></p>}
            {!s.playback_url && <p className="mut" style={{ fontSize: 13 }}>No player address yet, so visitors will see a placeholder.</p>}
            {i && (
              <details style={{ margin: '8px 0' }}>
                <summary className="mut" style={{ cursor: 'pointer', fontSize: 14 }}>Show ingest details</summary>
                <p style={{ fontSize: 13, overflowWrap: 'anywhere' }}>Address: <code>{i.ingest_url}</code><br />Key: <code>{i.stream_key ?? 'none'}</code></p>
              </details>)}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              {s.status === 'scheduled' && <form action={setStatus.bind(null, s.id, 'live')}><button className="btn pri" type="submit">Go live</button></form>}
              {s.status === 'live' && <form action={setStatus.bind(null, s.id, 'ended')}><button className="btn" type="submit">End stream</button></form>}
              {s.status !== 'live' && <form action={deleteStream.bind(null, s.id)}><button className="btn" type="submit" aria-label={`Delete ${s.title}`}>Delete</button></form>}
            </div>
          </article>);
      })}
      <h2 style={{ fontSize: 20, marginTop: 40 }}>Viewer questions waiting for approval</h2>
      {(pending ?? []).length === 0 ? <p className="mut">No questions waiting.</p> : (pending ?? []).map((q) => (
        <article key={q.id} className="card" style={{ marginTop: 12 }}>
          <div className="mut" style={{ fontSize: 13 }}>{q.name} &middot; {list.find((s) => s.id === q.stream_id)?.title ?? 'Stream'}</div>
          <p style={{ margin: '6px 0 12px' }}>{q.body}</p>
          <div style={{ display: 'flex', gap: 8 }}><form action={approveQuestion.bind(null, q.id)}><button className="btn pri" type="submit">Show on page</button></form><form action={removeQuestion.bind(null, q.id)}><button className="btn" type="submit">Remove</button></form></div>
        </article>))}
    </>
  );
}
