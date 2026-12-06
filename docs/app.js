/* StudyStreak — pure logic (no DOM). Shared by the browser app and the test suite. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.SS = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DAY = 86400000;

  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  /** Date -> "YYYY-MM-DD" in local time (never UTC: a study day is a local day). */
  function ymd(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parseYmd(s) {
    var p = String(s).split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  /** Strict: JS Date silently rolls 2026-13-45 over, so check the parts survive. */
  function isValidYmd(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
    var p = String(s).split("-");
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return d.getFullYear() === +p[0] && d.getMonth() === +p[1] - 1 && d.getDate() === +p[2];
  }

  function addDays(d, n) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }

  /** Monday-based week start. */
  function startOfWeek(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var shift = (x.getDay() + 6) % 7; // Mon=0 ... Sun=6
    return addDays(x, -shift);
  }

  function sumMinutes(list) {
    return list.reduce(function (t, s) { return t + (+s.minutes || 0); }, 0);
  }

  /** date string -> minutes studied that day */
  function byDate(sessions) {
    var map = {};
    sessions.forEach(function (s) {
      if (!s || !s.date) return;
      map[s.date] = (map[s.date] || 0) + (+s.minutes || 0);
    });
    return map;
  }

  /**
   * Consecutive study days ending today (or yesterday, if today has no session yet,
   * so the streak is not "broken" before the day is over).
   */
  function currentStreak(dates, today) {
    var set = dates instanceof Set ? dates : new Set(dates);
    var cur = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (!set.has(ymd(cur))) cur = addDays(cur, -1);
    var n = 0;
    while (set.has(ymd(cur))) { n++; cur = addDays(cur, -1); }
    return n;
  }

  function bestStreak(dates) {
    var list = Array.from(dates instanceof Set ? dates : new Set(dates)).sort();
    var best = 0, run = 0, prev = null;
    list.forEach(function (d) {
      if (prev && Math.round((parseYmd(d) - parseYmd(prev)) / DAY) === 1) run++;
      else run = 1;
      if (run > best) best = run;
      prev = d;
    });
    return best;
  }

  function weekMinutes(sessions, today) {
    var start = startOfWeek(today), end = addDays(start, 7);
    return sumMinutes(sessions.filter(function (s) {
      var d = parseYmd(s.date);
      return d >= start && d < end;
    }));
  }

  /** Subject totals, biggest first, with percentage of total minutes. */
  function subjectTotals(sessions) {
    var map = {}, total = sumMinutes(sessions);
    sessions.forEach(function (s) {
      var k = (s.subject || "Untitled").trim() || "Untitled";
      map[k] = (map[k] || 0) + (+s.minutes || 0);
    });
    return Object.keys(map).map(function (k) {
      return { subject: k, minutes: map[k], pct: total ? (map[k] / total) * 100 : 0 };
    }).sort(function (a, b) { return b.minutes - a.minutes; });
  }

  /** 0 = none, 1..4 = heat levels. */
  function level(minutes) {
    if (!minutes || minutes <= 0) return 0;
    if (minutes < 30) return 1;
    if (minutes < 60) return 2;
    if (minutes < 120) return 3;
    return 4;
  }

  /**
   * Full heatmap grid: `weeks` columns x 7 rows (Mon..Sun), ending with the current week.
   * Returns [{date, minutes, level, future}] oldest first.
   */
  function heatCells(sessions, today, weeks) {
    weeks = weeks || 53;
    var per = byDate(sessions);
    var start = addDays(startOfWeek(today), -(weeks - 1) * 7);
    var cells = [];
    for (var i = 0; i < weeks * 7; i++) {
      var d = addDays(start, i);
      var key = ymd(d);
      var m = per[key] || 0;
      cells.push({ date: key, minutes: m, level: level(m), future: d > today });
    }
    return cells;
  }

  function csvEscape(v) {
    var s = String(v == null ? "" : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(sessions) {
    var head = "date,subject,minutes,note";
    var rows = sessions.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; })
      .map(function (s) {
        return [s.date, csvEscape(s.subject), +s.minutes || 0, csvEscape(s.note)].join(",");
      });
    return head + "\n" + rows.join("\n") + (rows.length ? "\n" : "");
  }

  /** Minimal RFC-4180 reader: quoted fields, escaped quotes, CRLF. */
  function parseCSVLine(line) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ",") { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur);
    return out;
  }

  function fromCSV(text, idSeed) {
    var rows = String(text || "").replace(/\r/g, "").split("\n").filter(function (l) { return l.trim(); });
    var sessions = [], errors = [], seed = idSeed || Date.now();
    if (!rows.length) return { sessions: sessions, errors: ["empty file"] };
    var start = /^date\s*,/i.test(rows[0]) ? 1 : 0;
    for (var i = start; i < rows.length; i++) {
      var f = parseCSVLine(rows[i]);
      if (f.length < 3) { errors.push("line " + (i + 1) + ": expected 3 columns"); continue; }
      var date = f[0].trim(), minutes = parseInt(f[2], 10);
      if (!isValidYmd(date)) {
        errors.push("line " + (i + 1) + ": bad date"); continue;
      }
      if (!(minutes > 0)) { errors.push("line " + (i + 1) + ": minutes must be positive"); continue; }
      sessions.push({ id: "s" + (seed + i), date: date, subject: (f[1] || "").trim() || "Untitled", minutes: minutes, note: (f[3] || "").trim() });
    }
    return { sessions: sessions, errors: errors };
  }

  function fmtHours(mins) {
    var h = Math.floor(mins / 60), m = mins % 60;
    if (h && m) return h + "h " + m + "m";
    if (h) return h + "h";
    return m + "m";
  }

  return {
    ymd: ymd, parseYmd: parseYmd, isValidYmd: isValidYmd, addDays: addDays, startOfWeek: startOfWeek,
    sumMinutes: sumMinutes, byDate: byDate, currentStreak: currentStreak, bestStreak: bestStreak,
    weekMinutes: weekMinutes, subjectTotals: subjectTotals, level: level, heatCells: heatCells,
    toCSV: toCSV, fromCSV: fromCSV, parseCSVLine: parseCSVLine, fmtHours: fmtHours
  };
});
