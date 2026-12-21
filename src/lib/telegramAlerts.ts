import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { adminClient } from '@/lib/supabase/admin';

// Telegram alerts for the Super monitor — the Dex Monitor pattern
// (console-admin-dex-monitor/src/lib/monitor-server.ts): the bot token is
// AES-256-GCM encrypted at rest, never logged and never returned to a
// browser; only a masked hint is shown. One HQ channel (migration 0065).
// The encryption key is MONITOR_SECRET_ENCRYPTION_KEY when set, otherwise
// derived from the server-only service key, so no new secret has to be
// pasted anywhere; if that key ever rotates, reconnect the bot once.

export const TELEGRAM_TOKEN_RE = /^\d{5,}:[A-Za-z0-9_-]{30,}$/;

function encryptionKey(): Buffer {
  const raw = process.env.MONITOR_SECRET_ENCRYPTION_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (raw.length < 32) throw new Error('Alert secrets are not configured yet (SUPABASE_SERVICE_ROLE_KEY).');
  return createHash('sha256').update(`adith-monitor-telegram:${raw}`).digest();
}
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}
export function decryptSecret(stored: string): string {
  const [v, iv, tag, body] = stored.split('.');
  if (v !== 'v1' || !iv || !tag || !body) throw new Error('Stored alert secret is unreadable.');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64url')), decipher.final()]).toString('utf8');
}

export async function sendTelegram(token: string, chatId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) return { ok: true };
    const body = await res.json().catch(() => ({})) as { description?: string };
    return { ok: false, error: body.description || `Telegram returned ${res.status}. Press Start on your bot first, then try again.` };
  } catch {
    return { ok: false, error: 'Could not reach Telegram. Try again in a moment.' };
  }
}

export type TelegramChannel = { bot_name: string | null; telegram_chat_id: string; token_hint: string; alert_down: boolean; alert_recovery: boolean; updated_at: string };

// Masked channel for the Setup page. Never selects the ciphertext.
export async function telegramChannel(): Promise<TelegramChannel | null> {
  try {
    const { data } = await adminClient().from('monitor_alert_channels')
      .select('bot_name,telegram_chat_id,token_hint,alert_down,alert_recovery,updated_at').eq('id', 1).maybeSingle();
    return (data as TelegramChannel | null) ?? null;
  } catch { return null; }
}

// Is a "site down" probe incident open for this project right now?
export async function probeIncidentOpen(projectId: string): Promise<boolean> {
  const { data } = await adminClient().from('monitor_incidents').select('id')
    .eq('project_id', projectId).eq('source', 'probe').neq('status', 'resolved').limit(1);
  return !!data?.length;
}

// Called after a check is recorded. Alerts only on a real transition:
// incident newly opened (two failures in a row, per monitor_record_check)
// or an open incident just resolved by a successful check. One blip, or
// repeated failures while already down, sends nothing. Never throws:
// a Telegram problem must not break the checker.
export async function notifyProbeTransition(projectId: string, wasOpen: boolean, result: { ok: boolean; error: string | null }): Promise<void> {
  try {
    const isOpen = await probeIncidentOpen(projectId);
    if (isOpen === wasOpen) return;
    const { data: ch } = await adminClient().from('monitor_alert_channels')
      .select('telegram_chat_id,token_ciphertext,alert_down,alert_recovery').eq('id', 1).maybeSingle();
    if (!ch) return;
    if (isOpen && !ch.alert_down) return;
    if (!isOpen && !ch.alert_recovery) return;
    const { data: p } = await adminClient().from('monitor_projects').select('name,url').eq('id', projectId).maybeSingle();
    const name = (p?.name as string) || 'A monitored project';
    const text = isOpen
      ? `ADITH Super monitor: ${name} is DOWN.\n${result.error ?? 'No answer.'}${p?.url ? `\n${p.url}` : ''}\nOpen the Super monitor in the ADITH workspace for details.`
      : `ADITH Super monitor: ${name} is back UP.\nThe site answered again.${p?.url ? `\n${p.url}` : ''}`;
    await sendTelegram(decryptSecret(ch.token_ciphertext as string), ch.telegram_chat_id as string, text);
  } catch { /* alerts never stop the checker */ }
}
