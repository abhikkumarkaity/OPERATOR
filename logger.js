/* ============================================================
   SCHEMATIC MARKET LOGGER — viewer logic (public, read-only)
   Reads static JSON from ../data/, polls every ~12s, auto-appends.
   Viewers NEVER write. No input. No refresh needed.
   ============================================================ */

(() => {
  "use strict";

  // Data lives one level up from /viewer (repo root /data).
  const DATA = "../data";
  const POLL_MS = 12000;             // ~12s auto-refresh
  const CACHE_BUST = () => "?t=" + Date.now();

  const $ = (id) => document.getElementById(id);

  // ---- boot / initialization ------------------------------------
  function runBoot() {
    const fill = $("bootFill");
    const status = $("bootStatus");
    const enter = $("enterBtn");
    let p = 0;
    const timer = setInterval(() => {
      p += Math.random() * 16 + 8;
      if (p >= 100) {
        p = 100;
        clearInterval(timer);
        status.textContent = "STATUS: ACTIVE";
        enter.disabled = false;
      }
      fill.style.width = p + "%";
    }, 160);

    enter.addEventListener("click", () => {
      $("boot").classList.add("hidden");
      $("app").classList.remove("hidden");
      start();
    });
  }

  // ---- helpers --------------------------------------------------
  async function getJSON(url) {
    const res = await fetch(url + CACHE_BUST(), { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  }
  function todayISO() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ---- state ----------------------------------------------------
  let currentDate = todayISO();
  let renderedIds = new Set();
  let currentObs = [];

  // ---- market observation (the live feed) -----------------------
  function renderObs(day) {
    const feed = $("obsFeed");
    const obs = (day && day.observations) || [];
    currentObs = obs;

    $("obsDate").textContent = (day && day.date) ? day.date.toUpperCase() : "—";
    $("obsCount").textContent = obs.length + " OBSERVATION" + (obs.length === 1 ? "" : "S");

    // status pill from the day's status
    const pill = $("obsStatus");
    const st = (day && day.status) || "OFFLINE";
    pill.className = "status-pill " + (st === "LIVE" ? "live" : st === "ARCHIVED" ? "archived" : "offline");
    pill.textContent = st === "LIVE" ? "● LIVE" : st === "ARCHIVED" ? "● ARCHIVED" : "● OFFLINE";

    // statusbar
    $("sbOperator").innerHTML = st === "LIVE"
      ? 'OPERATOR: <span class="on">ONLINE</span>' : "OPERATOR: OFFLINE";
    $("sbRecording").textContent = "RECORDING: " + (st === "LIVE" ? "ACTIVE" : "IDLE");

    // top-bar rec indicator
    const recDot = $("recDot");
    const topStatus = $("topStatus");
    if (recDot && topStatus) {
      const live = st === "LIVE";
      recDot.className = "rec-dot" + (live ? " on" : "");
      topStatus.className = "top-status" + (live ? " live" : "");
      topStatus.textContent = live ? "RECORDING" : (st === "ARCHIVED" ? "ARCHIVED" : "STANDBY");
    }

    if (!obs.length) {
      if (!feed.querySelector(".obs-row")) {
        feed.innerHTML = '<div class="empty">NO ANALYSIS AVAILABLE</div>';
      }
      return;
    }

    // first paint OR new messages only (append, no full redraw = no flicker)
    const emptyEl = feed.querySelector(".empty");
    if (emptyEl) emptyEl.remove();

    let appended = false;
    for (const o of obs) {
      const id = String(o.id != null ? o.id : o.ts);
      if (renderedIds.has(id)) continue;
      renderedIds.add(id);
      appended = true;
      const row = document.createElement("div");
      row.className = "obs-row";
      const time = o.time || (o.ts ? new Date(o.ts).toLocaleTimeString("en-IN",
        { hour: "2-digit", minute: "2-digit", hour12: false }) : "");
      let bodyHtml = esc(o.body || "");
      if (o.image) bodyHtml += `<img src="${esc(o.image)}" alt="chart" />`;
      row.innerHTML = `<div class="obs-time">${esc(time)}</div><div class="obs-body">${bodyHtml}</div>`;
      feed.appendChild(row);
    }
    if (appended) feed.scrollTop = feed.scrollHeight;
  }

  async function pollObs() {
    try {
      const day = await getJSON(`${DATA}/observations/${currentDate}.json`);
      renderObs(day);
    } catch (e) {
      // No file for today yet → nothing published this session.
      renderObs({ date: currentDate, status: "OFFLINE", observations: [] });
    }
  }

  // ---- blog -----------------------------------------------------
  async function loadBlog() {
    try {
      const m = await getJSON(`${DATA}/blog/manifest.json`);
      const list = $("blogList");
      const posts = m.posts || [];
      if (!posts.length) { list.innerHTML = '<div class="empty">NO REPORTS</div>'; return; }
      list.innerHTML = posts.map((p) => {
        const pdf = p.pdf ? `<a class="pdf-pill" href="${esc(DATA + "/blog/" + p.pdf)}" target="_blank" rel="noopener">PDF</a>` : "";
        return `<div class="blog-item"><div class="bi-main">`
          + `<div class="bi-date">${esc(p.date || "")}</div>`
          + `<div class="bi-title">${esc(p.title || "")}</div>`
          + `</div>${pdf}</div>`;
      }).join("");
    } catch (e) { /* keep last */ }
  }

  // ---- news (operator notes) ------------------------------------
  async function loadNews() {
    try {
      const day = await getJSON(`${DATA}/observations/${currentDate}.json`);
      const news = (day && day.news) || [];
      const list = $("newsList");
      if (!news.length) { list.innerHTML = '<div class="empty">NO ENTRIES</div>'; return; }
      list.innerHTML = news.map((n) => {
        const src = n.source ? `<span class="n-src">${esc(n.source)}</span>` : "";
        const body = n.link
          ? `<a class="n-link" href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.body || "")}</a>`
          : esc(n.body || "");
        return `<div class="news-item${n.auto ? "" : " manual"}">`
          + `<div class="n-time">${esc(n.time || "")}${src}</div>`
          + `<div class="n-body">${body}</div></div>`;
      }).join("");
    } catch (e) {
      $("newsList").innerHTML = '<div class="empty">NO ENTRIES</div>';
    }
  }

  // ---- archive --------------------------------------------------
  async function openArchive() {
    const box = $("archiveList");
    box.innerHTML = '<div class="empty">LOADING…</div>';
    $("archive").classList.remove("hidden");
    try {
      const idx = await getJSON(`${DATA}/sessions.json`);
      const sessions = (idx.sessions || []).slice().sort((a, b) => b.date.localeCompare(a.date));
      if (!sessions.length) { box.innerHTML = '<div class="empty">NO HISTORICAL RECORD</div>'; return; }
      let html = "", curYear = null;
      for (const s of sessions) {
        const year = s.date.slice(0, 4);
        if (year !== curYear) { curYear = year; html += `<div class="archive-year">${year}</div>`; }
        const isLive = s.status === "LIVE" || s.count > 0;
        html += `<div class="archive-day" data-date="${esc(s.date)}">`
          + `<span>${esc(s.date)}</span>`
          + `<span class="ad-status ${isLive ? "live" : "none"}">${isLive ? "● " + (s.count || 0) : "—"}</span></div>`;
      }
      box.innerHTML = html;
      box.querySelectorAll(".archive-day").forEach((el) =>
        el.addEventListener("click", () => loadArchiveDay(el.dataset.date)));
    } catch (e) {
      box.innerHTML = '<div class="empty">ARCHIVE UNAVAILABLE</div>';
    }
  }
  function loadArchiveDay(date) {
    currentDate = date;
    renderedIds = new Set();
    $("obsFeed").innerHTML = "";
    $("archive").classList.add("hidden");
    pollObs();
    loadNews();
  }

  // ---- download today's analysis (TXT) --------------------------
  function downloadTxt() {
    const jsPDFCtor = window.jspdf && window.jspdf.jsPDF;
    if (!jsPDFCtor) { alert("PDF library not loaded — check your connection."); return; }

    const doc = new jsPDFCtor({ unit: "pt", format: "a4" });
    const PW = doc.internal.pageSize.getWidth();
    const PH = doc.internal.pageSize.getHeight();
    const M = 48;                     // margin
    const INK = [26, 26, 26];
    const DIM = [122, 122, 120];
    const LINE = [200, 200, 200];
    const AMBER = [176, 120, 24];

    const prettyDate = (() => {
      const p = currentDate.split("-");
      const d = new Date(+p[0], +p[1] - 1, +p[2]);
      return d.toLocaleDateString("en-IN",
        { day: "2-digit", month: "long", year: "numeric" }).toUpperCase();
    })();

    // ---- masthead ------------------------------------------------
    function masthead() {
      doc.setDrawColor(...INK); doc.setLineWidth(1);
      doc.rect(M, M, PW - 2 * M, 74);
      doc.setTextColor(...DIM); doc.setFont("courier", "normal"); doc.setFontSize(8);
      doc.text("NETWORK // 001", M + 14, M + 20);
      doc.text("FIELD LOG", PW - M - 14, M + 20, { align: "right" });
      doc.setTextColor(...INK); doc.setFont("helvetica", "bold"); doc.setFontSize(18);
      doc.text("SCHEMATIC MARKET LOGGER", M + 14, M + 46);
      doc.setFont("courier", "normal"); doc.setFontSize(9); doc.setTextColor(...DIM);
      doc.text("LIVE MARKET ANALYSIS — HISTORICAL RECORD", M + 14, M + 63);
    }

    // ---- session meta strip -------------------------------------
    function metaStrip(y) {
      doc.setDrawColor(...LINE); doc.setLineWidth(0.6);
      doc.line(M, y, PW - M, y);
      doc.setFont("courier", "normal"); doc.setFontSize(9);
      doc.setTextColor(...AMBER); doc.text(prettyDate, M, y - 8);
      doc.setTextColor(...DIM);
      const obsN = currentObs.length + " OBSERVATION" + (currentObs.length === 1 ? "" : "S");
      doc.text(obsN, PW - M, y - 8, { align: "right" });
      return y + 22;
    }

    function footer(pageNo) {
      doc.setDrawColor(...LINE); doc.setLineWidth(0.6);
      doc.line(M, PH - M + 6, PW - M, PH - M + 6);
      doc.setFont("courier", "normal"); doc.setFontSize(7.5); doc.setTextColor(...DIM);
      doc.text("SCHEMATIC MARKET LOGGER · " + prettyDate, M, PH - M + 20);
      doc.text("PAGE " + pageNo, PW - M, PH - M + 20, { align: "right" });
    }

    // ---- lay out the observations -------------------------------
    let page = 1;
    masthead();
    let y = metaStrip(M + 74 + 34);
    const railX = M + 46;
    const bodyX = railX + 16;
    const bodyW = PW - M - bodyX;

    if (!currentObs.length) {
      doc.setFont("courier", "normal"); doc.setFontSize(11); doc.setTextColor(...DIM);
      doc.text("NO ANALYSIS AVAILABLE FOR THIS SESSION.", M, y + 10);
    }

    for (const o of currentObs) {
      const bodyLines = doc.splitTextToSize(o.body || "", bodyW);
      const blockH = 16 + bodyLines.length * 14 + 12;

      if (y + blockH > PH - M - 10) {           // page break
        footer(page); doc.addPage(); page += 1;
        masthead();
        y = metaStrip(M + 74 + 34);
      }

      // timeline rail dot + vertical tick
      doc.setFillColor(...AMBER);
      doc.circle(railX, y + 3, 2.4, "F");
      doc.setDrawColor(...LINE); doc.setLineWidth(0.6);
      doc.line(railX, y + 8, railX, y + blockH - 4);

      // timestamp
      doc.setFont("courier", "bold"); doc.setFontSize(9); doc.setTextColor(...AMBER);
      doc.text(o.time || "", M, y + 6);

      // body
      doc.setFont("helvetica", "normal"); doc.setFontSize(10.5); doc.setTextColor(...INK);
      doc.text(bodyLines, bodyX, y + 6);

      y += blockH;
    }

    // ---- end marker + footer ------------------------------------
    if (y < PH - M - 30) {
      doc.setDrawColor(...INK); doc.setLineWidth(0.8);
      doc.line(M, y + 4, PW - M, y + 4);
      doc.setFont("courier", "normal"); doc.setFontSize(8); doc.setTextColor(...DIM);
      doc.text("END OF ANALYSIS", PW / 2, y + 20, { align: "center" });
    }
    footer(page);

    doc.save(`market-analysis-${currentDate}.pdf`);
  }

  // ---- clock ----------------------------------------------------
  function tickClock() {
    $("sbClock").textContent = new Date().toLocaleTimeString("en-IN", { hour12: false });
  }

  // ---- start ----------------------------------------------------
  function start() {
    currentDate = todayISO();
    pollObs();
    loadNews();
    loadBlog();
    tickClock();

    setInterval(pollObs, POLL_MS);
    setInterval(loadNews, POLL_MS);
    setInterval(loadBlog, POLL_MS * 5);   // blog changes rarely
    setInterval(tickClock, 1000);

    $("downloadTxt").addEventListener("click", downloadTxt);
    $("archiveBtn").addEventListener("click", openArchive);
    $("archiveClose").addEventListener("click", () => $("archive").classList.add("hidden"));
  }

  document.addEventListener("DOMContentLoaded", runBoot);
})();
