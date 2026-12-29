// Client side of POST /api/meeting/live. A plain fetch, deliberately not a
// Server Action: no page re-render, no loading bar, no "Done" toast, so
// background meeting updates never disturb typing, scroll or focus.
export type LiveResult = {
  ok: boolean; error?: string;
  list?: { id: string; name: string }[]; locked?: boolean; waiting?: boolean;
  slug?: string; scope?: string; startsAt?: string; durationMin?: number;
  notes?: string;
  actions?: { id: string; title: string; assignee_id: string | null; due_date: string | null; done: boolean }[];
  action?: { id: string; title: string; assignee_id: string | null; due_date: string | null; done: boolean };
  ping?: { id: string; mode: string; status: string; requested_name: string; created_at: string } | null;
  chatSaving?: boolean;
};

export async function meetingLive(payload: Record<string, unknown>): Promise<LiveResult> {
  try {
    const res = await fetch('/api/meeting/live', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'same-origin',
    });
    if (!res.ok) return { ok: false, error: 'That was not saved. Try again.' };
    return (await res.json()) as LiveResult;
  } catch {
    return { ok: false, error: 'No connection. Try again.' };
  }
}
