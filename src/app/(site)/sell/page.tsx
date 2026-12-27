import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';

export const metadata = pageMetadata('Sell on ADITH — List Your Template in the Marketplace', 'Create a seller account, upload your template for review, and start selling in the ADITH marketplace.', '/sell');
const STEPS = [
  { n: '01', t: 'Create a seller account', p: 'Sign in and complete your seller profile.' },
  { n: '02', t: 'Upload your template', p: 'Add files, a preview link and a price.' },
  { n: '03', t: 'We review it', p: 'Our team checks quality, licence and security.' },
  { n: '04', t: 'Start selling', p: 'Your template appears in the marketplace.' },
];

// Sell board: hero, how it works, and the way in. The design's template form needs a seller account, so templates are added in the seller hub after approval.
export default function Sell() {
  return (
    <div className="w">
      <div style={{ padding: '80px 0 52px' }}>
        <div className="mono kick hd">Sell on ADITH</div>
        <h1 className="hd" style={{ fontSize: 'clamp(40px,5.8vw,76px)', lineHeight: 1.04, marginTop: 20, maxWidth: 900, animationDelay: '.1s' }}>Sell your <span style={{ color: 'var(--ac)' }}>templates</span> to the world</h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 600, margin: '22px 0 0', animationDelay: '.2s' }}>List website and app templates, set your price and reach buyers across the group.</p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 56, paddingBottom: 100, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 360px' }}>
          <div className="mono kick">How it works</div>
          <div style={{ display: 'grid', gap: 26, marginTop: 26 }}>
            {STEPS.map((x) => <div key={x.n} className="rv" style={{ display: 'flex', gap: 18 }}><span className="mono kick">{x.n}</span><div><div style={{ fontSize: 19 }}>{x.t}</div><div className="mut" style={{ fontSize: 15, marginTop: 6, lineHeight: 1.55 }}>{x.p}</div></div></div>)}
          </div>
        </div>
        <div className="card rv" style={{ flex: '1 1 480px', maxWidth: 600, padding: 36, background: 'var(--bg2)' }}>
          <div className="mono kick">Get started</div>
          <h2 style={{ fontSize: 30, lineHeight: 1.15, margin: '14px 0 12px' }}>Ready to list your first template?</h2>
          <p className="mut" style={{ fontSize: 16, lineHeight: 1.6, margin: '0 0 26px' }}>Apply as a seller first. After our team approves your account you add each template in your seller hub, with its files, preview link and price. Every template is reviewed before it goes live.</p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}><Link className="pb pri" style={{ height: 48, padding: '0 26px' }} href="/sell/join">Become a seller</Link><Link className="pb" style={{ height: 48, padding: '0 26px' }} href="/login">Seller sign in</Link></div>
        </div>
      </div>
    </div>
  );
}
