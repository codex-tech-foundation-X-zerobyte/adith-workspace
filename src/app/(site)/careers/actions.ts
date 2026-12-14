'use server';
import { createHash, randomBytes, randomInt } from 'crypto';
import { cookies, headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { adminClient } from '@/lib/supabase/admin';
import { AiUnavailable, ANGLES, DOMAINS, nextQuestion, rateInterview, type Ctx, type Turn, type Variant } from '@/lib/interviewAi';

// Careers: the application is made by an AI interview, not by a form. The browser only ever talks to these actions.
// Nothing here can create an application: only the database does, when the score reaches the pass mark.
export type StartResult = { ok: true; id: string; token: string; question: string; index: number; total: number; passScore: number; attempt: number; maxAttempts: number } | { ok: false; error: string };
export type AnswerResult =
  | { ok: true; done: false; question: string; index: number; total: number }
  | { ok: true; done: true; passed: boolean; score: number; required: number; reference?: string; summary: string; strengths: string[]; gaps: string[]; attempt: number; maxAttempts: number; attemptsLeft: number; blocked: boolean }
  | { ok: false; error: string; retry?: boolean };

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const BUSY = 'The interview assistant is not available right now. Nothing was lost. Please try again in a minute.';
const UUID = /^[0-9a-f-]{36}$/i;
type State = { status: string; title: string; department: string | null; company: string; details: { name?: string; note?: string; link?: string }; transcript: Turn[]; answers: number; settings: { pass_score: number; questions: number; max_attempts: number }; variant: Variant; avoid: string[]; attempt: number };

const SALT = () => process.env.DEVICE_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || 'adith';
// The device is recognised by a security cookie (kept two years). The network and browser are stored only as salted hashes, and only
// to flag a look-alike of a blocked applicant for HR; they never block anyone on their own, because shared Wi-Fi would catch innocent people.
async function deviceSignals() {
  const jar = await cookies(), h = await headers();
  let dev = jar.get('adith_dev')?.value;
  if (!dev || !UUID.test(dev)) dev = crypto.randomUUID();
  jar.set('adith_dev', dev, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 60 * 60 * 24 * 730, path: '/' });
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim(), ua = h.get('user-agent') ?? '';
  return { dev, ip: ip ? sha(SALT() + ':ip:' + ip) : null, ua: sha(SALT() + ':ua:' + ua) };
}
const pickVariant = (): Variant => { const a = randomInt(DOMAINS.length); let b = randomInt(DOMAINS.length - 1); if (b >= a) b++; return { domains: [DOMAINS[a], DOMAINS[b]], angle: ANGLES[randomInt(ANGLES.length)] }; };

export async function startInterview(formData: FormData): Promise<StartResult> {
  if (String(formData.get('website') ?? '') !== '') return { ok: false, error: 'Please try again.' }; // bot field
  const jobId = String(formData.get('job_id') ?? '');
  const f = (k: string, max: number) => String(formData.get(k) ?? '').trim().slice(0, max);
  const name = f('name', 120), email = f('email', 200), phone = f('phone', 40), link = f('link', 300), note = f('note', 4000);
  if (!UUID.test(jobId) || !name || email.length < 5 || !email.includes('@') || formData.get('consent') !== 'yes') return { ok: false, error: 'Please check your details and try again.' };
  let cv_path: string | null = null;
  const file = formData.get('cv');
  if (file instanceof File && file.size > 0) {
    const lower = file.name.toLowerCase(), ext = lower.endsWith('.docx') ? 'docx' : lower.endsWith('.pdf') ? 'pdf' : '';
    if (!ext || file.size > 5 * 1024 * 1024) return { ok: false, error: 'The CV must be a PDF or DOCX file up to 5 MB.' };
    cv_path = `${jobId}/${crypto.randomUUID()}.${ext}`;
    const up = await (await createClient()).storage.from('applications').upload(cv_path, file, { contentType: file.type || undefined });
    if (up.error) return { ok: false, error: 'The CV could not be uploaded. Please try again.' };
  }
  let admin;
  try { admin = adminClient(); } catch { return { ok: false, error: BUSY }; }
  const token = randomBytes(24).toString('hex');
  const sig = await deviceSignals(), variant = pickVariant();
  const { data, error } = await admin.rpc('careers_interview_start', { p_job: jobId, p_details: { name, email, phone, link, note }, p_cv: cv_path, p_token_hash: sha(token), p_device: sig.dev, p_ip: sig.ip, p_ua: sig.ua, p_variant: variant });
  if (error || !data) return { ok: false, error: /^(That role|Please check|You have started|You have already|You can no longer|Please try again)/.test(error?.message ?? '') ? error!.message : BUSY };
  const s = data as { id: string; title: string; department: string | null; company: string; settings: { pass_score: number; questions: number; max_attempts: number }; attempt: number; max_attempts: number };
  try {
    const question = await nextQuestion({ title: s.title, company: s.company, department: s.department, total: s.settings.questions, details: { name } }, []);
    await admin.rpc('careers_interview_add', { p_id: s.id, p_token_hash: sha(token), p_role: 'assistant', p_text: question });
    return { ok: true, id: s.id, token, question, index: 1, total: s.settings.questions, passScore: s.settings.pass_score, attempt: s.attempt, maxAttempts: s.max_attempts };
  } catch (e) {
    // our outage must not use up the applicant's attempts
    if (e instanceof AiUnavailable) { await admin.from('careers_interviews').delete().eq('id', s.id); return { ok: false, error: BUSY }; }
    throw e;
  }
}

// Saves the answer (when given), then asks the next question or, after the last answer, scores the interview.
// Calling it again with no text safely retries whichever step failed.
export async function answerInterview(id: string, token: string, text?: string): Promise<AnswerResult> {
  if (!UUID.test(id) || typeof token !== 'string' || token.length < 20) return { ok: false, error: 'This interview was not found.' };
  let admin;
  try { admin = adminClient(); } catch { return { ok: false, error: BUSY, retry: true }; }
  const th = sha(token);
  const get = async () => { const { data, error } = await admin.rpc('careers_interview_state', { p_id: id, p_token_hash: th }); return error ? null : (data as State); };
  let st = await get();
  if (!st) return { ok: false, error: 'This interview was not found.' };
  if (st.status !== 'in_progress') return { ok: false, error: 'This interview is already finished.' };
  const answer = (text ?? '').trim();
  if (answer) {
    if (answer.length > 2000) return { ok: false, error: 'Please keep each answer under 2000 characters.' };
    const { error } = await admin.rpc('careers_interview_add', { p_id: id, p_token_hash: th, p_role: 'user', p_text: answer });
    if (error) return { ok: false, error: /closed|complete|Wait/.test(error.message) ? 'That answer could not be saved.' : BUSY, retry: !/closed|complete|Wait/.test(error.message) };
    st = await get(); if (!st) return { ok: false, error: BUSY, retry: true };
  }
  const total = st.settings.questions, turns = st.transcript, last = turns.at(-1);
  const ctx: Ctx = { title: st.title, company: st.company, department: st.department, total, details: st.details, variant: st.variant, avoid: st.avoid };
  try {
    if (last?.role === 'assistant') return { ok: true, done: false, question: last.text, index: st.answers + 1, total }; // a retry after the question was already made
    if (st.answers < total) {
      const q = await nextQuestion(ctx, turns);
      const { error } = await admin.rpc('careers_interview_add', { p_id: id, p_token_hash: th, p_role: 'assistant', p_text: q });
      if (error) return { ok: false, error: BUSY, retry: true };
      return { ok: true, done: false, question: q, index: st.answers + 1, total };
    }
    const { rating, score } = await rateInterview(ctx, turns);
    const { data, error } = await admin.rpc('careers_interview_finish', { p_id: id, p_token_hash: th, p_score: score, p_breakdown: { skills: rating.skills, problem_solving: rating.problem_solving, experience: rating.experience, communication: rating.communication, motivation: rating.motivation, role_fit: rating.role_fit }, p_summary: rating.summary });
    if (error || !data) return { ok: false, error: /could not be (saved|verified)/.test(error?.message ?? '') ? error!.message : BUSY, retry: true };
    const r = data as { passed: boolean; score: number; required: number; reference?: string; attempt: number; max_attempts: number; attempts_left?: number; blocked?: boolean };
    return { ok: true, done: true, passed: r.passed, score: r.score, required: r.required, reference: r.reference, summary: rating.summary, strengths: rating.strengths, gaps: rating.gaps, attempt: r.attempt, maxAttempts: r.max_attempts, attemptsLeft: r.attempts_left ?? 0, blocked: !!r.blocked };
  } catch (e) {
    if (e instanceof AiUnavailable) return { ok: false, error: BUSY, retry: true };
    throw e;
  }
}
