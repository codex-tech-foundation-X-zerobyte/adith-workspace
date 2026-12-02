'use server';
import { createClient } from '@/lib/supabase/server';

// A viewer's question. It is stored for the team and appears on the page once approved.
export async function askQuestion(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const streamId = String(formData.get('stream_id') ?? ''), body = String(formData.get('body') ?? '').trim().slice(0, 300), name = String(formData.get('name') ?? '').trim().slice(0, 60) || 'Guest';
  if (!/^[0-9a-f-]{36}$/i.test(streamId) || body.length < 3) return { ok: false, error: 'Please write a question.' };
  const { error } = await (await createClient()).from('live_questions').insert({ stream_id: streamId, name, body });
  return error ? { ok: false, error: 'Your question could not be sent.' } : { ok: true };
}
