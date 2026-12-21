import { NextResponse } from 'next/server';
import {
  addActionInline, hostWaiting, liveMeetingContext, meetingLiveState,
  quickMeetingAction, quickMeetingDecision, quickMeetingNote,
  saveNotesInline, toggleActionInline,
} from '@/lib/meetingLiveServer';

// Background meeting calls (waiting-room poll, quick-document, minutes live
// updates). A route handler on purpose: unlike a Server Action it does not
// re-render the current page or trip the global loading bar / "Done" toast,
// so documenting during a meeting never looks like the page is refreshing.
// Every operation still runs as the signed-in person under row security.
export const dynamic = 'force-dynamic';

const str = (v: unknown, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : '');

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; }
  catch { return NextResponse.json({ ok: false, error: 'Bad request.' }, { status: 400 }); }
  const op = str(body.op, 40), code = str(body.code, 40), id = str(body.id, 40);
  switch (op) {
    case 'waiting': return NextResponse.json(await hostWaiting(code));
    case 'context': return NextResponse.json(await liveMeetingContext(code));
    case 'note': return NextResponse.json(await quickMeetingNote(code, str(body.text, 4000)));
    case 'action': return NextResponse.json(await quickMeetingAction(code, str(body.text, 200)));
    case 'decision': {
      const text = str(body.text, 4000);
      return NextResponse.json(await quickMeetingDecision(code, text.split('\n')[0] ?? text, text));
    }
    case 'detail-state': return NextResponse.json(await meetingLiveState(id));
    case 'detail-notes': return NextResponse.json(await saveNotesInline(id, str(body.notes)));
    case 'detail-add-action':
      return NextResponse.json(await addActionInline(id, str(body.title, 200),
        typeof body.due === 'string' ? body.due : null));
    case 'detail-toggle-action':
      return NextResponse.json(await toggleActionInline(id, str(body.actionId, 40), body.done === true));
    default: return NextResponse.json({ ok: false, error: 'Unknown operation.' }, { status: 400 });
  }
}
