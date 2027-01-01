// The RepReport block's dates (docs/nutrition-rules.md, section 7). RepReport's
// tests/block-dates.test.js runs the same blockDates cases.
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { blockDates, validGoal, goalAsOf, blockWeekOn, dietBreakNote, MonthSheet } from "../src/App.jsx";

// The owner's block on Jan 1, 2027: 5 sessions a week, planned Nov 30 – Jan 3
// with the deload from Dec 28; week 4 stretched over Christmas.
const wk = (left, first, logged = 5 - left) => ({ total: 5, left, logged, first });
const progress = (o = {}) => ({
  start: '2026-11-30', deloadIdx: 4, lastLogged: '2026-12-31',
  sessions: [wk(0, '2026-12-01'), wk(0, '2026-12-07'), wk(0, '2026-12-15'), wk(1, '2026-12-22'), wk(5, null)], ...o,
});

describe('blockDates: the block follows the sessions done', () => {
  it('one hard session left on Jan 1: deload about Jan 3 to Jan 9, not Dec 28', () => {
    const d = blockDates(progress(), '2027-01-01');
    expect(d.deloadStart).toBe('2027-01-03');
    expect(d.end).toBe('2027-01-09');
    expect(d.deloadBegun).toBe(false);
    expect(d.weekStarts).toEqual(['2026-12-01', '2026-12-07', '2026-12-15', '2026-12-22', '2027-01-03']);
  });
  it('the last hard session done Jan 5: deload from Jan 6, then sliding until it starts', () => {
    const p = progress({ lastLogged: '2027-01-05' });
    p.sessions[3] = wk(0, '2026-12-22');
    expect(blockDates(p, '2027-01-05').deloadStart).toBe('2027-01-06');
    expect(blockDates(p, '2027-01-08').deloadStart).toBe('2027-01-08');
  });
  it('the first deload session logged: its real date stands', () => {
    const p = progress({ lastLogged: '2027-01-07' });
    p.sessions[3] = wk(0, '2026-12-22'); p.sessions[4] = wk(4, '2027-01-07');
    const d = blockDates(p, '2027-01-10');
    expect([d.deloadStart, d.deloadBegun]).toEqual(['2027-01-07', true]);
  });
  it('on schedule: the planned dates, before the start and after an early finish to the week', () => {
    const none = { start: '2027-01-04', deloadIdx: 4, lastLogged: null, sessions: Array.from({ length: 5 }, () => wk(5, null)) };
    const d = blockDates(none, '2027-01-01');
    expect([d.start, d.deloadStart, d.end]).toEqual(['2027-01-04', '2027-02-01', '2027-02-07']);
    // week 1 finished by Friday: week 2 still counts from Monday
    const fri = { ...none, lastLogged: '2027-01-08', sessions: [wk(0, '2027-01-04'), ...none.sessions.slice(1)] };
    expect(blockDates(fri, '2027-01-08').deloadStart).toBe('2027-02-01');
  });
  it('skipped sessions take no days', () => {
    const p = progress({ lastLogged: '2026-12-23' });
    p.sessions[3] = wk(0, '2026-12-22', 2); // DELOAD NOW after 2 of 5
    expect(blockDates(p, '2026-12-23').deloadStart).toBe('2026-12-25');
  });
});

const saved = (p = progress()) => ({
  primaryGoal: "strength", focus: { emphasize: [], primary: [], maintain: ["chest"] }, mainLifts: [],
  block: { start: "2026-11-30", weeks: 5, deloadStart: "2026-12-28", end: "2027-01-03", progress: p },
});

describe("what Meal Prep shows", () => {
  afterEach(() => vi.useRealTimers());
  it("estimates again from today, not from when RepReport saved", () => {
    const g = validGoal(saved());
    expect(goalAsOf(g, "2027-01-01").block.deloadStart).toBe("2027-01-03");
    expect(goalAsOf(g, "2027-01-04").block.deloadStart).toBe("2027-01-06");
  });
  it("no progress, or a malformed one: the saved dates stand", () => {
    for (const p of [undefined, {}, progress({ start: "x" }), progress({ sessions: [{ total: 0 }] })]) {
      const b = goalAsOf(validGoal(saved(p === undefined ? null : p)), "2027-01-01").block;
      expect([b.deloadStart, b.end, blockWeekOn(b, "2026-12-30")]).toEqual(["2026-12-28", "2027-01-03", 5]);
    }
    expect(goalAsOf(null, "2027-01-01")).toBe(null);
  });
  it("the calendar: Dec 28–31 is week 4, the deload runs Jan 3–9", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2027, 0, 1, 12));
    const html = renderToStaticMarkup(<MonthSheet selectedDate="2027-01-01" dietPhases={[]} presets={[]}
      trainingGoal={goalAsOf(validGoal(saved()), "2027-01-01")} />);
    // the January sheet runs Dec 28 – Feb 7
    const marks = [...html.matchAll(/>(W\d|DL)</g)].map((m) => m[1]);
    expect(marks).toEqual([...Array(6).fill("W4"), ...Array(7).fill("DL")]);
  });
  it("the diet-break note says about", () => {
    const phase = { phase_type: "deficit", phase_name: "Cut", start_date: "2026-10-01" };
    expect(dietBreakNote({ phase, today: "2027-01-01", deload: false, trainingGoal: goalAsOf(validGoal(saved()), "2027-01-01") }))
      .toContain("Your next RepReport deload starts about Jan 3.");
  });
});
