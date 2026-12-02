import { NextResponse } from 'next/server';
import { reportData, reportKey } from '@/lib/reportsData';

export async function GET(req: Request) {
  const key = reportKey(new URL(req.url).searchParams.get('r') ?? undefined), d = await reportData(key);
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const csv = ['Company,Total,Done,Done %', ...d.companies.map((c) => [q(c.name), c.total, c.done, c.total ? Math.round((c.done / c.total) * 100) : 0].join(',')), '', 'Month,Count', ...d.months.map((m) => `${m.key},${m.n}`)].join('\n');
  return new NextResponse(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="adith-${key}-report.csv"` } });
}
