import Link from 'next/link';
import Logo from '@/components/Logo';
import ThemeButton from '@/components/ws/ThemeButton';

// Sign-in board frame: logo and theme switch on top, a centred box below.
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="cpg" style={{ minHeight: '100vh' }}>
      <div className="w"><div style={{ display: 'flex', alignItems: 'center', height: 68 }}>
        <Link className="logo" href="/"><Logo size={22} />ADITH</Link>
        <div style={{ flex: 1 }} /><ThemeButton />
      </div></div>
      <div className="w" style={{ padding: '56px 0 110px' }}><div className="box hd">{children}</div></div>
    </div>
  );
}
