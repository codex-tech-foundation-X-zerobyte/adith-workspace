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

export async function getLocalMedia(video: boolean): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('unsupported', 'NotSupportedError');
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' } : false,
  });
}

export const stopStream = (s: MediaStream | null | undefined) => s?.getTracks().forEach((t) => t.stop());
