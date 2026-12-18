'use client';
import { useEffect } from 'react';

// Supabase invite/recovery links can land on the site root with the session in the
// URL hash (when the redirect target is not honoured). Forward those to the
// set-password page, which reads the hash and signs the person in.
export default function AuthHashRescue() {
  useEffect(() => {
    if (window.location.pathname === '/auth/set-password') return;
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const type = h.get('type');
    if (h.get('access_token') && (type === 'invite' || type === 'recovery' || type === 'signup')) {
      window.location.replace(`/auth/set-password${window.location.hash}`);
    } else if (h.get('error_code') === 'otp_expired' || h.get('error') === 'access_denied') {
      window.location.replace('/auth/set-password?error=expired');
    }
  }, []);
  return null;
}
