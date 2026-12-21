import { createClient } from '@/lib/supabase/server';

// Profile pictures for a set of people (colleague profile reads, 0056).
// Returns user id -> picture URL; missing means initials fallback.
export async function avatarMap(ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const uniq = Array.from(new Set(ids.filter(Boolean))) as string[];
  if (!uniq.length) return new Map();
  const supabase = await createClient();
  const { data } = await supabase.from('profiles').select('id, avatar_url').in('id', uniq);
  return new Map((data ?? []).filter((p) => p.avatar_url).map((p) => [p.id, p.avatar_url as string]));
}
