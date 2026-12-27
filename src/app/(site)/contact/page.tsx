import { pageMetadata } from '@/lib/seo';
import ContactForm from '@/components/ContactForm';
import { companies } from '@/lib/site';

export const metadata = pageMetadata('Contact ADITH — Talk to the Right Team', 'Contact ADITH about services, partnerships, careers or press. Choose what your message is about and we will route it to the right company.', '/contact');

// Contact board: heading and promise on the left, the message panel on the right.
export default function Contact() {
  return (
    <div className="w"><div style={{ display: 'flex', flexWrap: 'wrap', gap: 64, padding: '88px 0 110px', alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 380px' }}>
        <div className="mono kick hd">Contact</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6vw,76px)', lineHeight: 1.02, marginTop: 20, animationDelay: '.1s' }}>Let&rsquo;s talk</h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 480, margin: '24px 0 0', animationDelay: '.2s' }}>Tell us what you need. We route every message to the right company and reply by email.</p>
      </div>
      <div className="panel cpg hd" style={{ flex: '1 1 440px', animationDelay: '.25s' }}><ContactForm companies={companies.map((c) => ({ slug: c.slug, name: c.name, accent: c.accent }))} /></div>
    </div></div>
  );
}
