// Pure helpers for MongoDB giveaway dual-write (testable, no server imports).
// Supabase remains source of truth; MongoDB only receives sanitised,
// PII-free event/leaderboard mirrors keyed by a hashed email reference.
import { createHash } from 'node:crypto';

const BLOCKED_KEY = /(name|email|phone|password|secret|token|amount|reference|card|nin|bvn|authorization|api_?key|image)/i;

export function sanitizeLogValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeLogValue);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (BLOCKED_KEY.test(key)) continue;
      out[key] = sanitizeLogValue(val);
    }
    return out;
  }
  return value;
}

export function mongoDualWriteEnabled(env: Record<string, string | undefined>): boolean {
  return env.MONGODB_DUAL_WRITE === 'true' && Boolean(env.MONGODB_URI);
}

/** Stable pseudonymous reference for an email; the email itself never leaves Supabase. */
export function hashEmailRef(email: string): string {
  const normalised = (email || '').trim().toLowerCase();
  return `sha256:${createHash('sha256').update(normalised).digest('hex')}`;
}

export type GiveawayEventType = 'join' | 'play' | 'win' | 'proof_submitted';

export function buildGiveawayEventDoc(
  event: GiveawayEventType,
  email: string,
  metadata: Record<string, unknown> = {},
  now: Date = new Date(),
): Record<string, unknown> {
  return {
    event,
    user_ref: hashEmailRef(email),
    metadata: sanitizeLogValue(metadata),
    source: 'adith-workspace',
    schema_version: 1,
    created_at: now,
  };
}

export function buildLeaderboardDoc(
  email: string,
  points: number,
  now: Date = new Date(),
): Record<string, unknown> {
  return {
    user_ref: hashEmailRef(email),
    points: Math.max(0, Math.floor(points) || 0),
    source: 'adith-workspace',
    schema_version: 1,
    updated_at: now,
  };
}
