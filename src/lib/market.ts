import { randomBytes } from 'node:crypto';

export const CATEGORIES: Record<string, string> = { website: 'Website', app: 'Mobile app', dashboard: 'Dashboard', landing: 'Landing page', kit: 'UI kit', component: 'Component', other: 'Other' };
// Prices are stored in the smallest unit (kobo) and shown in Naira. Paystack charges in the same unit, so no conversion is ever needed.
export const CURRENCY = 'NGN';
export const SYMBOL = '\u20A6';
export const price = (cents: number) => (cents === 0 ? 'Free' : `${SYMBOL}${(cents / 100).toLocaleString('en-NG', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`);
export const LICENCES: Record<string, string> = { standard: 'Standard', extended: 'Extended' };
export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
// a readable address plus 4 random characters, so two sellers can use the same title
export const uniqueSlug = (s: string) => `${slugify(s) || 'item'}-${randomBytes(2).toString('hex')}`;
export const STATUS_LABEL: Record<string, string> = { draft: 'Draft', submitted: 'In review', approved: 'Live', rejected: 'Needs changes', delisted: 'Removed' };
