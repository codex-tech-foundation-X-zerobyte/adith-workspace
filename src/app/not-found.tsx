import Link from 'next/link';
import Logo from '@/components/Logo';
import ThemeButton from '@/components/ws/ThemeButton';

// 404 board.
export default function NotFound() {
  return (
    <div className="cpg" style={{ minHeight: '100vh' }}>
      <div className="w"><div style={{ display: 'flex', alignItems: 'center', height: 68 }}><Link className="logo" href="/"><Logo size={22} />ADITH</Link><div style={{ flex: 1 }} /><ThemeButton /></div></div>
      <div className="w" style={{ padding: '110px 0', textAlign: 'center' }}>
        <div className="mono kick">404</div>
        <h1 style={{ fontSize: 'clamp(44px,6.4vw,84px)', lineHeight: 1.03, margin: '20px auto 0', maxWidth: 800 }}>This floor <span style={{ color: 'var(--ac)' }}>doesn&rsquo;t exist</span></h1>
        <p className="mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 480, margin: '22px auto 34px' }}>The page you are looking for has moved or never existed. Let us take you back to the lobby.</p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}><Link className="btn pri" href="/">Back to home</Link><Link className="btn" href="/contact">Contact us</Link></div>
      </div>
    </div>
  );
}
