/* StudyStreak logic tests — node tests/logic.test.js */
const assert = require("assert");
const SS = require("../docs/app.js");

let pass = 0;
function test(name, fn) {
  try { fn(); pass++; console.log("  ok  " + name); }
  catch (e) { console.error("FAIL  " + name + "\n      " + e.message); process.exitCode = 1; }
}

const d = (s) => SS.parseYmd(s);
const TODAY = d("2026-12-06");

test("ymd is local and zero padded", () => {
  assert.strictEqual(SS.ymd(new Date(2026, 0, 5)), "2026-01-05");
  assert.strictEqual(SS.ymd(new Date(2026, 11, 31)), "2026-12-31");
});

test("startOfWeek is Monday, including on Sunday", () => {
  assert.strictEqual(SS.ymd(SS.startOfWeek(d("2026-12-06"))), "2026-11-30"); // Sunday
  assert.strictEqual(SS.ymd(SS.startOfWeek(d("2026-12-07"))), "2026-12-07"); // Monday
  assert.strictEqual(SS.ymd(SS.startOfWeek(d("2026-12-09"))), "2026-12-07"); // Wednesday
});

test("byDate sums multiple sessions on one day", () => {
  const m = SS.byDate([
    { date: "2026-12-01", minutes: 30 },
    { date: "2026-12-01", minutes: 45 },
    { date: "2026-12-02", minutes: 20 },
  ]);
  assert.deepStrictEqual(m, { "2026-12-01": 75, "2026-12-02": 20 });
});

test("streak counts back from today when today has a session", () => {
  assert.strictEqual(SS.currentStreak(["2026-12-06", "2026-12-05", "2026-12-04"], TODAY), 3);
});

test("streak survives a day that has not been logged yet", () => {
  // today (Dec 6) is empty, so the streak is measured from yesterday
  assert.strictEqual(SS.currentStreak(["2026-12-05", "2026-12-04"], TODAY), 2);
});

test("streak stops at the first gap", () => {
  assert.strictEqual(SS.currentStreak(["2026-12-06", "2026-12-05", "2026-12-03"], TODAY), 2);
});

test("streak is zero when nothing is recent", () => {
  assert.strictEqual(SS.currentStreak(["2026-11-01"], TODAY), 0);
  assert.strictEqual(SS.currentStreak([], TODAY), 0);
});

test("streak handles month and year boundaries", () => {
  assert.strictEqual(SS.currentStreak(["2026-01-01", "2025-12-31", "2025-12-30"], d("2026-01-01")), 3);
});

test("best streak finds the longest historical run", () => {
  const set = ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-07", "2026-01-08"];
  assert.strictEqual(SS.bestStreak(set), 3);
  assert.strictEqual(SS.bestStreak([]), 0);
});

test("week minutes respect the Monday boundary", () => {
  const sessions = [
    { date: "2026-11-29", minutes: 60 }, // Sunday, previous week
    { date: "2026-11-30", minutes: 30 }, // Monday, this week
    { date: "2026-12-06", minutes: 15 }, // Sunday, this week
  ];
  assert.strictEqual(SS.weekMinutes(sessions, TODAY), 45);
});

test("subject totals sort by minutes and percentages add to 100", () => {
  const t = SS.subjectTotals([
    { subject: "Maths", minutes: 30 },
    { subject: "Physics", minutes: 60 },
    { subject: "Maths", minutes: 30 },
  ]);
  assert.deepStrictEqual(t.map((x) => x.subject), ["Maths", "Physics"]);
  assert.strictEqual(t[0].minutes, 60);
  assert.strictEqual(Math.round(t.reduce((s, x) => s + x.pct, 0)), 100);
});

test("blank subject falls back to Untitled", () => {
  assert.strictEqual(SS.subjectTotals([{ subject: "  ", minutes: 10 }])[0].subject, "Untitled");
});

test("heat levels map minutes to five buckets", () => {
  assert.deepStrictEqual([0, 1, 29, 30, 59, 60, 119, 120, 400].map(SS.level), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test("heatmap is 53 full weeks ending with the current week", () => {
  const cells = SS.heatCells([{ date: "2026-12-06", minutes: 90 }], TODAY, 53);
  assert.strictEqual(cells.length, 53 * 7);
  assert.strictEqual(cells[0].date, "2025-12-01"); // Monday 52 weeks before this week
  const last = cells[cells.length - 1];
  assert.strictEqual(last.date, "2026-12-06");
  assert.strictEqual(last.minutes, 90);
  assert.strictEqual(last.future, false);
});

test("heatmap marks days after today as future", () => {
  const cells = SS.heatCells([], d("2026-12-02"), 53); // Wednesday
  const tail = cells.slice(-7);
  assert.deepStrictEqual(tail.map((c) => c.future), [false, false, false, true, true, true, true]);
});

test("CSV round trip keeps commas, quotes and notes", () => {
  const src = [
    { id: "1", date: "2026-12-01", subject: "Maths, part 2", minutes: 45, note: 'said "done"' },
    { id: "2", date: "2026-12-02", subject: "OS", minutes: 30, note: "" },
  ];
  const csv = SS.toCSV(src);
  const back = SS.fromCSV(csv, 1000);
  assert.deepStrictEqual(back.errors, []);
  assert.strictEqual(back.sessions.length, 2);
  assert.strictEqual(back.sessions[0].subject, "Maths, part 2");
  assert.strictEqual(back.sessions[0].note, 'said "done"');
  assert.strictEqual(back.sessions[1].minutes, 30);
});

test("CSV import reports bad rows instead of dropping them silently", () => {
  const res = SS.fromCSV("date,subject,minutes,note\n2026-13-45,Maths,30,\n2026-12-01,,0,\n2026-12-02,OS,50,");
  assert.strictEqual(res.sessions.length, 1);
  assert.strictEqual(res.errors.length, 2);
  assert.ok(/line 2/.test(res.errors[0]));
});

test("CSV import works without a header row", () => {
  const res = SS.fromCSV("2026-12-03,Physics,25,chapter 2");
  assert.strictEqual(res.sessions.length, 1);
  assert.strictEqual(res.sessions[0].note, "chapter 2");
});

test("fmtHours reads like a human wrote it", () => {
  assert.strictEqual(SS.fmtHours(0), "0m");
  assert.strictEqual(SS.fmtHours(45), "45m");
  assert.strictEqual(SS.fmtHours(60), "1h");
  assert.strictEqual(SS.fmtHours(135), "2h 15m");
});

console.log("\n" + pass + " tests passed" + (process.exitCode ? " (with failures)" : ""));
