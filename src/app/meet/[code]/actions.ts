'use server';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { createClient } from '@/lib/supabase/server';
import { adminClient } from '@/lib/supabase/admin';

// Meeting calls run on a LiveKit media server so a room can hold many people. This file decides who may get a token for a room.
// Signed-in people are checked by the database as themselves. Guests (clients, visitors) are checked by the server and recorded.
export type TokenResult = { ok: true; token: string; url: string; identity: string; name: string; isHost: boolean; guest: boolean } | { ok: false; error: string; waiting?: boolean; denied?: boolean };
const KEY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SAFE_MSG = /^(This meeting|Enter your|Too many)/;
const CODE = /^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/i;
const NOT_SET = 'Calls are not set up yet. An administrator needs to add the LiveKit settings (see CONTINUE.md).';

function livekit() {
  const url = process.env.LIVEKIT_URL, key = process.env.LIVEKIT_API_KEY, secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return { url, key, secret, http: url.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:') };
}

// Who may get a key: the database says whether this person may enter (and whether the room is locked); when the host has turned on the
// waiting room, everyone except hosts must also have been admitted. The waiting list is only ever touched here, with the service key.
export async function getMeetingToken(code: string, guestName?: string, waitKey?: string): Promise<TokenResult> {
  if (!CODE.test(code)) return { ok: false, error: 'This meeting link is not valid.' };
  const lk = livekit(); if (!lk) return { ok: false, error: NOT_SET };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const c = code.toLowerCase();
  let meetingId: string, identity: string, name: string, isHost = false, guest = false;
  const waitFor = async (who: string, nm: string): Promise<TokenResult | null> => {
    let admin; try { admin = adminClient(); } catch { return { ok: false, error: NOT_SET }; }
    const { data, error } = await admin.rpc('meeting_wait_check', { p_code: c, p_who: who, p_name: nm });
    if (error) return { ok: false, error: SAFE_MSG.test(error.message) ? error.message : 'You cannot join this meeting.' };
    if (data === 'admitted') return null;
    return data === 'denied' ? { ok: false, denied: true, error: 'The host did not let you in.' } : { ok: false, waiting: true, error: 'Waiting for the host to let you in.' };
  };
  if (user) {
    const [{ data: info, error: ie }, { data: prof }] = await Promise.all([supabase.rpc('meeting_info', { p_code: c }), supabase.from('profiles').select('full_name, email').eq('id', user.id).maybeSingle()]);
    if (ie || !info) return { ok: false, error: ie?.message ?? 'You cannot join this meeting.' };
    const i = info as { is_host: boolean; waiting_room: boolean };
    name = prof?.full_name?.trim() || (prof?.email ?? 'Member').split('@')[0];
    if (!i.is_host && i.waiting_room) { const w = await waitFor(`u:${user.id}`, name.length >= 2 ? name : 'Member'); if (w) return w; }
    const { data, error } = await supabase.rpc('join_meeting', { p_code: c }); // the database says whether this person may enter
    if (error || !data) return { ok: false, error: error?.message ?? 'You cannot join this meeting.' };
    meetingId = (data as { id: string }).id; isHost = !!(data as { is_host: boolean }).is_host; identity = user.id;
  } else {
    let admin; try { admin = adminClient(); } catch { return { ok: false, error: NOT_SET }; }
    const nm = (guestName ?? '').trim();
    const { data: pub } = await admin.rpc('meeting_public_info', { p_code: c });
    if ((pub as { waiting_room?: boolean } | null)?.waiting_room) {
      if (!waitKey || !KEY.test(waitKey)) return { ok: false, error: 'Reload the page and try again.' };
      const w = await waitFor(`g:${waitKey.toLowerCase()}`, nm); if (w) return w;
    }
    const { data, error } = await admin.rpc('meeting_guest_join', { p_code: c, p_name: nm });
    if (error || !data) return { ok: false, error: SAFE_MSG.test(error?.message ?? '') ? error!.message : 'You cannot join this meeting.' };
    meetingId = (data as { id: string }).id; guest = true;
    identity = `guest-${crypto.randomUUID()}`; name = `${nm.slice(0, 60)} (guest)`;
  }
  const room = `meeting-${meetingId}`;
  try { await new RoomServiceClient(lk.http, lk.key, lk.secret).createRoom({ name: room, maxParticipants: 100, emptyTimeout: 600, departureTimeout: 30 }); } catch { /* already exists */ }
  const at = new AccessToken(lk.key, lk.secret, { identity, name, ttl: '6h', metadata: JSON.stringify({ guest, host: isHost }) });
  // Publish sources are named explicitly, screen share included, so sharing
  // can never be refused by an implicit grant default.
  at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: true,
    canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO] });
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

// Lock and waiting-room switches (the database checks that the caller is a host).
export async function hostSetControls(code: string, change: { locked?: boolean; waiting?: boolean }): Promise<{ ok: boolean; locked?: boolean; waiting?: boolean; error?: string }> {
  const h = await asHost(code); if (!h) return { ok: false, error: 'Only the host can do this.' };
  const { data, error } = await h.supabase.rpc('set_meeting_controls', { p_code: code.toLowerCase(), p_locked: change.locked ?? null, p_waiting: change.waiting ?? null });
  if (error || !data) return { ok: false, error: 'Could not change that. Try again.' };
  const d = data as { locked: boolean; waiting_room: boolean };
  return { ok: true, locked: d.locked, waiting: d.waiting_room };
}

// The host's view of who is waiting (polled while the host is in the room).
export async function hostWaiting(code: string): Promise<{ ok: boolean; list: { id: string; name: string }[]; locked?: boolean; waiting?: boolean }> {
  const h = await asHost(code); if (!h) return { ok: false, list: [] };
  let admin; try { admin = adminClient(); } catch { return { ok: false, list: [] }; }
  const [{ data: list }, { data: info }] = await Promise.all([admin.rpc('meeting_wait_list', { p_code: code.toLowerCase() }), h.supabase.rpc('meeting_info', { p_code: code.toLowerCase() })]);
  const i = info as { locked?: boolean; waiting_room?: boolean } | null;
  return { ok: true, list: ((list ?? []) as { id: string; name: string }[]).map((w) => ({ id: w.id, name: w.name })), locked: i?.locked, waiting: i?.waiting_room };
}

export async function hostDecide(code: string, id: string, admit: boolean): Promise<{ ok: boolean; error?: string }> {
  const h = await asHost(code); if (!h || !KEY.test(id)) return { ok: false, error: 'Only the host can do this.' };
  let admin; try { admin = adminClient(); } catch { return { ok: false, error: NOT_SET }; }
  const { data } = await admin.rpc('meeting_wait_decide', { p_code: code.toLowerCase(), p_id: id, p_admit: !!admit });
  return data ? { ok: true } : { ok: false, error: 'That person was already dealt with.' };
}
