'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { browserClient } from '@/lib/supabase/browser';
import Avatar from '@/components/ws/Avatar';

export type OwnProfile = {
  id: string; email: string; full_name: string; job_title: string; phone: string;
  location: string; bio: string; skills: string; avatar_url: string | null;
};
const OK_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

// Edit your OWN profile: name, job title, phone, location, bio, skills and
// picture, plus change your password. Row security only ever lets a person
// update their own row (migration 0001) and their own avatar folder (0056),
// so this form cannot touch anyone else.
export default function ProfileEditor({ profile }: { profile: OwnProfile }) {
  const router = useRouter();
  const supabase = browserClient();
  const [f, setF] = useState(profile);
  const [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState('');
  const [curPw, setCurPw] = useState(''), [newPw, setNewPw] = useState(''), [newPw2, setNewPw2] = useState('');
  const pick = useRef<HTMLInputElement>(null);
  const set = (k: keyof OwnProfile) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy('save'); setMsg(''); setErr('');
    if (!f.full_name.trim()) { setBusy(''); setErr('Your name cannot be empty.'); return; }
    const { data, error } = await supabase.from('profiles').update({
      full_name: f.full_name.trim().slice(0, 120), job_title: f.job_title.trim().slice(0, 120) || null,
      phone: f.phone.trim().slice(0, 40) || null, location: f.location.trim().slice(0, 120) || null,
      bio: f.bio.trim().slice(0, 1000) || null, skills: f.skills.trim().slice(0, 500) || null,
    }).eq('id', profile.id).select('id');
    setBusy('');
    if (error || !data?.length) { setErr('Your profile was not saved. Check your connection and try again.'); return; }
    setMsg('Profile saved. Your name and details now show across the workspace.');
    router.refresh();
  };

  const upload = async (file: File) => {
    setMsg(''); setErr('');
    const ext = OK_TYPES[file.type];
    if (!ext) { setErr('Choose a PNG, JPG, WebP or GIF picture.'); return; }
    if (file.size < 1 || file.size > 2097152) { setErr('Pictures must be under 2 MB.'); return; }
    setBusy('picture');
    const path = `${profile.id}/avatar-${Date.now()}.${ext}`;
    const { error: up } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type, upsert: false });
    if (up) { setBusy(''); setErr('Your picture could not be uploaded. Try again.'); return; }
    const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    const old = f.avatar_url;
    const { data, error } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', profile.id).select('id');
    if (error || !data?.length) {
      await supabase.storage.from('avatars').remove([path]);
      setBusy(''); setErr('Your picture was uploaded but not saved to your profile. Try again.'); return;
    }
    // tidy the replaced picture (best effort; the new one is already live)
    const oldPath = old?.split('/storage/v1/object/public/avatars/')[1];
    if (oldPath && oldPath !== path) void supabase.storage.from('avatars').remove([oldPath]);
    setF((x) => ({ ...x, avatar_url: url })); setBusy('');
    setMsg('Picture saved. It now shows in the sidebar, people, chat and meetings.');
    router.refresh();
  };

  const removePicture = async () => {
    setBusy('picture'); setMsg(''); setErr('');
    const { data, error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', profile.id).select('id');
    setBusy('');
    if (error || !data?.length) { setErr('Your picture was not removed. Try again.'); return; }
    const oldPath = f.avatar_url?.split('/storage/v1/object/public/avatars/')[1];
    if (oldPath) void supabase.storage.from('avatars').remove([oldPath]);
    setF((x) => ({ ...x, avatar_url: null })); setMsg('Picture removed. Your initials show instead.');
    router.refresh();
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(''); setErr('');
    if (newPw.length < 8) { setErr('New password must be at least 8 characters.'); return; }
    if (newPw !== newPw2) { setErr('The two new passwords do not match.'); return; }
    if (newPw === curPw) { setErr('Choose a password different from your current one.'); return; }
    setBusy('password');
    // Prove it is really you before changing it.
    const { error: reauth } = await supabase.auth.signInWithPassword({ email: profile.email, password: curPw });
    if (reauth) { setBusy(''); setErr('Your current password is not correct.'); return; }
    const { error } = await supabase.auth.updateUser({ password: newPw });
    setBusy('');
    if (error) { setErr('Your password was not changed. Try again.'); return; }
    setCurPw(''); setNewPw(''); setNewPw2('');
    setMsg('Password changed. Use the new one next time you sign in (worker ID or email, same password).');
  };

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section className="gl" style={{ display: 'grid', gap: 16, border: '1px solid var(--bd)', borderRadius: 16, padding: 20 }} aria-label="Edit your profile">
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar name={f.full_name || profile.email} url={f.avatar_url} size={72} />
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <h2 style={{ fontSize: 18, margin: 0 }}>Your picture</h2>
            <p className="mut" style={{ fontSize: 14, margin: '6px 0 0' }}>Shown in the sidebar, people, chat, meetings and presence. PNG, JPG, WebP or GIF, under 2 MB.</p>
          </div>
          <div className="pf-actions">
            <input ref={pick} type="file" accept=".png,.jpg,.jpeg,.webp,.gif" className="sr" tabIndex={-1} aria-hidden="true"
              onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload(file); }} />
            <button type="button" className="pb pri" disabled={busy === 'picture'} onClick={() => pick.current?.click()}>
              {busy === 'picture' ? 'Uploading…' : f.avatar_url ? 'Change picture' : 'Add picture'}
            </button>
            {f.avatar_url && <button type="button" className="pb" disabled={busy === 'picture'} onClick={() => void removePicture()}>Remove</button>}
          </div>
        </div>
        <form onSubmit={save} style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(220px,100%),1fr))', gap: 14 }}>
            <label className="pf-field"><span>Full name</span>
              <input value={f.full_name} onChange={set('full_name')} maxLength={120} required autoComplete="name" placeholder="Your full name" /></label>
            <label className="pf-field"><span>Job title</span>
              <input value={f.job_title} onChange={set('job_title')} maxLength={120} placeholder="e.g. Frontend developer" /></label>
            <label className="pf-field"><span>Phone</span>
              <input value={f.phone} onChange={set('phone')} maxLength={40} autoComplete="tel" inputMode="tel" placeholder="+234 …" /></label>
            <label className="pf-field"><span>Location</span>
              <input value={f.location} onChange={set('location')} maxLength={120} placeholder="City, state" /></label>
          </div>
          <label className="pf-field"><span>Bio</span>
            <textarea value={f.bio} onChange={set('bio')} maxLength={1000} rows={3} placeholder="A line or two about you and what you work on." /></label>
          <label className="pf-field"><span>Skills (separated by commas)</span>
            <input value={f.skills} onChange={set('skills')} maxLength={500} placeholder="React, Node.js, design" /></label>
          <div className="pf-actions">
            <button type="submit" className="pb pri" disabled={busy === 'save'}>{busy === 'save' ? 'Saving…' : 'Save profile'}</button>
            <span className="mut" style={{ fontSize: 13 }}>Only you can edit your profile. Email stays {profile.email}.</span>
          </div>
        </form>
      </section>

      <section className="gl" style={{ display: 'grid', gap: 14, border: '1px solid var(--bd)', borderRadius: 16, padding: 20 }} aria-label="Change your password">
        <div>
          <h2 style={{ fontSize: 18, margin: 0 }}>Change password</h2>
          <p className="mut" style={{ fontSize: 14, margin: '6px 0 0' }}>Enter your current password, then choose a new one. Locked out instead? Ask your company admin or HQ for a reset link from your profile on the People page.</p>
        </div>
        <form onSubmit={changePassword} style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 14 }}>
            <label className="pf-field"><span>Current password</span>
              <input type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} autoComplete="current-password" required /></label>
            <label className="pf-field"><span>New password (8+ characters)</span>
              <input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" required minLength={8} /></label>
            <label className="pf-field"><span>Repeat new password</span>
              <input type="password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} autoComplete="new-password" required minLength={8} /></label>
          </div>
          <div className="pf-actions">
            <button type="submit" className="pb" disabled={busy === 'password'}>{busy === 'password' ? 'Changing…' : 'Change password'}</button>
          </div>
        </form>
      </section>
      {msg && <p role="status" style={{ color: 'var(--ac)', margin: 0, fontSize: 14 }}>{msg}</p>}
      {err && <p role="alert" style={{ color: 'var(--no)', margin: 0, fontSize: 14 }}>{err}</p>}
    </div>
  );
}
