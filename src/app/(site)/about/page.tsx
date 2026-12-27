import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import { companies } from '@/lib/site';

export const metadata = pageMetadata('About ADITH — Advancing Digital Innovation Through Humanity', 'ADITH is a group of three companies — Sephry Tech Corp, Sterling Technologies and Rizzbase — working together, connected where it helps and separate where it matters.', '/about');
const LETTERS = [
  { k: 'A', t: 'Advancing', p: 'Moving every company, team and client forward together.' },
  { k: 'D', t: 'Digital', p: 'Building on modern, secure technology from the start.' },
  { k: 'I', t: 'Innovation', p: 'Trying better ways of working and proving them in practice.' },
  { k: 'TH', t: 'Through Humanity', p: 'Keeping people at the centre of every decision.' },
];
const VARS = ['--ca', '--cb', '--cc'];
const H2 = { fontSize: 'clamp(32px,4.2vw,50px)', lineHeight: 1.1, marginTop: 14, maxWidth: 760 } as const;

// About board: hero, what the name means, group structure, leadership, careers call to action.
export default function About() {
  return (
    <>
      <div className="w"><div style={{ padding: '88px 0 80px' }}>
        <div className="mono kick hd">About ADITH</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.6vw,88px)', lineHeight: 1.02, marginTop: 20, maxWidth: 960, animationDelay: '.1s' }}>Advancing Digital Innovation Through <span style={{ color: 'var(--ac)' }}>Humanity</span></h1>
        <p className="hd mut" style={{ fontSize: 20, lineHeight: 1.6, maxWidth: 640, margin: '26px 0 0', animationDelay: '.2s' }}>ADITH brings three companies together under one belief: technology earns its place by serving people.</p>
      </div></div>

      <div className="w"><div style={{ borderTop: '1px solid var(--bd)', padding: '80px 0 20px' }}>
        <div className="rv"><div className="mono kick">What the name means</div><h2 style={H2}>Four ideas in one name.</h2></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))', gap: 16, marginTop: 48 }}>
          {LETTERS.map((l) => (
            <div key={l.k} className="card rv"><div className="big">{l.k}</div><h3 style={{ fontSize: 24, marginTop: 30 }}>{l.t}</h3><p className="mut" style={{ fontSize: 15, lineHeight: 1.55, margin: '10px 0 0' }}>{l.p}</p></div>))}
        </div>
      </div></div>

      <div className="sec0"><div className="w">
        <div className="rv"><div className="mono kick">How the group is organised</div><h2 style={H2}>One group. Three companies. Each with its own floor.</h2></div>
        <div className="rv" style={{ marginTop: 64, textAlign: 'center' }}><div className="card" style={{ display: 'inline-block', padding: '18px 40px' }}><div className="mono kick">Group</div><h3 style={{ fontSize: 26, marginTop: 6 }}>ADITH</h3></div></div>
        <div className="kids"><div className="kidg">
          {companies.map((c, i) => (
            <div key={c.slug} className="kid card rv" style={{ textAlign: 'center' }}><i className="dot" style={{ background: `var(${VARS[i]})` }} /><h3 style={{ fontSize: 22, marginTop: 12 }}>{c.name}</h3><p className="mut" style={{ fontSize: 14, margin: '8px 0 0' }}>Company {'ABC'[i]}</p></div>))}
        </div></div>
      </div></div>

      <div className="sec0 band"><div className="w">
        <div className="rv"><div className="mono kick">Leadership</div><h2 style={H2}>The people behind the group.</h2></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16, marginTop: 48 }}>
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="card rv" style={{ background: 'var(--bg)' }}><div aria-hidden="true" style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--bd)' }} /><h3 style={{ fontSize: 20, marginTop: 22 }}>Name to be announced</h3><p className="mut" style={{ fontSize: 14, margin: '6px 0 0' }}>Title to be announced</p></div>))}
        </div>
      </div></div>

      <div className="sec0"><div className="w"><div className="rv card" style={{ padding: '64px 32px', textAlign: 'center', background: 'var(--bg2)' }}>
        <h2 style={{ fontSize: 'clamp(32px,4.4vw,52px)', lineHeight: 1.1 }}>Come and work with us.</h2>
        <p className="mut" style={{ fontSize: 18, margin: '16px auto 30px', maxWidth: 460 }}>Open roles across all three companies.</p>
        <Link className="btn pri" style={{ height: 46, padding: '0 28px' }} href="/careers">View careers</Link>
      </div></div></div>
    </>
  );
}
