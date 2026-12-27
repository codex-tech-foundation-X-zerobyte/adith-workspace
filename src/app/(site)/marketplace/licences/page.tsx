import { pageMetadata } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata = pageMetadata('Marketplace Licences — Standard vs Extended | ADITH', 'What you can do with a template you buy on the ADITH marketplace: compare the Standard and Extended licences.', '/marketplace/licences');
const ROWS: [string, string, string][] = [
  ['Use it in one finished project (a website or an app)', 'Yes', 'Yes'],
  ['Use it in up to five finished projects', 'No', 'Yes'],
  ['Use it for a client, for you, or for your own company', 'Yes', 'Yes'],
  ['Charge your own users, customers or subscribers for the finished project', 'No', 'Yes'],
  ['Change the design and the code to fit your project', 'Yes', 'Yes'],
  ['Keep using and updating your finished project for as long as you like', 'Yes', 'Yes'],
  ['Resell, share or give away the template or its source files, changed or not', 'No', 'No'],
  ['Offer the template on a marketplace, a template site or a file-sharing site', 'No', 'No'],
];

export default function Licences() {
  return (
    <div className="w">
      <div style={{ padding: '72px 0 96px', display: 'grid', gap: 34 }}>
        <div className="hd"><span className="mono kick">Marketplace licences</span><h1 style={{ fontSize: 'clamp(38px,5vw,64px)', lineHeight: 1.05, marginTop: 16 }}>Pick the licence that <span className="kick">fits</span></h1>
          <p className="mut" style={{ fontSize: 18, lineHeight: 1.6, maxWidth: 640, margin: '16px 0 0' }}>Every template includes a licence. Compare what each one allows before you buy.</p></div>
        <div style={{ border: '1px solid var(--bd)', borderRadius: 16, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 520, fontSize: 15 }}>
            <caption className="sr" style={{ position: 'absolute', left: -9999 }}>What each licence allows</caption>
            <thead><tr className="mono mut" style={{ fontSize: 11, textAlign: 'left' }}><th scope="col" style={{ padding: '16px 20px' }}>What you can do</th><th scope="col" style={{ padding: '16px 20px' }}>Standard</th><th scope="col" style={{ padding: '16px 20px' }}>Extended</th></tr></thead>
            <tbody>{ROWS.map(([what, a, b]) => <tr key={what} style={{ borderTop: '1px solid var(--bd)' }}><th scope="row" style={{ padding: '14px 20px', fontWeight: 400, textAlign: 'left' }}>{what}</th>{[a, b].map((v, i) => <td key={i} style={{ padding: '14px 20px', color: v === 'Yes' ? 'var(--ac)' : 'var(--mut)' }}>{v}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <div className="card" style={{ display: 'grid', gap: 12 }}>
          <h2 style={{ fontSize: 24 }}>Who gives you the licence</h2>
          <p className="mut" style={{ margin: 0, lineHeight: 1.7 }}>The seller who made the template is the licensor: they keep ownership of their work and license it to you, on these terms, when your payment goes through. ADITH runs the marketplace and takes the payment, but does not own the templates and is not a party to the licence. Each purchase comes with a licence code that proves what you bought and which licence you hold.</p>
          <p className="mut" style={{ margin: 0, lineHeight: 1.7 }}>Sellers confirm that they own the rights to what they list. If you find a template that copies someone else&apos;s work, <Link href="/contact" style={{ textDecoration: 'underline' }}>tell us</Link> and we will look into it. Support for a template is the seller&apos;s to give; you can message them from the template page before you buy.</p>
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}><div><h2 style={{ fontSize: 26 }}>Ready to find a template?</h2><p className="mut" style={{ margin: '6px 0 0' }}>Browse website and app templates from ADITH and independent creators.</p></div><Link className="pb pri" href="/marketplace" style={{ marginLeft: 'auto' }}>Browse marketplace</Link></div>
      </div>
    </div>);
}
