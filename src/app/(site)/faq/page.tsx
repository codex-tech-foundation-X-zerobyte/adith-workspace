import { pageMetadata } from '@/lib/seo';
import FaqBoard, { type Cat } from '@/components/FaqBoard';

export const metadata = pageMetadata('ADITH FAQ — Companies, Careers & Contact', 'Answers about ADITH: what the name means, how the three companies relate, careers, and how to contact the right team.', '/faq');
// Draft answers written from how the site works today. Review the wording before launch.
const CATS: Cat[] = [
  { name: 'General', items: [
    { q: 'What is ADITH?', a: 'ADITH stands for Advancing Digital Innovation Through Humanity. It is a group of three companies working together.' },
    { q: 'How are the three companies related?', a: 'Each company runs independently with its own people, projects and clients. ADITH connects them where it helps and nowhere else.' },
    { q: 'How do I contact the right team?', a: 'Use the contact form, choose what your message is about and pick a company. If you are not sure, choose Not sure and we will route it.' }] },
  { name: 'Careers', items: [
    { q: 'How do I apply for a role?', a: 'Open the Careers page, select a role, add your details and your CV, then take a short interview with our AI interviewer. If you reach the pass mark your application is submitted and you receive a reference. It takes about 15 minutes.' },
    { q: 'Who sees my application?', a: 'Only the people who manage hiring at that company can read it.' },
    { q: 'Can I apply without a listed role?', a: 'Not yet. Send us a message through the contact form and the right team will reply.' }] },
  { name: 'Clients', items: [
    { q: 'How do I start a project?', a: 'Use the contact form and choose Start a project. Tell us what you need and we will reply by email.' },
    { q: 'Which company will I work with?', a: 'You can choose a company when you contact us. If you are not sure, we will match you with the right one.' }] },
  { name: 'Marketplace', items: [
    { q: 'How do I become a seller?', a: 'Apply on the Sell page. Our team reviews every seller. Once you are approved you can add templates in your seller hub.' },
    { q: 'Are templates reviewed?', a: 'Yes. Every template is checked by our team before it appears in the marketplace.' }] },
];

export default function Faq() {
  return (
    <div className="w">
      <div style={{ padding: '88px 0 48px' }}>
        <div className="mono kick hd">FAQ</div>
        <h1 className="hd" style={{ fontSize: 'clamp(44px,6.4vw,80px)', lineHeight: 1.02, marginTop: 20, animationDelay: '.1s' }}>Questions, <span style={{ color: 'var(--ac)' }}>answered</span></h1>
        <p className="hd mut" style={{ fontSize: 19, lineHeight: 1.6, maxWidth: 560, margin: '24px 0 0', animationDelay: '.2s' }}>Quick answers for clients, applicants and marketplace buyers and sellers.</p>
      </div>
      <FaqBoard cats={CATS} />
    </div>
  );
}
