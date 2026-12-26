// The maintenance estimate's weekly step: weight holding flat lets the
// 3-week reading replace the estimate in full; a moving weight still steps.
import { describe, it, expect } from 'vitest';
import { rawMaintenance, nextEstimate, estimateStep, EST_FLAT_LB_PER_WEEK } from '../src/App.jsx';

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// 21 days ending the day before `today`: intake every day but every 3rd,
// a weigh-in every day on a straight line at lbPerWeek.
function data(today, { kcal, lbPerWeek, startLb = 165 }) {
  const intakeByDate = {}, log = [];
  for (let i = 0; i < 21; i++) {
    const d = addDays(today, -21 + i);
    if (i % 3 !== 2) intakeByDate[d] = kcal;
    log.push({ date: d, weight: +(startLb + (lbPerWeek / 7) * i).toFixed(3) });
  }
  return { log, intakeByDate, statusByDate: {}, today };
}
const today = '2026-12-21';
const applied = (estimate, estimate_raw) => ({ action: 'apply', estimate, estimate_raw });

describe('weight holding flat: the reading replaces the estimate', () => {
  it('eating 2,711 and holding 165: the estimate goes straight to it, not 30% of the way', () => {
    const raw = rawMaintenance(data(today, { kcal: 2711, lbPerWeek: 0 }));
    expect(Math.round(raw.raw)).toBe(2711);
    const step = estimateStep({ firstData: false, last: applied(2237, 2057), prior: 2237, raw });
    expect(step).toBe('flat');
    expect(Math.round(nextEstimate(2237, raw.raw, step))).toBe(2711); // was 2,237 + 30% = 2,379
    expect(Math.round(nextEstimate(2237, raw.raw, null))).toBe(2379);
  });
  it('the line within ±0.25 lb a week counts as flat; past it, the normal step', () => {
    expect(EST_FLAT_LB_PER_WEEK).toBe(0.25);
    const at = (lbPerWeek) => estimateStep({ firstData: false, last: applied(2417, 2345), prior: 2417, raw: rawMaintenance(data(today, { kcal: 2700, lbPerWeek })) });
    expect(at(0.2)).toBe('flat');
    expect(at(-0.2)).toBe('flat');
    expect(at(0.5)).not.toBe('flat');
    expect(at(-0.5)).not.toBe('flat');
  });
  it('a weight step-up still gets the damped step: gaining 1.09 lb a week on 2,604 reads 2,059', () => {
    const raw = rawMaintenance(data('2026-12-14', { kcal: 2604, lbPerWeek: 1.09, startLb: 163 }));
    expect(Math.round(raw.raw)).toBe(2059);
    const step = estimateStep({ firstData: false, last: applied(2417, 2345), prior: 2417, raw });
    expect(step).toBe('agree'); // last week's reading was under the estimate too
    expect(Math.round(nextEstimate(2417, raw.raw, step))).toBe(2238); // 50% of the way, not to 2,059
  });
  it('not the week after an Adjust: your number sticks', () => {
    const raw = rawMaintenance(data(today, { kcal: 2300, lbPerWeek: 0 }));
    const step = estimateStep({ firstData: false, last: { action: 'adjust', estimate: 2150, estimate_raw: 2300 }, prior: 2150, raw });
    expect(step).toBe(null);
    expect(Math.round(nextEstimate(2150, raw.raw, step))).toBe(2195);
  });
  it('the first estimate from your data still replaces the starting guess', () => {
    const raw = rawMaintenance(data(today, { kcal: 2700, lbPerWeek: 0.6 }));
    expect(estimateStep({ firstData: true, last: null, prior: 2500, raw })).toBe('first');
  });
  it('not enough data: no step, the estimate stays', () => {
    const d = data(today, { kcal: 2700, lbPerWeek: 0 });
    d.log = d.log.slice(0, 5);
    const raw = rawMaintenance(d);
    expect(raw.raw).toBe(null);
    expect(estimateStep({ firstData: false, last: applied(2417, 2345), prior: 2417, raw })).toBe(null);
    expect(nextEstimate(2417, raw.raw, null)).toBe(2417);
  });
});
