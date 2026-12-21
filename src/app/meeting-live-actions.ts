'use server';
import {
  liveMeetingContext as context, quickMeetingAction as action,
  quickMeetingDecision as decision, quickMeetingNote as note,
} from '@/lib/meetingLiveServer';

// Kept for any older cached client. New code calls POST /api/meeting/live
// instead: a Server Action re-renders the current page and trips the global
// loading bar / "Done" toast, which made documenting during a meeting look
// like the page kept refreshing.
export async function liveMeetingContext(code: string) { return context(code); }
export async function quickMeetingNote(code: string, text: string) { return note(code, text); }
export async function quickMeetingAction(code: string, title: string) { return action(code, title); }
export async function quickMeetingDecision(code: string, title: string, body: string) { return decision(code, title, body); }
