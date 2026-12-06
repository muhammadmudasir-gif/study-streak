# StudyStreak

A study log that answers one question: **did I actually study this week, and for how long?**

Log a session in a few seconds. StudyStreak draws a 53-week heatmap of your minutes, keeps your streak honest, and tracks a weekly goal. Everything runs in the browser: no account, no backend, no API keys, and no data leaves your machine.

**Live:** https://muhammadmudasir-gif.github.io/study-streak/

![StudyStreak](https://img.shields.io/badge/vanilla-JS-4f46e5) ![tests](https://img.shields.io/badge/tests-31%20passing-0f9d76)

## What it does

- **Log a session** — date, subject, minutes, optional note. The date defaults to today and future dates are blocked.
- **Today / This week / Current streak / All time** — four numbers at the top, updated on every change.
- **Weekly goal** — set any target in hours, see a progress bar and percentage. It turns green when you hit it.
- **53-week heatmap** — one square per day, five shades from "nothing" to "two hours plus". Hover for the exact minutes, click a day to list what you did.
- **Subject breakdown** — where the time actually went, as bars and percentages.
- **Recent sessions** — the last 12, each with a one-click delete.
- **CSV in and out** — export your whole log, import one back. Duplicates are skipped, bad rows are reported by line number instead of silently dropped.
- **Nothing is uploaded** — `localStorage` only. No cookies, no analytics, no fonts or scripts from a CDN.

## The rules that are easy to get wrong

| Rule | Behaviour |
| --- | --- |
| A day counts toward the streak | only if it has at least 1 minute logged |
| Streak measured before the day is over | if today is still empty, the streak is counted from yesterday, so opening the app in the morning does not show "0" |
| Week boundary | weeks start on **Monday**, not Sunday |
| Heat levels | 1–29 min, 30–59, 60–119, 120+ |
| Import validation | a date like `2026-13-45` is rejected. JavaScript's `Date` happily rolls it over to January 2027, which is why the parser checks the parts, not just the object |

## CSV format

```csv
date,subject,minutes,note
2026-12-06,Discrete Maths,45,"Chapter 4, graph traversal"
2026-12-06,Operating Systems,30,
```

Quoted fields, escaped quotes and CRLF line endings are handled. The header row is optional on import.

## Run it locally

```bash
git clone https://github.com/muhammadmudasir-gif/study-streak.git
cd study-streak
python3 -m http.server 8000 --directory docs
# open http://localhost:8000
```

No build step. `docs/index.html` is the whole app.

## Tests

```bash
node tests/logic.test.js      # 19 tests: dates, streaks, week boundaries, CSV
npm i --no-save jsdom
node tests/dom.test.js        # 12 tests: the real page booted in jsdom
```

The DOM suite drives the actual UI: it adds sessions, checks the streak, deletes rows, clears storage, reloads with persisted data, and asserts that a subject like `<img onerror=...>` is escaped rather than injected.

Two bugs were caught by the suite while building this:

1. `2026-13-45` imported as a valid date, because `new Date(2026, 12, 45)` rolls over instead of failing. Fixed with a strict round-trip check (`isValidYmd`).
2. The first DOM test run failed because `DOMContentLoaded` had not fired yet when the assertions ran. That was a harness bug, not an app bug, and it is why the suite waits for `load` before touching the page.

## How it is built

- `docs/app.js` — pure logic (streaks, week maths, heatmap cells, CSV). No DOM, exported for Node.
- `docs/studystreak.js` — UI wiring, canvas heatmap, `localStorage`.
- `docs/styles.css` — light minimal theme: white cards on `#f7f8fa`, indigo `#4f46e5` accent, 1px `#e6e9ef` rules, soft shadows.
- Canvas is drawn at `devicePixelRatio` and recomputed on resize, so the grid stays sharp on retina screens.

## Why a heatmap and not a chart

A line chart of daily minutes is noise: most days are zero or one session. A calendar grid shows the pattern that actually matters, which is consistency over months, and it makes a gap visible in a way a list never does.

## License

MIT
