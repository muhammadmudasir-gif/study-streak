/* StudyStreak DOM smoke test — boots the real page in jsdom and drives the UI.
   Run: node tests/dom.test.js   (needs jsdom: npm i --no-save jsdom) */
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { JSDOM, VirtualConsole } = require("jsdom");

const root = path.join(__dirname, "..", "docs");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = ["app.js", "studystreak.js"]
  .map((f) => "<script>" + fs.readFileSync(path.join(root, f), "utf8") + "</script>")
  .join("\n");

const page = html
  .replace(/<script src="app\.js"><\/script>\s*<script src="studystreak\.js"><\/script>/, () => scripts)
  .replace('<link rel="stylesheet" href="styles.css" />', "");

const fakeCtx = () => new Proxy({}, {
  get: (t, k) => (k === "measureText" ? () => ({ width: 10 }) : () => {}),
  set: () => true,
});

function boot(seed) {
  return new Promise((resolve, reject) => {
    const vc = new VirtualConsole();
    vc.on("jsdomError", (e) => reject(new Error("page error: " + e.message)));
    const dom = new JSDOM(page, {
      url: "https://studystreak.test/",
      runScripts: "dangerously",
      pretendToBeVisual: true,
      virtualConsole: vc,
      beforeParse(win) {
        win.HTMLCanvasElement.prototype.getContext = fakeCtx;
        win.confirm = () => true;
        win.URL.createObjectURL = () => "blob:test";
        win.URL.revokeObjectURL = () => {};
        if (seed) win.localStorage.setItem("studystreak.sessions.v1", seed);
      },
    });
    dom.window.addEventListener("load", () => setTimeout(() => resolve(dom), 30));
  });
}

let pass = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log("  ok  " + name); }
  catch (e) { console.error("FAIL  " + name + "\n      " + e.message); process.exitCode = 1; }
}

(async () => {
  const dom = await boot();
  const win = dom.window;
  const doc = win.document;
  const $ = (id) => doc.getElementById(id);
  const stored = () => JSON.parse(win.localStorage.getItem("studystreak.sessions.v1") || "[]");
  const todayStr = () => $("fDate").value;
  const submit = (date, subject, minutes, note = "") => {
    $("fDate").value = date;
    $("fSubject").value = subject;
    $("fMinutes").value = String(minutes);
    $("fNote").value = note;
    $("form").dispatchEvent(new win.Event("submit", { bubbles: true, cancelable: true }));
  };

  await test("page boots with an empty state", () => {
    assert.strictEqual($("statToday").textContent, "0m");
    assert.strictEqual($("statStreak").textContent, "0");
    assert.ok(/Nothing logged yet/.test($("list").textContent));
    assert.ok(/No sessions yet/.test($("subjects").textContent));
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(todayStr()), "date prefilled");
  });

  await test("heatmap canvas gets real dimensions and draws", () => {
    assert.ok(parseInt($("heat").style.width, 10) > 500, "canvas width " + $("heat").style.width);
    assert.ok(parseInt($("heat").style.height, 10) > 80, "canvas height " + $("heat").style.height);
  });

  await test("adding a session updates today, streak, list and storage", () => {
    submit(todayStr(), "Discrete Maths", 45, "graph traversal");
    assert.strictEqual($("statToday").textContent, "45m");
    assert.strictEqual($("statStreak").textContent, "1");
    assert.ok(/Discrete Maths/.test($("list").textContent));
    assert.ok(/graph traversal/.test($("list").textContent));
    assert.strictEqual(stored().length, 1);
    assert.strictEqual(stored()[0].minutes, 45);
  });

  await test("the form clears minutes and note but keeps the subject", () => {
    assert.strictEqual($("fMinutes").value, "");
    assert.strictEqual($("fNote").value, "");
    assert.strictEqual($("fSubject").value, "Discrete Maths");
  });

  await test("a second session on the same day accumulates without inflating the streak", () => {
    submit(todayStr(), "Operating Systems", 30);
    assert.strictEqual($("statToday").textContent, "1h 15m");
    assert.strictEqual($("statStreak").textContent, "1");
  });

  await test("subject breakdown lists both subjects with shares", () => {
    const text = $("subjects").textContent;
    assert.ok(/Discrete Maths/.test(text) && /Operating Systems/.test(text), text);
    assert.ok(/60%/.test(text), "maths share is 45/75 = 60%");
  });

  await test("weekly goal reflects the logged time", () => {
    $("goalInput").value = "5";
    $("goalInput").dispatchEvent(new win.Event("change", { bubbles: true }));
    assert.ok(/1h 15m of 5h/.test($("goalText").textContent), $("goalText").textContent);
    assert.ok(parseFloat($("goalFill").style.width) > 20, "bar width " + $("goalFill").style.width);
  });

  await test("invalid input is refused, not stored", () => {
    const before = stored().length;
    submit(todayStr(), "", 30);
    submit(todayStr(), "Physics", 0);
    submit(todayStr(), "Physics", 5000);
    assert.strictEqual(stored().length, before);
  });

  await test("HTML in a subject is escaped, never injected", () => {
    submit(todayStr(), '<img src=x onerror="alert(1)">', 10);
    assert.strictEqual(doc.querySelectorAll("#list img").length, 0, "no element injected");
    assert.ok(/<img/.test($("list").textContent), "shown as text instead");
  });

  await test("delete removes the row and the stored record", () => {
    const before = stored().length;
    $("list").querySelector(".del").dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
    assert.strictEqual(stored().length, before - 1);
    assert.ok(/Removed/.test($("toast").textContent));
  });

  await test("clear empties everything after confirmation", () => {
    $("clearBtn").dispatchEvent(new win.MouseEvent("click", { bubbles: true }));
    assert.strictEqual(stored().length, 0);
    assert.strictEqual($("statToday").textContent, "0m");
    assert.ok(/Nothing logged yet/.test($("list").textContent));
  });

  await test("data survives a reload", async () => {
    submit(todayStr(), "Physics", 20);
    const saved = win.localStorage.getItem("studystreak.sessions.v1");
    const dom2 = await boot(saved);
    const d2 = dom2.window.document;
    assert.strictEqual(d2.getElementById("statToday").textContent, "20m");
    assert.ok(/Physics/.test(d2.getElementById("list").textContent));
  });

  console.log("\n" + pass + " DOM tests passed" + (process.exitCode ? " (with failures)" : ""));
})();
