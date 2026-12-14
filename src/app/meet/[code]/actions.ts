'use server';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { createClient } from '@/lib/supabase/server';
import { adminClient } from '@/lib/supabase/admin';

// Meeting calls run on a LiveKit media server so a room can hold many people. This file decides who may get a token for a room.
// Signed-in people are checked by the database as themselves. Guests (clients, visitors) are checked by the server and recorded.
export type TokenResult = { ok: true; token: string; url: string; identity: string; name: string; isHost: boolean; guest: boolean } | { ok: false; error: string };
const CODE = /^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i;
const NOT_SET = 'Calls are not set up yet. An administrator needs to add the LiveKit settings (see CONTINUE.md).';

function livekit() {
  const url = process.env.LIVEKIT_URL, key = process.env.LIVEKIT_API_KEY, secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return { url, key, secret, http: url.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:') };
}

export async function getMeetingToken(code: string, guestName?: string): Promise<TokenResult> {
  if (!CODE.test(code)) return { ok: false, error: 'This meeting link is not valid.' };
  const lk = livekit(); if (!lk) return { ok: false, error: NOT_SET };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let meetingId: string, identity: string, name: string, isHost = false, guest = false;
  if (user) {
    const { data, error } = await supabase.rpc('join_meeting', { p_code: code.toLowerCase() }); // the database says whether this person may enter
    if (error || !data) return { ok: false, error: error?.message ?? 'You cannot join this meeting.' };
    const { data: prof } = await supabase.from('profiles').select('full_name, email').eq('id', user.id).maybeSingle();
    meetingId = (data as { id: string }).id; isHost = !!(data as { is_host: boolean }).is_host;
    identity = user.id; name = prof?.full_name?.trim() || (prof?.email ?? 'Member').split('@')[0];
  } else {
    let admin; try { admin = adminClient(); } catch { return { ok: false, error: NOT_SET }; }
    const { data, error } = await admin.rpc('meeting_guest_join', { p_code: code.toLowerCase(), p_name: guestName ?? '' });
    if (error || !data) return { ok: false, error: /^(This meeting|Enter your|Too many)/.test(error?.message ?? '') ? error!.message : 'You cannot join this meeting.' };
    meetingId = (data as { id: string }).id; guest = true;
    identity = `guest-${crypto.randomUUID()}`; name = `${(guestName ?? '').trim().slice(0, 60)} (guest)`;
  }
  const room = `meeting-${meetingId}`;
  try { await new RoomServiceClient(lk.http, lk.key, lk.secret).createRoom({ name: room, maxParticipants: 100, emptyTimeout: 600, departureTimeout: 30 }); } catch { /* already exists */ }
  const at = new AccessToken(lk.key, lk.secret, { identity, name, ttl: '6h', metadata: JSON.stringify({ guest, host: isHost }) });
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: true });
  return { ok: true, token: await at.toJwt(), url: lk.url, identity, name, isHost, guest };
}

// Host controls. The host is checked by the database as the signed-in person; guests can never host.
async function asHost(code: string) {
  const lk = livekit(); if (!lk || !CODE.test(code)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc('meeting_info', { p_code: code.toLowerCase() });
  const info = data as { id: string; is_host: boolean } | null;
  if (!info?.is_host) return null;
  const { data: { user } } = await supabase.auth.getUser();
  return { lk, supabase, room: `meeting-${info.id}`, svc: new RoomServiceClient(lk.http, lk.key, lk.secret), me: user?.id ?? '' };
}

export async function hostMuteAll(code: string): Promise<{ ok: boolean; muted?: number; error?: string }> {
  const h = await asHost(code); if (!h) return { ok: false, error: 'Only the host can do this.' };
  let muted = 0;
  try {
    for (const p of await h.svc.listParticipants(h.room)) {
      if (p.identity === h.me) continue;
      for (const t of p.tracks) if (t.type === 0 && !t.muted) { await h.svc.mutePublishedTrack(h.room, p.identity, t.sid, true); muted++; } // 0 = audio
    }
  } catch { return { ok: false, error: 'Could not mute everyone. Try again.' }; }
  return { ok: true, muted };
}

export async function hostRemove(code: string, identity: string): Promise<{ ok: boolean; error?: string }> {
  const h = await asHost(code); if (!h || typeof identity !== 'string' || identity.length > 80) return { ok: false, error: 'Only the host can do this.' };
  if (identity === h.me) return { ok: false, error: 'You cannot remove yourself. Use Leave.' };
  try { await h.svc.removeParticipant(h.room, identity); } catch { return { ok: false, error: 'That person has already left.' }; }
  return { ok: true };
}

export async function hostEndRoom(code: string): Promise<{ ok: boolean; error?: string }> {
  const h = await asHost(code); if (!h) return { ok: false, error: 'Only the host can end the meeting.' };
  const { error } = await h.supabase.rpc('end_meeting', { p_code: code.toLowerCase() });
  if (error) return { ok: false, error: error.message };
  try { await h.svc.deleteRoom(h.room); } catch { /* nobody was in it */ }
  return { ok: true };
}
