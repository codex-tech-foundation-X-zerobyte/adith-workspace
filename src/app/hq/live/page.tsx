import { createClient } from '@/lib/supabase/server';
import { RichText } from '@/components/Markdown';
import LocalTime from '@/components/LocalTime';
import DateTimeField from '@/components/DateTimeField';
import { PageHead } from '@/components/ws/Bits';
import AutoRefresh from '@/components/AutoRefresh';
import BroadcastStudio from '@/components/BroadcastStudio';
import CommentManager from '@/components/CommentManager';
import GuestManager from '@/components/GuestManager';
import MirrorClips from '@/components/MirrorClips';
import { getBroadcast } from '@/lib/platformLive';
import { ytEmbedUrl, ytWatchUrl, YT_CHANNEL_URL, YT_CHANNEL_ID } from '@/lib/youtubeLive';
import { getLiveStatus } from '@/lib/liveStatus';
import { addSource, approveQuestion, clearYoutubeLink, createStream, deleteStream, removeQuestion, removeSource, setActiveSource, setPublic, setScene, setStatus, setYoutubeLink } from './actions';

const SCENES = ['Intro', 'Presenter', 'Product demo', 'Q&A'];
const KINDS = ['Camera', 'Screen', 'Encoder', 'Remote guest', 'Media file'];
type Src = { name: string; kind: string };

// The Live studio console. ON AIR means a real broadcast is live: ADITH's
// own platform livestream (Start live in the Broadcast card), or the optional
// YouTube mirror. The manual stream flag below is only a local rehearsal
// session — it never broadcasts, and the local camera preview alone never
// puts anyone on air.
export default async function LiveStudio({ searchParams }: { searchParams: Promise<{ s?: string; error?: string; created?: string; ytlink?: string }> }) {
  const sp = await searchParams, supabase = await createClient(), yt = await getLiveStatus(), bc = await getBroadcast();
  const [{ data: streams }, { data: ingest }, { data: pending }] = await Promise.all([
    supabase.from('live_streams').select('id, title, status, scheduled_at, started_at, playback_url, is_public, scene, sources, active_source').order('created_at', { ascending: false }).limit(50),
    supabase.from('live_stream_ingest').select('stream_id, ingest_url, stream_key'),
    supabase.from('live_questions').select('id, stream_id, name, body').eq('approved', false).order('created_at').limit(50),
  ]);
  const list = streams ?? [], ing = new Map((ingest ?? []).map((i) => [i.stream_id, i]));
  const cur = list.find((s) => s.id === sp.s) ?? list.find((s) => s.status === 'live') ?? list.find((s) => s.status === 'scheduled') ?? list[0] ?? null;
  const sources = ((cur?.sources ?? []) as Src[]), rehearsal = cur?.status === 'live', onAir = yt.live, over = cur?.status === 'ended', i = cur ? ing.get(cur.id) : null;
  const flash = sp.error ? <p role="alert" style={{ color: 'var(--no)', margin: '0 8px' }}>{sp.error === 'ingest' ? 'The ingest address must start with rtmp://, rtmps:// or srt://.' : sp.error === 'ytlink' ? 'That is not a YouTube watch link. Paste the link from YouTube Studio, like https://www.youtube.com/watch?v=...' : 'That did not work. Check the details and that you are on the HQ team.'}</p> : sp.ytlink ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>{sp.ytlink === 'cleared' ? 'Unlisted watch link removed.' : 'Unlisted watch link saved. The site now checks that exact video.'}</p> : sp.created ? <p role="status" style={{ color: 'var(--ac)', margin: '0 8px' }}>Stream created.</p> : null;
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <PageHead title="Live studio" sub="Access: HQ broadcast team only. Visitors watch on the public Live page."
        right={onAir ? <span className="on-air"><i />ON AIR — {yt.source === 'platform' ? 'ADITH live' : 'YouTube mirror live'}</span> : <span className="mono mut">OFF AIR — not broadcasting{rehearsal ? ' · rehearsal running' : ''}</span>} />
      {flash}
      <div className="gl cd stg" style={{ borderColor: bc.live ? 'var(--no)' : undefined }}>
        <h3 style={{ fontSize: 20, marginBottom: 14 }}>Broadcast — ADITH livestream</h3>
        <BroadcastStudio initialLive={bc.live} initialTitle={bc.title} initialScene={bc.scene} initialYoutubeMirror={yt.youtubeMirror} initialLikes={yt.likes} />
      </div>
      <div className="gl cd stg">
        <h3 style={{ fontSize: 19, marginBottom: 12 }}>Viewer comments — manager</h3>
        <CommentManager />
      </div>
      <div className="gl cd stg">
        <h3 style={{ fontSize: 19, marginBottom: 12 }}>Guest speakers — multi-guest live</h3>
        <GuestManager />
      </div>
      <div className="gl cd stg">
        <h3 style={{ fontSize: 19, marginBottom: 12 }}>YouTube mirror + clip saver</h3>
        <MirrorClips />
      </div>
      <details className="gl cd stg" style={{ borderColor: yt.youtubeMirror ? 'var(--no)' : undefined }}>
        <summary style={{ cursor: 'pointer', fontSize: 17 }}>
          Optional mirror — YouTube @ADITHtech · {yt.youtubeMirror ? 'ON — also live on YouTube' : 'OFF — ADITH only'}
        </summary>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <h3 style={{ fontSize: 19, flex: '1 1 240px' }}>YouTube mirror setup</h3>
          {yt.youtubeMirror ? <span className="on-air"><i />LIVE NOW</span> : <span className="mono mut">Offline — not streaming</span>}
        </div>
        {yt.live && yt.videoId ? (
          <>
            <div style={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: 14, overflow: 'hidden', background: '#000', marginTop: 14 }}>
              <iframe src={ytEmbedUrl(yt.videoId)} title={yt.title ?? 'ADITH live on YouTube'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.6, margin: '12px 0 0' }}><b>{yt.title ?? 'ADITH live'}</b> is on air ({yt.source === 'unlisted' ? 'Unlisted, via the watch link below' : 'Public, auto-detected'}) and showing in the hero, header, landing Live section and public Live page. To end it, stop the stream in YouTube Studio; open pages return to offline by themselves in about 15–30 seconds.</p>
          </>
        ) : (
          <p className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: '10px 0 0', maxWidth: 720 }}>
            No stream key is stored here. A <b>Public</b> stream is detected automatically from @ADITHtech.
            An <b>Unlisted</b> test stream is invisible on the channel page, so paste its watch link below and
            the site checks that exact video. <b>Private never appears on the site.</b>
            Open pages update by themselves about every 15 seconds — no refresh needed.
          </p>
        )}
        <ol style={{ margin: '14px 0 0', paddingLeft: 20, fontSize: 14, lineHeight: 1.8, maxWidth: 720 }}>
          <li>Open YouTube Studio (button below) signed in as @ADITHtech, then Go Live.</li>
          <li>Set visibility: <b>Public</b> for the 10 January opening (shows automatically), or <b>Unlisted</b> for a test. <b>Private never appears on the site.</b></li>
          <li>Start the stream in YouTube Studio. Never show the stream key on screen.</li>
          <li>Unlisted test only: copy the watch link in YouTube Studio and paste it in the box below. Public needs no link.</li>
          <li>Within about 15–30 seconds this card flips to LIVE NOW, and the hero, header, landing Live section and public Live page update on already-open pages by themselves.</li>
          <li>To finish, end the stream in YouTube Studio. Nothing to switch off here.</li>
        </ol>
        <form action={setYoutubeLink} style={{ display: 'grid', gap: 8, marginTop: 16, maxWidth: 720 }}>
          <label htmlFor="ytwatch" className="mono mut">Unlisted test — paste YouTube watch link</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input id="ytwatch" name="watch" type="url" required placeholder="https://www.youtube.com/watch?v=..." style={{ flex: '1 1 280px' }} defaultValue={yt.linkedVideoId ? ytWatchUrl(yt.linkedVideoId) : ''} />
            <button className="pb pri" type="submit">Save link</button>
          </div>
          <p className="mut" style={{ fontSize: 12, margin: 0 }}>{yt.linkedVideoId ? <>Saved. The site is checking that exact video{yt.live && yt.source === 'unlisted' ? ' — it is live now.' : ' — it is not live yet, or has ended.'}</> : 'Nothing saved. Needed only for Unlisted tests; Public streams show automatically.'}</p>
        </form>
        {yt.linkedVideoId && <form action={clearYoutubeLink} style={{ marginTop: 8 }}><button className="pb" type="submit">Remove saved link</button></form>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
          <a className="pb pri" href={`https://studio.youtube.com/channel/${YT_CHANNEL_ID}/livestreaming`} target="_blank" rel="noreferrer">Open YouTube Studio</a>
          <a className="pb" href="/#live" target="_blank" rel="noreferrer">Landing Live section</a>
          <a className="pb" href="/live" target="_blank" rel="noreferrer">Public Live page</a>
          <a className="pb" href={YT_CHANNEL_URL} target="_blank" rel="noreferrer">Channel @ADITHtech</a>
        </div>
      </details>
      <details className="gl cd stg">
        <summary style={{ cursor: 'pointer', fontSize: 17 }}>Legacy / rehearsal tools — not the broadcast</summary>
        <div style={{ display: 'grid', gap: 16, marginTop: 16 }}>
      {list.length > 1 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 8px' }} role="tablist" aria-label="Streams">
        {list.slice(0, 12).map((s) => <a key={s.id} href={`/hq/live?s=${s.id}`} role="tab" aria-selected={cur?.id === s.id} className="pb" style={{ height: 34, borderColor: cur?.id === s.id ? 'var(--ac)' : undefined, color: cur?.id === s.id ? 'var(--ac)' : undefined }}>{s.title}{s.status === 'live' ? ' (rehearsal)' : ''}</a>)}</div>}

      {cur ? (
        <div className="g2 stg" style={{ alignItems: 'start' }}>
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="gl cd"><div className="mono mut" style={{ marginBottom: 12 }}>Programme output</div>
              <div className="pv" style={{ aspectRatio: '16 / 9', borderRadius: 14, border: '1px solid var(--gb)', background: 'var(--gh)', display: 'grid', placeItems: 'center', position: 'relative', overflow: 'hidden' }}>
                {yt.live && yt.videoId ? <iframe src={ytEmbedUrl(yt.videoId)} title="YouTube programme output" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
                  : cur.playback_url && rehearsal ? <iframe src={cur.playback_url} title={`${cur.title} programme output`} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="no-referrer" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
                  : <span className="mut" style={{ fontSize: 14, textAlign: 'center', padding: 16 }}>{over ? 'This stream has ended.' : 'No broadcast signal yet. This box shows the YouTube stream once it is live — it is not your local camera. Check your picture in “Your camera preview” above, and start the broadcast in YouTube Studio.'}</span>}
                {rehearsal && !onAir && <span className="mono" style={{ position: 'absolute', left: 12, bottom: 10, padding: '3px 10px', borderRadius: 999, background: 'rgba(0,0,0,.6)', color: '#fff' }}>Rehearsal — not broadcast · {cur.scene}</span>}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                {SCENES.map((sc) => <form key={sc} action={setScene.bind(null, cur.id, sc)}><button className="pb" type="submit" disabled={over} aria-pressed={cur.scene === sc} style={cur.scene === sc ? { borderColor: 'var(--ac)', color: 'var(--ac)' } : undefined}>{sc}</button></form>)}
              </div>
              <p className="mut" style={{ fontSize: 12, margin: '10px 0 0' }}>The scene name is a label for the team plan. Switch the actual picture in YouTube Studio or your broadcast software, then pick the same scene here.</p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
                {cur.status === 'scheduled' && <form action={setStatus.bind(null, cur.id, 'live')}><button className="pb" type="submit">Start rehearsal (not broadcast)</button></form>}
                {rehearsal && <form action={setStatus.bind(null, cur.id, 'ended')}><button className="pb stop" type="submit" style={{ background: 'var(--no)', borderColor: 'var(--no)', color: '#fff' }}>End rehearsal</button></form>}
                {cur.status !== 'live' && <form action={deleteStream.bind(null, cur.id)}><button className="pb" type="submit" aria-label={`Delete ${cur.title}`}>Delete</button></form>}
              </div>
              <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: '12px 0 0' }}>A rehearsal is a local session flag for the team — it does <b>not</b> put you on air, and neither does the camera preview above. You are truly on air when you press <b>Start live in the Broadcast card at the top</b> — viewers then watch on the ADITH landing page and Live page. YouTube is only an optional mirror. The ON AIR badge at the top follows that real broadcast state.</p>
            </div>
            <div className="gl cd"><div className="mono mut" style={{ marginBottom: 12 }}>Camera and sources</div>
              <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                {sources.map((src) => <div key={src.name} style={{ border: `1px solid ${cur.active_source === src.name ? 'var(--ac)' : 'var(--gb)'}`, borderRadius: 14, background: 'var(--gh)', padding: 12, display: 'grid', gap: 8 }}>
                  <div><div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{src.name}</div><div className="mut" style={{ fontSize: 12 }}>{src.kind}</div></div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <form action={setActiveSource.bind(null, cur.id, src.name)}><button className="pb" type="submit" disabled={over} style={{ height: 32, fontSize: 12, padding: '0 12px' }} aria-pressed={cur.active_source === src.name}>{cur.active_source === src.name ? '● In use' : 'Use'}</button></form>
                    {!over && <form action={removeSource.bind(null, cur.id, src.name)}><button className="pb" type="submit" style={{ height: 32, fontSize: 12, padding: '0 12px' }} aria-label={`Remove ${src.name}`}>Remove</button></form>}</div></div>)}
              </div>
              <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: '0 0 12px' }}>This is a list of names for the team’s plan — these are not connected cameras and show no picture. Your real camera preview is in “Your camera preview” above.</p>
              {sources.length === 0 && <p className="mut" style={{ fontSize: 14, margin: 0 }}>No sources listed yet. Add the cameras and inputs your team is using.</p>}
              {!over && <form action={addSource.bind(null, cur.id)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                <label htmlFor="sname" className="sr">Source name</label><input id="sname" name="name" required maxLength={40} placeholder="Main stage camera" style={{ flex: '1 1 180px' }} />
                <label htmlFor="skind" className="sr">Type</label><select id="skind" name="kind">{KINDS.map((k) => <option key={k}>{k}</option>)}</select>
                <button className="pb" type="submit">Add source</button></form>}
            </div>
          </div>
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="gl cd"><div className="mono mut" style={{ marginBottom: 12 }}>Where it appears</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ flex: 1 }}><div style={{ fontSize: 15 }}>Public Live page</div><div className="mut" style={{ fontSize: 12 }}>{cur.is_public ? 'Anyone can watch.' : 'Hidden from visitors. Only HQ can see it.'}</div></div>
                <form action={setPublic.bind(null, cur.id, !cur.is_public)}><button type="submit" className="pb" disabled={over} role="switch" aria-checked={cur.is_public} aria-label="Show on the public Live page" style={{ minWidth: 76 }}>{cur.is_public ? 'On' : 'Off'}</button></form></div>
            </div>
            <div className="gl cd"><div className="mono mut" style={{ marginBottom: 12 }}>Stream health</div>
              <p style={{ fontSize: 14, margin: 0, lineHeight: 1.5 }}>Bitrate, dropped frames and delay are measured by your streaming provider. Open its dashboard while you are broadcasting.</p>
              {i && <details style={{ marginTop: 12 }}><summary className="mut" style={{ cursor: 'pointer', fontSize: 14 }}>Show ingest details</summary><p style={{ fontSize: 13, overflowWrap: 'anywhere' }}>Address: <code>{i.ingest_url}</code><br />Key: <code>{i.stream_key ?? 'none'}</code></p></details>}
              {cur.scheduled_at && <p className="mut" style={{ fontSize: 13, margin: '10px 0 0' }}>Planned: <LocalTime iso={cur.scheduled_at} /></p>}
            </div>
            <div className="gl cd"><div className="mono mut" style={{ marginBottom: 12 }}>Rules for every broadcast</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.7 }}>
                <li>Only the HQ broadcast team can start a rehearsal, end it or change a stream. Broadcasting itself starts with Start live in the Broadcast card above.</li>
                <li>Every start, end and change is written to the audit log.</li>
                <li>Viewer questions appear only after someone approves them.</li>
                <li>A finished stream cannot be restarted.</li></ul></div>
          </div>
        </div>) : <div className="gl cd stg"><p className="mut" style={{ margin: 0 }}>No manual provider streams. The ADITH broadcast runs from the Broadcast card at the top — nothing to create here.</p></div>}
        </div>
      </details>

      <details className="gl cd stg"><summary style={{ cursor: 'pointer', fontSize: 17 }}>Other provider stream (not YouTube)</summary><h3 style={{ fontSize: 19, marginTop: 14 }}>Other provider stream</h3><p className="mut" style={{ fontSize: 14, lineHeight: 1.6, margin: '10px 0 0', maxWidth: 680 }}>Only for Mux, Cloudflare or Vimeo broadcasts. YouTube needs none of this — use the YouTube connection card at the top.</p>
        <form action={createStream} style={{ display: 'grid', gap: 10, marginTop: 12, maxWidth: 720 }}>
          <label htmlFor="title" className="mono mut">Title</label><input id="title" name="title" required minLength={3} maxLength={160} placeholder="Product launch" />
          <label htmlFor="description" className="mono mut">Description (optional)</label><textarea id="description" name="description" rows={2} maxLength={2000} />
          <DateTimeField name="when" label="Planned start (optional)" />
          <label htmlFor="playback" className="mono mut">Player address (what visitors watch)</label><input id="playback" name="playback" type="url" placeholder="https://player.mux.com/..." />
          <label htmlFor="ingest" className="mono mut">Ingest address (where cameras send, optional)</label><input id="ingest" name="ingest" placeholder="rtmps://..." autoComplete="off" />
          <label htmlFor="key" className="mono mut">Stream key (private, HQ only)</label><input id="key" name="key" type="password" maxLength={300} autoComplete="off" />
          <button className="pb pri" type="submit" style={{ justifySelf: 'start' }}>Create stream</button></form>
        <details style={{ marginTop: 18 }}><summary className="mut" style={{ cursor: 'pointer', fontSize: 14 }}>How cameras connect</summary>
          <ol className="mut" style={{ lineHeight: 1.7, maxWidth: 680, paddingLeft: 20 }}>
            <li>Create a live input with your streaming provider (Cloudflare Stream, Mux, YouTube or Vimeo). It gives you an ingest address, a stream key and a player address.</li>
            <li>Point your cameras at an encoder such as OBS or a hardware switcher. Choose scenes there.</li>
            <li>In the encoder, paste the ingest address and stream key. Test, and check the picture before you go live.</li>
            <li>For the ADITH livestream use the Broadcast card at the top. This form is only for an external provider player address. The rehearsal button here never broadcasts by itself.</li></ol></details>
      </details>

      <details className="gl cd stg"><summary style={{ cursor: 'pointer', fontSize: 17 }}>Old viewer questions waiting for approval</summary><h3 style={{ fontSize: 19, marginTop: 14 }}>Viewer questions waiting for approval</h3>
        {(pending ?? []).length === 0 ? <p className="mut" style={{ fontSize: 14, margin: '10px 0 0' }}>No questions waiting.</p> : (pending ?? []).map((q) => (
          <div key={q.id} style={{ borderTop: '1px solid var(--gb)', padding: '12px 0', marginTop: 10 }}>
            <div className="mut" style={{ fontSize: 13 }}>{q.name} · {list.find((s) => s.id === q.stream_id)?.title ?? 'Stream'}</div>
            <div style={{ margin: '6px 0 12px' }}><RichText text={q.body} /></div>
            <div style={{ display: 'flex', gap: 8 }}><form action={approveQuestion.bind(null, q.id)}><button className="pb pri" style={{ height: 34 }} type="submit">Show on page</button></form><form action={removeQuestion.bind(null, q.id)}><button className="pb" style={{ height: 34 }} type="submit">Remove</button></form></div></div>))}
      </details>
    </div>
  );
}
