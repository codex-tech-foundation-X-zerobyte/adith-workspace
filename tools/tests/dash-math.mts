// Run: npx tsx tools/tests/dash-math.mts   (from the project folder)
import { naira, nairaShort, pctText, bytesText, minutesText, spikes, analyse, sumPeriods, asRange, lagosDay, type Bucket, type Summary } from '../../src/lib/dashMath.ts';
let pass = 0, fail = 0;
const t = (name: string, ok: boolean, got?: unknown) => { if (ok) pass++; else { fail++; console.log('FAIL', name, got ?? ''); } };

t('naira whole', naira(123456700) === '₦1,234,567', naira(123456700));
t('naira with kobo', naira(123456789) === '₦1,234,567.89', naira(123456789));
t('naira kobo padded', naira(100005) === '₦1,000.05', naira(100005));
t('naira zero', naira(0) === '₦0', naira(0));
t('naira null is a dash', naira(null) === '–' && naira(NaN) === '–');
t('naira negative', naira(-250000) === '-₦2,500', naira(-250000));
t('naira short', nairaShort(120000000) === '₦1.2M' && nairaShort(4500000) === '₦45K' && nairaShort(90000) === '₦900' && nairaShort(1000000000000) === '₦10B', [nairaShort(120000000), nairaShort(4500000), nairaShort(90000)]);
t('pct', pctText(1) === '100%' && pctText(0.9995) === '99.95%' && pctText(0.5) === '50%' && pctText(null) === '–', [pctText(1), pctText(0.9995), pctText(0.5)]);
t('bytes', bytesText(0) === '0 B' && bytesText(1536) === '1.5 KB' && bytesText(450_000_000) === '429 MB' && bytesText(null) === '–', [bytesText(1536), bytesText(450_000_000)]);
t('minutes', minutesText(0) === 'none' && minutesText(6) === '6 min' && minutesText(135) === '2 h 15 min', [minutesText(6), minutesText(135)]);
t('range falls back to 24h', asRange('7d') === '7d' && asRange('30d') === '30d' && asRange('x') === '24h' && asRange(undefined) === '24h');

const hours = (vals: (number | null)[], failedAt: number[] = []): Bucket[] => vals.map((v, i) => ({ bucket: new Date(Date.UTC(2026, 11, 18, i, 0)).toISOString(), avg_ms: v, p95_ms: v, max_ms: v, ok_n: v == null ? 0 : 12, failed_n: failedAt.includes(i) ? 1 : 0 }));
const steady = hours(Array(24).fill(120));
t('steady has no spikes', spikes(steady).length === 0);
const spiky = hours([...Array(19).fill(120), 900, 120, 1200, 120, 120]);
t('two spikes found', spikes(spiky).length === 2, spikes(spiky).length);
t('small bumps are not spikes', spikes(hours([100, 100, 100, 100, 260, 100, 100])).length === 0);
t('too little data gives no spikes', spikes(hours([100, 5000])).length === 0);

const S = (o: Partial<Summary> = {}): Summary => ({ checks_24h: 288, up_24h: 1, up_7d: 1, up_30d: 0.999, avg_ms: 130, p95_ms: 210, avg_prev_ms: 130, downtime_min_30d: 0, ...o });
t('no checks yet is explained', analyse(S({ checks_24h: 0 }), []).tone === 'none' && analyse(null, []).verdict.includes('No checks yet'));
const calm = analyse(S(), steady);
t('healthy and steady', calm.tone === 'good' && calm.verdict === 'Healthy: fast and steady, no spikes.', calm.verdict);
const brief = analyse(S(), spiky);
t('healthy with brief spikes names the hours', brief.tone === 'good' && /two brief spikes|2 brief spikes/.test(brief.verdict) && /at .*(pm|am)/.test(brief.verdict), brief.verdict);
const down = analyse(S({ up_24h: 0.8 }), hours([...Array(22).fill(120), null, null], [22, 23]));
t('low uptime is bad', down.tone === 'bad' && down.verdict.startsWith('Not healthy'), down.verdict);
const some = analyse(S({ up_24h: 0.99 }), hours(Array(24).fill(120), [5]));
t('a failed check makes it a warning', some.tone === 'warn' && some.verdict.includes('1 failed check') && !some.verdict.includes('checks'), some.verdict);
const recovered = analyse(S({ up_24h: 0.9063 }), hours(Array(24).fill(120), [5, 6, 7]), { ok: true });
t('latest pass beats old failures', recovered.tone === 'good' && recovered.verdict.startsWith('Healthy') && recovered.lines.some((l) => l.includes('recovered')), recovered.verdict);
const stillDown = analyse(S({ up_24h: 0.99 }), hours(Array(24).fill(120), [23]), { ok: false });
t('latest failure is down now', stillDown.tone === 'bad' && stillDown.verdict.startsWith('Down'), stillDown.verdict);
t('faster / slower than yesterday', analyse(S({ avg_ms: 100, avg_prev_ms: 200 }), steady).lines.some((l) => l.includes('50% faster')) && analyse(S({ avg_ms: 300, avg_prev_ms: 200 }), steady).lines.some((l) => l.includes('50% slower')) && analyse(S({ avg_ms: 205, avg_prev_ms: 200 }), steady).lines.some((l) => l.includes('About the same')));
t('no yesterday means no comparison line', !analyse(S({ avg_prev_ms: null }), steady).lines.some((l) => l.includes('day before')));
t('slowest hour is in Lagos time (UTC+1)', analyse(S(), hours([100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 400])).lines.some((l) => l.includes('Slowest hour: 12am')), analyse(S(), spiky).lines.join('|'));

const rows = [{ day: '2026-12-01', v: 5 }, { day: '2026-12-14', v: 7 }, { day: '2026-12-17', v: 11 }, { day: '2026-12-18', v: 13 }, { day: '2026-12-19', v: 17 }, { day: '2026-11-30', v: 100 }, { day: '2026-12-20', v: 1000 }];
const p = sumPeriods(rows, '2026-12-19', (r) => r.v);
t('today', p.today === 17, p);
t('week runs Monday to today (14 Dec is Monday)', p.week === 7 + 11 + 13 + 17, p);
t('month runs from the 1st to today, nothing from the future', p.month === 5 + 7 + 11 + 13 + 17, p);
t('lagos day rolls over at midnight Lagos, not UTC', lagosDay(Date.UTC(2026, 11, 18, 23, 30)) === '2026-12-19' && lagosDay(Date.UTC(2026, 11, 18, 22, 59)) === '2026-12-18', [lagosDay(Date.UTC(2026, 11, 18, 23, 30))]);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
