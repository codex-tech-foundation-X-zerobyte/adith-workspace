// Shared helpers for the meeting lobby (camera and microphone preview).
// The call itself runs through LiveKit, which also handles network traversal (TURN) for people behind strict firewalls.

// Turns the browser's cryptic media errors into something a person can act on.
export function describeMediaError(error: unknown, wantsVideo: boolean): string {
  const device = wantsVideo ? 'microphone or camera' : 'microphone';
  if (!window.isSecureContext) return 'Calls need a secure connection (https). Open the workspace over https and try again.';
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser does not support calls. Try a recent Chrome, Edge, Firefox or Safari.';
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return `Access to your ${device} was blocked. Allow it in your browser's site settings, then try again.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No ${device} was found. Plug one in and try again.`;
  if (name === 'NotReadableError' || name === 'AbortError') return `Your ${device} is being used by another app. Close it and try again.`;
  return `Could not access your ${device}.`;
}

export type DeviceChoice = { mic?: string; cam?: string };

// A chosen device is asked for as "ideal", so a device that was unplugged since falls back to the default instead of failing.
export async function getLocalMedia(video: boolean, pick: DeviceChoice & { broadcast?: boolean } = {}): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('unsupported', 'NotSupportedError');
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(pick.mic ? { deviceId: { ideal: pick.mic } } : {}) },
    video: video ? { width: { ideal: pick.broadcast ? 1920 : 1280 }, height: { ideal: pick.broadcast ? 1080 : 720 }, ...(pick.broadcast ? { frameRate: { ideal: 30, max: 30 } } : {}), ...(pick.cam ? { deviceId: { ideal: pick.cam } } : { facingMode: 'user' }) } : false,
  });
}

export type Devices = { mic: MediaDeviceInfo[]; cam: MediaDeviceInfo[]; spk: MediaDeviceInfo[] };
// Names only appear once the browser has allowed the microphone or camera, so call this after a preview or a call has started.
export async function listDevices(): Promise<Devices> {
  const all = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])) ?? [];
  const only = (k: MediaDeviceKind) => all.filter((d) => d.kind === k && d.deviceId);
  return { mic: only('audioinput'), cam: only('videoinput'), spk: only('audiooutput') };
}
export const canPickSpeaker = () => typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

export const stopStream = (s: MediaStream | null | undefined) => s?.getTracks().forEach((t) => t.stop());
