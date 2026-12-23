(() => {
  const UI_KEY = "senny_v13_ui_state";
  const TIME_KEY = "andro_qbank_study_time_v1";
  const REPORT_KEY = "andro_qbank_reported_v1";
  const VIEWS = ["home", "dashboard", "studytime", "quiz", "library"];

  const SUBJECT_META = {
    medicine:         { color: "#60a5fa", tag: "Cardio · Chest · GIT · Neuro" },
    pharmacology:     { color: "#06b6d4", tag: "General · ANS · Antimicrobials" },
    oral_histology:   { color: "#34d399", tag: "Enamel · Dentin · Pulp · PDL" },
    pathology:        { color: "#f87171", tag: "Cell Injury · Accumulation · Inflammation" },
    dental_materials: { color: "#a78bfa", tag: "Properties · Alloys · Polymers" },
    microbiology:     { color: "#fb923c", tag: "Bacteriology · Lab · Immunology" }
  };

  let SUBJECTS = [
    { id: "medicine", name: "Internal Medicine", short: "Medicine", count: 0, color: "#60a5fa", tag: "Cardio · Chest · GIT · Neuro", chapters: [] },
    { id: "pharmacology", name: "Pharmacology", short: "Pharma", count: 0, color: "#06b6d4", tag: "General · ANS · Antimicrobials", chapters: [] },
    { id: "oral_histology", name: "Oral Histology", short: "Oral Histo", count: 0, color: "#34d399", tag: "Enamel · Dentin · Pulp · PDL", chapters: [] },
    { id: "pathology", name: "General Pathology", short: "Pathology", count: 0, color: "#f87171", tag: "Cell Injury · Accumulation · Inflammation", chapters: [] },
    { id: "dental_materials", name: "Dental Materials", short: "Materials", count: 0, color: "#a78bfa", tag: "Properties · Alloys · Polymers", chapters: [] },
    { id: "microbiology", name: "Microbiology", short: "Micro", count: 0, color: "#fb923c", tag: "Bacteriology · Lab · Immunology", chapters: [] }
  ];

  /* Backward-compatible QBStorage (key: andro_qbank_hub_v1) */
  let qbState = window.QBStorage ? window.QBStorage.load() : {
    answers: {}, mistakes: {}, resolvedMistakes: {}, bookmarks: {}, activity: {}, sessions: [], lastSession: null,
    prefs: { theme: "dark", fontScale: 1, lowMotion: false, viewMode: "horizontal", repeatMistakes: false }
  };

  /* Reported questions (flagged by user for later review/fix) */
  let reported = loadReported();
  function loadReported() {
    try {
      const raw = localStorage.getItem(REPORT_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  function saveReported() {
    try { localStorage.setItem(REPORT_KEY, JSON.stringify(reported)); } catch (e) {}
  }

  /* Persistent per-subject Study Time tracker */
  let studyTime = loadStudyTime();
  function loadStudyTime() {
    try {
      const raw = localStorage.getItem(TIME_KEY);
      if (!raw) return { bySubject: {}, bySubjectDay: {}, qsBySubjectDay: {} };
      const p = JSON.parse(raw);
      return { bySubject: p.bySubject || {}, bySubjectDay: p.bySubjectDay || {}, qsBySubjectDay: p.qsBySubjectDay || {} };
    } catch (e) {
      return { bySubject: {}, bySubjectDay: {}, qsBySubjectDay: {} };
    }
  }
  function saveStudyTime() {
    try { localStorage.setItem(TIME_KEY, JSON.stringify(studyTime)); } catch (e) {}
  }
  function addStudySeconds(sid, secs) {
    if (!sid || secs <= 0) return;
    const day = todayIso();
    studyTime.bySubject[sid] = (studyTime.bySubject[sid] || 0) + secs;
    if (!studyTime.bySubjectDay[sid]) studyTime.bySubjectDay[sid] = {};
    studyTime.bySubjectDay[sid][day] = (studyTime.bySubjectDay[sid][day] || 0) + secs;
    saveStudyTime();
  }
  function addQuestionDay(sid) {
    if (!sid) return;
    const day = todayIso();
    if (!studyTime.qsBySubjectDay[sid]) studyTime.qsBySubjectDay[sid] = {};
    studyTime.qsBySubjectDay[sid][day] = (studyTime.qsBySubjectDay[sid][day] || 0) + 1;
    saveStudyTime();
  }
  function todayIso() {
    return window.QBStorage ? window.QBStorage.todayStr(0) : new Date().toISOString().slice(0, 10);
  }
  function formatDuration(totalSecs) {
    const s = Math.max(0, Math.floor(totalSecs || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m`;
    return `${s}s`;
  }
  function formatClock(totalSecs) {
    const s = Math.max(0, Math.floor(totalSecs || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`;
  }

  function defaultUiState() {
    const now = Date.now();
    return {
      alias: "Student",
      view: "home",
      mode: "training",
      shuffleInstant: true,
      timedMins: 25,
      sessionCount: 20,
      selectedSubjects: ["medicine","pharmacology","oral_histology","pathology","dental_materials","microbiology"],
      selectedChapters: {},
      focusedSubject: null,
      tagFilter: "all",
      spectate: false,
      dedup: true,
      hideOcr: false,
      horizontal: true,
      timerSubject: "pharmacology",
      stMins: 25,
      stSound: true,
      hmMetric: "questions",
      hmSubject: "all",
      customQuestions: [],
      // Real targets: solved count is computed LIVE from qbState.answers (no fake hardcoded solved numbers!)
      targets: [
        { id: "t1", subject: "medicine", name: "Internal Medicine Midterm", date: new Date(now + 4 * 86400000 + 5 * 3600000).toISOString().slice(0,16), total: 0, solved: 0 },
        { id: "t2", subject: "pharmacology", name: "Pharmacology Midterm", date: new Date(now + 9 * 86400000 + 2 * 3600000).toISOString().slice(0,16), total: 0, solved: 0 },
        { id: "t3", subject: "pathology", name: "General Pathology Midterm", date: new Date(now + 15 * 86400000).toISOString().slice(0,16), total: 0, solved: 0 }
      ]
    };
  }

  let ui = loadUi();
  let ALL_QUESTIONS = [];
  let SKIPPED_BAD_COUNT = 0;
  let quizDeck = [];
  let quizIndex = 0;
  let timerInterval = null;
  let timerSecondsLeft = 0;
  let isFocusMode = false;

  let studyTimerRunning = false;
  let studyTimerSessionSecs = 0;
  let studyTimerInterval = null;

  function loadUi() {
    try {
      const raw = localStorage.getItem(UI_KEY);
      if (!raw) return defaultUiState();
      const parsed = JSON.parse(raw);
      if (!VIEWS.includes(parsed.view)) parsed.view = "home";
      return { ...defaultUiState(), ...parsed };
    } catch (e) {
      return defaultUiState();
    }
  }
  function saveUi() {
    try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (e) {}
  }
  function saveQB() {
    if (window.QBStorage) window.QBStorage.save(qbState);
  }

  const esc = (s) => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  function toast(msg) {
    const stack = document.getElementById("toastStack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transform = "translateY(8px)"; setTimeout(() => el.remove(), 220); }, 2600);
  }

  function getAccuracyStats() {
    const vals = Object.values(qbState.answers || {});
    const total = vals.length;
    const correct = vals.filter(a => a && a.correct).length;
    const acc = total ? Math.round((correct / total) * 100) : 0;
    return { total, correct, acc };
  }

  /* ==================== NORMALIZE OPTIONS ({key, text} or string) ==================== */
  function normalizeOptions(rawOpts, fallbackIdx) {
    const letters = ["A","B","C","D","E","F"];
    return (Array.isArray(rawOpts) ? rawOpts : []).map((o, idx) => {
      if (o && typeof o === "object") {
        const key = String(o.key || o.label || o.letter || letters[idx] || (idx + 1)).trim().toUpperCase();
        const text = String(o.text ?? o.label ?? o.value ?? "").trim();
        return { key, text };
      }
      return {
        key: letters[idx] || String(idx + 1),
        text: String(o ?? "").trim()
      };
    }).filter(o => o.text.length > 0);
  }

  /* ==================== LOAD REAL QUESTIONS WITH KEY-BASED GRADING ==================== */
  async function loadAllQBankData() {
    const statusEl = document.getElementById("dataLoadStatus");
    try {
      const mRes = await fetch("manifest.json?v=15");
      if (!mRes.ok) throw new Error("manifest missing");
      const manifest = await mRes.json();

      const mergedQuestions = [];
      const seenStemSet = new Set();
      const subjectsOut = [];
      let skipped = 0;

      for (const sMeta of manifest.subjects || []) {
        const sid = sMeta.id;
        const meta = SUBJECT_META[sid] || { color: "#10b981", tag: sMeta.term || "" };
        const chapterMap = new Map();
        const subjQuestions = [];

        for (const relFile of sMeta.files || []) {
          try {
            const r = await fetch(`${relFile}?v=15`);
            if (!r.ok) continue;
            const rawText = await r.text();
            const data = JSON.parse(rawText.replace(/^\uFEFF/, ""));
            const isSennyFile = relFile.toLowerCase().includes("senny");
            const isPastFile = relFile.toLowerCase().includes("past_exam");
            const chapters = Array.isArray(data.chapters) ? data.chapters : [];

            for (const ch of chapters) {
              const chTitle = ch.title || ch.name || ch.id || "General";
              const chKey = norm(chTitle) || "general";
              if (!chapterMap.has(chKey)) {
                chapterMap.set(chKey, { key: chKey, title: chTitle, count: 0, pastCount: 0, sennyCount: 0, ocrCount: 0 });
              }
              const chEntry = chapterMap.get(chKey);
              const qs = Array.isArray(ch.questions) ? ch.questions : [];

              for (const q of qs) {
                const stem = String(q.stem || q.question || q.text || "").trim();
                const opts = normalizeOptions(q.options);
                if (!stem || opts.length < 2) { skipped++; continue; }

                // Strict key-based answer validation (NEVER silently default to A!)
                const rawAns = String(q.answer ?? "").trim().toUpperCase();
                if (!rawAns || rawAns === "MODEL" || rawAns === "-1") { skipped++; continue; }

                let answerKey = "";
                if (opts.some(o => o.key === rawAns)) {
                  answerKey = rawAns;
                } else if (/^\d+$/.test(rawAns)) {
                  const numIdx = parseInt(rawAns, 10);
                  if (numIdx >= 0 && numIdx < opts.length) answerKey = opts[numIdx].key;
                }
                if (!answerKey) { skipped++; continue; }

                const qid = q.id || `${sid}_${chKey}_${subjQuestions.length}`;
                const stemHash = `${sid}::${norm(stem).slice(0, 120)}`;
                const isDup = seenStemSet.has(stemHash);
                seenStemSet.add(stemHash);

                const isPast = Boolean(q.pastExam || isPastFile);
                const isSenny = isSennyFile || String(q.source || "").includes("سني") || String(q.examTag || "").includes("سني");
                const isOcr = Boolean(
                  q.ocr ||
                  String(qid).toLowerCase().includes("ocr") ||
                  String(q.source || "").toLowerCase().includes("ocr") ||
                  String(q.examTag || "").toLowerCase().includes("ocr") ||
                  String(chTitle).toLowerCase().includes("ocr")
                );

                subjQuestions.push({
                  id: qid,
                  subject: sid,
                  chapterKey: chKey,
                  chapterTitle: chEntry.title,
                  text: stem,
                  options: opts,       // [{ key: "A", text: "..." }, ...]
                  answerKey,           // exact letter key matching option.key
                  exp: String(q.explanation || q.exp || "").trim(),
                  pastExam: isPast,
                  examTag: String(q.examTag || "").trim(),
                  star: Boolean(q.star),
                  repeat: Number(q.repeat) || 0,
                  source: String(q.source || (isSenny ? "سني" : "")).trim(),
                  isSenny,
                  isOcr,
                  isDuplicate: isDup
                });
                chEntry.count++;
                if (isPast) chEntry.pastCount++;
                if (isSenny) chEntry.sennyCount++;
                if (isOcr) chEntry.ocrCount++;
              }
            }
          } catch (err) {
            console.warn("Skipped file:", relFile, err);
          }
        }

        mergedQuestions.push(...subjQuestions);
        subjectsOut.push({
          id: sid,
          name: sMeta.name || sid,
          short: sMeta.short || sMeta.name,
          count: subjQuestions.length,
          color: meta.color,
          tag: meta.tag,
          chapters: Array.from(chapterMap.values())
        });
      }

      if (mergedQuestions.length > 0) {
        ALL_QUESTIONS = mergedQuestions;
        SUBJECTS = subjectsOut;
        SKIPPED_BAD_COUNT = skipped;
      }
      if (statusEl) {
        statusEl.innerHTML = `<span class="q-data-dot"></span>${ALL_QUESTIONS.length.toLocaleString()} valid Qs${SKIPPED_BAD_COUNT ? ` · ${SKIPPED_BAD_COUNT} skipped` : ""}`;
      }
    } catch (e) {
      console.warn("Manifest load error:", e);
      if (statusEl) statusEl.innerHTML = `<span class="q-data-dot" style="background:#f87171"></span>Offline / local`;
    }

    populateTimerSubjects();
    renderHome();
    renderDashboard();
  }

  function getAllQuestions() {
    return [...ALL_QUESTIONS, ...(ui.customQuestions || [])];
  }

  /* ==================== STUDY TIMER ==================== */
  function populateTimerSubjects() {
    const sel = document.getElementById("studyTimerSubject");
    if (!sel) return;
    sel.innerHTML = SUBJECTS.map(s => `<option value="${s.id}" ${s.id === ui.timerSubject ? "selected" : ""}>${esc(s.name)}</option>`).join("");
  }
  function updateStudyTimerUI() {
    const clock = document.getElementById("studyTimerClock");
    const btn = document.getElementById("studyTimerStartBtn");
    if (clock) {
      clock.textContent = formatClock(studyTimerSessionSecs);
      clock.classList.toggle("is-running", studyTimerRunning);
    }
    if (btn) btn.textContent = studyTimerRunning ? "Pause" : "Start";
  }
  function toggleStudyTimer() {
    if (studyTimerRunning) {
      studyTimerRunning = false;
      if (studyTimerInterval) { clearInterval(studyTimerInterval); studyTimerInterval = null; }
      toast("Timer paused & saved");
    } else {
      studyTimerRunning = true;
      studyTimerInterval = setInterval(() => {
        studyTimerSessionSecs++;
        addStudySeconds(ui.timerSubject, 1);
        updateStudyTimerUI();
        if (studyTimerSessionSecs % 5 === 0) { renderDonuts(); renderHeatmap(); }
      }, 1000);
      toast(`Tracking ${SUBJECTS.find(s => s.id === ui.timerSubject)?.short || ui.timerSubject}`);
    }
    updateStudyTimerUI();
  }

  setInterval(() => {
    if (ui.view === "quiz" && quizDeck.length && quizDeck[quizIndex] && !document.hidden && !studyTimerRunning) {
      addStudySeconds(quizDeck[quizIndex].subject, 1);
    }
  }, 1000);

  /* ==================== 6-SUBJECT DONUT CHART ==================== */
  function renderSingleDonut(svgId, centerId, badgeId, legendId) {
    const svg = document.getElementById(svgId);
    const center = document.getElementById(centerId);
    const badge = badgeId ? document.getElementById(badgeId) : null;
    const legend = document.getElementById(legendId);
    if (!svg || !legend) return;

    const r = 46, circ = 2 * Math.PI * r;
    const totals = SUBJECTS.map(s => ({ ...s, secs: Math.max(0, Number(studyTime.bySubject[s.id]) || 0) }));
    const grandTotal = totals.reduce((acc, s) => acc + s.secs, 0);

    if (center) center.textContent = formatDuration(grandTotal);
    if (badge) badge.textContent = `${formatDuration(grandTotal)} total`;

    let offset = 0;
    let arcsHtml = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--line)" stroke-width="14"></circle>`;
    if (grandTotal > 0) {
      totals.forEach(s => {
        if (s.secs <= 0) return;
        const frac = s.secs / grandTotal;
        const dash = Math.max(2, frac * circ);
        arcsHtml += `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${s.color}" stroke-width="14" stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt"><title>${esc(s.name)}: ${formatDuration(s.secs)} (${Math.round(frac*100)}%)</title></circle>`;
        offset += frac * circ;
      });
    } else {
      const seg = circ / SUBJECTS.length;
      totals.forEach((s, i) => {
        arcsHtml += `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${s.color}" stroke-opacity="0.28" stroke-width="12" stroke-dasharray="${(seg - 3).toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-i * seg).toFixed(2)}"></circle>`;
      });
    }
    svg.innerHTML = arcsHtml;
    legend.innerHTML = totals.map(s => {
      const pct = grandTotal > 0 ? Math.round((s.secs / grandTotal) * 100) : 0;
      return `<div class="donut-leg-item"><span class="donut-leg-name"><span class="subject-dot" style="background:${s.color}"></span>${esc(s.short || s.name)}</span><span class="donut-leg-time">${formatDuration(s.secs)}${grandTotal > 0 ? ` · ${pct}%` : ""}</span></div>`;
    }).join("");
  }
  function renderDonuts() {
    renderSingleDonut("studyDonutSvg", "donutCenterVal", "donutTotalBadge", "studyDonutLegend");
    renderSingleDonut("dashDonutSvg", "dashDonutCenterVal", "dashTimerTotal", "dashDonutLegend");
  }

  /* ==================== SUBJECT-FILTERED HEATMAP ==================== */
  function renderHeatmap() {
    const grid = document.getElementById("heatmapGrid");
    const filterWrap = document.getElementById("hmSubjectFilters");
    if (!grid) return;
    const isTime = ui.hmMetric === "time";
    document.getElementById("hmMetricQsBtn")?.classList.toggle("is-active", !isTime);
    document.getElementById("hmMetricTimeBtn")?.classList.toggle("is-active", isTime);
    if (filterWrap) {
      filterWrap.innerHTML = [
        `<button class="chip ${ui.hmSubject === "all" ? "is-active" : ""}" data-hm-subj="all">All subjects</button>`,
        ...SUBJECTS.map(s => `<button class="chip ${ui.hmSubject === s.id ? "is-active" : ""}" data-hm-subj="${s.id}"><span class="subject-dot" style="background:${s.color}"></span>${esc(s.short || s.name)}</button>`)
      ].join("");
      filterWrap.querySelectorAll("[data-hm-subj]").forEach(btn => {
        btn.addEventListener("click", () => { ui.hmSubject = btn.dataset.hmSubj; saveUi(); renderHeatmap(); });
      });
    }
    const activeColor = ui.hmSubject === "all" ? "#10b981" : (SUBJECT_META[ui.hmSubject]?.color || "#10b981");
    const cols = 14 * 7, today = new Date();
    let html = "";
    for (let i = cols - 1; i >= 0; i--) {
      const d = new Date(today); d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      let qCnt = 0, tSecs = 0;
      if (ui.hmSubject === "all") {
        qCnt = (qbState.activity && qbState.activity[iso]) || 0;
        for (const sid of Object.keys(studyTime.bySubjectDay || {})) tSecs += (studyTime.bySubjectDay[sid]?.[iso]) || 0;
      } else {
        qCnt = (studyTime.qsBySubjectDay?.[ui.hmSubject]?.[iso]) || 0;
        tSecs = (studyTime.bySubjectDay?.[ui.hmSubject]?.[iso]) || 0;
      }
      const val = isTime ? Math.round(tSecs / 60) : qCnt;
      const alpha = val === 0 ? 0 : isTime
        ? (val < 15 ? 0.3 : val < 45 ? 0.54 : val < 90 ? 0.78 : 1)
        : (val < 10 ? 0.3 : val < 25 ? 0.54 : val < 45 ? 0.78 : 1);
      html += `<span class="hm-cell" style="${alpha > 0 ? `background:${activeColor};opacity:${alpha};border-color:${activeColor}` : ""}" title="${iso} — ${qCnt} Qs · ${formatDuration(tSecs)}"></span>`;
    }
    grid.innerHTML = html;
  }

  /* ==================== CONSTELLATION, LIQUID THUMB, THEME ==================== */
  const cCanvas = document.getElementById("constellationCanvas");
  const cCtx = cCanvas ? cCanvas.getContext("2d") : null;
  function resizeCanvas() { if (!cCanvas) return; cCanvas.width = window.innerWidth; cCanvas.height = window.innerHeight; drawConstellation(); }
  function drawConstellation() {
    if (!cCanvas || !cCtx) return;
    cCtx.clearRect(0, 0, cCanvas.width, cCanvas.height);
    if (qbState.prefs.lowMotion) return;
    const isLight = document.documentElement.dataset.theme === "light";
    cCtx.strokeStyle = isLight ? "rgba(5,150,105,0.14)" : "rgba(34,211,238,0.13)";
    cCtx.lineWidth = 1;
    const pts = [[0.08,0.18],[0.18,0.28],[0.24,0.14],[0.36,0.24],[0.52,0.12],[0.64,0.26],[0.78,0.16],[0.88,0.3],[0.14,0.68],[0.29,0.78],[0.45,0.66],[0.61,0.82],[0.74,0.64],[0.89,0.76]];
    cCtx.beginPath();
    for (let i = 0; i < pts.length - 1; i++) { if (i % 3 === 2) continue; cCtx.moveTo(pts[i][0]*cCanvas.width, pts[i][1]*cCanvas.height); cCtx.lineTo(pts[i+1][0]*cCanvas.width, pts[i+1][1]*cCanvas.height); }
    cCtx.stroke();
    cCtx.fillStyle = isLight ? "rgba(5,150,105,0.34)" : "rgba(16,185,129,0.42)";
    pts.forEach(p => { cCtx.beginPath(); cCtx.arc(p[0]*cCanvas.width, p[1]*cCanvas.height, 2.2, 0, Math.PI*2); cCtx.fill(); });
  }
  window.addEventListener("resize", resizeCanvas);

  function moveLiquidThumb(container, thumb, activeBtn, animate = true) {
    if (!container || !thumb || !activeBtn) return;
    const cRect = container.getBoundingClientRect();
    const bRect = activeBtn.getBoundingClientRect();
    thumb.style.width = `${bRect.width}px`;
    thumb.style.transform = `translateX(${Math.max(0, bRect.left - cRect.left + container.scrollLeft - 4)}px)`;
    if (animate && !qbState.prefs.lowMotion) { thumb.classList.remove("is-moving"); void thumb.offsetWidth; thumb.classList.add("is-moving"); }
  }

  function applyTheme() {
    const theme = qbState.prefs.theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    document.body.classList.toggle("low-perf", Boolean(qbState.prefs.lowMotion));
    const scale = Math.min(1.45, Math.max(0.8, Number(qbState.prefs.fontScale) || 1));
    document.documentElement.style.setProperty("--q-font-scale", String(scale));
    const slider = document.getElementById("fontScaleSlider");
    const val = document.getElementById("fontScaleValue");
    if (slider) slider.value = String(Math.round(scale * 100));
    if (val) val.textContent = `${Math.round(scale * 100)}%`;
    const icon = document.getElementById("themeIcon");
    if (icon) {
      icon.innerHTML = theme === "light"
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
    }
    drawConstellation();
  }

  function toggleThemeAnimated(ev) {
    const next = qbState.prefs.theme === "light" ? "dark" : "light";
    const apply = () => { qbState.prefs.theme = next; saveQB(); applyTheme(); };
    if (qbState.prefs.lowMotion || !document.startViewTransition) { apply(); return; }
    const x = ev && ev.clientX ? ev.clientX : window.innerWidth - 60;
    const y = ev && ev.clientY ? ev.clientY : 32;
    const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const vt = document.startViewTransition(apply);
    vt.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
        { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" }
      );
    }).catch(() => {});
  }

  function setQuizFocusMode(on) {
    isFocusMode = Boolean(on);
    document.body.classList.toggle("is-quiz-focus", isFocusMode);
    const btn = document.getElementById("quizFocusBtn");
    if (btn) { btn.classList.toggle("is-on", isFocusMode); btn.textContent = isFocusMode ? "✕ Exit Focus (F)" : "⛶ Focus (F)"; }
    if (isFocusMode && document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (!isFocusMode && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && isFocusMode) {
      isFocusMode = false; document.body.classList.remove("is-quiz-focus");
      const btn = document.getElementById("quizFocusBtn");
      if (btn) { btn.classList.remove("is-on"); btn.textContent = "⛶ Focus (F)"; }
    }
  });

  function switchView(nextView) {
    if (!VIEWS.includes(nextView)) nextView = "home";
    if (nextView !== "quiz" && isFocusMode) setQuizFocusMode(false);
    const oldIdx = VIEWS.indexOf(ui.view), newIdx = VIEWS.indexOf(nextView);
    ui.view = nextView; saveUi();
    document.querySelectorAll(".view").forEach(v => v.classList.remove("is-active", "enter-right", "enter-left"));
    const target = document.getElementById(`view-${nextView}`);
    if (target) { target.classList.add("is-active"); if (oldIdx !== newIdx && !qbState.prefs.lowMotion) target.classList.add(newIdx >= oldIdx ? "enter-right" : "enter-left"); }
    document.querySelectorAll("#pageNav .nav-pill").forEach(b => b.classList.toggle("is-active", b.dataset.view === nextView));
    moveLiquidThumb(document.getElementById("pageNav"), document.getElementById("navThumb"), document.querySelector(`#pageNav .nav-pill[data-view="${nextView}"]`), true);
    if (nextView === "dashboard") {
      renderDashboard();
      setTimeout(() => moveLiquidThumb(document.getElementById("modeSegmented"), document.getElementById("modeThumb"), document.querySelector(`#modeSegmented .seg-btn[data-mode="${ui.mode}"]`), false), 30);
    }
    if (nextView === "home") renderHome();
    if (nextView === "studytime") renderStudyTimeView();
    if (nextView === "library") renderLibrary();
    if (nextView === "quiz") renderQuizQuestion();
  }

  /* ==================== HOME & REAL TARGETS ==================== */
  function formatCountdown(dateStr) {
    const diff = new Date(dateStr).getTime() - Date.now();
    if (diff <= 0) return { text: "Exam Day!", urgent: true };
    const d = Math.floor(diff / 86400000), h = Math.floor((diff % 86400000) / 3600000), m = Math.floor((diff % 3600000) / 60000);
    return { text: `${d}d ${String(h).padStart(2,"0")}h ${String(m).padStart(2,"0")}m`, urgent: d <= 5 };
  }

  function renderStats() {
    const { total, acc } = getAccuracyStats();
    const streak = window.QBStorage ? window.QBStorage.computeStreak(qbState.activity || {}) : 0;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set("statQuestions", total ? total.toLocaleString() : getAllQuestions().length.toLocaleString());
    set("statAccuracy", `${acc}%`);
    set("statTier", `${Object.keys(qbState.bookmarks || {}).length} saved`);
    set("statStreak", `${streak}d`);
    set("headerSrVal", `${total} solved`);
  }

  function renderTargets() {
    const wrap = document.getElementById("targetsGrid");
    if (!wrap) return;
    const all = getAllQuestions();
    const sorted = [...(ui.targets || [])].sort((a, b) => new Date(a.date) - new Date(b.date));
    wrap.innerHTML = sorted.map(t => {
      const cd = formatCountdown(t.date);
      // Real live progress computed from actual answers (zero fake hardcoded numbers!)
      let liveTotal = Number(t.total) || 0;
      let liveSolved = Number(t.solved) || 0;
      if (t.subject) {
        const sQs = all.filter(q => q.subject === t.subject);
        liveTotal = sQs.length;
        liveSolved = sQs.filter(q => qbState.answers[q.id]).length;
      }
      const pct = liveTotal ? Math.min(100, Math.round((liveSolved / liveTotal) * 100)) : 0;
      return `
        <article class="bento-card target-card">
          <div class="between mb-1">
            <span class="badge ${cd.urgent ? "badge-gold" : ""}">${cd.urgent ? "Upcoming soon" : "Midterm Target"}</span>
            <button class="icon-btn" style="width:26px;height:26px;font-size:0.75rem" data-del-target="${t.id}" title="Remove">✕</button>
          </div>
          <h3 style="margin:0 0 6px;font-size:1rem">${esc(t.name)}</h3>
          <div class="countdown-text" data-countdown-id="${t.id}">${cd.text}</div>
          <div class="between" style="font-size:0.76rem;color:var(--text-muted);margin:10px 0 6px">
            <span>Progress: <strong class="mono" style="color:var(--text)">${pct}%</strong></span>
            <span class="mono">${liveSolved}/${liveTotal}</span>
          </div>
          <div class="progress-bar"><span style="width:${pct}%"></span></div>
        </article>
      `;
    }).join("");
    wrap.querySelectorAll("[data-del-target]").forEach(btn => {
      btn.addEventListener("click", () => { ui.targets = ui.targets.filter(t => t.id !== btn.dataset.delTarget); saveUi(); renderTargets(); });
    });
    if (sorted[0]) {
      const ne = document.getElementById("dashNextExamName"), nt = document.getElementById("dashNextExamTimer");
      if (ne) ne.textContent = sorted[0].name;
      if (nt) nt.textContent = formatCountdown(sorted[0].date).text;
    }
  }

  function renderHome() {
    renderStats(); renderTargets(); updateStudyTimerUI(); renderDonuts(); renderHeatmap();
  }

  setInterval(() => {
    document.querySelectorAll("[data-countdown-id]").forEach(el => {
      const t = (ui.targets || []).find(x => x.id === el.dataset.countdownId);
      if (t) el.textContent = formatCountdown(t.date).text;
    });
    const sorted = [...(ui.targets || [])].sort((a, b) => new Date(a.date) - new Date(b.date));
    if (sorted[0]) { const nt = document.getElementById("dashNextExamTimer"); if (nt) nt.textContent = formatCountdown(sorted[0].date).text; }
  }, 1000);

  /* ==================== DASHBOARD & FILTERS ==================== */
  function getFilteredDeck(override = null) {
    const all = getAllQuestions();
    const selSubjs = override && override.subject ? [override.subject] : ui.selectedSubjects;
    const tagF = override && override.tag ? override.tag : ui.tagFilter;
    return all.filter(q => {
      if (ui.hideOcr && q.isOcr && tagF !== "reported") return false;
      if (ui.dedup && q.isDuplicate && tagF === "all") return false;
      if (selSubjs.length && !selSubjs.includes(q.subject)) return false;
      if (!override && ui.selectedChapters && ui.selectedChapters[q.subject] && ui.selectedChapters[q.subject].length) {
        if (!ui.selectedChapters[q.subject].includes(q.chapterKey)) return false;
      }
      if (tagF === "past" && !q.pastExam) return false;
      if (tagF === "senny" && !q.isSenny) return false;
      if (tagF === "unanswered" && qbState.answers[q.id]) return false;
      if (tagF === "wrong" && !qbState.mistakes[q.id]) return false;
      if (tagF === "bookmarked" && !qbState.bookmarks[q.id]) return false;
      if (tagF === "reported" && !reported[q.id]) return false;
      return true;
    });
  }

  function renderChaptersPanel() {
    const panel = document.getElementById("chaptersPanel");
    if (!panel) return;
    const all = getAllQuestions();

    // Inside-Subject Drilldown View when user clicked into a specific subject
    if (ui.focusedSubject) {
      const s = SUBJECTS.find(x => x.id === ui.focusedSubject);
      if (s) {
        const picked = (ui.selectedChapters && ui.selectedChapters[s.id]) || [];
        const sQs = all.filter(q => q.subject === s.id);
        const sWrong = sQs.filter(q => qbState.mistakes[q.id]);
        const sBm = sQs.filter(q => qbState.bookmarks[q.id]);
        panel.innerHTML = `
          <div class="subject-detail-panel">
            <div class="between" style="flex-wrap:wrap;gap:8px">
              <div class="row" style="gap:10px">
                <button class="btn btn-ghost btn-sm" id="backAllSubjectsBtn">← All subjects</button>
                <span style="font-size:0.95rem;font-weight:700"><span class="subject-dot" style="background:${s.color}"></span>${esc(s.name)}</span>
                <span class="mono dim" style="font-size:0.74rem">${s.count} Qs · ${s.chapters.length} chapters</span>
              </div>
              <div class="row" style="gap:6px">
                <button class="btn btn-ghost btn-sm" id="subjWrongStartBtn" ${sWrong.length ? "" : "disabled"}>Mistakes (${sWrong.length})</button>
                <button class="btn btn-ghost btn-sm" id="subjBmStartBtn" ${sBm.length ? "" : "disabled"}>Saved (${sBm.length})</button>
                <button class="btn btn-primary btn-sm" id="subjStartPickedBtn">Start ${picked.length ? "selected (" + picked.length + ")" : "all"}</button>
              </div>
            </div>
            <div class="chapter-list-grid">
              ${s.chapters.map(ch => {
                const chQs = sQs.filter(q => q.chapterKey === ch.key);
                const chDone = chQs.filter(q => qbState.answers[q.id]).length;
                const isSel = picked.includes(ch.key);
                return `
                  <button class="chapter-row-card ${isSel ? "is-selected" : ""}" data-ch-subj="${s.id}" data-ch-key="${esc(ch.key)}">
                    <div class="between" style="width:100%">
                      <span style="font-size:0.8rem;font-weight:600;color:var(--text)">${esc(ch.title)}</span>
                      <span class="mono dim" style="font-size:0.7rem">${chDone}/${ch.count}</span>
                    </div>
                    <div class="row" style="gap:6px;font-size:0.68rem">
                      ${ch.pastCount ? `<span style="color:#fbbf24">★ ${ch.pastCount} Past</span>` : ""}
                      ${ch.sennyCount ? `<span style="color:var(--accent)">سني ${ch.sennyCount}</span>` : ""}
                      ${ch.ocrCount ? `<span style="color:#fbbf24">⚠ OCR ${ch.ocrCount}</span>` : ""}
                    </div>
                  </button>
                `;
              }).join("")}
            </div>
          </div>
        `;
        document.getElementById("backAllSubjectsBtn")?.addEventListener("click", () => {
          ui.focusedSubject = null; saveUi(); renderChaptersPanel();
        });
        document.getElementById("subjWrongStartBtn")?.addEventListener("click", () => {
          const deck = getFilteredDeck({ subject: s.id, tag: "wrong" });
          if (deck.length) launchQuiz(deck);
        });
        document.getElementById("subjBmStartBtn")?.addEventListener("click", () => {
          const deck = getFilteredDeck({ subject: s.id, tag: "bookmarked" });
          if (deck.length) launchQuiz(deck);
        });
        document.getElementById("subjStartPickedBtn")?.addEventListener("click", () => {
          const selCh = (ui.selectedChapters && ui.selectedChapters[s.id]) || [];
          let deck = all.filter(q => q.subject === s.id);
          if (ui.hideOcr) deck = deck.filter(q => !q.isOcr);
          if (selCh.length) deck = deck.filter(q => selCh.includes(q.chapterKey));
          if (!deck.length) { toast("No matching questions"); return; }
          launchQuiz(deck.slice(0, Math.max(1, ui.sessionCount)));
        });
        panel.querySelectorAll("[data-ch-key]").forEach(btn => {
          btn.addEventListener("click", () => {
            const sid = btn.dataset.chSubj, ck = btn.dataset.chKey;
            if (!ui.selectedChapters) ui.selectedChapters = {};
            const arr = ui.selectedChapters[sid] ? [...ui.selectedChapters[sid]] : [];
            const i = arr.indexOf(ck); if (i >= 0) arr.splice(i, 1); else arr.push(ck);
            ui.selectedChapters[sid] = arr; saveUi(); renderChaptersPanel(); updateSummary();
          });
        });
        return;
      }
    }

    const activeSubjects = SUBJECTS.filter(s => ui.selectedSubjects.includes(s.id) && s.chapters && s.chapters.length);
    if (!activeSubjects.length) {
      panel.innerHTML = `<div class="muted" style="font-size:0.78rem">Click any subject above to open its chapters & tags.</div>`;
      return;
    }
    panel.innerHTML = `
      <div class="between mb-1">
        <span style="font-size:0.82rem;font-weight:600">Tip: click <strong style="color:var(--accent)">Open chapters →</strong> on any subject to drill down inside it</span>
        <button class="btn btn-ghost btn-sm" id="clearChaptersBtn">All chapters</button>
      </div>
      ${activeSubjects.map(s => {
        const picked = (ui.selectedChapters && ui.selectedChapters[s.id]) || [];
        return `
          <div class="chapter-subject-group">
            <div class="chapter-group-head">
              <span style="font-size:0.82rem;font-weight:600"><span class="subject-dot" style="background:${s.color}"></span>${esc(s.name)}</span>
              <div class="row" style="gap:6px">
                <span class="mono dim" style="font-size:0.7rem">${picked.length ? picked.length + " selected" : "All (" + s.chapters.length + ")"}</span>
                <button class="btn btn-ghost btn-sm" style="padding:2px 8px;font-size:0.7rem" data-open-subj="${s.id}">Open chapters →</button>
              </div>
            </div>
            <div class="chapter-chips">
              ${s.chapters.map(ch => `
                <button class="chapter-chip ${picked.includes(ch.key) ? "is-selected" : ""}" data-ch-subj="${s.id}" data-ch-key="${esc(ch.key)}">
                  <span>${esc(ch.title)}</span>
                  ${ch.pastCount ? `<span style="color:#fbbf24;font-size:0.66rem">★${ch.pastCount}</span>` : ""}
                  ${ch.sennyCount ? `<span style="color:var(--accent);font-size:0.66rem">سني</span>` : ""}
                  ${ch.ocrCount ? `<span style="color:#fbbf24;font-size:0.66rem">⚠OCR</span>` : ""}
                  <span class="ch-cnt">${ch.count}</span>
                </button>
              `).join("")}
            </div>
          </div>`;
      }).join("")}`;
    document.getElementById("clearChaptersBtn")?.addEventListener("click", () => { ui.selectedChapters = {}; saveUi(); renderChaptersPanel(); updateSummary(); });
    panel.querySelectorAll("[data-open-subj]").forEach(btn => {
      btn.addEventListener("click", () => { ui.focusedSubject = btn.dataset.openSubj; saveUi(); renderChaptersPanel(); });
    });
    panel.querySelectorAll("[data-ch-key]").forEach(btn => {
      btn.addEventListener("click", () => {
        const sid = btn.dataset.chSubj, ck = btn.dataset.chKey;
        if (!ui.selectedChapters) ui.selectedChapters = {};
        const arr = ui.selectedChapters[sid] ? [...ui.selectedChapters[sid]] : [];
        const i = arr.indexOf(ck); if (i >= 0) arr.splice(i, 1); else arr.push(ck);
        ui.selectedChapters[sid] = arr; saveUi(); renderChaptersPanel(); updateSummary();
      });
    });
  }

  function renderReviewBySubject() {
    const grid = document.getElementById("reviewSubjGrid");
    if (!grid) return;
    const all = getAllQuestions();
    grid.innerHTML = SUBJECTS.map(s => {
      const sQs = all.filter(q => q.subject === s.id);
      const wrongCnt = sQs.filter(q => qbState.mistakes[q.id]).length;
      const bmCnt = sQs.filter(q => qbState.bookmarks[q.id]).length;
      return `
        <div class="review-subj-btn" style="cursor:default">
          <span style="font-size:0.82rem;font-weight:600"><span class="subject-dot" style="background:${s.color}"></span>${esc(s.short || s.name)}</span>
          <div class="rv-counts">
            <span class="rv-wrong">${wrongCnt} wrong</span><span class="dim">·</span><span class="rv-bm">${bmCnt} saved</span>
          </div>
          <div class="rv-actions">
            <button class="rv-mini-btn is-wrong-btn" data-rev-go="wrong" data-rev-subj="${s.id}" ${wrongCnt ? "" : "disabled"}>Mistakes quiz</button>
            <button class="rv-mini-btn" data-rev-go="bookmarked" data-rev-subj="${s.id}" ${bmCnt ? "" : "disabled"}>Saved</button>
          </div>
        </div>`;
    }).join("");
    grid.querySelectorAll("[data-rev-go]").forEach(btn => {
      btn.addEventListener("click", () => {
        const deck = getFilteredDeck({ subject: btn.dataset.revSubj, tag: btn.dataset.revGo });
        if (!deck.length) { toast("No matching questions in this subject"); return; }
        launchQuiz(deck);
      });
    });
  }

  function renderDashboard() {
    const grid = document.getElementById("subjectsGrid");
    if (!grid) return;
    const all = getAllQuestions();
    renderDonuts();
    grid.innerHTML = SUBJECTS.map(s => {
      const selected = ui.selectedSubjects.includes(s.id);
      const sQs = all.filter(q => q.subject === s.id);
      const sAns = sQs.filter(q => qbState.answers[q.id]);
      const sCor = sAns.filter(q => qbState.answers[q.id].correct).length;
      const sAcc = sAns.length ? Math.round((sCor / sAns.length) * 100) : 0;
      const logged = formatDuration(studyTime.bySubject[s.id] || 0);
      return `
        <button class="subject-tile ${selected ? "is-selected" : ""}" data-subject="${s.id}">
          <div class="between mb-1">
            <span style="font-size:0.86rem;font-weight:600"><span class="subject-dot" style="background:${s.color}"></span>${esc(s.name)}</span>
            <span class="mono muted" style="font-size:0.74rem">${s.count}</span>
          </div>
          <div class="dim" style="font-size:0.72rem">${esc(s.tag)}</div>
          <div class="subject-tile-meta">
            <span>${sAns.length}/${s.count} solved · ${logged}</span>
            <span class="mono" style="color:${sAcc >= 75 ? "var(--ok)" : "var(--text-muted)"}">${sAns.length ? sAcc + "%" : "—"}</span>
          </div>
          <div class="mini-acc-bar"><span style="width:${s.count ? Math.round((sAns.length / s.count) * 100) : 0}%;background:${s.color}"></span></div>
          <span class="subject-open-btn" data-tile-open="${s.id}">Open chapters →</span>
        </button>`;
    }).join("");
    grid.querySelectorAll("[data-tile-open]").forEach(el => {
      el.addEventListener("click", (ev) => { ev.stopPropagation(); ui.focusedSubject = el.dataset.tileOpen; if (!ui.selectedSubjects.includes(ui.focusedSubject)) ui.selectedSubjects.push(ui.focusedSubject); saveUi(); renderDashboard(); });
    });
    grid.querySelectorAll("[data-subject]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.subject;
        if (ui.selectedSubjects.includes(id)) ui.selectedSubjects = ui.selectedSubjects.filter(x => x !== id);
        else ui.selectedSubjects.push(id);
        saveUi(); renderDashboard();
      });
    });

    const modeCard = document.getElementById("modeOptionsCard");
    if (ui.mode === "shuffle") {
      modeCard.style.display = "block";
      modeCard.innerHTML = `<div class="between"><div><strong style="font-size:0.88rem">Shuffle mode</strong><div class="muted" style="font-size:0.76rem">Randomize order across selected subjects & chapters</div></div><button class="switch ${ui.shuffleInstant ? "is-on" : ""}" id="inlineInstantBtn"></button></div>`;
      document.getElementById("inlineInstantBtn").addEventListener("click", () => { ui.shuffleInstant = !ui.shuffleInstant; saveUi(); renderDashboard(); });
    } else if (ui.mode === "timed") {
      modeCard.style.display = "block";
      modeCard.innerHTML = `<div class="grid-2"><div class="field" style="margin:0"><label>Time limit (minutes)</label><input class="input mono" type="number" min="5" max="180" id="timedMinsInput" value="${ui.timedMins}" /></div><div class="field" style="margin:0"><label>Questions cap</label><input class="input mono" type="number" min="1" max="200" id="timedCountInput" value="${ui.sessionCount}" /></div></div>`;
      document.getElementById("timedMinsInput").addEventListener("input", (e) => { ui.timedMins = Math.max(5, Number(e.target.value) || 25); saveUi(); updateSummary(); });
      document.getElementById("timedCountInput").addEventListener("input", (e) => { ui.sessionCount = Math.max(1, Number(e.target.value) || 20); saveUi(); updateSummary(); });
    } else modeCard.style.display = "none";

    document.querySelectorAll("#tagFilterRow .chip").forEach(c => c.classList.toggle("is-active", c.dataset.tag === ui.tagFilter));
    document.getElementById("toggleSpectate").classList.toggle("is-on", ui.spectate);
    document.getElementById("toggleDedup").classList.toggle("is-on", ui.dedup);
    document.getElementById("toggleHorizontal").classList.toggle("is-on", ui.horizontal);
    document.getElementById("toggleHideOcr")?.classList.toggle("is-on", ui.hideOcr);
    renderChaptersPanel();
    renderReviewBySubject();
    updateSummary();
  }

  function updateSummary() {
    const deck = getFilteredDeck();
    const maxCount = Math.max(1, deck.length);
    const slider = document.getElementById("sessionCountSlider");
    if (slider) {
      slider.max = String(Math.min(maxCount, 200));
      if (ui.sessionCount > maxCount && deck.length > 0) ui.sessionCount = Math.min(maxCount, 200);
      if (ui.sessionCount < 1) ui.sessionCount = 1;
      slider.value = String(Math.min(ui.sessionCount, Number(slider.max)));
    }
    const targetCount = deck.length ? Math.min(ui.sessionCount, deck.length) : 0;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set("sessionCountLabel", String(targetCount));
    set("sessionPoolMax", `of ${deck.length.toLocaleString()} matching`);
    const totalPool = Math.max(1, getAllQuestions().length);
    const ring = document.getElementById("summaryRing");
    if (ring) ring.style.strokeDashoffset = String(207.3 - (Math.min(100, Math.round((deck.length / totalPool) * 100)) / 100) * 207.3);
    set("summaryCount", String(targetCount));
    set("summaryPoolLabel", `Valid QBank: ${totalPool.toLocaleString()} Qs`);
    set("summaryMode", ui.mode.charAt(0).toUpperCase() + ui.mode.slice(1));
    set("summarySubjects", ui.selectedSubjects.length === SUBJECTS.length ? "All (6)" : `${ui.selectedSubjects.length} selected`);
    set("summaryTime", ui.mode === "timed" ? `${ui.timedMins} min` : `~${Math.max(1, Math.round(targetCount * 1.1))} min`);
    set("summarySpectate", ui.spectate ? "On" : "Off");
    const { total, acc } = getAccuracyStats();
    set("summaryAcc", `${acc}%`);
    set("summaryQuality", !total ? "No attempts yet" : acc >= 85 ? "Strong" : acc >= 65 ? "Steady" : "Needs review");
    set("wrongCountBadge", String(Object.keys(qbState.mistakes || {}).length));
    set("bookmarkCountBadge", String(Object.keys(qbState.bookmarks || {}).length));
    set("reportedChipCount", String(Object.keys(reported || {}).length));
  }

  /* ==================== QUIZ ENGINE (STRICT KEY GRADING, NO FAKE %!) ==================== */
  function launchQuiz(customDeck) {
    let deck = customDeck ? [...customDeck] : getFilteredDeck();
    if (!deck.length) { toast("No matching questions found"); return; }
    if (ui.mode === "shuffle") deck.sort(() => Math.random() - 0.5);
    if (!customDeck) deck = deck.slice(0, Math.max(1, ui.sessionCount));
    if (ui.mode === "timed") startTimer(ui.timedMins * 60); else stopTimer();
    quizDeck = deck; quizIndex = 0; switchView("quiz");
  }
  function startTimer(secs) {
    stopTimer(); timerSecondsLeft = secs;
    const el = document.getElementById("quizTimer"); el.style.display = "inline";
    const tick = () => {
      el.textContent = `${String(Math.floor(timerSecondsLeft / 60)).padStart(2,"0")}:${String(timerSecondsLeft % 60).padStart(2,"0")}`;
      if (timerSecondsLeft > 0) timerSecondsLeft--; else { stopTimer(); toast("Time is up!"); }
    };
    tick(); timerInterval = setInterval(tick, 1000);
  }
  function stopTimer() { if (timerInterval) { clearInterval(timerInterval); timerInterval = null; } const el = document.getElementById("quizTimer"); if (el) el.style.display = "none"; }

  function renderQuizQuestion() {
    if (!quizDeck.length) { const fb = getFilteredDeck(); if (!fb.length) return; quizDeck = fb.slice(0, 20); }
    const q = quizDeck[quizIndex] || quizDeck[0];
    const subMeta = SUBJECTS.find(s => s.id === q.subject);
    document.getElementById("quizSubjectBadge").textContent = subMeta ? subMeta.name : q.subject;
    document.getElementById("quizTagBadge").textContent = q.chapterTitle || "QBank";
    document.getElementById("quizSpectateBadge").style.display = ui.spectate ? "inline-flex" : "none";
    document.getElementById("quizCounter").textContent = `${quizIndex + 1} / ${quizDeck.length}`;
    document.getElementById("quizProgressFill").style.width = `${((quizIndex + 1) / quizDeck.length) * 100}%`;
    document.getElementById("quizQuestionText").textContent = q.text;

    const prov = document.getElementById("quizProvenanceRow");
    if (prov) {
      const badges = [];
      if (q.isOcr) badges.push(`<span class="badge q-badge-ocr">⚠ OCR: راجع المصدر</span>`);
      if (reported[q.id]) badges.push(`<span class="badge q-badge-reported">⚑ Reported</span>`);
      if (q.pastExam) badges.push(`<span class="badge q-badge-star">★ ${esc(q.examTag || "Past Exam")}</span>`);
      if (q.isSenny) badges.push(`<span class="badge q-badge-senny">سني</span>`);
      if (q.repeat > 1) badges.push(`<span class="badge q-badge-repeat">×${q.repeat}</span>`);
      if (q.source && !q.source.includes("سني") && !q.source.toLowerCase().includes("ocr")) badges.push(`<span class="badge">${esc(q.source)}</span>`);
      prov.innerHTML = badges.join("");
    }

    const repBtn = document.getElementById("quizReportBtn");
    if (repBtn) {
      const isRep = Boolean(reported[q.id]);
      repBtn.classList.toggle("is-reported", isRep);
      repBtn.textContent = isRep ? "⚑ Reported" : "⚑ Report";
    }

    const isBm = Boolean(qbState.bookmarks[q.id]);
    const bmBtn = document.getElementById("quizBookmarkBtn");
    bmBtn.style.color = isBm ? "var(--accent)" : "";
    bmBtn.style.borderColor = isBm ? "var(--accent-border)" : "";

    const answered = qbState.answers[q.id];
    const reveal = ui.spectate || Boolean(answered);
    const optsWrap = document.getElementById("quizOptions");

    // Clean rendering of {key, text} objects & honest grading (NO fake percentages!)
    optsWrap.innerHTML = q.options.map((opt) => {
      const isCorrectOpt = opt.key === q.answerKey;
      const isSelectedWrong = answered && (answered.selectedKey === opt.key || answered.selected === opt.key) && !isCorrectOpt;
      let cls = "quiz-option";
      if (reveal && isCorrectOpt) cls += " is-correct";
      else if (isSelectedWrong) cls += " is-wrong";
      return `
        <button class="${cls}" data-opt-key="${esc(opt.key)}" ${reveal ? "disabled" : ""}>
          <span class="row" style="gap:10px;position:relative;z-index:1;text-align:left">
            <span class="opt-letter">${esc(opt.key)}</span>
            <span>${esc(opt.text)}</span>
          </span>
          <span class="row" style="gap:6px;flex-wrap:nowrap;position:relative;z-index:1">
            ${reveal && isCorrectOpt ? '<span class="opt-cue opt-cue-ok">✓ Correct</span>' : ""}
            ${isSelectedWrong ? '<span class="opt-cue opt-cue-bad">✕ Wrong</span>' : ""}
          </span>
        </button>
      `;
    }).join("");

    optsWrap.querySelectorAll("[data-opt-key]").forEach(btn => {
      btn.addEventListener("click", () => {
        const chosenKey = btn.dataset.optKey;
        const isCorrect = chosenKey === q.answerKey;
        qbState.answers[q.id] = { selectedKey: chosenKey, selected: chosenKey, correct: isCorrect, ts: Date.now() };
        const day = todayIso();
        qbState.activity[day] = (qbState.activity[day] || 0) + 1;
        addQuestionDay(q.subject);
        if (isCorrect) {
          if (qbState.mistakes[q.id]) {
            qbState.resolvedMistakes[q.id] = { count: qbState.mistakes[q.id], resolvedAt: Date.now() };
            delete qbState.mistakes[q.id];
          }
        } else {
          qbState.mistakes[q.id] = (qbState.mistakes[q.id] || 0) + 1;
        }
        saveQB(); renderStats(); updateSummary(); renderQuizQuestion();
      });
    });

    const expBox = document.getElementById("quizExplanationBox");
    const expText = document.getElementById("quizExplanationText");
    if (reveal && q.exp) { expBox.style.display = "block"; expText.textContent = q.exp; }
    else expBox.style.display = "none";
  }

  /* ==================== EXPORT / IMPORT BACKUP ==================== */
  function exportBackup() {
    const payload = {
      app: "QBank Hub v13",
      exportedAt: new Date().toISOString(),
      qbState,
      studyTime,
      reported,
      uiPrefs: {
        alias: ui.alias,
        targets: ui.targets,
        hideOcr: ui.hideOcr,
        sessionCount: ui.sessionCount
      }
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qbank_backup_${todayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Backup downloaded!");
  }

  function importBackupFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || "{}"));
        if (data.qbState) { qbState = { ...qbState, ...data.qbState }; saveQB(); }
        if (data.studyTime) { studyTime = data.studyTime; saveStudyTime(); }
        if (data.reported) { reported = data.reported; saveReported(); }
        if (data.uiPrefs) { ui = { ...ui, ...data.uiPrefs }; saveUi(); }
        applyTheme(); renderHome(); renderDashboard();
        toast("Backup restored successfully!");
      } catch (e) {
        toast("Invalid backup JSON file");
      }
    };
    reader.readAsText(file);
  }

  function renderLibrary() {
    const cnt = document.getElementById("customQCount");
    if (cnt) cnt.textContent = String((ui.customQuestions || []).length);
  }

  function renderCmd(query) {
    const box = document.getElementById("cmdResults");
    if (!box) return;
    const q = norm(query);
    const items = [
      { label: "Home — Targets & Heatmap", act: () => switchView("home") },
      { label: "Study Time — Windows Focus Timer", act: () => switchView("studytime") },
      { label: "Dashboard — Subjects & Chapters", act: () => switchView("dashboard") },
      { label: "Start Quiz Session", act: () => launchQuiz() },
      { label: "My Library (CSV)", act: () => switchView("library") },
      { label: "Export Progress Backup (.json)", act: exportBackup },
      { label: "Toggle Dark / Light Theme", act: () => toggleThemeAnimated() },
      { label: "Open Settings & Font Slider", act: () => document.getElementById("settingsOpenBtn").click() }
    ].filter(i => !q || norm(i.label).includes(q));
    box.innerHTML = items.map((i, idx) => `<button class="btn" style="justify-content:flex-start;width:100%" data-cmd="${idx}">${esc(i.label)}</button>`).join("");
    box.querySelectorAll("[data-cmd]").forEach(btn => {
      btn.addEventListener("click", () => { document.getElementById("cmdModal").classList.remove("is-open"); items[Number(btn.dataset.cmd)].act(); });
    });
  }

  /* ==================== EVENTS ==================== */
  document.querySelectorAll("#pageNav .nav-pill").forEach(btn => btn.addEventListener("click", () => switchView(btn.dataset.view)));
  document.getElementById("themeToggleBtn").addEventListener("click", (e) => toggleThemeAnimated(e));
  document.getElementById("heroStartBtn")?.addEventListener("click", () => switchView("dashboard"));
  document.getElementById("dashViewAllExamsBtn")?.addEventListener("click", () => switchView("home"));

  document.getElementById("studyTimerSubject")?.addEventListener("change", (e) => { ui.timerSubject = e.target.value; saveUi(); });
  document.getElementById("studyTimerStartBtn")?.addEventListener("click", toggleStudyTimer);
  document.getElementById("studyTimerResetBtn")?.addEventListener("click", () => { studyTimerSessionSecs = 0; updateStudyTimerUI(); toast("Session clock reset (total saved)"); });

  document.getElementById("hmMetricQsBtn")?.addEventListener("click", () => { ui.hmMetric = "questions"; saveUi(); renderHeatmap(); });
  document.getElementById("hmMetricTimeBtn")?.addEventListener("click", () => { ui.hmMetric = "time"; saveUi(); renderHeatmap(); });

  document.querySelectorAll("#modeSegmented .seg-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      ui.mode = btn.dataset.mode; saveUi();
      document.querySelectorAll("#modeSegmented .seg-btn").forEach(b => b.classList.toggle("is-active", b === btn));
      moveLiquidThumb(document.getElementById("modeSegmented"), document.getElementById("modeThumb"), btn, true);
      renderDashboard();
    });
  });

  document.getElementById("selectAllSubjectsBtn").addEventListener("click", () => { ui.selectedSubjects = SUBJECTS.map(s => s.id); saveUi(); renderDashboard(); });
  document.getElementById("clearSubjectsBtn").addEventListener("click", () => { ui.selectedSubjects = []; saveUi(); renderDashboard(); });
  document.querySelectorAll("#tagFilterRow .chip").forEach(chip => { chip.addEventListener("click", () => { ui.tagFilter = chip.dataset.tag; saveUi(); renderDashboard(); }); });
  document.getElementById("toggleSpectate").addEventListener("click", () => { ui.spectate = !ui.spectate; saveUi(); renderDashboard(); });
  document.getElementById("toggleDedup").addEventListener("click", () => { ui.dedup = !ui.dedup; saveUi(); renderDashboard(); });
  document.getElementById("toggleHorizontal").addEventListener("click", () => { ui.horizontal = !ui.horizontal; saveUi(); renderDashboard(); });
  document.getElementById("toggleHideOcr")?.addEventListener("click", () => { ui.hideOcr = !ui.hideOcr; saveUi(); renderDashboard(); });

  const sSlider = document.getElementById("sessionCountSlider");
  const sBox = document.getElementById("sessionCountBox");
  if (sSlider) sSlider.addEventListener("input", (e) => { ui.sessionCount = Math.max(1, Number(e.target.value) || 1); saveUi(); updateSummary(); });
  if (sBox) sBox.addEventListener("wheel", (e) => {
    e.preventDefault();
    const maxVal = Number(sSlider ? sSlider.max : 200) || 200;
    ui.sessionCount = Math.min(maxVal, Math.max(1, ui.sessionCount + (e.deltaY < 0 ? 5 : -5)));
    saveUi(); updateSummary();
  }, { passive: false });

  document.getElementById("startPracticeBtn").addEventListener("click", () => launchQuiz());
  document.getElementById("practiceWrongBtn").addEventListener("click", () => {
    const deck = getFilteredDeck({ tag: "wrong" });
    if (!deck.length) return toast("No wrong answers saved yet!");
    launchQuiz(deck);
  });
  document.getElementById("practiceBookmarksBtn").addEventListener("click", () => {
    const deck = getFilteredDeck({ tag: "bookmarked" });
    if (!deck.length) return toast("No bookmarks saved yet!");
    launchQuiz(deck);
  });
  document.getElementById("exportPdfPreviewBtn")?.addEventListener("click", () => window.print());

  document.getElementById("quizFocusBtn")?.addEventListener("click", () => setQuizFocusMode(!isFocusMode));
  document.getElementById("quizReportBtn")?.addEventListener("click", () => {
    const q = quizDeck[quizIndex]; if (!q) return;
    if (reported[q.id]) {
      delete reported[q.id];
      toast("Removed report flag");
    } else {
      reported[q.id] = { ts: Date.now(), subject: q.subject, chapter: q.chapterTitle, stem: q.text.slice(0, 80) };
      toast("Question flagged for review");
    }
    saveReported(); updateSummary(); renderQuizQuestion();
  });
  document.getElementById("quizBookmarkBtn").addEventListener("click", () => {
    const q = quizDeck[quizIndex]; if (!q) return;
    if (qbState.bookmarks[q.id]) { delete qbState.bookmarks[q.id]; toast("Removed from bookmarks"); }
    else { qbState.bookmarks[q.id] = true; toast("Saved to bookmarks"); }
    saveQB(); renderStats(); updateSummary(); renderQuizQuestion();
  });
  document.getElementById("quizPrevBtn").addEventListener("click", () => { if (quizIndex > 0) { quizIndex--; renderQuizQuestion(); } });
  document.getElementById("quizNextBtn").addEventListener("click", () => {
    if (quizIndex < quizDeck.length - 1) { quizIndex++; renderQuizQuestion(); }
    else { toast("Session complete!"); switchView("dashboard"); }
  });
  document.getElementById("quizBackDashBtn").addEventListener("click", () => switchView("dashboard"));

  document.getElementById("downloadTemplateBtn")?.addEventListener("click", () => {
    const csv = "subject,question,optionA,optionB,optionC,optionD,answer,explanation\npharmacology,Which drug is a beta-1 selective blocker?,Propranolol,Metoprolol,Prazosin,Clonidine,B,Metoprolol selectively blocks beta-1 receptors.\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "qbank_template.csv"; a.click();
    URL.revokeObjectURL(url); toast("Template downloaded");
  });
  document.getElementById("importCsvBtn")?.addEventListener("click", () => {
    const file = document.getElementById("csvFileInput").files[0];
    if (!file) return toast("Select a CSV file first");
    const reader = new FileReader();
    reader.onload = () => {
      const lines = String(reader.result || "").split(/\r?\n/).filter(Boolean).slice(1);
      let added = 0;
      lines.forEach((line, idx) => {
        const cols = line.split(",");
        if (cols.length >= 8) {
          const opts = normalizeOptions([cols[2], cols[3], cols[4], cols[5]]);
          const rawAns = String(cols[6] || "").trim().toUpperCase();
          const answerKey = opts.some(o => o.key === rawAns) ? rawAns : (opts[Number(rawAns)]?.key || "");
          if (answerKey) {
            ui.customQuestions.push({
              id: `custom_${Date.now()}_${idx}`, subject: cols[0].trim().toLowerCase() || "pharmacology",
              chapterKey: "custom", chapterTitle: "Imported CSV", text: cols[1].trim(),
              options: opts, answerKey, exp: cols.slice(7).join(",").trim(),
              pastExam: false, isSenny: false, isOcr: false, isDuplicate: false
            });
            added++;
          }
        }
      });
      saveUi(); renderLibrary(); renderStats(); updateSummary(); toast(`Imported ${added} custom questions`);
    };
    reader.readAsText(file);
  });

  // Export / Import Backup
  document.getElementById("exportBackupBtn")?.addEventListener("click", exportBackup);
  document.getElementById("importBackupBtn")?.addEventListener("click", () => document.getElementById("importBackupInput")?.click());
  document.getElementById("importBackupInput")?.addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) importBackupFile(f);
    e.target.value = "";
  });

  const targetModal = document.getElementById("targetModal");
  document.getElementById("addTargetBtn").addEventListener("click", () => {
    document.getElementById("targetDateInput").value = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 16);
    targetModal.classList.add("is-open");
  });
  const closeTargetModal = () => targetModal.classList.remove("is-open");
  document.getElementById("closeTargetModalBtn").addEventListener("click", closeTargetModal);
  document.getElementById("cancelTargetBtn").addEventListener("click", closeTargetModal);
  document.getElementById("saveTargetBtn").addEventListener("click", () => {
    const name = document.getElementById("targetNameInput").value.trim();
    const date = document.getElementById("targetDateInput").value;
    const total = Math.max(0, Number(document.getElementById("targetTotalInput").value) || 0);
    const solved = Math.max(0, Number(document.getElementById("targetSolvedInput").value) || 0);
    if (!name || !date) return toast("Please enter exam name and date");
    ui.targets.push({ id: `t_${Date.now()}`, name, date, total, solved });
    saveUi(); document.getElementById("targetNameInput").value = "";
    closeTargetModal(); renderTargets(); toast("Exam target added!");
  });

  const settingsModal = document.getElementById("settingsModal");
  document.getElementById("settingsOpenBtn").addEventListener("click", () => {
    document.getElementById("aliasInput").value = ui.alias;
    document.getElementById("settingsLowPerfSwitch").classList.toggle("is-on", Boolean(qbState.prefs.lowMotion));
    const pct = Math.round((Number(qbState.prefs.fontScale) || 1) * 100);
    document.getElementById("fontScaleSlider").value = String(pct);
    document.getElementById("fontScaleValue").textContent = `${pct}%`;
    settingsModal.classList.add("is-open");
  });
  document.getElementById("closeSettingsBtn").addEventListener("click", () => settingsModal.classList.remove("is-open"));
  document.getElementById("settingsLowPerfSwitch").addEventListener("click", (e) => { qbState.prefs.lowMotion = !qbState.prefs.lowMotion; e.currentTarget.classList.toggle("is-on", qbState.prefs.lowMotion); saveQB(); applyTheme(); });
  document.getElementById("fontScaleSlider").addEventListener("input", (e) => {
    const pct = Number(e.target.value) || 100;
    qbState.prefs.fontScale = pct / 100;
    document.documentElement.style.setProperty("--q-font-scale", String(qbState.prefs.fontScale));
    document.getElementById("fontScaleValue").textContent = `${pct}%`;
    saveQB();
  });
  document.getElementById("fontScaleResetBtn").addEventListener("click", () => {
    qbState.prefs.fontScale = 1;
    document.documentElement.style.setProperty("--q-font-scale", "1");
    document.getElementById("fontScaleSlider").value = "100";
    document.getElementById("fontScaleValue").textContent = "100%";
    saveQB();
  });
  document.getElementById("saveSettingsBtn").addEventListener("click", () => {
    const a = document.getElementById("aliasInput").value.trim();
    if (a) ui.alias = a;
    saveUi(); renderHome(); settingsModal.classList.remove("is-open"); toast("Settings saved");
  });
  document.getElementById("resetDataBtn").addEventListener("click", () => {
    qbState = window.QBStorage ? window.QBStorage.reset() : qbState;
    reported = {}; saveReported();
    saveQB(); settingsModal.classList.remove("is-open"); applyTheme(); renderHome(); renderDashboard(); toast("Progress reset");
  });

  const cmdModal = document.getElementById("cmdModal");
  document.getElementById("cmdOpenBtn").addEventListener("click", () => { renderCmd(""); cmdModal.classList.add("is-open"); setTimeout(() => document.getElementById("cmdSearchInput").focus(), 40); });
  document.getElementById("cmdSearchInput").addEventListener("input", (e) => renderCmd(e.target.value));
  [targetModal, settingsModal, cmdModal].forEach(m => m.addEventListener("click", (e) => { if (e.target === m) m.classList.remove("is-open"); }));
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault(); renderCmd(""); cmdModal.classList.add("is-open"); setTimeout(() => document.getElementById("cmdSearchInput").focus(), 40);
    } else if (e.key === "Escape") {
      [targetModal, settingsModal, cmdModal].forEach(m => m.classList.remove("is-open"));
    } else if (ui.view === "quiz" && !["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName)) {
      const k = e.key.toLowerCase();
      if (k === "f") {
        e.preventDefault(); setQuizFocusMode(!isFocusMode);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (quizIndex < quizDeck.length - 1) { quizIndex++; renderQuizQuestion(); }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (quizIndex > 0) { quizIndex--; renderQuizQuestion(); }
      } else if (k === "b") {
        e.preventDefault();
        document.getElementById("quizBookmarkBtn")?.click();
      } else if (k === "r") {
        e.preventDefault();
        const q = quizDeck[quizIndex];
        if (q && qbState.answers[q.id]) {
          delete qbState.answers[q.id];
          saveQB(); renderStats(); updateSummary(); renderQuizQuestion();
          toast("Cleared — try again!");
        }
      } else if (k === "e" || k === "l") {
        e.preventDefault();
        const expBox = document.getElementById("quizExplanationBox");
        const q = quizDeck[quizIndex];
        if (expBox && q) {
          if (expBox.style.display === "block") {
            expBox.style.display = "none";
          } else {
            document.getElementById("quizExplanationText").textContent = q.exp || "No explanation available for this question yet.";
            expBox.style.display = "block";
          }
        }
      } else if (/^[1-5]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const btns = document.querySelectorAll("#quizOptions [data-opt-key]");
        if (btns[idx] && !btns[idx].disabled) {
          e.preventDefault();
          btns[idx].click();
        }
      } else if (/^[a-e]$/.test(k)) {
        const target = document.querySelector(`#quizOptions [data-opt-key="${k.toUpperCase()}"]`);
        if (target && !target.disabled) {
          e.preventDefault();
          target.click();
        }
      }
    }
  });

  const io = new IntersectionObserver((entries) => entries.forEach(en => { if (en.isIntersecting) en.target.classList.add("is-visible"); }), { threshold: 0.12 });
  document.querySelectorAll(".scroll-reveal").forEach(el => io.observe(el));

  applyTheme();
  resizeCanvas();
  populateTimerSubjects();
  renderHome();
  renderDashboard();
  renderLibrary();
  switchView(ui.view || "home");
  loadAllQBankData();

  window.addEventListener("resize", () => {
    moveLiquidThumb(document.getElementById("pageNav"), document.getElementById("navThumb"), document.querySelector(`#pageNav .nav-pill[data-view="${ui.view}"]`), false);
    moveLiquidThumb(document.getElementById("modeSegmented"), document.getElementById("modeThumb"), document.querySelector(`#modeSegmented .seg-btn[data-mode="${ui.mode}"]`), false);
  });


  /* ==================== STUDY TIME: WINDOWS-CLOCK FOCUS TIMER + FULLSCREEN + DISTRACTION ALERT ==================== */
  const ST_CIRC = 2 * Math.PI * 122; // 766.55
  let stRunning = false;
  let stPaused = false;
  let stTotalSecs = (Number(ui.stMins) || 25) * 60;
  let stLeftSecs = stTotalSecs;
  let stInterval = null;
  let stFocusActive = false;
  let stLastAlertTs = 0;

  function playAlertChimeAndVoice(msgText) {
    if (!ui.stSound) return;
    const now = Date.now();
    if (now - stLastAlertTs < 2500) return; // avoid spam
    stLastAlertTs = now;
    // Crisp Web Audio chime (100% offline)
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        const ctx = new AC();
        const beep = (freq, start, dur) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
          gain.gain.setValueAtTime(0.001, ctx.currentTime + start);
          gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + start + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
          osc.connect(gain); gain.connect(ctx.destination);
          osc.start(ctx.currentTime + start);
          osc.stop(ctx.currentTime + start + dur + 0.05);
        };
        beep(587.33, 0, 0.22);   // D5
        beep(880.00, 0.22, 0.35); // A5
      }
    } catch (e) {}
    // Spoken reminder
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(msgText || "Continue studying");
        utter.lang = "en-US";
        utter.rate = 1.02;
        window.speechSynthesis.speak(utter);
      }
    } catch (e) {}
  }

  function formatMMSS(secs) {
    const s = Math.max(0, Math.floor(secs || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`;
    return `${String(m).padStart(2,"0")}:${String(sec).padStart(2,"0")}`;
  }

  function renderStudyTimeView() {
    const sid = ui.timerSubject || "pharmacology";
    const subj = SUBJECTS.find(s => s.id === sid) || SUBJECTS[0];
    const color = subj ? subj.color : "#06b6d4";
    document.documentElement.style.setProperty("--st-color", color);

    const pills = document.getElementById("stSubjectPills");
    if (pills) {
      pills.innerHTML = SUBJECTS.map(s => `
        <button class="st-subj-pill ${s.id === sid ? "is-active" : ""}" data-st-subj="${s.id}" style="--st-color:${s.color}">
          <span class="subject-dot" style="background:${s.color}"></span>
          <span>${esc(s.name)}</span>
          <span class="mono dim" style="font-size:0.7rem">${formatDuration(studyTime.bySubject[s.id] || 0)}</span>
        </button>
      `).join("");
      pills.querySelectorAll("[data-st-subj]").forEach(btn => {
        btn.addEventListener("click", () => {
          ui.timerSubject = btn.dataset.stSubj;
          saveUi();
          renderStudyTimeView();
        });
      });
    }

    const centerSubj = document.getElementById("stCenterSubj");
    if (centerSubj) centerSubj.textContent = subj ? subj.name : sid;

    const clockEl = document.getElementById("stClockText");
    if (clockEl) clockEl.textContent = formatMMSS(stLeftSecs);

    const ring = document.getElementById("stRingProg");
    if (ring) {
      const frac = stTotalSecs > 0 ? Math.max(0, Math.min(1, stLeftSecs / stTotalSecs)) : 0;
      ring.style.strokeDasharray = String(ST_CIRC.toFixed(2));
      ring.style.strokeDashoffset = String(((1 - frac) * ST_CIRC).toFixed(2));
    }

    const eta = document.getElementById("stEtaPill");
    if (eta) {
      if (stRunning && !stPaused) {
        const end = new Date(Date.now() + stLeftSecs * 1000);
        eta.textContent = `🔔 Ends at ${end.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
      } else if (stPaused) {
        eta.textContent = `⏸ Paused · ${formatMMSS(stLeftSecs)} left`;
      } else {
        eta.textContent = `🔔 Ready · ${Math.round(stTotalSecs / 60)} min`;
      }
    }

    const loggedBadge = document.getElementById("stSubjectLoggedBadge");
    if (loggedBadge) {
      const todaySecs = (studyTime.bySubjectDay?.[sid]?.[todayIso()]) || 0;
      loggedBadge.textContent = `${subj?.short || sid}: ${formatDuration(todaySecs)} today · ${formatDuration(studyTime.bySubject[sid] || 0)} total`;
    }

    const startBtn = document.getElementById("stStartBtn");
    const pauseBtn = document.getElementById("stPauseBtn");
    if (startBtn && pauseBtn) {
      if (stRunning && !stPaused) {
        startBtn.style.display = "none";
        pauseBtn.style.display = "inline-flex";
      } else if (stPaused) {
        startBtn.style.display = "inline-flex";
        startBtn.textContent = "Resume Study";
        pauseBtn.style.display = "none";
      } else {
        startBtn.style.display = "inline-flex";
        startBtn.textContent = "Start Study";
        pauseBtn.style.display = "none";
      }
    }

    const soundBtn = document.getElementById("stSoundToggleBtn");
    if (soundBtn) soundBtn.textContent = ui.stSound ? "🔊 Alert On" : "🔇 Alert Off";

    document.querySelectorAll("#stPresets [data-st-mins]").forEach(c => {
      c.classList.toggle("is-active", Number(c.dataset.stMins) === Math.round(stTotalSecs / 60));
    });
  }

  function enterStudyFullscreen() {
    stFocusActive = true;
    document.body.classList.add("is-studytime-focus");
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  }
  function exitStudyFullscreen() {
    stFocusActive = false;
    document.body.classList.remove("is-studytime-focus");
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function triggerContinueAlert(reason) {
    if (!stRunning || stPaused) return;
    playAlertChimeAndVoice("Continue studying!");
    const modal = document.getElementById("stAlertModal");
    const msg = document.getElementById("stAlertMsg");
    if (msg) msg.textContent = reason === "tab"
      ? "You switched away from the Study Time tab. Come back and continue studying!"
      : "You exited Fullscreen mode. Click below to jump right back into your focus timer.";
    if (modal) modal.classList.add("is-open");
  }

  function startStudyFocusSession() {
    if (stLeftSecs <= 0) stLeftSecs = stTotalSecs;
    stRunning = true;
    stPaused = false;
    document.getElementById("stAlertModal")?.classList.remove("is-open");
    enterStudyFullscreen();
    if (stInterval) clearInterval(stInterval);
    stInterval = setInterval(() => {
      if (!stRunning || stPaused) return;
      if (stLeftSecs > 0) {
        stLeftSecs--;
        // Directly sync with persistent per-subject study time & question time!
        addStudySeconds(ui.timerSubject || "pharmacology", 1);
        renderStudyTimeView();
        if (stLeftSecs % 5 === 0) { renderDonuts(); renderHeatmap(); }
      } else {
        stRunning = false; stPaused = false;
        clearInterval(stInterval); stInterval = null;
        exitStudyFullscreen();
        playAlertChimeAndVoice("Great job! Study session complete.");
        toast("Study session complete — time saved!");
        renderStudyTimeView(); renderDonuts(); renderHeatmap();
      }
    }, 1000);
    renderStudyTimeView();
  }

  function pauseStudyFocusSession() {
    stPaused = true;
    renderStudyTimeView();
  }

  function resetStudyFocusSession() {
    stRunning = false; stPaused = false;
    if (stInterval) { clearInterval(stInterval); stInterval = null; }
    stLeftSecs = stTotalSecs;
    document.getElementById("stAlertModal")?.classList.remove("is-open");
    exitStudyFullscreen();
    renderStudyTimeView();
  }

  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && stRunning && !stPaused && stFocusActive) {
      document.body.classList.remove("is-studytime-focus");
      triggerContinueAlert("fullscreen");
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && stRunning && !stPaused) {
      triggerContinueAlert("tab");
    }
  });

  document.getElementById("stStartBtn")?.addEventListener("click", startStudyFocusSession);
  document.getElementById("stPauseBtn")?.addEventListener("click", pauseStudyFocusSession);
  document.getElementById("stResetBtn")?.addEventListener("click", resetStudyFocusSession);
  document.getElementById("stResumeFocusBtn")?.addEventListener("click", () => {
    document.getElementById("stAlertModal")?.classList.remove("is-open");
    enterStudyFullscreen();
  });
  document.getElementById("stEndSessionBtn")?.addEventListener("click", resetStudyFocusSession);
  document.getElementById("stSoundToggleBtn")?.addEventListener("click", () => {
    ui.stSound = !ui.stSound; saveUi(); renderStudyTimeView();
  });
  document.querySelectorAll("#stPresets [data-st-mins]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (stRunning) return toast("Reset current session to change duration");
      const m = Number(btn.dataset.stMins) || 25;
      ui.stMins = m; saveUi();
      stTotalSecs = m * 60; stLeftSecs = stTotalSecs;
      const inp = document.getElementById("stCustomMins");
      if (inp) inp.value = String(m);
      renderStudyTimeView();
    });
  });
  document.getElementById("stCustomMins")?.addEventListener("input", (e) => {
    if (stRunning) return;
    const m = Math.max(1, Math.min(240, Number(e.target.value) || 25));
    ui.stMins = m; saveUi();
    stTotalSecs = m * 60; stLeftSecs = stTotalSecs;
    renderStudyTimeView();
  });

  // Render once on boot
  renderStudyTimeView();

})();
