// After a change in what you eat, the estimate leaves out the weeks the
// scale takes to settle; a week with too few logged days pauses it.
import { describe, it, expect } from 'vitest';
import { intakeShift, estimateWindowStart, estimateMinimums, rawMaintenance, estimateStep, estimateWindowNote } from '../src/App.jsx';

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// kcal(i, date) per day for the `n` days before `today` (null = not logged); a weigh-in every day.
function build(today, n, kcal, lb = () => 165) {
  const intakeByDate = {}, log = [];
  for (let i = 0; i < n; i++) {
    const d = addDays(today, -n + i), k = kcal(i, d);
    if (k != null) intakeByDate[d] = k;
    log.push({ date: d, weight: lb(i) });
  }
  return { intakeByDate, statusByDate: {}, log };
}
const MON = '2026-11-23'; // the week before: Nov 16–22

describe('what counts as a change in what you ate', () => {
  it('a week 300 above the 2 weeks before (2,445 → 2,751): changed', () => {
    const { intakeByDate } = build(MON, 21, (i) => (i < 14 ? 2445 : 2751));
    const s = intakeShift({ intakeByDate, statusByDate: {}, monday: MON });
    expect(Math.round(s.week.avg)).toBe(2751);
    expect(Math.round(s.before.avg)).toBe(2445);
    expect(s.shifted).toBe(true);
  });
  it('150 above: not a change; 200 below: a change', () => {
    expect(intakeShift({ intakeByDate: build(MON, 21, (i) => (i < 14 ? 2500 : 2650)).intakeByDate, statusByDate: {}, monday: MON }).shifted).toBe(false);
    expect(intakeShift({ intakeByDate: build(MON, 21, (i) => (i < 14 ? 2500 : 2300)).intakeByDate, statusByDate: {}, monday: MON }).shifted).toBe(true);
  });
  it('a week with only 3 logged days can’t show a change', () => {
    const { intakeByDate } = build(MON, 21, (i) => (i < 14 ? 2445 : i < 17 ? 3000 : null));
    expect(intakeShift({ intakeByDate, statusByDate: {}, monday: MON }).shifted).toBe(false);
  });
  it('a day you unticked doesn’t count toward it', () => {
    const { intakeByDate } = build(MON, 21, (i) => (i < 14 ? 2445 : 2751));
    const statusByDate = {};
    for (let i = 14; i < 18; i++) statusByDate[addDays(MON, -21 + i)] = false;
    expect(intakeShift({ intakeByDate, statusByDate, monday: MON }).shifted).toBe(false);
  });
});

describe('where the estimate starts reading', () => {
  const { intakeByDate } = build('2026-12-21', 42, (i) => (i < 21 ? 2445 : 2751)); // change the week of Nov 30
  it('the week the change shows in and the next are left out: from Dec 14', () => {
    const w = estimateWindowStart({ intakeByDate, statusByDate: {}, today: '2026-12-21' });
    expect(w).toMatchObject({ changedFrom: '2026-11-30', from: '2026-12-14', was: 2445, now: 2751 });
  });
  it('once the change is older than the 3-week window, nothing is left out', () => {
    const later = { ...intakeByDate };
    for (let i = 0; i < 21; i++) later[addDays('2026-12-21', i)] = 2751;
    expect(estimateWindowStart({ intakeByDate: later, statusByDate: {}, today: '2027-01-11' })).toBe(null);
  });
  it('a shorter window needs proportionally fewer days: 7 days → 4 logged, 3 weigh-ins', () => {
    expect(estimateMinimums(7)).toEqual({ included: 4, weighIns: 3, covered: 5 });
    expect(estimateMinimums(14)).toEqual({ included: 7, weighIns: 6, covered: 10 });
    expect(estimateMinimums(21)).toEqual({ included: 10, weighIns: 8, covered: 14 });
  });
  it('7 days after the skip: a reading; fewer: none, the estimate holds', () => {
    const d = build('2026-12-21', 30, () => 2700);
    const r7 = rawMaintenance({ ...d, today: '2026-12-21', from: '2026-12-14' });
    expect(r7.windowDays).toBe(7);
    expect(Math.round(r7.raw)).toBe(2700);
    const r6 = rawMaintenance({ ...d, today: '2026-12-21', from: '2026-12-15' });
    expect(r6.raw).toBe(null);
  });
  it('a flat weight on a 7-day window still takes the normal step: a week is too noisy to trust in full', () => {
    const d = build('2026-12-21', 30, () => 2700);
    const r = rawMaintenance({ ...d, today: '2026-12-21', from: '2026-12-14' });
    expect(estimateStep({ firstData: false, last: { action: 'apply', estimate: 2400, estimate_raw: 2500 }, prior: 2400, raw: r })).not.toBe('flat');
    const full = rawMaintenance({ ...d, today: '2026-12-21' });
    expect(estimateStep({ firstData: false, last: { action: 'apply', estimate: 2400, estimate_raw: 2500 }, prior: 2400, raw: full })).toBe('flat');
  });
});

describe('a week with under 4 logged days pauses the check-in', () => {
  it('2 logged days last week (Christmas): paused, the estimate stays', () => {
    const d = build('2026-12-28', 21, (i) => (i < 14 || i === 14 || i === 15 ? 2700 : null));
    const r = rawMaintenance({ ...d, today: '2026-12-28' });
    expect(r.paused).toBe(true);
    expect(r.raw).toBe(null);
    expect(r.lastWeekDays).toBe(2);
    expect(estimateWindowNote({ raw: r, estimate: 2695, today: '2026-12-28', window: null }))
      .toBe('Last week had only 2 fully logged days, too few to tell whether your eating changed, so your maintenance estimate stays at 2,695 this week. Logging 4 or more days lets next week\'s check-in update it.');
  });
  it('4 logged days: read as normal', () => {
    const d = build('2026-12-28', 21, (i) => (i < 14 || i % 7 < 4 ? 2700 : null));
    const r = rawMaintenance({ ...d, today: '2026-12-28' });
    expect(r.paused).toBeFalsy();
    expect(Math.round(r.raw)).toBe(2700);
  });
});

describe('what the check-in says', () => {
  const window = { changedFrom: '2026-11-16', from: '2026-11-30', was: 2445, now: 2751 };
  it('inside the skip', () => {
    expect(estimateWindowNote({ raw: { raw: null, windowDays: 0 }, estimate: 2626, today: '2026-11-23', window }))
      .toBe('Your eating changed the week of Nov 16 (2,445 to 2,751 kcal a day). The scale takes 1–2 weeks to settle after a change like that, so your maintenance estimate stays at 2,626 and starts again from Nov 30.');
  });
  it('reading from the shorter window after it', () => {
    expect(estimateWindowNote({ raw: { raw: 2859, windowDays: 7 }, estimate: 2696, today: '2026-12-07', window }))
      .toBe('Your eating changed the week of Nov 16 (2,445 to 2,751 kcal a day). The scale takes 1–2 weeks to settle after that, so this reads only the 7 days since Nov 30.');
  });
  it('a full window again: nothing to say', () => {
    expect(estimateWindowNote({ raw: { raw: 2695, windowDays: 21 }, estimate: 2695, today: '2026-12-21', window })).toBe(null);
  });
});
