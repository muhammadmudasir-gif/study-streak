/* StudyStreak — UI wiring. All maths lives in app.js (SS.*). */
(function () {
  "use strict";
  if (typeof document === "undefined") return;

  var KEY = "studystreak.sessions.v1";
  var GOAL_KEY = "studystreak.goal.v1";
  var DAY_NAMES = ["Mon", "Wed", "Fri"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  var $ = function (id) { return document.getElementById(id); };
  var state = { sessions: [], goalHours: 10, selected: null };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      var list = raw ? JSON.parse(raw) : [];
      state.sessions = Array.isArray(list) ? list.filter(function (s) {
        return s && /^\d{4}-\d{2}-\d{2}$/.test(s.date) && +s.minutes > 0;
      }) : [];
    } catch (e) { state.sessions = []; }
    var g = parseFloat(localStorage.getItem(GOAL_KEY));
    state.goalHours = g > 0 ? g : 10;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state.sessions));
      localStorage.setItem(GOAL_KEY, String(state.goalHours));
    } catch (e) { toast("Storage is full or blocked, changes may not persist."); }
  }

  function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }

  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove("show"); }, 2600);
  }

  /* ---------- render ---------- */

  function renderStats() {
    var t = today(), per = SS.byDate(state.sessions);
    var dates = Object.keys(per).filter(function (k) { return per[k] > 0; });
    var total = SS.sumMinutes(state.sessions);
    var week = SS.weekMinutes(state.sessions, t);

    $("statToday").textContent = SS.fmtHours(per[SS.ymd(t)] || 0);
    $("statWeek").textContent = SS.fmtHours(week);
    $("statStreak").textContent = SS.currentStreak(dates, t);
    $("statTotal").textContent = SS.fmtHours(total);

    var goal = Math.round(state.goalHours * 60);
    var pct = goal ? Math.min(100, (week / goal) * 100) : 0;
    $("goalFill").style.width = pct + "%";
    $("goalText").textContent = goal
      ? SS.fmtHours(week) + " of " + SS.fmtHours(goal) + " · " + Math.round((week / goal) * 100) + "%"
      : "set a weekly goal";
    $("goalText").className = "goal-text" + (goal && week >= goal ? " hit" : "");
    $("bestStreak").textContent = SS.bestStreak(dates);
  }

  function renderSubjects() {
    var totals = SS.subjectTotals(state.sessions);
    var box = $("subjects");
    if (!totals.length) { box.innerHTML = '<p class="empty">No sessions yet. Your subjects will appear here.</p>'; return; }
    box.innerHTML = totals.slice(0, 8).map(function (s, i) {
      var tone = ["a", "b", "c", "d"][i % 4];
      return '<div class="subj">' +
        '<div class="subj-top"><span class="subj-name">' + esc(s.subject) + '</span>' +
        '<span class="subj-val">' + SS.fmtHours(s.minutes) + ' · ' + Math.round(s.pct) + '%</span></div>' +
        '<div class="bar"><span class="fill ' + tone + '" style="width:' + Math.max(2, s.pct) + '%"></span></div>' +
        '</div>';
    }).join("");
  }

  function renderList() {
    var box = $("list");
    var rows = state.sessions.slice().sort(function (a, b) {
      return a.date === b.date ? 0 : (a.date < b.date ? 1 : -1);
    }).slice(0, 12);
    if (!rows.length) { box.innerHTML = '<p class="empty">Nothing logged yet. Add your first session above.</p>'; return; }
    box.innerHTML = rows.map(function (s) {
      var d = SS.parseYmd(s.date);
      return '<li class="row">' +
        '<div class="row-date"><b>' + d.getDate() + '</b><span>' + MONTHS[d.getMonth()] + '</span></div>' +
        '<div class="row-main"><b>' + esc(s.subject) + '</b>' +
        (s.note ? '<span class="note">' + esc(s.note) + '</span>' : '') + '</div>' +
        '<div class="row-mins">' + SS.fmtHours(s.minutes) + '</div>' +
        '<button class="del" data-id="' + s.id + '" aria-label="Delete ' + esc(s.subject) + ' on ' + s.date + '">×</button>' +
        '</li>';
    }).join("");
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- heatmap ---------- */

  var cells = [];

  function renderHeatmap() {
    var wrap = $("heatWrap"), canvas = $("heat");
    var cellsData = SS.heatCells(state.sessions, today(), 53);
    cells = cellsData;
    var w = wrap.clientWidth || 900;
    var gap = 3;
    var cell = Math.max(8, Math.min(14, Math.floor((w - 34) / 53) - gap));
    var rows = 7, padL = 30, padT = 18;
    var cssW = padL + 53 * (cell + gap) - gap + 2;
    var cssH = padT + rows * (cell + gap) - gap + 4;
    var dpr = window.devicePixelRatio || 1;

    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    var palette = ["#eef2f7", "#c7d2fe", "#a5b4fc", "#6366f1", "#3730a3"];
    var r = Math.min(3, Math.max(2, Math.round(cell / 4)));
    var todayKey = SS.ymd(today());

    ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    [0, 2, 4].forEach(function (row) {
      ctx.fillText(DAY_NAMES[[0, 2, 4].indexOf(row)], padL - 6, padT + row * (cell + gap) + cell / 2);
    });

    var lastMonth = -1;
    cellsData.forEach(function (c, i) {
      var col = Math.floor(i / 7), row = i % 7;
      var x = padL + col * (cell + gap), y = padT + row * (cell + gap);
      ctx.fillStyle = c.future ? "#f6f8fb" : palette[c.level];
      roundRect(ctx, x, y, cell, cell, r);
      ctx.fill();
      if (c.date === todayKey) {
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.6;
        roundRect(ctx, x - 1, y - 1, cell + 2, cell + 2, r + 1);
        ctx.stroke();
      }
      if (state.selected === c.date) {
        ctx.strokeStyle = "#4f46e5";
        ctx.lineWidth = 2;
        roundRect(ctx, x - 2, y - 2, cell + 4, cell + 4, r + 2);
        ctx.stroke();
      }
      var m = SS.parseYmd(c.date).getMonth();
      if (row === 0 && m !== lastMonth) {
        lastMonth = m;
        ctx.fillStyle = "#94a3b8";
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(MONTHS[m], x, padT - 6);
      }
    });

    $("heatMonths").textContent = cellsData.length ? "53 weeks ending " + today().toDateString() : "";
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function cellAt(evt) {
    var canvas = $("heat"), rect = canvas.getBoundingClientRect();
    var x = evt.clientX - rect.left, y = evt.clientY - rect.top;
    var gap = 3, padL = 30, padT = 18;
    var cell = Math.max(8, Math.min(14, Math.floor(((canvas.style.width ? parseFloat(canvas.style.width) : 900) - 34) / 53) - gap));
    var col = Math.floor((x - padL) / (cell + gap));
    var row = Math.floor((y - padT) / (cell + gap));
    if (col < 0 || col > 52 || row < 0 || row > 6) return null;
    var lx = x - padL - col * (cell + gap), ly = y - padT - row * (cell + gap);
    if (lx > cell || ly > cell) return null;
    return cells[col * 7 + row] || null;
  }

  function showTip(evt, c) {
    var tip = $("tip");
    if (!c) { tip.classList.remove("show"); return; }
    var d = SS.parseYmd(c.date);
    tip.innerHTML = "<b>" + d.toDateString().slice(0, 10) + "</b>" +
      (c.future ? "<span>not yet</span>" : c.minutes ? "<span>" + SS.fmtHours(c.minutes) + "</span>" : "<span>no study</span>");
    var host = $("heatWrap").getBoundingClientRect();
    tip.style.left = Math.min(evt.clientX - host.left + 12, host.width - 150) + "px";
    tip.style.top = (evt.clientY - host.top - 44) + "px";
    tip.classList.add("show");
  }

  function renderDay() {
    var box = $("dayPanel");
    if (!state.selected) { box.hidden = true; return; }
    var d = SS.parseYmd(state.selected);
    var list = state.sessions.filter(function (s) { return s.date === state.selected; });
    box.hidden = false;
    box.innerHTML = '<div class="day-head"><b>' + d.toDateString() + '</b>' +
      '<button id="dayClose" class="linkbtn">close</button></div>' +
      (list.length
        ? '<ul class="day-list">' + list.map(function (s) {
            return '<li><span>' + esc(s.subject) + '</span><b>' + SS.fmtHours(s.minutes) + '</b></li>';
          }).join("") + '</ul>'
        : '<p class="empty">No sessions on this day.</p>');
    $("dayClose").onclick = function () { state.selected = null; renderDay(); renderHeatmap(); };
  }

  function renderAll() {
    renderStats(); renderSubjects(); renderList(); renderHeatmap(); renderDay();
  }

  /* ---------- events ---------- */

  function addSession(e) {
    e.preventDefault();
    var date = $("fDate").value;
    var subject = $("fSubject").value.trim();
    var minutes = parseInt($("fMinutes").value, 10);
    var note = $("fNote").value.trim();
    if (!date) { toast("Pick a date."); return; }
    if (!subject) { toast("What did you study?"); $("fSubject").focus(); return; }
    if (!(minutes > 0) || minutes > 1440) { toast("Minutes should be between 1 and 1440."); return; }
    state.sessions.push({ id: "s" + Date.now() + Math.floor(Math.random() * 999), date: date, subject: subject, minutes: minutes, note: note });
    save();
    $("fMinutes").value = "";
    $("fNote").value = "";
    $("fSubject").focus();
    renderAll();
    toast("Logged " + SS.fmtHours(minutes) + " of " + subject + ".");
  }

  function del(id) {
    var s = state.sessions.find(function (x) { return x.id === id; });
    state.sessions = state.sessions.filter(function (x) { return x.id !== id; });
    save(); renderAll();
    if (s) toast("Removed " + s.subject + " (" + SS.fmtHours(s.minutes) + ").");
  }

  function exportCSV() {
    if (!state.sessions.length) { toast("Nothing to export yet."); return; }
    var blob = new Blob([SS.toCSV(state.sessions)], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "studystreak-" + SS.ymd(today()) + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    toast("CSV downloaded.");
  }

  function importCSV(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var res = SS.fromCSV(reader.result);
      if (!res.sessions.length) { toast("No valid rows found."); return; }
      var existing = new Set(state.sessions.map(function (s) { return s.date + "|" + s.subject + "|" + s.minutes + "|" + (s.note || ""); }));
      var added = 0;
      res.sessions.forEach(function (s) {
        var k = s.date + "|" + s.subject + "|" + s.minutes + "|" + (s.note || "");
        if (!existing.has(k)) { state.sessions.push(s); existing.add(k); added++; }
      });
      save(); renderAll();
      toast("Imported " + added + " session" + (added === 1 ? "" : "s") +
        (res.errors.length ? " · " + res.errors.length + " row(s) skipped" : ""));
    };
    reader.readAsText(file);
  }

  function boot() {
    load();
    $("fDate").value = SS.ymd(today());
    $("fDate").max = SS.ymd(today());
    $("goalInput").value = state.goalHours;

    $("form").addEventListener("submit", addSession);
    $("list").addEventListener("click", function (e) {
      var b = e.target.closest(".del");
      if (b) del(b.dataset.id);
    });
    $("goalInput").addEventListener("change", function () {
      var v = parseFloat(this.value);
      if (v > 0 && v <= 168) { state.goalHours = v; save(); renderStats(); }
      else { this.value = state.goalHours; toast("Goal should be between 1 and 168 hours."); }
    });
    $("heat").addEventListener("mousemove", function (e) {
      var c = cellAt(e);
      showTip(e, c);
    });
    $("heat").addEventListener("mouseleave", function () { $("tip").classList.remove("show"); });
    $("heat").addEventListener("click", function (e) {
      var c = cellAt(e);
      if (!c) return;
      state.selected = state.selected === c.date ? null : c.date;
      renderDay(); renderHeatmap();
    });
    $("exportBtn").addEventListener("click", exportCSV);
    $("importInput").addEventListener("change", function () {
      if (this.files && this.files[0]) importCSV(this.files[0]);
      this.value = "";
    });
    $("clearBtn").addEventListener("click", function () {
      if (!state.sessions.length) { toast("Already empty."); return; }
      if (!confirm("Delete all " + state.sessions.length + " sessions? Export a CSV first if you want a copy.")) return;
      state.sessions = []; save(); renderAll(); toast("All sessions cleared.");
    });

    var rAF;
    window.addEventListener("resize", function () {
      cancelAnimationFrame(rAF);
      rAF = requestAnimationFrame(renderHeatmap);
    });

    renderAll();
    if (!state.sessions.length) {
      $("fSubject").value = "";
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
