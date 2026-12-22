import GuestJoin from '@/components/GuestJoin';
export const dynamic = 'force-dynamic';
export default function GuestJoinPage() {
  return (
    <main>
      <div className="mono mut">ADITH livestream · Guest speaker</div>
      <h1 style={{ fontSize: 'clamp(30px,5vw,48px)', margin: '14px 0 10px' }}>Join the live discussion</h1>
      <p className="mut" style={{ fontSize: 16, lineHeight: 1.6, maxWidth: 640 }}>
        You were invited as a guest speaker. Camera is optional — with camera off, the audience sees
        your name and profile picture tile and hears your voice.
      </p>
      <div style={{ marginTop: 24 }}><GuestJoin /></div>
    </main>
  );
}
