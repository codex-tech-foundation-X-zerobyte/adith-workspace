import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

// Landing for email links built with {{ .TokenHash }} (invite and password reset). Signs the person in, then asks for a password.
export async function GET(req: Request) {
  const u = new URL(req.url), tokenHash = u.searchParams.get('token_hash'), type = u.searchParams.get('type') as EmailOtpType | null;
  if (tokenHash && type) {
    const { error } = await (await createClient()).auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL('/auth/set-password', u.origin));
  }
  return NextResponse.redirect(new URL('/auth/set-password?error=expired', u.origin));
}
