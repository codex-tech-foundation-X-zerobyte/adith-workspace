import type { Metadata } from 'next';
import AuthShell from '@/components/AuthShell';
import { createClient } from '@/lib/supabase/server';
import SetPasswordForm from './SetPasswordForm';

export const metadata: Metadata = { title: 'Set your password' };

export default async function SetPassword({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const { data: { user } } = await (await createClient()).auth.getUser();
  return (
    <AuthShell>
      <div style={{ display: 'grid', gap: 18 }}>
        <div><div className="mono kick">Welcome</div><h1 style={{ fontSize: 32, marginTop: 10 }}>Set your password</h1><p className="mut" style={{ fontSize: 15, margin: '8px 0 0' }}>Choose a password to finish setting up your ADITH account. After this you sign in with your worker ID (or email) and this password; your worker ID is also shown on your account page.</p></div>
        <SetPasswordForm signedIn={!!user} error={error} />
      </div>
    </AuthShell>
  );
}
