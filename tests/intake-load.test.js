// The check-in must load enough of the food log to keep seeing a change in
// what you ate for as long as it can affect the estimate. With 35 days, a
// change dropped out of view in its 5th week and water weight read as fat.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { INTAKE_LOAD_DAYS, estimateWindowStart, rawMaintenance, sbLoadIntakeRange } from '../src/App.jsx';

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const CHANGE = '2026-11-16'; // a Monday
// Eats `before` until the change and `after` from it; real maintenance
// `real`; `water` lb come on (or off) over the first 14 days.
function person({ before, after, real, water, lb }) {
  const intake = {}, log = [];
  for (let k = -70; k < 70; k++) {
    const d = addDays(CHANGE, k), n = Math.max(0, k + 1);
    intake[d] = k < 0 ? before : after;
    log.push({ date: d, weight: lb + (n * (after - real)) / 3500 + water * Math.min(1, n / 14) });
  }
  return { intake, log };
}
// What the check-in reads on `today` with `days` of food log loaded.
function reading({ intake, log }, today, days, missing = []) {
  const intakeByDate = Object.fromEntries(Object.entries(intake).filter(([d]) => d >= addDays(today, -days) && d <= today && !missing.includes(d)));
  const w = estimateWindowStart({ intakeByDate, statusByDate: {}, today });
  return { noticed: !!w, raw: rawMaintenance({ log, intakeByDate, statusByDate: {}, today, from: w?.from || null }).raw };
}
const cut = person({ before: 2700, after: 2400, real: 2700, water: -2.5, lb: 180 });
const more = person({ before: 2450, after: 2750, real: 2750, water: 2.4, lb: 165 });
const TUE = '2026-12-15'; // day 29

describe('a change 4 weeks ago, checked in on a Tuesday', () => {
  it('a cut from 2,700 to 2,400: still noticed, reads the real 2,700 (was 2,805)', () => {
    const r = reading(cut, TUE, INTAKE_LOAD_DAYS);
    expect(r.noticed).toBe(true);
    expect(Math.abs(r.raw - 2700)).toBeLessThan(1);
  });
  it('300 more a day: reads the real 2,750 (was 2,649)', () => {
    expect(Math.abs(reading(more, TUE, INTAKE_LOAD_DAYS).raw - 2750)).toBeLessThan(1);
  });
  it('on the Monday, with a day unlogged in the oldest week: still noticed', () => {
    expect(reading(more, '2026-12-14', INTAKE_LOAD_DAYS, ['2026-11-10']).noticed).toBe(true);
  });
});

it('any day in the 8 weeks after a change reads the same as with the whole log loaded', () => {
  for (const p of [cut, more]) for (let k = 0; k < 56; k++) {
    const today = addDays(CHANGE, k);
    expect(reading(p, today, INTAKE_LOAD_DAYS), today).toEqual(reading(p, today, 1000));
  }
});

describe('loading the food log in pages', () => {
  afterEach(() => vi.unstubAllGlobals());
  const session = { user: { id: 'u1' }, access_token: 't' };
  // A server that never returns more than 1,000 rows, like Supabase's default.
  const server = (total) => vi.fn(async (url) => {
    const q = new URL(url).searchParams;
    const from = Number(q.get('offset') || 0), n = Math.min(1000, Number(q.get('limit') || 1000));
    return { ok: true, json: async () => Array.from({ length: Math.max(0, Math.min(n, total - from)) }, (_, i) => ({ row: from + i })) };
  });
  it.each([0, 499, 500, 1000, 1234])('%i rows: all of them, each once', async (total) => {
    vi.stubGlobal('fetch', server(total));
    const rows = await sbLoadIntakeRange(session, '2026-10-27', TUE);
    expect(rows.map((r) => r.row)).toEqual(Array.from({ length: total }, (_, i) => i));
  });
  it('a failed page fails the load rather than returning part of the log', async () => {
    const ok = server(1234);
    vi.stubGlobal('fetch', vi.fn(async (url) => (url.includes('offset=500') ? { ok: false, status: 500 } : ok(url))));
    await expect(sbLoadIntakeRange(session, '2026-10-27', TUE)).rejects.toThrow('500');
  });
});
