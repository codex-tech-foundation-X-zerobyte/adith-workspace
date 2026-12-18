import { cookies } from 'next/headers';

export type CartLine = { t: string; l: 'standard' | 'extended' };
const NAME = 'mcart', UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// The cart only remembers which template and which licence. Prices always come from the database at checkout.
export async function readCart(): Promise<CartLine[]> {
  try {
    const raw = (await cookies()).get(NAME)?.value; if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>(), out: CartLine[] = [];
    for (const e of list.slice(0, 10)) {
      const x = e as { t?: unknown; l?: unknown };
      if (typeof x?.t === 'string' && UUID.test(x.t) && (x.l === 'standard' || x.l === 'extended') && !seen.has(x.t)) { seen.add(x.t); out.push({ t: x.t.toLowerCase(), l: x.l }); }
    }
    return out;
  } catch { return []; }
}

export async function writeCart(lines: CartLine[]) {
  (await cookies()).set(NAME, JSON.stringify(lines.slice(0, 10)), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/marketplace', maxAge: 60 * 60 * 24 * 14 });
}
export const isUuid = (s: string) => UUID.test(s);
