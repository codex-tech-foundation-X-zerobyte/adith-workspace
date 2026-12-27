import { pageMetadata } from '@/lib/seo';
import GiveawayApp from '@/components/giveaway/GiveawayApp';

export const metadata = pageMetadata('ADITH Waitlist & Giveaway — Launching 10 January 2027', 'Join the ADITH launch waitlist for Sunday 10 January 2027, complete tasks, earn points and pick a card to win airtime.', '/giveaway');

export default function GiveawayPage() { return <GiveawayApp view="home" />; }
