// YouTube live detection for @ADITHtech, no API key and no stream key.
// Samuel starts the stream in YouTube Studio; the public site picks it up
// from the channel's /live page. Private streams never appear here (YouTube
// hides them from the public channel page); unlisted and public do.
export const YT_HANDLE = 'ADITHtech';
export const YT_CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID ?? 'UCVmFK9Lnrxj9R5qvAIySrVw';
export const YT_CHANNEL_URL = `https://www.youtube.com/@${YT_HANDLE}`;

export type YtLive = { live: boolean; videoId: string | null; title: string | null };

export async function youtubeLive(): Promise<YtLive> {
  try {
    const res = await fetch(`${YT_CHANNEL_URL}/live`, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; ADITH site live check)' },
      next: { revalidate: 60 },
    });
    if (!res.ok) return { live: false, videoId: null, title: null };
    const html = await res.text();
    const canonical = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{6,})"/);
    const isLive = /"isLiveNow":true|"isLive":true/.test(html);
    if (!canonical || !isLive) return { live: false, videoId: null, title: null };
    const title = html.match(/<meta name="title" content="([^"]+)"/)?.[1] ?? null;
    return { live: true, videoId: canonical[1], title };
  } catch {
    return { live: false, videoId: null, title: null };
  }
}

export const ytEmbedUrl = (videoId: string) =>
  `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=1&rel=0`;
