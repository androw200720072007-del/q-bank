/* QBank Hub v9 — Clean, Fast, Bilingual Study Studio */
(function () {
  "use strict";

  const S = window.QBStorage;
  const I = window.QBI18n;
  const T = (k) => I.t(k);

  const app = {
    manifest: null,
    state: S.load(),
    subjects: [],       // enriched subjects with chapters
    chapterMap: {},     // chapterId -> chapter
    allQuestions: [],   // flattened unique questions
    route: "home",      // home | subject | quiz | wrong | bookmarks
    activeSubjectId: null,
    setup: {
      selectedChapterIds: new Set(),
      filter: "all",    // all | unsolved | wrong | bookmarked | past | senny | negative
      limit: 50
    },
    session: null,      // active quiz session
    timerId: null,
    cmdIndex: 0,
    cmdItems: []
  };

  /* -------------------- Utilities -------------------- */
  const esc = (s) =>
    String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const normStem = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  function highlightNegatives(stem) {
    return esc(stem).replace(
      /\b(EXCEPT|NOT|INCORRECT|WRONG|FALSE|LEAST)\b/gi,
      '<span class="neg-kw">$1</span>'
    );
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function showToast(msg) {
    const region = document.getElementById("toastRegion");
    if (!region) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    region.appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }

  function isSennyQuestion(q) {
    const blob = `${q.source || ""} ${q.sourceTag || ""} ${q.examTag || ""} ${q.topic || ""} ${q.id || ""}`.toLowerCase();
    return blob.includes("senny") || blob.includes("سني");
  }

  /* -------------------- Theme & Language -------------------- */
  function resolveTheme(pref) {
    if (pref === "light" || pref === "dark") return pref;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyTheme() {
    const pref = app.state.prefs.theme || "system";
    const resolved = resolveTheme(pref);
    document.documentElement.dataset.theme = resolved;
    const slot = document.getElementById("themeIconSlot");
    if (slot) {
      if (pref === "system") {
        slot.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>`;
      } else if (resolved === "dark") {
        slot.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
      } else {
        slot.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32l1.41-1.41"/></svg>`;
      }
    }
    const btn = document.getElementById("themeToggleBtn");
    if (btn) btn.title = `${T("themeSystem")} / ${T("themeLight")} / ${T("themeDark")} (${pref})`;
  }

  function cycleTheme() {
    const order = ["system", "light", "dark"];
    const next = order[(order.indexOf(app.state.prefs.theme || "system") + 1) % order.length];
    app.state.prefs.theme = next;
    S.save(app.state);
    applyTheme();
    const label = next === "system" ? T("themeSystem") : next === "light" ? T("themeLight") : T("themeDark");
    showToast(label);
  }

  function applyLang() {
    const lang = app.state.prefs.lang === "en" ? "en" : "ar";
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    const toggleLbl = document.getElementById("langToggleLabel");
    if (toggleLbl) toggleLbl.textContent = lang === "ar" ? "EN" : "ع";
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = T(el.dataset.i18n);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.placeholder = T(el.dataset.i18nPlaceholder);
    });
  }

  function toggleLang() {
    app.state.prefs.lang = app.state.prefs.lang === "ar" ? "en" : "ar";
    S.save(app.state);
    applyLang();
    renderCurrentView(false);
  }

  /* -------------------- Data Loading (Auto-Merge Multi-File) -------------------- */
  function normalizeQuestion(raw, idx, subject, chapterId, chapterTitle) {
    const optsRaw = raw.options || raw.choices || [];
    const options = optsRaw.map((o) => (typeof o === "string" ? o : (o.text || "")));
    const optionKeys = raw.optionKeys || optsRaw.map((o, i) => (typeof o === "object" && o.key ? o.key : String.fromCharCode(65 + i)));

    let answer = -1;
    let answerKey = raw.answerKey || "";
    if (typeof raw.answer === "number") answer = raw.answer;
    else if (typeof raw.answerIndex === "number") answer = raw.answerIndex;
    else if (typeof raw.correct === "number") answer = raw.correct;
    else if (typeof raw.answer === "string" && /^[A-E]$/i.test(raw.answer.trim())) {
      answerKey = raw.answer.trim().toUpperCase();
      answer = optionKeys.indexOf(answerKey);
    }
    if (!answerKey && answer >= 0 && optionKeys[answer]) {
      answerKey = optionKeys[answer];
    }

    const stem = raw.stem || raw.question || raw.qText || "";
    const id = raw.id || `${chapterId}_q${raw.num || idx + 1}`;
    const q = {
      id,
      subjectId: subject.id,
      subjectName: subject.name,
      subjectColor: subject.color || "#0d9488",
      chapterId,
      chapterTitle: raw.chapterTitle || chapterTitle,
      topic: raw.topic || raw.section || "",
      stem,
      options,
      optionKeys,
      answer,
      answerKey,
      pastExam: Boolean(raw.star || raw.pastExam || raw.isPastExam || raw.sacred),
      examTag: raw.examTag || raw.examYear || "",
      repeat: Number(raw.repeats || raw.repeatCount || raw.repeat || 1),
      negative: Boolean(raw.negative || /\b(EXCEPT|NOT|INCORRECT|WRONG|FALSE|LEAST)\b/i.test(stem)),
      source: raw.source || raw.sourceTag || raw.tag || "",
      explanation: raw.explanation || raw.note || ""
    };
    q.senny = isSennyQuestion(q);
    return q;
  }

  async function loadAllData() {
    const res = await fetch(`manifest.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("manifest.json missing");
    app.manifest = JSON.parse((await res.text()).replace(/^\uFEFF/, ""));
    app.subjects = [];
    app.chapterMap = {};
    app.allQuestions = [];

    for (const sub of app.manifest.subjects || []) {
      const files = Array.isArray(sub.files) && sub.files.length ? sub.files : (sub.file ? [sub.file] : []);
      const mergedChapters = {}; // chapterId -> { id, title, questions: [], seen: Map }

      for (const filePath of files) {
        try {
          const r = await fetch(`${filePath}?t=${Date.now()}`, { cache: "no-store" });
          if (!r.ok) continue;
          const payload = JSON.parse((await r.text()).replace(/^\uFEFF/, ""));
          const chList = Array.isArray(payload.chapters)
            ? payload.chapters
            : (Array.isArray(payload.questions)
              ? [{ id: `${sub.id}_main`, title: payload.title || sub.name, questions: payload.questions }]
              : []);

          for (const ch of chList) {
            const cid = ch.id || `${sub.id}_${normStem(ch.title || ch.name || "ch").slice(0, 24)}`;
            const ctitle = ch.title || ch.name || "General";
            if (!mergedChapters[cid]) {
              mergedChapters[cid] = {
                id: cid,
                title: ctitle,
                subjectId: sub.id,
                subjectName: sub.name,
                questions: [],
                seen: new Map()
              };
            }
            (ch.questions || []).forEach((rawQ, idx) => {
              const q = normalizeQuestion(rawQ, idx, sub, cid, ctitle);
              if (!q.stem) return;
              const key = normStem(q.stem);
              const existingIdx = mergedChapters[cid].seen.get(key);
              if (existingIdx !== undefined) {
                const prev = mergedChapters[cid].questions[existingIdx];
                // Prefer answered over unanswered, merge provenance flags
                if (prev.answer < 0 && q.answer >= 0) {
                  q.pastExam = q.pastExam || prev.pastExam;
                  q.senny = q.senny || prev.senny;
                  q.examTag = q.examTag || prev.examTag;
                  mergedChapters[cid].questions[existingIdx] = q;
                } else {
                  prev.pastExam = prev.pastExam || q.pastExam;
                  prev.senny = prev.senny || q.senny;
                  if (!prev.examTag && q.examTag) prev.examTag = q.examTag;
                }
              } else {
                mergedChapters[cid].seen.set(key, mergedChapters[cid].questions.length);
                mergedChapters[cid].questions.push(q);
              }
            });
          }
        } catch (err) {
          console.warn("Skipped file:", filePath, err);
        }
      }

      const chapters = Object.values(mergedChapters).map((c) => {
        delete c.seen;
        app.chapterMap[c.id] = c;
        app.allQuestions.push(...c.questions);
        return c;
      });

      app.subjects.push({
        ...sub,
        chapters,
        totalQuestions: chapters.reduce((acc, c) => acc + c.questions.length, 0)
      });
    }
  }

  /* -------------------- Stats & Counters -------------------- */
  function getOverallStats() {
    const qIds = new Set(app.allQuestions.map((q) => q.id));
    let solved = 0;
    let correct = 0;
    let wrongCount = 0;
    let bmCount = 0;

    for (const q of app.allQuestions) {
      const a = app.state.answers[q.id];
      if (a) {
        solved++;
        if (a.correct) correct++;
        else wrongCount++;
      }
      if (app.state.bookmarks[q.id]) bmCount++;
    }
    const accuracy = solved ? Math.round((correct / solved) * 100) : 0;
    const streak = S.computeStreak(app.state.activity);
    return { total: qIds.size, solved, correct, wrongCount, bmCount, accuracy, streak };
  }

  function updateNavCounts() {
    const st = getOverallStats();
    const wEl = document.getElementById("navWrongCount");
    const bEl = document.getElementById("navBmCount");
    if (wEl) {
      wEl.textContent = st.wrongCount;
      wEl.hidden = st.wrongCount === 0;
    }
    if (bEl) {
      bEl.textContent = st.bmCount;
      bEl.hidden = st.bmCount === 0;
    }
    document.querySelectorAll(".nav-link").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.nav === app.route || (el.dataset.nav === "home" && (app.route === "subject" || app.route === "quiz")));
    });
  }

  /* -------------------- Navigation & Breadcrumbs -------------------- */
  function renderBreadcrumbs() {
    const bc = document.getElementById("breadcrumbs");
    if (!bc) return;
    if (app.route === "home") {
      bc.hidden = true;
      return;
    }
    const items = [{ label: T("navHome"), action: () => navigate("home") }];
    if (app.route === "subject" && app.activeSubjectId) {
      const sub = app.subjects.find((s) => s.id === app.activeSubjectId);
      if (sub) items.push({ label: sub.name, current: true });
    } else if (app.route === "wrong") {
      items.push({ label: T("wrongTitle"), current: true });
    } else if (app.route === "bookmarks") {
      items.push({ label: T("bmTitle"), current: true });
    } else if (app.route === "quiz" && app.session) {
      if (app.session.subjectId) {
        const sub = app.subjects.find((s) => s.id === app.session.subjectId);
        if (sub) items.push({ label: sub.name, action: () => openSubject(sub.id) });
      }
      items.push({ label: app.session.title, current: true });
    }
    bc.hidden = false;
    bc.innerHTML = items
      .map((it, idx) => {
        const sep = idx > 0 ? `<span class="crumb-sep" aria-hidden="true">/</span>` : "";
        if (it.current) return `${sep}<span class="crumb-current"><bdi>${esc(it.label)}</bdi></span>`;
        return `${sep}<button class="crumb-btn" type="button" data-crumb="${idx}"><bdi>${esc(it.label)}</bdi></button>`;
      })
      .join("");
    bc.querySelectorAll("[data-crumb]").forEach((btn) => {
      const idx = Number(btn.dataset.crumb);
      btn.addEventListener("click", () => items[idx].action());
    });
  }

  function stopTimer() {
    if (app.timerId) {
      clearInterval(app.timerId);
      app.timerId = null;
    }
  }

  function navigate(route) {
    if (route !== "quiz") stopTimer();
    app.route = route;
    renderCurrentView(true);
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function openSubject(subjectId) {
    app.activeSubjectId = subjectId;
    const sub = app.subjects.find((s) => s.id === subjectId);
    app.setup.selectedChapterIds = new Set(sub ? sub.chapters.map((c) => c.id) : []);
    app.setup.filter = "all";
    navigate("subject");
  }

  function renderCurrentView(animate = false) {
    updateNavCounts();
    renderBreadcrumbs();
    const stage = document.getElementById("mainStage");
    if (!stage) return;

    if (app.route === "home") renderHome(stage);
    else if (app.route === "subject") renderSubject(stage);
    else if (app.route === "quiz") renderQuiz(stage);
    else if (app.route === "wrong") renderQueueView(stage, "wrong");
    else if (app.route === "bookmarks") renderQueueView(stage, "bookmarks");

    if (animate) {
      stage.classList.remove("view-enter");
      void stage.offsetWidth;
      stage.classList.add("view-enter");
    }
  }

  /* -------------------- View 1: Home Dashboard -------------------- */
  function getNearestExam() {
    const today = S.todayStr(0);
    const list = (app.state.exams || [])
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
    const upcoming = list.filter((e) => e.date >= today);
    return upcoming[0] || list[0] || null;
  }

  function daysUntil(dateStr) {
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const [y, m, d] = dateStr.split("-").map(Number);
    const target = new Date(y, m - 1, d).getTime();
    return Math.round((target - startToday) / 86400000);
  }

  function buildHeatmapHTML() {
    const weeks = 14;
    const totalDays = weeks * 7;
    const cells = [];
    let activeDays = 0;
    for (let i = totalDays - 1; i >= 0; i--) {
      const dateStr = S.todayStr(-i);
      const count = app.state.activity[dateStr] || 0;
      if (count > 0) activeDays++;
      const lvl = count === 0 ? "" : count <= 5 ? "l1" : count <= 15 ? "l2" : count <= 30 ? "l3" : "l4";
      cells.push(`<div class="hm-cell ${lvl}" data-hm-date="${dateStr}" data-hm-count="${count}" title="${dateStr}: ${count}"></div>`);
    }
    return { html: cells.join(""), activeDays };
  }

  function renderHome(stage) {
    const st = getOverallStats();
    const last = app.state.lastSession;
    const exam = getNearestExam();
    const hm = buildHeatmapHTML();

    let examStripHtml = `<span class="body-muted">${T("examEmpty")}</span>`;
    if (exam) {
      const diff = daysUntil(exam.date);
      const badgeText = diff > 0 ? `${diff} ${T("examDaysLeft")}` : diff === 0 ? T("examToday") : T("examPassed");
      examStripHtml = `
        <div class="exam-strip-info">
          <span class="pill pill-accent">${T("examTitle")}</span>
          <strong><bdi>${esc(exam.title)}</bdi></strong>
          <span class="exam-countdown-num num">${esc(badgeText)}</span>
          <span class="body-muted num">${esc(exam.date)}</span>
        </div>
      `;
    }

    const subjectsHtml = app.subjects
      .map((s) => {
        const solved = s.chapters.reduce(
          (acc, c) => acc + c.questions.filter((q) => app.state.answers[q.id]).length,
          0
        );
        const pct = s.totalQuestions ? Math.round((solved / s.totalQuestions) * 100) : 0;
        const label = app.state.prefs.lang === "ar" && s.nameAr ? s.nameAr : s.name;
        return `
          <button class="subject-card card-interactive" type="button" data-open-subject="${esc(s.id)}">
            <div class="subject-top">
              <div class="subject-name-wrap">
                <span class="subject-dot" style="background:${esc(s.color)}" aria-hidden="true"></span>
                <span class="subject-title"><bdi>${esc(label)}</bdi></span>
              </div>
              <span class="pill num">${s.totalQuestions} ${T("questionsWord")}</span>
            </div>
            <p class="subject-desc"><bdi>${esc(s.description)}</bdi></p>
            <div class="progress-track" aria-hidden="true">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
            <div class="subject-meta">
              <span class="num">${solved} / ${s.totalQuestions} ${T("solvedWord")}</span>
              <span class="num" style="font-weight:600;color:var(--ink)">${pct}%</span>
            </div>
          </button>
        `;
      })
      .join("");

    stage.innerHTML = `
      <section class="hero-row">
        <div class="card resume-card">
          <div>
            <div class="eyebrow">${T("resumeEyebrow")}</div>
            <h1><bdi>${last ? esc(last.title) : T("resumeEmptyTitle")}</bdi></h1>
            <p class="body-muted" style="margin-top:6px">
              ${
                last
                  ? `<span class="num">${Math.min((last.index || 0) + 1, (last.qIds || []).length)} / ${(last.qIds || []).length} ${T("questionsWord")}</span>`
                  : T("resumeEmptySub")
              }
            </p>
          </div>
          <div class="resume-actions">
            ${
              last && Array.isArray(last.qIds) && last.qIds.length
                ? `<button class="btn btn-primary" id="resumeBtn" type="button">${T("resumeAction")}</button>`
                : `<button class="btn btn-primary" id="quickStartBtn" type="button">${T("startQuick")}</button>`
            }
            ${
              st.wrongCount > 0
                ? `<button class="btn btn-secondary" id="homeWrongBtn" type="button">${T("navWrong")} (<span class="num">${st.wrongCount}</span>)</button>`
                : ""
            }
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">${T("kpiSolved")}</span>
            <span class="kpi-value num">${st.solved}<span style="font-size:0.9rem;color:var(--ink-dim);font-weight:500"> / ${st.total}</span></span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">${T("kpiAccuracy")}</span>
            <span class="kpi-value is-accent num">${st.accuracy}%</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">${T("kpiWrong")}</span>
            <span class="kpi-value ${st.wrongCount > 0 ? "is-bad" : ""} num">${st.wrongCount}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">${T("kpiStreak")}</span>
            <span class="kpi-value num">${st.streak}</span>
          </div>
        </div>
      </section>

      <section class="card star-card" aria-label="${T("heatmapTitle")}">
        <div class="star-head">
          <div>
            <h2>${T("heatmapTitle")}</h2>
            <p class="body-muted">${T("heatmapSub")} · <strong class="num">${hm.activeDays}</strong> ${T("heatmapActive")}</p>
          </div>
          <div class="hm-legend" aria-hidden="true">
            <span>${T("heatmapLess")}</span>
            <span class="hm-cell"></span>
            <span class="hm-cell l1"></span>
            <span class="hm-cell l2"></span>
            <span class="hm-cell l3"></span>
            <span class="hm-cell l4"></span>
            <span>${T("heatmapMore")}</span>
          </div>
        </div>
        <div class="hm-scroll">
          <div class="hm-grid" id="hmGrid">${hm.html}</div>
        </div>
        <div class="hm-foot">
          <span id="hmReadout">${T("heatmapHint")}</span>
        </div>
        <div class="exam-strip">
          ${examStripHtml}
          <button class="btn btn-secondary btn-sm" id="manageExamsBtn" type="button">${T("examManage")}</button>
        </div>
      </section>

      <section id="subjectsSection">
        <div class="section-head">
          <h2>${T("subjectsTitle")}</h2>
          <span class="body-muted">${T("subjectsSub")}</span>
        </div>
        <div class="subjects-grid">${subjectsHtml}</div>
      </section>
    `;

    const resumeBtn = document.getElementById("resumeBtn");
    if (resumeBtn) resumeBtn.addEventListener("click", resumeLastSession);
    const qsBtn = document.getElementById("quickStartBtn");
    if (qsBtn) qsBtn.addEventListener("click", () => document.getElementById("subjectsSection").scrollIntoView({ behavior: "smooth" }));
    const hwBtn = document.getElementById("homeWrongBtn");
    if (hwBtn) hwBtn.addEventListener("click", () => navigate("wrong"));
    document.getElementById("manageExamsBtn").addEventListener("click", openExamModal);

    const hmReadout = document.getElementById("hmReadout");
    stage.querySelectorAll(".hm-cell[data-hm-date]").forEach((cell) => {
      cell.addEventListener("pointerenter", () => {
        hmReadout.textContent = `${cell.dataset.hmDate}: ${cell.dataset.hmCount} ${T("questionsWord")}`;
      });
    });

    stage.querySelectorAll("[data-open-subject]").forEach((btn) => {
      btn.addEventListener("click", () => openSubject(btn.dataset.openSubject));
    });
  }

  /* -------------------- View 2: Subject Chapters & Mode Picker -------------------- */
  function filterQuestions(list, filterKey) {
    return list.filter((q) => {
      if (filterKey === "unsolved") return !app.state.answers[q.id];
      if (filterKey === "wrong") return Boolean(app.state.answers[q.id] && !app.state.answers[q.id].correct);
      if (filterKey === "bookmarked") return Boolean(app.state.bookmarks[q.id]);
      if (filterKey === "past") return q.pastExam;
      if (filterKey === "senny") return q.senny;
      if (filterKey === "negative") return q.negative;
      return true;
    });
  }

  function getSelectedSubjectPool(sub) {
    const selected = app.setup.selectedChapterIds;
    const raw = sub.chapters
      .filter((c) => selected.has(c.id))
      .flatMap((c) => c.questions);
    return filterQuestions(raw, app.setup.filter);
  }

  function renderSubject(stage) {
    const sub = app.subjects.find((s) => s.id === app.activeSubjectId);
    if (!sub) return navigate("home");

    const mode = app.state.prefs.quizMode === "exam" ? "exam" : "practice";
    const clipVal = mode === "practice"
      ? (document.documentElement.dir === "rtl" ? "inset(0 0 0 50%)" : "inset(0 50% 0 0)")
      : (document.documentElement.dir === "rtl" ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)");

    if (!sub.chapters.length || sub.totalQuestions === 0) {
      stage.innerHTML = `
        <div class="empty-state">
          <h2><bdi>${esc(sub.name)}</bdi></h2>
          <p>${T("emptyChapterTitle")} — ${T("emptyChapterSub")}</p>
          <button class="btn btn-secondary" type="button" id="emptyBackBtn">${T("backHome")}</button>
        </div>
      `;
      document.getElementById("emptyBackBtn").addEventListener("click", () => navigate("home"));
      return;
    }

    const pool = getSelectedSubjectPool(sub);
    const chCards = sub.chapters
      .map((c) => {
        const isSel = app.setup.selectedChapterIds.has(c.id);
        const solved = c.questions.filter((q) => app.state.answers[q.id]).length;
        const pastCnt = c.questions.filter((q) => q.pastExam).length;
        const pct = c.questions.length ? Math.round((solved / c.questions.length) * 100) : 0;
        return `
          <button class="chapter-card ${isSel ? "is-selected" : ""}" type="button" data-ch-toggle="${esc(c.id)}">
            <div class="subject-top">
              <strong style="color:var(--ink)"><bdi>${esc(c.title)}</bdi></strong>
              <span class="pill num">${c.questions.length} ${T("questionsWord")}</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
            <div class="subject-meta">
              <span class="num">${solved} / ${c.questions.length} ${T("solvedWord")}</span>
              ${pastCnt ? `<span class="pill pill-accent num">★ ${pastCnt}</span>` : `<span class="num">${pct}%</span>`}
            </div>
          </button>
        `;
      })
      .join("");

    const filters = [
      ["all", T("fAll")],
      ["unsolved", T("fUnsolved")],
      ["wrong", T("fWrong")],
      ["bookmarked", T("fBookmarked")],
      ["past", `★ ${T("fPast")}`],
      ["senny", T("fSenny")],
      ["negative", T("fNegative")]
    ];

    stage.innerHTML = `
      <div class="card subject-banner">
        <div>
          <div class="subject-name-wrap">
            <span class="subject-dot" style="background:${esc(sub.color)}"></span>
            <h1><bdi>${esc(sub.name)}</bdi></h1>
          </div>
          <p class="body-muted" style="margin-top:4px"><bdi>${esc(sub.description)}</bdi></p>
        </div>
        <button class="btn btn-secondary btn-sm" id="toggleAllChBtn" type="button">${T("chapterAll")}</button>
      </div>

      <section>
        <div class="section-head">
          <h2>${T("chaptersTitle")}</h2>
          <span class="body-muted num">${app.setup.selectedChapterIds.size} / ${sub.chapters.length}</span>
        </div>
        <div class="chapters-grid">${chCards}</div>
      </section>

      <section class="card control-bar">
        <div>
          <div class="eyebrow">${T("filterLabel")}</div>
          <div class="filter-pills">
            ${filters
              .map(([k, lbl]) => `<button class="filter-chip ${app.setup.filter === k ? "is-active" : ""}" type="button" data-filter="${k}">${lbl}</button>`)
              .join("")}
          </div>
        </div>

        <div class="launch-bar">
          <div class="launch-options">
            <div>
              <div class="clip-tabs" role="tablist" aria-label="${T("modeLabel")}">
                <button class="clip-tab-btn" type="button" data-mode="practice">${T("modePractice")}</button>
                <button class="clip-tab-btn" type="button" data-mode="exam">${T("modeExam")}</button>
                <div class="clip-tab-overlay" style="clip-path:${clipVal}" aria-hidden="true">
                  <span>${T("modePractice")}</span>
                  <span>${T("modeExam")}</span>
                </div>
              </div>
              <div class="body-muted" style="font-size:0.76rem;margin-top:5px">
                ${mode === "practice" ? T("modePracticeDesc") : T("modeExamDesc")}
              </div>
            </div>

            <label class="inline-field">
              <input type="checkbox" id="timerEnableCheck" ${app.state.prefs.showTimer ? "checked" : ""} />
              <span>${T("timerToggle")}</span>
            </label>
            ${
              app.state.prefs.showTimer
                ? `<label class="inline-field"><span>${T("timerMins")}</span><input id="timerMinsInput" class="input num" type="number" min="1" max="180" value="${app.state.prefs.timerMinutes || 20}" /></label>`
                : ""
            }
            <label class="inline-field">
              <span>${T("qLimit")}</span>
              <input id="qLimitInput" class="input num" type="number" min="1" max="${Math.max(1, pool.length)}" value="${Math.min(app.setup.limit, Math.max(1, pool.length))}" />
            </label>
          </div>

          <button class="btn btn-primary" id="launchSessionBtn" type="button" ${pool.length === 0 ? "disabled" : ""}>
            ${T("launchBtn")} (<span class="num">${pool.length}</span>)
          </button>
        </div>
      </section>
    `;

    stage.querySelectorAll("[data-ch-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.chToggle;
        if (app.setup.selectedChapterIds.has(id)) {
          if (app.setup.selectedChapterIds.size > 1) app.setup.selectedChapterIds.delete(id);
        } else {
          app.setup.selectedChapterIds.add(id);
        }
        renderSubject(stage);
      });
    });

    document.getElementById("toggleAllChBtn").addEventListener("click", () => {
      if (app.setup.selectedChapterIds.size === sub.chapters.length) {
        app.setup.selectedChapterIds = new Set([sub.chapters[0].id]);
      } else {
        app.setup.selectedChapterIds = new Set(sub.chapters.map((c) => c.id));
      }
      renderSubject(stage);
    });

    stage.querySelectorAll("[data-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        app.setup.filter = btn.dataset.filter;
        renderSubject(stage);
      });
    });

    stage.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        app.state.prefs.quizMode = btn.dataset.mode;
        S.save(app.state);
        renderSubject(stage);
      });
    });

    document.getElementById("timerEnableCheck").addEventListener("change", (e) => {
      app.state.prefs.showTimer = e.target.checked;
      S.save(app.state);
      renderSubject(stage);
    });

    const tIn = document.getElementById("timerMinsInput");
    if (tIn) {
      tIn.addEventListener("change", (e) => {
        app.state.prefs.timerMinutes = Math.max(1, Math.min(180, Number(e.target.value) || 20));
        S.save(app.state);
      });
    }

    const limIn = document.getElementById("qLimitInput");
    if (limIn) {
      limIn.addEventListener("change", (e) => {
        app.setup.limit = Math.max(1, Number(e.target.value) || 50);
      });
    }

    document.getElementById("launchSessionBtn").addEventListener("click", () => {
      const lim = Number(document.getElementById("qLimitInput").value) || pool.length;
      const chosen = pool.slice(0, Math.min(lim, pool.length));
      if (!chosen.length) return showToast(T("noMatch"));
      startSession({
        title: `${sub.name} · ${T("mode" + (mode === "exam" ? "Exam" : "Practice"))}`,
        subjectId: sub.id,
        mode,
        questions: chosen
      });
    });
  }

  /* -------------------- View 3: Quiz / Study View -------------------- */
  function startSession({ title, subjectId, mode, questions }) {
    stopTimer();
    const timerSec = app.state.prefs.showTimer ? (app.state.prefs.timerMinutes || 20) * 60 : 0;
    app.session = {
      title,
      subjectId: subjectId || null,
      mode: mode || "practice",
      questions,
      index: 0,
      examChoices: {},  // qid -> optIdx (used before exam submission)
      submitted: false,
      timerLeft: timerSec
    };
    saveLastSessionSnapshot();

    if (timerSec > 0) {
      app.timerId = setInterval(() => {
        if (!app.session || app.session.submitted) return stopTimer();
        app.session.timerLeft--;
        const tEl = document.getElementById("quizTimerVal");
        if (tEl) {
          tEl.textContent = formatMMSS(app.session.timerLeft);
          tEl.parentElement.classList.toggle("is-low", app.session.timerLeft <= 60);
        }
        if (app.session.timerLeft <= 0) {
          stopTimer();
          if (app.session.mode === "exam") submitExam();
          else showToast("Time is up!");
        }
      }, 1000);
    }

    navigate("quiz");
  }

  function saveLastSessionSnapshot() {
    if (!app.session) return;
    app.state.lastSession = {
      title: app.session.title,
      subjectId: app.session.subjectId,
      mode: app.session.mode,
      index: app.session.index,
      qIds: app.session.questions.map((q) => q.id)
    };
    S.save(app.state);
  }

  function resumeLastSession() {
    const snap = app.state.lastSession;
    if (!snap || !Array.isArray(snap.qIds)) return;
    const byId = new Map(app.allQuestions.map((q) => [q.id, q]));
    const questions = snap.qIds.map((id) => byId.get(id)).filter(Boolean);
    if (!questions.length) return showToast(T("noMatch"));
    startSession({
      title: snap.title,
      subjectId: snap.subjectId,
      mode: snap.mode || "practice",
      questions
    });
    app.session.index = Math.min(snap.index || 0, questions.length - 1);
    renderCurrentView(true);
  }

  function recordAnswer(q, optIdx) {
    const isCorrect = optIdx === q.answer;
    app.state.answers[q.id] = { selected: optIdx, correct: isCorrect, ts: Date.now() };
    const today = S.todayStr(0);
    app.state.activity[today] = (app.state.activity[today] || 0) + 1;
    if (!isCorrect) {
      app.state.mistakes[q.id] = (app.state.mistakes[q.id] || 0) + 1;
    } else if (app.state.mistakes[q.id]) {
      app.state.resolvedMistakes[q.id] = { count: app.state.mistakes[q.id], resolvedAt: Date.now() };
      delete app.state.mistakes[q.id];
    }
    S.save(app.state);
    updateNavCounts();
  }

  function submitExam() {
    if (!app.session || app.session.submitted) return;
    stopTimer();
    app.session.submitted = true;
    for (const q of app.session.questions) {
      const ch = app.session.examChoices[q.id];
      if (ch !== undefined) recordAnswer(q, ch);
    }
    renderCurrentView(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function buildQuestionCardHTML(q, displayIndex, total) {
    const isBm = Boolean(app.state.bookmarks[q.id]);
    const isExamPending = app.session.mode === "exam" && !app.session.submitted;
    const savedAns = app.state.answers[q.id];
    const selectedIdx = isExamPending
      ? app.session.examChoices[q.id]
      : (app.session.mode === "exam" ? app.session.examChoices[q.id] : savedAns?.selected);
    const showResult = !isExamPending && selectedIdx !== undefined;
    const noteText = app.state.notes[q.id] || "";

    const optsHtml = q.options
      .map((opt, idx) => {
        const key = q.optionKeys[idx] || String.fromCharCode(65 + idx);
        let cls = "opt-btn";
        let status = "";
        if (showResult) {
          if (idx === q.answer) {
            cls += " is-correct";
            status = `<span class="opt-status">✓ ${T("correct")}</span>`;
          } else if (idx === selectedIdx) {
            cls += " is-wrong";
            status = `<span class="opt-status">✕ ${T("incorrect")}</span>`;
          }
        } else if (idx === selectedIdx) {
          cls += " is-selected";
        }
        return `
          <button class="${cls}" type="button" data-qid="${esc(q.id)}" data-opt="${idx}" ${showResult && app.session.mode === "practice" ? "disabled" : ""}>
            <span class="opt-main">
              <span class="opt-key num">${esc(key)}</span>
              <span>${esc(opt)}</span>
            </span>
            ${status}
          </button>
        `;
      })
      .join("");

    return `
      <article class="card q-card" data-qcard="${esc(q.id)}">
        <div class="q-meta">
          <div class="q-badges">
            <span class="pill num">${displayIndex + 1} ${T("qOf")} ${total}</span>
            ${q.pastExam ? `<span class="pill pill-accent">★ ${esc(q.examTag || T("fPast"))}</span>` : ""}
            ${q.senny ? `<span class="pill pill-ok">${T("fSenny")}</span>` : ""}
            ${q.repeat > 1 ? `<span class="pill pill-warn num">×${q.repeat}</span>` : ""}
            ${q.source ? `<span class="pill"><bdi>${esc(q.source)}</bdi></span>` : ""}
          </div>
          <button class="btn btn-secondary btn-sm" type="button" data-bm="${esc(q.id)}">
            ${isBm ? `★ ${T("bookmarked")}` : `☆ ${T("bookmark")}`}
          </button>
        </div>

        <h2 class="q-stem ltr-block">${highlightNegatives(q.stem)}</h2>

        <div class="options-list">${optsHtml}</div>

        ${
          showResult && q.explanation
            ? `<div class="exp-box ltr-block"><strong>${T("explanation")}</strong>${esc(q.explanation)}</div>`
            : ""
        }

        <div class="note-box">
          <label for="note_${esc(q.id)}">${T("noteLabel")}</label>
          <textarea class="note-input" id="note_${esc(q.id)}" data-note-qid="${esc(q.id)}" placeholder="${T("notePlaceholder")}">${esc(noteText)}</textarea>
        </div>
      </article>
    `;
  }

  function renderQuiz(stage) {
    const ses = app.session;
    if (!ses || !ses.questions.length) return navigate("home");

    const viewMode = app.state.prefs.viewMode === "scroll" ? "scroll" : "focus";
    const total = ses.questions.length;
    const pct = Math.round(((ses.index + 1) / total) * 100);

    let examSummaryHtml = "";
    if (ses.mode === "exam" && ses.submitted) {
      const correctCnt = ses.questions.filter((q) => ses.examChoices[q.id] === q.answer).length;
      const scorePct = Math.round((correctCnt / total) * 100);
      examSummaryHtml = `
        <div class="card exam-summary">
          <div>
            <div class="eyebrow">${T("scoreLabel")}</div>
            <div class="exam-score-big num">${scorePct}% <span style="font-size:1rem;color:var(--ink-muted)">(${correctCnt} / ${total})</span></div>
            <p class="body-muted">${T("submitBanner")}</p>
          </div>
          <div class="btn-row">
            ${correctCnt < total ? `<button class="btn btn-primary btn-sm" id="reviewWrongOnlyBtn" type="button">${T("reviewWrong")}</button>` : ""}
            <button class="btn btn-secondary btn-sm" id="examBackBtn" type="button">${T("backToChapters")}</button>
          </div>
        </div>
      `;
    }

    const cardsHtml = viewMode === "scroll"
      ? `<div class="scroll-stack">${ses.questions.map((q, i) => buildQuestionCardHTML(q, i, total)).join("")}</div>`
      : buildQuestionCardHTML(ses.questions[ses.index], ses.index, total);

    const timerHtml = ses.timerLeft > 0 && !ses.submitted
      ? `<span class="timer-pill ${ses.timerLeft <= 60 ? "is-low" : ""} num"><span id="quizTimerVal">${formatMMSS(ses.timerLeft)}</span></span>`
      : "";

    stage.innerHTML = `
      <div class="quiz-wrap">
        <div class="quiz-toolbar">
          <div class="btn-row">
            <button class="btn btn-secondary btn-sm" id="quizBackBtn" type="button">${T("backToChapters")}</button>
            <span class="pill ${ses.mode === "exam" ? "pill-warn" : "pill-accent"}">${ses.mode === "exam" ? T("modeExam") : T("modePractice")}</span>
          </div>
          <div class="quiz-toolbar-end">
            ${timerHtml}
            <button class="btn btn-secondary btn-sm" id="toggleViewModeBtn" type="button">
              ${viewMode === "focus" ? T("layoutScroll") : T("layoutFocus")}
            </button>
            ${
              ses.mode === "exam" && !ses.submitted
                ? `<button class="btn btn-primary btn-sm" id="submitExamBtn" type="button">${T("finishExam")}</button>`
                : ""
            }
          </div>
        </div>

        <div class="quiz-progress-line" aria-hidden="true">
          <span style="width:${viewMode === "scroll" ? 100 : pct}%"></span>
        </div>

        ${examSummaryHtml}
        ${cardsHtml}

        ${
          viewMode === "focus"
            ? `<div class="quiz-nav-bar">
                <button class="btn btn-secondary" id="prevQBtn" type="button" ${ses.index <= 0 ? "disabled" : ""}>${T("prev")}</button>
                <span class="body-muted num">${ses.index + 1} / ${total}</span>
                <button class="btn btn-primary" id="nextQBtn" type="button" ${ses.index >= total - 1 ? "disabled" : ""}>${T("next")}</button>
              </div>`
            : ""
        }
      </div>
    `;

    document.getElementById("quizBackBtn").addEventListener("click", () => {
      if (ses.subjectId) openSubject(ses.subjectId);
      else navigate("home");
    });

    document.getElementById("toggleViewModeBtn").addEventListener("click", () => {
      app.state.prefs.viewMode = viewMode === "focus" ? "scroll" : "focus";
      S.save(app.state);
      renderQuiz(stage);
    });

    const subBtn = document.getElementById("submitExamBtn");
    if (subBtn) subBtn.addEventListener("click", submitExam);

    const rwBtn = document.getElementById("reviewWrongOnlyBtn");
    if (rwBtn) {
      rwBtn.addEventListener("click", () => {
        const wrongQs = ses.questions.filter((q) => ses.examChoices[q.id] !== q.answer);
        startSession({ title: T("reviewWrong"), subjectId: ses.subjectId, mode: "practice", questions: wrongQs });
      });
    }
    const ebBtn = document.getElementById("examBackBtn");
    if (ebBtn) ebBtn.addEventListener("click", () => (ses.subjectId ? openSubject(ses.subjectId) : navigate("home")));

    const prevBtn = document.getElementById("prevQBtn");
    if (prevBtn) prevBtn.addEventListener("click", () => { if (ses.index > 0) { ses.index--; saveLastSessionSnapshot(); renderQuiz(stage); } });
    const nextBtn = document.getElementById("nextQBtn");
    if (nextBtn) nextBtn.addEventListener("click", () => { if (ses.index < total - 1) { ses.index++; saveLastSessionSnapshot(); renderQuiz(stage); } });

    stage.querySelectorAll("[data-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.dataset.qid;
        const optIdx = Number(btn.dataset.opt);
        const q = ses.questions.find((x) => x.id === qid);
        if (!q) return;
        if (ses.mode === "exam" && !ses.submitted) {
          ses.examChoices[qid] = optIdx;
          renderQuiz(stage);
        } else if (ses.mode === "practice") {
          recordAnswer(q, optIdx);
          renderQuiz(stage);
        }
      });
    });

    stage.querySelectorAll("[data-bm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qid = btn.dataset.bm;
        if (app.state.bookmarks[qid]) delete app.state.bookmarks[qid];
        else app.state.bookmarks[qid] = true;
        S.save(app.state);
        updateNavCounts();
        renderQuiz(stage);
      });
    });

    stage.querySelectorAll("[data-note-qid]").forEach((ta) => {
      ta.addEventListener("input", () => {
        const qid = ta.dataset.noteQid;
        const val = ta.value;
        if (val.trim()) app.state.notes[qid] = val;
        else delete app.state.notes[qid];
        S.save(app.state);
      });
    });
  }

  /* -------------------- Views 4 & 5: Wrong Queue & Bookmarks -------------------- */
  function renderQueueView(stage, type) {
    const isWrong = type === "wrong";
    const list = app.allQuestions.filter((q) =>
      isWrong
        ? Boolean(app.state.answers[q.id] && !app.state.answers[q.id].correct)
        : Boolean(app.state.bookmarks[q.id])
    );

    if (!list.length) {
      stage.innerHTML = `
        <div class="empty-state">
          <h1>${isWrong ? T("wrongTitle") : T("bmTitle")}</h1>
          <p>${isWrong ? T("wrongEmpty") : T("bmEmpty")}</p>
          <button class="btn btn-primary" id="queueHomeBtn" type="button">${T("backHome")}</button>
        </div>
      `;
      document.getElementById("queueHomeBtn").addEventListener("click", () => navigate("home"));
      return;
    }

    const preview = list
      .slice(0, 40)
      .map(
        (q) => `
          <div class="card" style="padding:14px 16px;display:flex;justify-content:space-between;gap:12px;align-items:center">
            <div style="min-width:0">
              <div class="q-badges" style="margin-bottom:6px">
                <span class="pill"><bdi>${esc(q.subjectName)}</bdi></span>
                ${q.pastExam ? `<span class="pill pill-accent">★ ${esc(q.examTag || T("fPast"))}</span>` : ""}
              </div>
              <div class="ltr-block" style="font-size:0.9rem;color:var(--ink)">${esc(q.stem)}</div>
            </div>
            <button class="btn btn-secondary btn-sm" type="button" data-open-single="${esc(q.id)}">→</button>
          </div>
        `
      )
      .join("");

    stage.innerHTML = `
      <div class="card subject-banner">
        <div>
          <h1>${isWrong ? T("wrongTitle") : T("bmTitle")}</h1>
          <p class="body-muted">${isWrong ? T("wrongSub") : T("bmSub")}</p>
        </div>
        <button class="btn btn-primary" id="queueStartAllBtn" type="button">
          ${isWrong ? T("wrongStart") : T("bmStart")} (<span class="num">${list.length}</span>)
        </button>
      </div>
      <div class="stack-sm">${preview}</div>
    `;

    document.getElementById("queueStartAllBtn").addEventListener("click", () => {
      startSession({
        title: isWrong ? T("wrongTitle") : T("bmTitle"),
        subjectId: null,
        mode: "practice",
        questions: list
      });
    });

    stage.querySelectorAll("[data-open-single]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = list.findIndex((q) => q.id === btn.dataset.openSingle);
        startSession({
          title: isWrong ? T("wrongTitle") : T("bmTitle"),
          subjectId: null,
          mode: "practice",
          questions: list
        });
        app.session.index = Math.max(0, idx);
        renderCurrentView(true);
      });
    });
  }

  /* -------------------- Command Palette (Ctrl+K / Cmd+K) -------------------- */
  function buildCmdActions() {
    const items = [
      { label: T("navHome"), meta: "View", run: () => navigate("home") },
      { label: T("navWrong"), meta: "Queue", run: () => navigate("wrong") },
      { label: T("navBookmarks"), meta: "Queue", run: () => navigate("bookmarks") },
      { label: `${T("themeSystem")} / ${T("themeLight")} / ${T("themeDark")}`, meta: "Theme", run: cycleTheme },
      { label: "Switch Language (AR / EN)", meta: "Lang", run: toggleLang },
      { label: T("exportBtn"), meta: "Backup", run: () => { S.exportBackup(app.state); showToast(T("backupExported")); } }
    ];
    for (const s of app.subjects) {
      items.push({ label: s.name, meta: `${s.totalQuestions} Qs`, run: () => openSubject(s.id) });
      for (const c of s.chapters) {
        items.push({
          label: `${s.short} · ${c.title}`,
          meta: `${c.questions.length} Qs`,
          run: () => {
            app.activeSubjectId = s.id;
            app.setup.selectedChapterIds = new Set([c.id]);
            app.setup.filter = "all";
            navigate("subject");
          }
        });
      }
    }
    return items;
  }

  function renderCmdList(query = "") {
    const q = query.trim().toLowerCase();
    const all = buildCmdActions();
    app.cmdItems = q ? all.filter((i) => i.label.toLowerCase().includes(q) || i.meta.toLowerCase().includes(q)) : all.slice(0, 12);
    app.cmdIndex = Math.min(app.cmdIndex, Math.max(0, app.cmdItems.length - 1));
    const list = document.getElementById("cmdList");
    if (!app.cmdItems.length) {
      list.innerHTML = `<div style="padding:18px;text-align:center;color:var(--ink-muted)">${T("cmdNoResults")}</div>`;
      return;
    }
    list.innerHTML = app.cmdItems
      .map(
        (it, i) => `
          <button class="cmd-item ${i === app.cmdIndex ? "is-active" : ""}" type="button" data-cmd-i="${i}" role="option">
            <span><bdi>${esc(it.label)}</bdi></span>
            <span class="cmd-item-meta num">${esc(it.meta)}</span>
          </button>
        `
      )
      .join("");
    list.querySelectorAll("[data-cmd-i]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.cmdI);
        closeCmd();
        app.cmdItems[idx]?.run();
      });
    });
  }

  function openCmd() {
    app.cmdIndex = 0;
    const modal = document.getElementById("cmdModal");
    modal.hidden = false;
    const inp = document.getElementById("cmdSearchInput");
    inp.value = "";
    renderCmdList("");
    setTimeout(() => inp.focus(), 10);
  }
  function closeCmd() {
    document.getElementById("cmdModal").hidden = true;
  }

  /* -------------------- Modals: Exam Manager & Backup -------------------- */
  function openExamModal() {
    const modal = document.getElementById("examModal");
    modal.hidden = false;
    const wrap = document.getElementById("examListWrap");
    const exams = (app.state.exams || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    wrap.innerHTML = exams.length
      ? exams
          .map(
            (e) => `
              <div class="exam-row">
                <div>
                  <strong style="color:var(--ink)"><bdi>${esc(e.title)}</bdi></strong>
                  <div class="body-muted num" style="font-size:0.78rem">${esc(e.date)}</div>
                </div>
                <button class="btn btn-danger-outline btn-sm" type="button" data-del-exam="${esc(e.id)}">${T("delete")}</button>
              </div>
            `
          )
          .join("")
      : `<p class="body-muted">${T("examEmpty")}</p>`;
    wrap.querySelectorAll("[data-del-exam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        app.state.exams = app.state.exams.filter((x) => x.id !== btn.dataset.delExam);
        S.save(app.state);
        openExamModal();
        if (app.route === "home") renderCurrentView(false);
      });
    });
  }

  function openBackupModal() {
    const modal = document.getElementById("backupModal");
    modal.hidden = false;
    const ansCnt = Object.keys(app.state.answers).length;
    const noteCnt = Object.keys(app.state.notes).length;
    const bmCnt = Object.keys(app.state.bookmarks).length;
    document.getElementById("backupSummary").innerHTML =
      `<span class="num">${ansCnt}</span> ${T("kpiSolved")} · <span class="num">${bmCnt}</span> ${T("navBookmarks")} · <span class="num">${noteCnt}</span> ${T("noteLabel")}`;
  }

  /* -------------------- Events & Keyboard Shortcuts -------------------- */
  function bindEvents() {
    document.getElementById("brandBtn").addEventListener("click", () => navigate("home"));
    document.querySelectorAll(".nav-link").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.dataset.nav));
    });
    document.getElementById("cmdOpenBtn").addEventListener("click", openCmd);
    document.getElementById("langToggleBtn").addEventListener("click", toggleLang);
    document.getElementById("themeToggleBtn").addEventListener("click", cycleTheme);
    document.getElementById("backupOpenBtn").addEventListener("click", openBackupModal);

    document.getElementById("cmdSearchInput").addEventListener("input", (e) => {
      app.cmdIndex = 0;
      renderCmdList(e.target.value);
    });

    document.getElementById("examModalClose").addEventListener("click", () => (document.getElementById("examModal").hidden = true));
    document.getElementById("backupModalClose").addEventListener("click", () => (document.getElementById("backupModal").hidden = true));

    document.getElementById("examAddForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const title = document.getElementById("examTitleInput").value.trim();
      const date = document.getElementById("examDateInput").value;
      if (!title || !date) return;
      app.state.exams.push({ id: `exam_${Date.now()}`, title, date });
      S.save(app.state);
      e.target.reset();
      openExamModal();
      if (app.route === "home") renderCurrentView(false);
    });

    document.getElementById("exportJsonBtn").addEventListener("click", () => {
      S.exportBackup(app.state);
      showToast(T("backupExported"));
    });

    document.getElementById("importJsonInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          app.state = S.parseBackup(String(reader.result || ""));
          S.save(app.state);
          applyTheme();
          applyLang();
          document.getElementById("backupModal").hidden = true;
          renderCurrentView(true);
          showToast(T("backupImported"));
        } catch (err) {
          showToast(T("backupFailed"));
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    document.getElementById("resetProgressBtn").addEventListener("click", () => {
      if (!confirm(T("resetConfirm"))) return;
      const keepPrefs = app.state.prefs;
      app.state = S.reset();
      app.state.prefs = keepPrefs;
      S.save(app.state);
      document.getElementById("backupModal").hidden = true;
      renderCurrentView(true);
    });

    // Click backdrop to close modals
    ["cmdModal", "examModal", "backupModal"].forEach((id) => {
      const el = document.getElementById(id);
      el.addEventListener("click", (e) => {
        if (e.target === el) el.hidden = true;
      });
    });

    // React to live OS dark/light changes when set to System
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if ((app.state.prefs.theme || "system") === "system") applyTheme();
    });

    // Global Keyboard Shortcuts (zero sluggish motion on rapid actions)
    document.addEventListener("keydown", (e) => {
      const cmdOpen = !document.getElementById("cmdModal").hidden;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (cmdOpen) closeCmd();
        else openCmd();
        return;
      }
      if (e.key === "Escape") {
        closeCmd();
        document.getElementById("examModal").hidden = true;
        document.getElementById("backupModal").hidden = true;
        return;
      }
      if (cmdOpen) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          app.cmdIndex = Math.min(app.cmdItems.length - 1, app.cmdIndex + 1);
          renderCmdList(document.getElementById("cmdSearchInput").value);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          app.cmdIndex = Math.max(0, app.cmdIndex - 1);
          renderCmdList(document.getElementById("cmdSearchInput").value);
        } else if (e.key === "Enter" && app.cmdItems[app.cmdIndex]) {
          e.preventDefault();
          const fn = app.cmdItems[app.cmdIndex].run;
          closeCmd();
          fn();
        }
        return;
      }

      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (app.route === "quiz" && app.session && app.state.prefs.viewMode !== "scroll") {
        const ses = app.session;
        const q = ses.questions[ses.index];
        if (!q) return;
        const k = e.key.toLowerCase();

        // Answer by 1-5 or A-E
        const numIdx = ["1", "2", "3", "4", "5"].indexOf(k);
        const letIdx = ["a", "b", "c", "d", "e"].indexOf(k);
        const optIdx = numIdx !== -1 ? numIdx : letIdx;
        if (optIdx !== -1 && optIdx < q.options.length) {
          if (ses.mode === "exam" && !ses.submitted) {
            ses.examChoices[q.id] = optIdx;
            renderCurrentView(false);
          } else if (ses.mode === "practice" && !app.state.answers[q.id]) {
            recordAnswer(q, optIdx);
            renderCurrentView(false);
          }
          return;
        }
        if (k === "enter" || k === " " || k === "arrowright") {
          if (ses.index < ses.questions.length - 1) {
            e.preventDefault();
            ses.index++;
            saveLastSessionSnapshot();
            renderCurrentView(false);
          }
        } else if (k === "arrowleft") {
          if (ses.index > 0) {
            e.preventDefault();
            ses.index--;
            saveLastSessionSnapshot();
            renderCurrentView(false);
          }
        } else if (k === "f" || k === "b") {
          e.preventDefault();
          if (app.state.bookmarks[q.id]) delete app.state.bookmarks[q.id];
          else app.state.bookmarks[q.id] = true;
          S.save(app.state);
          updateNavCounts();
          renderCurrentView(false);
        } else if (k === "n") {
          e.preventDefault();
          const noteEl = document.getElementById(`note_${q.id}`);
          if (noteEl) noteEl.focus();
        }
      }
    });
  }

  /* -------------------- Boot -------------------- */
  async function init() {
    applyTheme();
    applyLang();
    bindEvents();
    try {
      await loadAllData();
      renderCurrentView(true);
    } catch (e) {
      document.getElementById("mainStage").innerHTML = `
        <div class="empty-state">
          <h2>Could not load manifest.json</h2>
          <p>Deploy this folder on GitHub Pages or run a local HTTP server to load JSON data.</p>
        </div>
      `;
    }
  }

  init();
})();
