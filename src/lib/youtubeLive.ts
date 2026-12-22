// YouTube live detection for @ADITHtech, no API key and no stream key.
// Truth about visibility (corrected 22 Dec 2026):
// - Public streams auto-detect from the channel's public /live page.
// - Unlisted streams do NOT appear there; HQ pastes the watch link in the
//   Live studio and the site checks that exact video (youtubeVideoLive).
// - Private streams never show on the site.
export const YT_HANDLE = 'ADITHtech';
export const YT_CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID ?? 'UCVmFK9Lnrxj9R5qvAIySrVw';
export const YT_CHANNEL_URL = `https://www.youtube.com/@${YT_HANDLE}`;

export type YtLive = { live: boolean; videoId: string | null; title: string | null };
const OFFLINE: YtLive = { live: false, videoId: null, title: null };

// Accept watch, youtu.be, live, shorts and embed links, or a bare video id.
export function parseYouTubeVideoId(input: string): string | null {
  const s = input.trim();
  if (/^[\w-]{6,20}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (!/(^|\.)youtube\.com$/.test(u.hostname) && u.hostname !== 'youtu.be') return null;
    const v = u.searchParams.get('v');
    if (v && /^[\w-]{6,20}$/.test(v)) return v;
    const m = u.pathname.match(/^\/(?:live|shorts|embed)\/([\w-]{6,20})/) ?? (u.hostname === 'youtu.be' ? u.pathname.match(/^\/([\w-]{6,20})/) : null);
    return m ? m[1] : null;
  } catch { return null; }
}

// Is this watch-page HTML a broadcast that is live right now (not upcoming,
// not an ended replay)? Exported for fixture tests.
export function parseWatchHtml(html: string, videoId: string): YtLive {
  const liveNow = /"isLiveNow":true/.test(html)
    || (/"isLive":true/.test(html) && /"isLiveContent":true/.test(html) && !/"isUpcoming":true/.test(html));
  if (!liveNow) return OFFLINE;
  const title = html.match(/<meta name="title" content="([^"]+)"/)?.[1] ?? null;
  return { live: true, videoId, title };
}

export function parseChannelLiveHtml(html: string): YtLive {
  const canonical = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{6,})"/);
  if (!canonical) return OFFLINE;
  return parseWatchHtml(html, canonical[1]);
}

async function fetchHtml(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; ADITH site live check)' },
      next: { revalidate: 15 },
    });
    return res.ok ? await res.text() : null;
  } catch { return null; }
}

// Public streams only: the channel /live page.
export async function youtubeLive(): Promise<YtLive> {
  const html = await fetchHtml(`${YT_CHANNEL_URL}/live`);
  return html ? parseChannelLiveHtml(html) : OFFLINE;
}

// One exact video (the Unlisted watch link HQ pasted).
export async function youtubeVideoLive(videoId: string): Promise<YtLive> {
  if (!/^[\w-]{6,20}$/.test(videoId)) return OFFLINE;
  const html = await fetchHtml(`https://www.youtube.com/watch?v=${videoId}`);
  return html ? parseWatchHtml(html, videoId) : OFFLINE;
}

export const ytEmbedUrl = (videoId: string) =>
  `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&rel=0`;
export const ytWatchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;
