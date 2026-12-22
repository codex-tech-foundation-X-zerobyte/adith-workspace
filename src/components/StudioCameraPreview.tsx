'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeMediaError, getLocalMedia, listDevices, stopStream, type Devices } from '@/lib/rtc';

// Local camera/mic check for the HQ Live studio. This preview is only on this
// device — it is NOT broadcast. The broadcast picture comes from YouTube
// Studio; when that stream is live, its embed appears in the YouTube
// connection card above and in Programme output.
export default function StudioCameraPreview() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [devs, setDevs] = useState<Devices>({ mic: [], cam: [], spk: [] });
  const [cam, setCam] = useState('');
  const [mic, setMic] = useState('');
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const stop = useCallback(() => {
    stopStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
  }, []);

  const start = useCallback(async (pickCam = cam, pickMic = mic) => {
    setBusy(true); setError('');
    stopStream(streamRef.current); streamRef.current = null; setStream(null);
    try {
      const s = await getLocalMedia(true, { cam: pickCam || undefined, mic: pickMic || undefined });
      streamRef.current = s; setStream(s);
      void listDevices().then(setDevs);
    } catch (e) {
      setError(`${describeMediaError(e, true)} If YouTube Studio or a meeting tab is already using the camera, this preview may not start until that tab releases it — your picture is in that tab.`);
    } finally { setBusy(false); }
  }, [cam, mic]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      if (stream) void videoRef.current.play().catch(() => { /* autoplay muted; user gesture already given */ });
    }
  }, [stream]);
  useEffect(() => () => stopStream(streamRef.current), []);

  const hasVideo = !!stream?.getVideoTracks().length;
  return (
    <div>
      <div style={{ aspectRatio: '16 / 9', borderRadius: 14, border: '1px solid var(--gb)', background: '#000', display: 'grid', placeItems: 'center', position: 'relative', overflow: 'hidden' }}>
        <video ref={videoRef} autoPlay playsInline muted style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', display: hasVideo ? 'block' : 'none' }} />
        {!hasVideo && <span style={{ color: '#fff', fontSize: 14, textAlign: 'center', padding: 16 }}>Camera preview is off. Press “Show my camera” and allow access — your picture appears here.</span>}
        {hasVideo && <span className="mono" style={{ position: 'absolute', left: 12, bottom: 10, padding: '3px 10px', borderRadius: 999, background: 'rgba(0,0,0,.6)', color: '#fff' }}>Local preview only — not on air</span>}
      </div>
      {error && <p role="alert" style={{ color: 'var(--no)', fontSize: 14, lineHeight: 1.6, margin: '12px 0 0' }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
        {!stream
          ? <button className="pb pri" type="button" onClick={() => void start()} disabled={busy}>{busy ? 'Starting camera…' : 'Show my camera'}</button>
          : <button className="pb" type="button" onClick={stop}>Stop preview</button>}
        {devs.cam.length > 1 && (
          <><label htmlFor="studiocam" className="sr">Camera</label>
          <select id="studiocam" value={cam} onChange={(e) => { setCam(e.target.value); if (stream) void start(e.target.value, mic); }}>
            <option value="">Default camera</option>
            {devs.cam.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
          </select></>
        )}
        {devs.mic.length > 1 && (
          <><label htmlFor="studiomic" className="sr">Microphone</label>
          <select id="studiomic" value={mic} onChange={(e) => { setMic(e.target.value); if (stream) void start(cam, e.target.value); }}>
            <option value="">Default microphone</option>
            {devs.mic.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
          </select></>
        )}
      </div>
      <p className="mut" style={{ fontSize: 13, lineHeight: 1.6, margin: '12px 0 0', maxWidth: 720 }}>
        This checks your camera and microphone on this device only — nobody else sees it, and it does not start a broadcast.
        The broadcast picture is made in <b>YouTube Studio</b>: when that stream is live, it appears in the YouTube
        connection card above, in Programme output, and on the public site. Camera light on with nothing here usually
        means another tab (YouTube Studio or a meeting) is holding the camera — your picture is in that tab.
      </p>
    </div>
  );
}
