import Link from 'next/link';
import Logo from '@/components/Logo';

export const metadata = { title: 'Offline' };

// Shown by the service worker when there is no connection.
export default function Offline() {
  return (
    <main style={{ minHeight: '80dvh', display: 'grid', placeItems: 'center', textAlign: 'center' }}>
      <div>
        <div style={{ display: 'flex', justifyContent: 'center' }}><Logo size={40} title="ADITH" /></div>
        <h1 style={{ fontSize: 'clamp(32px,8vw,52px)', marginTop: 24 }}>You are offline</h1>
        <p className="mut" style={{ lineHeight: 1.6, maxWidth: 420, margin: '16px auto 0' }}>
          ADITH Workspace needs a connection for live work. Check your network, then try again — nothing you were doing is lost on the server.
        </p>
        <p style={{ marginTop: 28 }}><Link className="btn pri" href="/">Try again</Link></p>
      </div>
    </main>
  );
}
