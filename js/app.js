/* QBank Hub v6 — Modular SPA Controller */
(function () {
  "use strict";

  const I = window.QBIcons;
  const T = (k) => window.QBI18n.t(k);

  const app = {
    manifest: null,
    state: window.QBStorage.load(),
    banks: {},          // chapterId -> { meta, questions: [...] }
    allQuestions: [],   // flattened normalized array
    route: "dashboard",
    timerId: null,
    setup: {
      subjectId: "pharmacology",
      chapterIds: new Set(),
      topics: new Set(),
      mode: "training", // training | shuffle | timed
      unsolvedOnly: false,
      starsOnly: false,
      repeatsOnly: false,
      negativesOnly: false,
      spectate: false,
      repeatMistakes: false,
      viewMode: "horizontal",
      limit: 30,
      minutes: 20
    },
    session: null,
    toastTimer: null
  };

  /* ---------- Utilities ---------- */
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function highlightNegatives(stem) {
    return esc(stem).replace(
      /\b(EXCEPT|NOT|INCORRECT|WRONG|FALSE|LEAST)\b/gi,
      '<span class="neg-kw">$1</span>'
    );
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function showToast(msg) {
    const region = document.getElementById("toastRegion");
    if (!region) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    region.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function animateCounters(root = document) {
    if (app.state.prefs.lowMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.querySelectorAll("[data-countup]").forEach((el) => {
      const target = Number(el.dataset.countup) || 0;
      const suffix = el.dataset.suffix || "";
      if (target === 0) {
        el.textContent = "0" + suffix;
        return;
      }
      const dur = 520;
      const t0 = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased).toLocaleString() + suffix;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  function normalizeQuestion(raw, idx, subject, chapterMeta) {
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

    const qNum = raw.num || raw.q || (idx + 1);
    const id = raw.id || `${chapterMeta.id}_q${qNum}`;
    const stem = raw.stem || raw.question || raw.qText || "";
    const type = raw.type || (options.length === 2 && /^(true|false)/i.test(options[0] || "") ? "tf" : "mcq");

    return {
      id,
      num: qNum,
      subjectId: subject.id,
      subjectName: subject.name,
      chapterId: chapterMeta.id,
      chapterTitle: chapterMeta.title,
      topic: raw.topic || raw.section || "General",
      type,
      stem,
      options,
      optionKeys,
      answer,
      answerKey,
      star: Boolean(raw.star || raw.pastExam || raw.isPastExam || raw.sacred),
      examTag: raw.examTag || raw.examYear || "",
      repeats: Number(raw.repeats || raw.repeatCount || raw.repeat || 1),
      negative: Boolean(raw.negative || /\b(EXCEPT|NOT|INCORRECT|WRONG|FALSE|LEAST)\b/i.test(stem)),
      sourceTag: raw.sourceTag || raw.tag || (String(raw.id || "").toLowerCase().startsWith("senny_") || /senny/i.test(raw.source || "") ? "Senny" : ""),
      explanation: raw.explanation || raw.note || ""
    };
  }

  /* ---------- Init & Data Loading ---------- */
  async function init() {
    applyPreferences();
    hydrateStaticIcons();
    bindChromeEvents();

    try {
      const res = await fetch(`manifest.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error("manifest.json missing");
      app.manifest = await res.json();
    } catch (e) {
      document.getElementById("viewStage").innerHTML = `
        <div class="surface-card empty-state">
          <h3>Could not load manifest.json</h3>
          <p>Make sure you serve this folder via GitHub Pages or a local HTTP server.</p>
        </div>`;
      return;
    }

    // Auto-Merge v8 architecture: supports single `file` OR array `files: [...]` per subject.
    // Automatically merges duplicate chapter names across files & deduplicates questions by normalized stem.
    const normChapterKey = (t) => String(t || "").toLowerCase()
      .replace(/^(past exams|your pack)\s*[-—:]*\s*/i, "")
      .replace(/^(ch\.?|chapter)\s*\d+\s*[-—:.)]*\s*/i, "")
      .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
    const normStemKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 140);

    const ts = Date.now();
    const tasks = [];
    for (const subj of app.manifest.subjects || []) {
      const fileList = Array.isArray(subj.files) && subj.files.length
        ? subj.files
        : (subj.file ? [subj.file] : []);
      if (fileList.length) {
        tasks.push(
          Promise.all(fileList.map((fUrl) =>
            fetch(`${fUrl}?t=${ts}`, { cache: "no-store" })
              .then((r) => (r.ok ? r.json() : null))
              .catch(() => null)
              .then((json) => ({ fUrl, json }))
          )).then((results) => {
            const chapterMap = new Map(); // normKey -> { meta, qMap }
            for (const { fUrl, json } of results) {
              if (!json) continue;
              const chArr = Array.isArray(json.chapters)
                ? json.chapters
                : [{ id: `${subj.id}_all`, title: subj.name, subtitle: "", badge: "", questions: Array.isArray(json) ? json : (json.questions || []) }];
              for (const ch of chArr) {
                const rawList = Array.isArray(ch.questions) ? ch.questions : [];
                if (!rawList.length) continue;
                const cKey = (ch.id && /^[a-z0-9_]+$/i.test(String(ch.id)))
                  ? `id:${String(ch.id).toLowerCase()}`
                  : normChapterKey(ch.title || ch.id);
                if (!chapterMap.has(cKey)) {
                  chapterMap.set(cKey, {
                    meta: { id: ch.id || `${subj.id}_${cKey}`, title: ch.title || ch.id, subtitle: ch.subtitle || "", badge: ch.badge || "", file: fUrl },
                    qMap: new Map()
                  });
                }
                const target = chapterMap.get(cKey);
                rawList.forEach((rawQ, idx) => {
                  const q = normalizeQuestion(rawQ, idx, subj, target.meta);
                  const sKey = normStemKey(q.stem);
                  if (!sKey) return;
                  if (!target.qMap.has(sKey)) {
                    target.qMap.set(sKey, q);
                  } else {
                    const ex = target.qMap.get(sKey);
                    const pick = (q.answer >= 0 && ex.answer < 0) ? { ...q, id: ex.id } : { ...ex };
                    if (q.star || ex.star) pick.star = true;
                    if (!pick.examTag && q.examTag) pick.examTag = q.examTag;
                    pick.repeats = Math.max(ex.repeats || 1, q.repeats || 1);
                    target.qMap.set(sKey, pick);
                  }
                });
              }
            }
            subj.chapters = [];
            for (const entry of chapterMap.values()) {
              const questions = Array.from(entry.qMap.values());
              const meta = { ...entry.meta, count: questions.length, badge: `${questions.length} Qs` };
              subj.chapters.push(meta);
              app.banks[meta.id] = { meta, subject: subj, questions };
            }
          })
        );
      } else {
        for (const ch of subj.chapters || []) {
          tasks.push(
            fetch(`${ch.file}?t=${ts}`, { cache: "no-store" })
              .then((r) => (r.ok ? r.json() : null))
              .then((json) => {
                if (!json) return;
                const rawList = Array.isArray(json) ? json : (json.questions || []);
                const norm = rawList.map((q, idx) => normalizeQuestion(q, idx, subj, ch));
                app.banks[ch.id] = { meta: ch, subject: subj, questions: norm };
              })
              .catch(() => {})
          );
        }
      }
    }
    await Promise.all(tasks);

    app.allQuestions = [];
    for (const subj of app.manifest.subjects || []) {
      for (const ch of subj.chapters || []) {
        if (app.banks[ch.id]) {
          app.allQuestions.push(...app.banks[ch.id].questions);
        }
      }
    }

    // Default setup selects Pharmacology chapters if available
    const pharma = app.manifest.subjects.find((s) => s.id === "pharmacology");
    if (pharma && pharma.chapters.some((c) => app.banks[c.id])) {
      app.setup.subjectId = "pharmacology";
      selectAllChaptersForSubject("pharmacology");
    } else {
      const firstAvail = app.manifest.subjects.find((s) => s.chapters.some((c) => app.banks[c.id]));
      if (firstAvail) {
        app.setup.subjectId = firstAvail.id;
        selectAllChaptersForSubject(firstAvail.id);
      }
    }

    app.setup.viewMode = app.state.prefs.viewMode || "horizontal";
    app.setup.repeatMistakes = Boolean(app.state.prefs.repeatMistakes);

    updateBadges();
    navigate("dashboard");
  }

  function applyPreferences() {
    const p = app.state.prefs;
    document.documentElement.setAttribute("data-theme", p.theme || "dark");
    document.documentElement.style.setProperty("--ui-font-scale", String(p.fontScale || 1));
    document.body.classList.toggle("low-motion", Boolean(p.lowMotion));
    window.QBI18n.lang = p.lang || "en";
    document.documentElement.lang = window.QBI18n.lang;
    document.documentElement.dir = window.QBI18n.lang === "ar" ? "rtl" : "ltr";
    window.QBI18n.applyStatic();
    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.lang === window.QBI18n.lang);
    });
    updateThemeIcon();
  }

  function updateThemeIcon() {
    const btn = document.getElementById("themeToggleBtn");
    if (!btn) return;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    btn.innerHTML = isDark ? I.sun : I.moon;
  }

  function toggleThemeAnimated(nextTheme, evt) {
    const prev = document.documentElement.getAttribute("data-theme") || "dark";
    const target = nextTheme || (prev === "dark" ? "light" : "dark");
    if (target === prev) return;

    const btn = document.getElementById("themeToggleBtn");
    const rect = btn ? btn.getBoundingClientRect() : null;
    const x = evt && typeof evt.clientX === "number" && evt.clientX > 0 ? evt.clientX : (rect ? rect.left + rect.width / 2 : window.innerWidth - 36);
    const y = evt && typeof evt.clientY === "number" && evt.clientY > 0 ? evt.clientY : (rect ? rect.top + rect.height / 2 : 32);
    const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

    const applyNext = () => {
      app.state.prefs.theme = target;
      document.documentElement.setAttribute("data-theme", target);
      window.QBStorage.save(app.state);
      updateThemeIcon();
    };

    const reduceMotion = app.state.prefs.lowMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !reduceMotion) {
      const vt = document.startViewTransition(applyNext);
      vt.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
          { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" }
        );
      }).catch(() => {});
    } else if (!reduceMotion) {
      document.documentElement.classList.add("theme-fading");
      applyNext();
      setTimeout(() => document.documentElement.classList.remove("theme-fading"), 360);
    } else {
      applyNext();
    }
  }

  let isQuizFocusMode = false;
  function setQuizFocusMode(enabled, tryFullscreen = true) {
    isQuizFocusMode = Boolean(enabled);
    const shell = document.getElementById("appShell");
    if (shell) shell.classList.toggle("quiz-focus-mode", isQuizFocusMode);
    if (tryFullscreen) {
      if (isQuizFocusMode && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (!isQuizFocusMode && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
    const fBtn = document.getElementById("focusModeBtn");
    if (fBtn) {
      fBtn.classList.toggle("is-active", isQuizFocusMode);
      const isAr = app.state.prefs.lang === "ar";
      fBtn.textContent = isQuizFocusMode ? (isAr ? "خروج من التركيز" : "Exit Focus") : (isAr ? "وضع التركيز" : "Focus Mode");
    }
  }

  function hydrateStaticIcons() {
    document.querySelectorAll("[data-icon]").forEach((el) => {
      const name = el.getAttribute("data-icon");
      if (I[name]) el.innerHTML = I[name];
    });
    const openBtn = document.getElementById("openSidebarBtn");
    const closeBtn = document.getElementById("closeSidebarBtn");
    const closeShort = document.getElementById("closeShortcutsBtn");
    if (openBtn) openBtn.innerHTML = I.menu;
    if (closeBtn) closeBtn.innerHTML = I.x;
    if (closeShort) closeShort.innerHTML = I.x;
  }

  function bindChromeEvents() {
    document.querySelectorAll(".nav-item, .brand").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        const route = btn.dataset.route;
        closeMobileSidebar();
        if (route) navigate(route);
      });
    });

    document.getElementById("openSidebarBtn")?.addEventListener("click", () => {
      document.getElementById("sidebar")?.classList.add("open");
      document.getElementById("sidebarBackdrop")?.classList.add("open");
    });

    document.getElementById("closeSidebarBtn")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebarBackdrop")?.addEventListener("click", closeMobileSidebar);

    document.getElementById("themeToggleBtn")?.addEventListener("click", (e) => {
      toggleThemeAnimated(null, e);
    });

    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextLang = btn.dataset.lang;
        app.state.prefs.lang = nextLang;
        window.QBStorage.save(app.state);
        window.QBI18n.setLanguage(nextLang, () => {
          updateBadges();
          renderCurrentRoute(false);
        });
      });
    });

    const openModal = () => { document.getElementById("shortcutsModal").hidden = false; };
    const closeModal = () => { document.getElementById("shortcutsModal").hidden = true; };
    document.getElementById("openShortcutsBtn")?.addEventListener("click", openModal);
    document.getElementById("closeShortcutsBtn")?.addEventListener("click", closeModal);
    document.getElementById("shortcutsModal")?.addEventListener("click", (e) => {
      if (e.target.id === "shortcutsModal") closeModal();
    });

    window.addEventListener("keydown", handleGlobalKeydown);
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar")?.classList.remove("open");
    document.getElementById("sidebarBackdrop")?.classList.remove("open");
  }

  function handleGlobalKeydown(e) {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

    const modal = document.getElementById("shortcutsModal");
    if (e.key.toLowerCase() === "f" && app.route === "session" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        setQuizFocusMode(!isQuizFocusMode, true);
        return;
      }
    }
    if (e.key === "Escape") {
      if (!modal.hidden) modal.hidden = true;
      closeMobileSidebar();
      return;
    }
    if (e.key === "?") {
      modal.hidden = !modal.hidden;
      return;
    }
    if (app.route !== "session" || !app.session || app.session.finished) return;

    const curQ = app.session.items[app.session.index];
    if (!curQ) return;

    if (e.shiftKey && e.key.toLowerCase() === "b") {
      e.preventDefault();
      toggleBookmark(curQ.id);
      renderSession();
      return;
    }
    if (e.key === "Enter" || e.key === "ArrowRight") {
      if (app.session.viewMode === "horizontal") {
        e.preventDefault();
        if (app.session.index < app.session.items.length - 1) {
          app.session.index++;
          renderSession(true);
        }
      }
      return;
    }
    if (e.key === "ArrowLeft") {
      if (app.session.viewMode === "horizontal" && app.session.index > 0) {
        e.preventDefault();
        app.session.index--;
        renderSession(true);
      }
      return;
    }
    const keyMap = { a: 0, b: 1, c: 2, d: 3, e: 4, "1": 0, "2": 1, "3": 2, "4": 3, "5": 4 };
    const k = e.key.toLowerCase();
    if (k in keyMap && curQ.type !== "matching") {
      const optIdx = keyMap[k];
      if (optIdx < curQ.options.length) {
        selectOption(curQ, optIdx);
      }
    }
  }

  function updateBadges() {
    const validIds = new Set(app.allQuestions.map((q) => q.id));
    const mistakeCount = Object.keys(app.state.mistakes).filter((id) => validIds.has(id) || app.state.mistakes[id] > 0).length;
    const bookmarkCount = Object.keys(app.state.bookmarks).filter((id) => app.state.bookmarks[id]).length;
    const mEl = document.getElementById("mistakesBadge");
    const bEl = document.getElementById("bookmarksBadge");
    if (mEl) mEl.textContent = mistakeCount;
    if (bEl) bEl.textContent = bookmarkCount;

    const streak = window.QBStorage.computeStreak(app.state.activity);
    const sEl = document.getElementById("sidebarStreakText");
    if (sEl) {
      sEl.textContent = window.QBI18n.lang === "ar"
        ? `${streak} ${T("kpi.days")} streak`
        : `${streak} day streak`;
    }
  }

  function stopTimer() {
    if (app.timerId) {
      clearInterval(app.timerId);
      app.timerId = null;
    }
  }

  function navigate(route) {
    if (route !== "session" && isQuizFocusMode) setQuizFocusMode(false, true);
    if (route !== "session") stopTimer();
    app.route = route;
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.route === route);
    });
    const titleEl = document.getElementById("topbarTitle");
    if (titleEl) {
      const key = route === "session" ? "nav.study" : `nav.${route}`;
      titleEl.textContent = T(key);
    }
    renderCurrentRoute(true);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderCurrentRoute(animate = true) {
    switch (app.route) {
      case "dashboard": renderDashboard(animate); break;
      case "study": renderStudySetup(animate); break;
      case "timer": renderTimerView(animate); break;
      case "session": renderSession(animate); break;
      case "mistakes": renderMistakes(animate); break;
      case "bookmarks": renderBookmarks(animate); break;
      case "performance": renderPerformance(animate); break;
      case "settings": renderSettings(animate); break;
    }
  }

  /* ---------- Stats Helpers ---------- */
  function getOverallStats() {
    const entries = Object.values(app.state.answers);
    const answered = entries.length;
    const correct = entries.filter((x) => x.correct).length;
    const accuracy = answered ? Math.round((correct / answered) * 100) : 0;
    const streak = window.QBStorage.computeStreak(app.state.activity);
    const total = app.allQuestions.length;
    return { total, answered, correct, accuracy, streak, sessions: app.state.sessions.length };
  }

  function getSubjectStats(subjectId) {
    const qs = app.allQuestions.filter((q) => q.subjectId === subjectId);
    let answered = 0, correct = 0;
    qs.forEach((q) => {
      const a = app.state.answers[q.id];
      if (a) {
        answered++;
        if (a.correct) correct++;
      }
    });
    return {
      total: qs.length,
      answered,
      correct,
      pct: qs.length ? Math.round((answered / qs.length) * 100) : 0,
      acc: answered ? Math.round((correct / answered) * 100) : 0
    };
  }

  function renderHeatmapHTML() {
    const cells = [];
    for (let i = 27; i >= 0; i--) {
      const day = window.QBStorage.todayStr(-i);
      const cnt = app.state.activity[day] || 0;
      const lvl = cnt === 0 ? "" : cnt < 5 ? "l1" : cnt < 15 ? "l2" : cnt < 30 ? "l3" : "l4";
      cells.push(`<div class="heat-cell ${lvl}" title="${day}: ${cnt} Qs"></div>`);
    }
    return `
      <div class="heatmap-wrap">
        <div class="heatmap-grid">${cells.join("")}</div>
        <div class="heatmap-legend">
          <span>${T("heatmap.less")}</span>
          <div class="heat-cell"></div>
          <div class="heat-cell l1"></div>
          <div class="heat-cell l2"></div>
          <div class="heat-cell l3"></div>
          <div class="heat-cell l4"></div>
          <span>${T("heatmap.more")}</span>
        </div>
      </div>`;
  }

  /* ---------- VIEW: Dashboard ---------- */
  function renderDashboard(animate = true) {
    const st = getOverallStats();
    const anim = (d) => (animate ? `anim-enter anim-d${d}` : "");
    const circ = 2 * Math.PI * 46;
    const progressRatio = st.total ? Math.min(1, st.answered / st.total) : 0;
    const dashOffset = circ * (1 - progressRatio);
    const hasResume = app.state.lastSession && app.state.lastSession.itemIds?.length;

    const subjectCards = (app.manifest.subjects || []).map((subj) => {
      const ss = getSubjectStats(subj.id);
      const isEmpty = ss.total === 0;
      return `
        <button type="button" class="subject-card ${isEmpty ? "empty" : ""}" data-pick-subject="${subj.id}">
          <div class="subject-top">
            <span class="subject-name ltr-block">${esc(subj.name)}</span>
            <span class="pill ${isEmpty ? "" : "accent"}">${isEmpty ? T("subjects.soon") : T("subjects.ready")}</span>
          </div>
          <p class="subject-desc ltr-block">${esc(subj.description)}</p>
          <div class="progress-bar"><span style="width:${ss.pct}%"></span></div>
          <div class="subject-foot">
            <span>${ss.total.toLocaleString()} ${T("subjects.qs")}</span>
            <span>${ss.answered}/${ss.total} ${T("subjects.done")}</span>
          </div>
        </button>`;
    }).join("");

    document.getElementById("viewStage").innerHTML = `
      <section class="hero-grid">
        <div class="surface-card hero-card ${anim(1)}">
          <div>
            <span class="eyebrow">${T("hero.eyebrow")} · v${app.manifest.version}</span>
            <h2 class="hero-title">${T("hero.title")}</h2>
            <p class="hero-sub">${T("hero.sub")}</p>
          </div>
          <div class="hero-actions">
            <button type="button" class="btn btn-primary" id="dashBeginBtn">${I.play} ${T("hero.begin")}</button>
            ${hasResume ? `<button type="button" class="btn btn-soft" id="dashResumeBtn">${I.arrowRight} ${T("hero.continue")}</button>` : ""}
            <button type="button" class="btn" id="dashMistakesBtn">${I.alertCircle} ${T("hero.mistakes")}</button>
          </div>
        </div>

        <div class="surface-card orbit-card ${anim(2)}">
          <div class="orbit-ring-wrap">
            <svg viewBox="0 0 112 112">
              <defs>
                <linearGradient id="tealGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#2dd4bf" />
                  <stop offset="100%" stop-color="#10b981" />
                </linearGradient>
              </defs>
              <circle class="orbit-track" cx="56" cy="56" r="46" />
              <circle class="orbit-progress" cx="56" cy="56" r="46"
                stroke-dasharray="${circ.toFixed(2)}"
                stroke-dashoffset="${dashOffset.toFixed(2)}" />
            </svg>
            <div class="orbit-center">
              <strong data-countup="${st.accuracy}" data-suffix="%">${st.accuracy}%</strong>
              <span>${T("orbit.mastery")}</span>
            </div>
          </div>
          <div class="orbit-meta">
            <h3>${T("orbit.title")}</h3>
            <p>${st.streak > 0 ? T("orbit.keepStreak") : T("orbit.startStreak")}</p>
            <div class="orbit-stats">
              <span><b>${st.answered}</b> ${T("orbit.answered")}</span>
              <span><b>${st.sessions}</b> ${T("orbit.sessions")}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="kpi-strip ${anim(3)}">
        <div class="kpi-card">
          <span class="kpi-label">${T("kpi.total")}</span>
          <span class="kpi-value accent" data-countup="${st.total}">${st.total.toLocaleString()}</span>
          <span class="kpi-foot">${Object.keys(app.banks).length} chapters loaded</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${T("kpi.answered")}</span>
          <span class="kpi-value" data-countup="${st.answered}">${st.answered.toLocaleString()}</span>
          <span class="kpi-foot">${st.total ? Math.round((st.answered / st.total) * 100) : 0}% ${T("subjects.done")}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${T("kpi.accuracy")}</span>
          <span class="kpi-value" data-countup="${st.accuracy}" data-suffix="%">${st.accuracy}%</span>
          <span class="kpi-foot">${st.correct} ${T("session.correct")}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${T("kpi.streak")}</span>
          <span class="kpi-value" data-countup="${st.streak}">${st.streak}</span>
          <span class="kpi-foot">${T("kpi.days")}</span>
        </div>
      </section>

      <section class="surface-card study-donut-card ${anim(3)}" id="dashboardDonutCard">
        ${renderStudyDonutInnerHTML()}
      </section>

      <div class="section-head ${anim(4)}">
        <h2>${T("subjects.title")}</h2>
        <span>${T("subjects.meta")}</span>
      </div>
      <section class="subjects-grid ${anim(4)}">
        ${subjectCards}
      </section>

      <section class="surface-card ${anim(5)}">
        <div class="section-head">
          <h2>${T("heatmap.title")}</h2>
          <span>${T("heatmap.sub")}</span>
        </div>
        ${renderHeatmapHTML()}
      </section>
    `;

    animateCounters(document.getElementById("viewStage"));

    document.getElementById("dashBeginBtn")?.addEventListener("click", () => navigate("study"));
    document.getElementById("dashMistakesBtn")?.addEventListener("click", () => navigate("mistakes"));
    document.getElementById("dashResumeBtn")?.addEventListener("click", resumeLastSession);
    bindStudyDonutEvents();
    document.querySelectorAll("[data-pick-subject]").forEach((card) => {
      card.addEventListener("click", () => {
        const sid = card.dataset.pickSubject;
        app.setup.subjectId = sid;
        selectAllChaptersForSubject(sid);
        navigate("study");
      });
    });
  }

  /* ---------- VIEW: Practice Setup ---------- */
  function selectAllChaptersForSubject(subjectId) {
    app.setup.chapterIds.clear();
    app.setup.topics.clear();
    const subj = (app.manifest.subjects || []).find((s) => s.id === subjectId);
    if (!subj) return;
    subj.chapters.forEach((ch) => {
      if (app.banks[ch.id]) {
        app.setup.chapterIds.add(ch.id);
        app.banks[ch.id].questions.forEach((q) => app.setup.topics.add(q.topic));
      }
    });
  }

  function getFilteredPool() {
    let pool = app.allQuestions.filter((q) =>
      q.subjectId === app.setup.subjectId &&
      app.setup.chapterIds.has(q.chapterId) &&
      (app.setup.topics.size === 0 || app.setup.topics.has(q.topic))
    );
    if (app.setup.unsolvedOnly) pool = pool.filter((q) => !app.state.answers[q.id]);
    if (app.setup.starsOnly) pool = pool.filter((q) => q.star);
    if (app.setup.repeatsOnly) pool = pool.filter((q) => q.repeats > 1);
    if (app.setup.negativesOnly) pool = pool.filter((q) => q.negative);
    return pool;
  }

  function renderStudySetup(animate = true) {
    const subj = (app.manifest.subjects || []).find((s) => s.id === app.setup.subjectId) || app.manifest.subjects[0];
    const availChapters = (subj?.chapters || []).filter((c) => app.banks[c.id]);
    const topicsList = [];
    const seenTopics = new Set();
    availChapters.forEach((ch) => {
      if (!app.setup.chapterIds.has(ch.id)) return;
      app.banks[ch.id].questions.forEach((q) => {
        if (!seenTopics.has(q.topic)) {
          seenTopics.add(q.topic);
          topicsList.push(q.topic);
        }
      });
    });

    const pool = getFilteredPool();
    const anim = animate ? "anim-enter anim-d1" : "";

    document.getElementById("viewStage").innerHTML = `
      <div class="setup-grid ${anim}">
        <div class="setup-stack">
          <div class="surface-card">
            <div class="section-head">
              <h2>${T("setup.mode")}</h2>
              <span>${T("setup.title")}</span>
            </div>
            <div class="mode-grid">
              ${["training", "shuffle", "timed"].map((m) => `
                <button type="button" class="mode-card ${app.setup.mode === m ? "active" : ""}" data-mode="${m}">
                  <strong>${T("setup." + m)}</strong>
                  <span>${T("setup." + m + "Desc")}</span>
                </button>`).join("")}
            </div>
          </div>

          <div class="surface-card">
            <div class="section-head">
              <h2>${T("setup.subject")}</h2>
            </div>
            <div class="chip-row">
              ${(app.manifest.subjects || []).map((s) => {
                const cnt = getSubjectStats(s.id).total;
                return `<button type="button" class="chip ${app.setup.subjectId === s.id ? "active" : ""}" data-subj="${s.id}">
                  <span class="ltr-block">${esc(s.name)}</span> (${cnt})
                </button>`;
              }).join("")}
            </div>
          </div>

          <div class="surface-card">
            <div class="section-head">
              <h2>${T("setup.chapters")}</h2>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-sm" id="chAllBtn">${T("setup.selectAll")}</button>
                <button type="button" class="btn btn-sm" id="chClearBtn">${T("setup.clearAll")}</button>
              </div>
            </div>
            ${availChapters.length === 0 ? `
              <div class="empty-state" style="padding:24px 8px;">
                <p>No JSON bank loaded yet for <b>${esc(subj.name)}</b>. Upload its <code>data/*.json</code> file or pick another subject.</p>
              </div>
            ` : `
              <div class="chapter-list">
                ${availChapters.map((ch) => {
                  const sel = app.setup.chapterIds.has(ch.id);
                  const cnt = app.banks[ch.id].questions.length;
                  return `
                    <label class="check-row ${sel ? "selected" : ""}">
                      <input type="checkbox" data-ch="${ch.id}" ${sel ? "checked" : ""} />
                      <div class="check-meta ltr-block">
                        <strong>${esc(ch.title)}</strong>
                        <small>${esc(ch.subtitle || "")}</small>
                      </div>
                      <span class="pill accent">${cnt} Qs</span>
                    </label>`;
                }).join("")}
              </div>
            `}
          </div>

          ${topicsList.length > 0 ? `
            <div class="surface-card">
              <div class="section-head">
                <h2>${T("setup.sections")}</h2>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-sm" id="tpAllBtn">${T("setup.selectAll")}</button>
                  <button type="button" class="btn btn-sm" id="tpClearBtn">${T("setup.clearAll")}</button>
                </div>
              </div>
              <div class="chip-row">
                ${topicsList.map((tp) => `
                  <button type="button" class="chip ${app.setup.topics.has(tp) ? "active" : ""}" data-topic="${esc(tp)}">
                    <span class="ltr-block">${esc(tp)}</span>
                  </button>`).join("")}
              </div>
            </div>
          ` : ""}

          <div class="surface-card">
            <div class="section-head"><h2>${T("setup.filters")}</h2></div>
            <div class="toggle-list">
              <label class="toggle-item"><span>${T("setup.unsolved")}</span><input type="checkbox" id="fltUnsolved" ${app.setup.unsolvedOnly ? "checked" : ""} /></label>
              <label class="toggle-item"><span>${T("setup.stars")}</span><input type="checkbox" id="fltStars" ${app.setup.starsOnly ? "checked" : ""} /></label>
              <label class="toggle-item"><span>${T("setup.repeats")}</span><input type="checkbox" id="fltRepeats" ${app.setup.repeatsOnly ? "checked" : ""} /></label>
              <label class="toggle-item"><span>${T("setup.negatives")}</span><input type="checkbox" id="fltNeg" ${app.setup.negativesOnly ? "checked" : ""} /></label>
              <label class="toggle-item"><span>${T("setup.spectate")}</span><input type="checkbox" id="fltSpectate" ${app.setup.spectate ? "checked" : ""} /></label>
              <label class="toggle-item"><span>${T("setup.repeatMistakes")}</span><input type="checkbox" id="fltRepMistakes" ${app.setup.repeatMistakes ? "checked" : ""} /></label>
            </div>
            <div class="field-inline" style="margin-top:14px;">
              <div class="field-group">
                <label>${T("setup.viewLabel")}</label>
                <select id="selViewMode">
                  <option value="horizontal" ${app.setup.viewMode === "horizontal" ? "selected" : ""}>${T("setup.horizontal")}</option>
                  <option value="vertical" ${app.setup.viewMode === "vertical" ? "selected" : ""}>${T("setup.vertical")}</option>
                </select>
              </div>
              <div class="field-group">
                <label>${T("setup.limitLabel")}</label>
                <input type="number" id="inpLimit" min="1" max="500" value="${app.setup.limit}" />
              </div>
              ${app.setup.mode === "timed" ? `
                <div class="field-group">
                  <label>${T("setup.timeLabel")}</label>
                  <input type="number" id="inpMinutes" min="1" max="180" value="${app.setup.minutes}" />
                </div>` : ""}
            </div>
          </div>
        </div>

        <aside class="surface-card summary-card">
          <div class="eyebrow">${T("setup.summaryTitle")}</div>
          <div>
            <div class="big-count" id="poolCount">${pool.length}</div>
            <span style="color:var(--text-muted);font-size:0.84rem;">${T("setup.matching")}</span>
          </div>
          <div class="summary-row"><span>${T("setup.subject")}</span><b class="ltr-block">${esc(subj.name)}</b></div>
          <div class="summary-row"><span>${T("setup.mode")}</span><b>${T("setup." + app.setup.mode)}</b></div>
          <div class="summary-row"><span>${T("setup.chapters")}</span><b>${app.setup.chapterIds.size}</b></div>
          <div class="summary-row"><span>${T("setup.viewLabel")}</span><b>${T("setup." + app.setup.viewMode)}</b></div>
          <button type="button" class="btn btn-primary" id="startSessionBtn" ${pool.length === 0 ? "disabled" : ""}>
            ${I.play} ${T("setup.startBtn")}
          </button>
        </aside>
      </div>
    `;

    // Bind setup controls
    document.querySelectorAll("[data-mode]").forEach((b) => {
      b.addEventListener("click", () => { app.setup.mode = b.dataset.mode; renderStudySetup(false); });
    });
    document.querySelectorAll("[data-subj]").forEach((b) => {
      b.addEventListener("click", () => {
        app.setup.subjectId = b.dataset.subj;
        selectAllChaptersForSubject(b.dataset.subj);
        renderStudySetup(false);
      });
    });
    document.querySelectorAll("[data-ch]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const cid = cb.dataset.ch;
        if (cb.checked) app.setup.chapterIds.add(cid);
        else app.setup.chapterIds.delete(cid);
        // Refresh valid topics
        app.setup.topics.clear();
        app.setup.chapterIds.forEach((id) => {
          (app.banks[id]?.questions || []).forEach((q) => app.setup.topics.add(q.topic));
        });
        renderStudySetup(false);
      });
    });
    document.getElementById("chAllBtn")?.addEventListener("click", () => {
      selectAllChaptersForSubject(app.setup.subjectId);
      renderStudySetup(false);
    });
    document.getElementById("chClearBtn")?.addEventListener("click", () => {
      app.setup.chapterIds.clear();
      app.setup.topics.clear();
      renderStudySetup(false);
    });
    document.querySelectorAll("[data-topic]").forEach((b) => {
      b.addEventListener("click", () => {
        const tp = b.dataset.topic;
        if (app.setup.topics.has(tp)) app.setup.topics.delete(tp);
        else app.setup.topics.add(tp);
        renderStudySetup(false);
      });
    });
    document.getElementById("tpAllBtn")?.addEventListener("click", () => {
      topicsList.forEach((tp) => app.setup.topics.add(tp));
      renderStudySetup(false);
    });
    document.getElementById("tpClearBtn")?.addEventListener("click", () => {
      app.setup.topics.clear();
      renderStudySetup(false);
    });

    const syncToggle = (id, key) => {
      document.getElementById(id)?.addEventListener("change", (e) => {
        app.setup[key] = e.target.checked;
        if (key === "repeatMistakes") {
          app.state.prefs.repeatMistakes = e.target.checked;
          window.QBStorage.save(app.state);
        }
        renderStudySetup(false);
      });
    };
    syncToggle("fltUnsolved", "unsolvedOnly");
    syncToggle("fltStars", "starsOnly");
    syncToggle("fltRepeats", "repeatsOnly");
    syncToggle("fltNeg", "negativesOnly");
    syncToggle("fltSpectate", "spectate");
    syncToggle("fltRepMistakes", "repeatMistakes");

    document.getElementById("selViewMode")?.addEventListener("change", (e) => {
      app.setup.viewMode = e.target.value;
      app.state.prefs.viewMode = e.target.value;
      window.QBStorage.save(app.state);
      renderStudySetup(false);
    });
    document.getElementById("inpLimit")?.addEventListener("change", (e) => {
      app.setup.limit = Math.max(1, Math.min(500, parseInt(e.target.value, 10) || 30));
    });
    document.getElementById("inpMinutes")?.addEventListener("change", (e) => {
      app.setup.minutes = Math.max(1, Math.min(180, parseInt(e.target.value, 10) || 20));
    });
    document.getElementById("startSessionBtn")?.addEventListener("click", () => {
      let chosen = getFilteredPool();
      if (app.setup.mode === "shuffle" || app.setup.mode === "timed") {
        chosen = shuffle(chosen);
      }
      chosen = chosen.slice(0, app.setup.limit);
      startSession(chosen, {
        label: subj.name,
        mode: app.setup.mode,
        spectate: app.setup.spectate,
        viewMode: app.setup.viewMode,
        repeatMistakes: app.setup.repeatMistakes,
        timeLimitSec: app.setup.mode === "timed" ? app.setup.minutes * 60 : 0
      });
    });
  }

  /* ---------- Session Engine ---------- */
  function startSession(items, opts) {
    if (!items || !items.length) return;
    stopTimer();
    app.session = {
      label: opts.label || "Practice",
      mode: opts.mode || "training",
      spectate: Boolean(opts.spectate),
      viewMode: opts.viewMode || "horizontal",
      repeatMistakes: Boolean(opts.repeatMistakes),
      timeLimitSec: opts.timeLimitSec || 0,
      elapsedSec: 0,
      items: items.slice(),
      index: 0,
      responses: {}, // qid -> { selected, correct, revealed }
      finished: false
    };
    saveLastSessionSnapshot();
    startTimer();
    navigate("session");
  }

  function resumeLastSession() {
    const snap = app.state.lastSession;
    if (!snap || !snap.itemIds) return;
    const byId = new Map(app.allQuestions.map((q) => [q.id, q]));
    const items = snap.itemIds.map((id) => byId.get(id)).filter(Boolean);
    if (!items.length) return;
    app.session = {
      ...snap,
      items,
      finished: false
    };
    startTimer();
    navigate("session");
  }

  function saveLastSessionSnapshot() {
    if (!app.session || app.session.finished) {
      app.state.lastSession = null;
    } else {
      app.state.lastSession = {
        label: app.session.label,
        mode: app.session.mode,
        spectate: app.session.spectate,
        viewMode: app.session.viewMode,
        repeatMistakes: app.session.repeatMistakes,
        timeLimitSec: app.session.timeLimitSec,
        elapsedSec: app.session.elapsedSec,
        index: app.session.index,
        itemIds: app.session.items.map((q) => q.id),
        responses: app.session.responses
      };
    }
    window.QBStorage.save(app.state);
  }

  function startTimer() {
    stopTimer();
    app.timerId = setInterval(() => {
      if (!app.session || app.session.finished) return stopTimer();
      app.session.elapsedSec++;
      const el = document.getElementById("sessionTimer");
      if (el) {
        if (app.session.timeLimitSec > 0) {
          const left = app.session.timeLimitSec - app.session.elapsedSec;
          el.textContent = `${T("session.left")} ${formatTime(left)}`;
          if (left <= 0) finishSession();
        } else {
          el.textContent = `${T("session.elapsed")} ${formatTime(app.session.elapsedSec)}`;
        }
      }
    }, 1000);
  }

  function recordAnswer(q, selected, isCorrect) {
    app.session.responses[q.id] = { selected, correct: isCorrect, revealed: true };
    if (!app.session.spectate) {
      app.state.answers[q.id] = { selected, correct: isCorrect, ts: Date.now() };
      const today = window.QBStorage.todayStr(0);
      app.state.activity[today] = (app.state.activity[today] || 0) + 1;
      if (isCorrect) {
        if (app.state.mistakes[q.id]) {
          app.state.resolvedMistakes = app.state.resolvedMistakes || {};
          const prevRes = app.state.resolvedMistakes[q.id];
          const prevCount = typeof prevRes === "object" && prevRes ? prevRes.count || 0 : (prevRes || 0);
          app.state.resolvedMistakes[q.id] = {
            count: Math.max(prevCount, app.state.mistakes[q.id]),
            resolvedAt: Date.now()
          };
          delete app.state.mistakes[q.id];
        }
      } else {
        app.state.resolvedMistakes = app.state.resolvedMistakes || {};
        const prevRes = app.state.resolvedMistakes[q.id];
        const prevResCount = typeof prevRes === "object" && prevRes ? prevRes.count || 0 : (prevRes || 0);
        const baseCount = app.state.mistakes[q.id] || prevResCount || 0;
        app.state.mistakes[q.id] = baseCount + 1;
        delete app.state.resolvedMistakes[q.id];
        if (app.session.repeatMistakes && app.session.items[app.session.items.length - 1].id !== q.id) {
          app.session.items.push(q);
          showToast(window.QBI18n.lang === "ar" ? "اتضاف لآخر الجلسة للمراجعة" : "Added to end of session");
        }
      }
      saveLastSessionSnapshot();
      updateBadges();
    }
  }

  function selectOption(q, optIdx) {
    if (!app.session) return;
    if (app.session.mode === "timed") {
      app.session.responses[q.id] = { selected: optIdx, correct: optIdx === q.answer, revealed: false };
      saveLastSessionSnapshot();
      renderSession(false);
      return;
    }
    if (app.session.responses[q.id]?.revealed) return;
    const isCorrect = q.answer >= 0 ? optIdx === q.answer : true;
    recordAnswer(q, optIdx, isCorrect);
    renderSession(false);
  }

  function toggleBookmark(qid) {
    if (app.state.bookmarks[qid]) {
      delete app.state.bookmarks[qid];
      showToast(window.QBI18n.lang === "ar" ? "اتشال من المحفوظات" : "Removed bookmark");
    } else {
      app.state.bookmarks[qid] = true;
      showToast(window.QBI18n.lang === "ar" ? "اتحفظ في المحفوظات" : "Bookmarked");
    }
    window.QBStorage.save(app.state);
    updateBadges();
  }

  function finishSession() {
    stopTimer();
    const s = app.session;
    if (!s) return;
    let correct = 0, wrong = 0;
    const uniqueIds = [...new Set(s.items.map((q) => q.id))];
    uniqueIds.forEach((qid) => {
      const r = s.responses[qid];
      if (!r) return;
      if (s.mode === "timed") {
        const q = s.items.find((x) => x.id === qid);
        const ok = q && q.answer >= 0 ? r.selected === q.answer : true;
        r.correct = ok;
        r.revealed = true;
        if (!s.spectate && q) {
          app.state.answers[qid] = { selected: r.selected, correct: ok, ts: Date.now() };
          const today = window.QBStorage.todayStr(0);
          app.state.activity[today] = (app.state.activity[today] || 0) + 1;
          app.state.resolvedMistakes = app.state.resolvedMistakes || {};
          if (!ok) {
            const prevRes = app.state.resolvedMistakes[qid];
            const prevResCount = typeof prevRes === "object" && prevRes ? prevRes.count || 0 : (prevRes || 0);
            app.state.mistakes[qid] = (app.state.mistakes[qid] || prevResCount || 0) + 1;
            delete app.state.resolvedMistakes[qid];
          } else if (app.state.mistakes[qid]) {
            const prevRes = app.state.resolvedMistakes[qid];
            const prevCount = typeof prevRes === "object" && prevRes ? prevRes.count || 0 : (prevRes || 0);
            app.state.resolvedMistakes[qid] = {
              count: Math.max(prevCount, app.state.mistakes[qid]),
              resolvedAt: Date.now()
            };
            delete app.state.mistakes[qid];
          }
        }
      }
      if (r.correct) correct++;
      else wrong++;
    });

    const total = correct + wrong;
    const acc = total ? Math.round((correct / total) * 100) : 0;
    if (!s.spectate && total > 0) {
      app.state.sessions.unshift({
        date: new Date().toISOString(),
        label: s.label,
        mode: s.mode,
        correct,
        wrong,
        accuracy: acc,
        elapsedSec: s.elapsedSec
      });
      app.state.sessions = app.state.sessions.slice(0, 30);
      if ((s.elapsedSec || 0) >= 10) {
        const quizSubjId = (s.items && s.items[0] && s.items[0].subjectId) || app.setup.subjectId || "pathology";
        logStudyTime(quizSubjId, s.elapsedSec, "quiz", s.label || "", true);
      }
    }
    s.finished = true;
    s.summary = { correct, wrong, acc };
    app.state.lastSession = null;
    window.QBStorage.save(app.state);
    updateBadges();
    renderSession(true);
  }

  function renderQuestionCard(q, idx, total) {
    const s = app.session;
    const resp = s.responses[q.id];
    const showAns = s.spectate || (resp && resp.revealed);
    const isBookmarked = Boolean(app.state.bookmarks[q.id]);

    const optionsHtml = q.options.map((text, oi) => {
      const key = q.optionKeys[oi] || String.fromCharCode(65 + oi);
      let cls = "";
      if (showAns) {
        if (q.answer === oi) cls = "correct";
        else if (resp && resp.selected === oi && q.answer !== oi) cls = "wrong";
      } else if (resp && resp.selected === oi) {
        cls = "selected";
      }
      return `
        <button type="button" class="opt-btn ${cls}" data-qid="${esc(q.id)}" data-oi="${oi}" ${showAns && q.type !== "matching" ? "disabled" : ""}>
          <span class="opt-key">${esc(key)}</span>
          <span class="ltr-block">${esc(text)}</span>
        </button>`;
    }).join("");

    const matchingControls = (q.type === "matching" || q.answer === -1) && !showAns ? `
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-soft btn-sm" data-reveal="${esc(q.id)}">${I.eye} ${T("session.reveal")}</button>
      </div>` : "";

    const selfGradeControls = (q.type === "matching" || q.answer === -1) && resp && resp.revealed && resp.selected === -1 ? `
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-soft btn-sm" data-selfgrade="${esc(q.id)}" data-ok="1">${I.check} ${T("session.markRight")}</button>
        <button type="button" class="btn btn-danger btn-sm" data-selfgrade="${esc(q.id)}" data-ok="0">${T("session.markWrong")}</button>
      </div>` : "";

    const explainBlock = showAns ? `
      <div class="q-explain ltr-block">
        <strong>Answer: ${esc(q.answerKey || (q.answer >= 0 ? q.optionKeys[q.answer] : "Self-Grade"))}</strong>
        ${q.explanation ? `<div style="margin-top:4px;color:var(--text-secondary);">${esc(q.explanation)}</div>` : ""}
      </div>` : "";

    return `
      <article class="q-card ${s.viewMode === "horizontal" ? "q-slide-in" : ""}">
        <div class="q-head">
          <div class="q-badges">
            <span class="pill accent">${idx + 1} / ${total}</span>
            <span class="pill ltr-block">${esc(q.chapterTitle)}</span>
            <span class="pill ltr-block">${esc(q.topic)}</span>
            ${q.star ? `<span class="pill warn">★ Past Exam${q.examTag && q.examTag !== "Past Exam" ? ` · ${esc(q.examTag)}` : ""}</span>` : ""}
            ${q.sourceTag ? `<span class="pill">${esc(q.sourceTag)}</span>` : ""}
            ${q.repeats > 1 ? `<span class="pill warn">×${q.repeats}</span>` : ""}
          </div>
          <button type="button" class="icon-btn" data-bm="${esc(q.id)}" title="Bookmark (Shift+B)">
            ${isBookmarked ? I.bookmarkFill : I.bookmark}
          </button>
        </div>

        <p class="q-stem ltr-block">${highlightNegatives(q.stem)}</p>

        <div class="options-list">${optionsHtml}</div>
        ${matchingControls}
        ${explainBlock}
        ${selfGradeControls}

        ${s.viewMode === "horizontal" ? `
          <div class="q-footer">
            <button type="button" class="btn btn-sm" id="prevQBtn" ${idx === 0 ? "disabled" : ""}>${I.arrowLeft} ${T("session.prev")}</button>
            <div style="display:flex;gap:8px;">
              ${idx < total - 1
                ? `<button type="button" class="btn btn-primary btn-sm" id="nextQBtn">${T("session.next")} ${I.arrowRight}</button>`
                : `<button type="button" class="btn btn-primary btn-sm" id="finishQBtn">${I.check} ${T("session.submit")}</button>`}
            </div>
          </div>` : ""}
      </article>`;
  }

  function renderSession() {
    const s = app.session;
    if (!s) return navigate("study");

    if (s.finished) {
      const { correct, wrong, acc } = s.summary;
      document.getElementById("viewStage").innerHTML = `
        <section class="surface-card anim-enter anim-d1" style="max-width:680px;margin:0 auto;text-align:center;">
          <span class="eyebrow">${T("session.complete")}</span>
          <h2 class="hero-title">${esc(s.label)}</h2>
          <div class="kpi-strip" style="margin:24px 0;">
            <div class="kpi-card"><span class="kpi-label">${T("session.correct")}</span><span class="kpi-value" style="color:var(--ok);">${correct}</span></div>
            <div class="kpi-card"><span class="kpi-label">${T("session.wrong")}</span><span class="kpi-value" style="color:var(--err);">${wrong}</span></div>
            <div class="kpi-card"><span class="kpi-label">${T("session.accuracy")}</span><span class="kpi-value accent">${acc}%</span></div>
            <div class="kpi-card"><span class="kpi-label">${T("session.elapsed")}</span><span class="kpi-value">${formatTime(s.elapsedSec)}</span></div>
          </div>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            ${wrong > 0 ? `<button type="button" class="btn btn-primary" id="retryWrongBtn">${I.alertCircle} ${T("session.reviewWrong")}</button>` : ""}
            <button type="button" class="btn btn-soft" id="tryAgainBtn">${I.refresh} ${T("session.tryAgain")}</button>
            <button type="button" class="btn" id="backDashBtn">${T("session.backDash")}</button>
          </div>
        </section>`;
      document.getElementById("retryWrongBtn")?.addEventListener("click", () => {
        const missed = s.items.filter((q) => s.responses[q.id] && !s.responses[q.id].correct);
        startSession([...new Map(missed.map((q) => [q.id, q])).values()], { ...s, timeLimitSec: 0, label: s.label + " (Missed)" });
      });
      document.getElementById("tryAgainBtn")?.addEventListener("click", () => startSession(s.items, { ...s }));
      document.getElementById("backDashBtn")?.addEventListener("click", () => navigate("dashboard"));
      return;
    }

    let okCount = 0, errCount = 0;
    Object.values(s.responses).forEach((r) => {
      if (!r.revealed) return;
      if (r.correct) okCount++;
      else errCount++;
    });
    const ansTotal = okCount + errCount;
    const acc = ansTotal ? Math.round((okCount / ansTotal) * 100) : 0;

    const timerLabel = s.timeLimitSec > 0
      ? `${T("session.left")} ${formatTime(s.timeLimitSec - s.elapsedSec)}`
      : `${T("session.elapsed")} ${formatTime(s.elapsedSec)}`;

    const bodyHtml = s.viewMode === "horizontal"
      ? renderQuestionCard(s.items[s.index], s.index, s.items.length)
      : s.items.map((q, idx) => renderQuestionCard(q, idx, s.items.length)).join("");

    const dotsHtml = s.viewMode === "horizontal" && s.items.length <= 120 ? `
      <div class="q-dot-strip">
        ${s.items.map((q, i) => {
          const r = s.responses[q.id];
          const cls = i === s.index ? "current" : r && r.revealed ? (r.correct ? "ok" : "err") : "";
          return `<button type="button" class="q-dot ${cls}" data-jump="${i}">${i + 1}</button>`;
        }).join("")}
      </div>` : "";

    document.getElementById("viewStage").innerHTML = `
      <div class="session-bar">
        <div class="session-stats">
          <button type="button" class="btn btn-sm" id="exitSessionBtn">${I.arrowLeft} ${T("session.back")}</button>
          <span class="ok">${okCount} ${T("session.correct")}</span>
          <span class="err">${errCount} ${T("session.wrong")}</span>
          <span>${acc}% ${T("session.accuracy")}</span>
          <span id="sessionTimer">${timerLabel}</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <button type="button" class="btn btn-sm focus-mode-btn ${isQuizFocusMode ? "is-active" : ""}" id="focusModeBtn" title="Toggle fullscreen focus mode (F)">${isQuizFocusMode ? (app.state.prefs.lang === "ar" ? "خروج من التركيز" : "Exit Focus") : (app.state.prefs.lang === "ar" ? "وضع التركيز" : "Focus Mode")}</button>
          <button type="button" class="btn btn-soft btn-sm" id="finishTopBtn">${I.check} ${T("session.submit")}</button>
        </div>
      </div>
      ${bodyHtml}
      ${dotsHtml}
    `;

    document.getElementById("exitSessionBtn")?.addEventListener("click", () => navigate("study"));
    document.getElementById("focusModeBtn")?.addEventListener("click", () => setQuizFocusMode(!isQuizFocusMode, true));
    document.getElementById("finishTopBtn")?.addEventListener("click", finishSession);
    document.getElementById("finishQBtn")?.addEventListener("click", finishSession);
    document.getElementById("prevQBtn")?.addEventListener("click", () => {
      if (s.index > 0) { s.index--; renderSession(); }
    });
    document.getElementById("nextQBtn")?.addEventListener("click", () => {
      if (s.index < s.items.length - 1) { s.index++; renderSession(); }
    });
    document.querySelectorAll("[data-jump]").forEach((b) => {
      b.addEventListener("click", () => { s.index = Number(b.dataset.jump); renderSession(); });
    });
    document.querySelectorAll("[data-bm]").forEach((b) => {
      b.addEventListener("click", () => { toggleBookmark(b.dataset.bm); renderSession(); });
    });
    document.querySelectorAll(".opt-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const q = s.items.find((x) => x.id === b.dataset.qid);
        if (q) selectOption(q, Number(b.dataset.oi));
      });
    });
    document.querySelectorAll("[data-reveal]").forEach((b) => {
      b.addEventListener("click", () => {
        s.responses[b.dataset.reveal] = { selected: -1, correct: false, revealed: true };
        renderSession();
      });
    });
    document.querySelectorAll("[data-selfgrade]").forEach((b) => {
      b.addEventListener("click", () => {
        const q = s.items.find((x) => x.id === b.dataset.selfgrade);
        if (q) {
          recordAnswer(q, Number(b.dataset.ok), b.dataset.ok === "1");
          renderSession();
        }
      });
    });
  }

  /* ---------- VIEW: Mistakes Lab ---------- */
  function renderMistakes(animate = true) {
    const isAr = window.QBI18n.lang === "ar";
    const byId = new Map(app.allQuestions.map((q) => [q.id, q]));
    app.state.resolvedMistakes = app.state.resolvedMistakes || {};
    if (!app.mistakeTab) app.mistakeTab = "active";
    if (!app.mistakeSubject) app.mistakeSubject = "all";

    const activeItems = Object.keys(app.state.mistakes).map((id) => byId.get(id)).filter(Boolean);
    const resolvedItems = Object.keys(app.state.resolvedMistakes).map((id) => byId.get(id)).filter(Boolean);
    const tabItems = app.mistakeTab === "resolved" ? resolvedItems : activeItems;
    const anim = animate ? "anim-enter anim-d1" : "";

    const subjMap = new Map();
    (app.manifest.subjects || []).forEach((s) => subjMap.set(s.id, s.name));
    const subjCounts = new Map();
    tabItems.forEach((q) => {
      subjCounts.set(q.subjectId, (subjCounts.get(q.subjectId) || 0) + 1);
    });
    if (app.mistakeSubject !== "all" && !subjCounts.has(app.mistakeSubject)) {
      app.mistakeSubject = "all";
    }
    const filtered = app.mistakeSubject === "all"
      ? tabItems
      : tabItems.filter((q) => q.subjectId === app.mistakeSubject);

    const tabLabels = {
      active: isAr ? `أخطاء حالية (${activeItems.length})` : `Active Mistakes (${activeItems.length})`,
      resolved: isAr ? `كنت حاللها غلط وصلحتها (${resolvedItems.length})` : `Fixed History (${resolvedItems.length})`
    };
    const startLabel = app.mistakeSubject === "all"
      ? (isAr ? `ابدأ الكل (${filtered.length})` : `Practice All (${filtered.length})`)
      : (isAr ? `ابدأ ${subjMap.get(app.mistakeSubject) || app.mistakeSubject} (${filtered.length})` : `Practice ${subjMap.get(app.mistakeSubject) || app.mistakeSubject} (${filtered.length})`);

    const subjChips = [
      `<button type="button" class="chip ${app.mistakeSubject === "all" ? "active" : ""}" data-msubj="all">${isAr ? "كل المواد" : "All Subjects"} (${tabItems.length})</button>`,
      ...[...subjCounts.entries()].sort((a, b) => b[1] - a[1]).map(([sid, cnt]) =>
        `<button type="button" class="chip ${app.mistakeSubject === sid ? "active" : ""}" data-msubj="${esc(sid)}"><span class="ltr-block">${esc(subjMap.get(sid) || sid)}</span> (${cnt})</button>`
      )
    ].join("");

    const getMissCount = (qid) => {
      if (app.mistakeTab === "resolved") {
        const rec = app.state.resolvedMistakes[qid];
        return typeof rec === "object" && rec ? rec.count || 1 : (rec || 1);
      }
      return app.state.mistakes[qid] || 1;
    };

    if (!activeItems.length && !resolvedItems.length) {
      document.getElementById("viewStage").innerHTML = `
        <div class="surface-card empty-state ${anim}">
          <h3>${T("mistakes.emptyTitle")}</h3>
          <p>${T("mistakes.emptyDesc")}</p>
        </div>`;
      return;
    }

    document.getElementById("viewStage").innerHTML = `
      <div class="surface-card ${anim}">
        <div class="section-head">
          <h2>${T("nav.mistakes")}</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${filtered.length ? `<button type="button" class="btn btn-primary btn-sm" id="startMistakesBtn">${I.play} ${esc(startLabel)}</button>` : ""}
            ${tabItems.length ? `<button type="button" class="btn btn-danger btn-sm" id="clearMistakesBtn">${app.mistakeTab === "resolved" ? (isAr ? "مسح السجل" : "Clear History") : T("mistakes.clear")}</button>` : ""}
          </div>
        </div>
        <div class="chip-row" style="margin-bottom:10px;">
          <button type="button" class="chip ${app.mistakeTab === "active" ? "active" : ""}" data-mtab="active">${tabLabels.active}</button>
          <button type="button" class="chip ${app.mistakeTab === "resolved" ? "active" : ""}" data-mtab="resolved">${tabLabels.resolved}</button>
        </div>
        ${tabItems.length ? `
          <div class="chip-row" style="margin-bottom:14px;">${subjChips}</div>
        ` : ""}
        ${filtered.length ? filtered.slice(0, 80).map((q) => `
          <div class="perf-row">
            <div class="perf-top ltr-block">
              <span>${esc(q.stem.slice(0, 120))}${q.stem.length > 120 ? "..." : ""}</span>
              <span style="display:flex;gap:6px;flex-shrink:0;">
                <span class="pill ${app.mistakeTab === "resolved" ? "ok" : "err"}">${app.mistakeTab === "resolved" ? (isAr ? "اتصلح ✓" : "Fixed ✓") : `×${getMissCount(q.id)}`}</span>
                ${app.mistakeTab === "resolved" ? `<span class="pill">×${getMissCount(q.id)}</span>` : ""}
              </span>
            </div>
            <div class="perf-sub ltr-block"><span>${esc(subjMap.get(q.subjectId) || q.subjectId)} · ${esc(q.chapterTitle)} · ${esc(q.topic)}</span></div>
          </div>`).join("") : `
          <div class="empty-state" style="padding:24px 12px;">
            <p>${app.mistakeTab === "resolved" ? (isAr ? "لسه مفيش أسئلة غلط اتحلت صح لحد دلوقتي." : "No fixed mistakes saved yet.") : (isAr ? "مفيش أخطاء حالية في الاختيار ده 🎉" : "No active mistakes in this filter 🎉")}</p>
          </div>`}
      </div>`;

    document.querySelectorAll("[data-mtab]").forEach((b) => {
      b.addEventListener("click", () => {
        app.mistakeTab = b.dataset.mtab;
        app.mistakeSubject = "all";
        renderMistakes(false);
      });
    });
    document.querySelectorAll("[data-msubj]").forEach((b) => {
      b.addEventListener("click", () => {
        app.mistakeSubject = b.dataset.msubj;
        renderMistakes(false);
      });
    });
    document.getElementById("startMistakesBtn")?.addEventListener("click", () => {
      const label = app.mistakeSubject === "all"
        ? (app.mistakeTab === "resolved" ? (isAr ? "سجل الأخطاء المتصلحة" : "Fixed Mistakes History") : T("nav.mistakes"))
        : `${subjMap.get(app.mistakeSubject) || app.mistakeSubject} · ${app.mistakeTab === "resolved" ? (isAr ? "اتصلحت" : "Fixed") : T("nav.mistakes")}`;
      startSession(shuffle(filtered), { label, mode: "training", viewMode: app.setup.viewMode });
    });
    document.getElementById("clearMistakesBtn")?.addEventListener("click", () => {
      if (app.mistakeTab === "resolved") {
        if (confirm(isAr ? "تمسح سجل الأسئلة اللي كنت حاللها غلط وصلحتها؟" : "Clear saved fixed-mistakes history?")) {
          app.state.resolvedMistakes = {};
          window.QBStorage.save(app.state);
          renderMistakes(false);
        }
      } else if (confirm(isAr ? "تمسح كل الأخطاء الحالية؟" : "Clear all active mistakes?")) {
        app.state.mistakes = {};
        window.QBStorage.save(app.state);
        updateBadges();
        renderMistakes(false);
      }
    });
  }

  /* ---------- VIEW: Bookmarks ---------- */
  function renderBookmarks(animate = true) {
    const isAr = window.QBI18n.lang === "ar";
    const byId = new Map(app.allQuestions.map((q) => [q.id, q]));
    if (!app.bookmarkSubject) app.bookmarkSubject = "all";

    const items = Object.keys(app.state.bookmarks).filter((id) => app.state.bookmarks[id]).map((id) => byId.get(id)).filter(Boolean);
    const anim = animate ? "anim-enter anim-d1" : "";

    const subjMap = new Map();
    (app.manifest.subjects || []).forEach((s) => subjMap.set(s.id, s.name));
    const subjCounts = new Map();
    items.forEach((q) => {
      subjCounts.set(q.subjectId, (subjCounts.get(q.subjectId) || 0) + 1);
    });
    if (app.bookmarkSubject !== "all" && !subjCounts.has(app.bookmarkSubject)) {
      app.bookmarkSubject = "all";
    }
    const filtered = app.bookmarkSubject === "all"
      ? items
      : items.filter((q) => q.subjectId === app.bookmarkSubject);

    const startLabel = app.bookmarkSubject === "all"
      ? (isAr ? `ابدأ الكل (${filtered.length})` : `Practice All (${filtered.length})`)
      : (isAr ? `ابدأ ${subjMap.get(app.bookmarkSubject) || app.bookmarkSubject} (${filtered.length})` : `Practice ${subjMap.get(app.bookmarkSubject) || app.bookmarkSubject} (${filtered.length})`);

    const subjChips = [
      `<button type="button" class="chip ${app.bookmarkSubject === "all" ? "active" : ""}" data-bsubj="all">${isAr ? "كل المواد" : "All Subjects"} (${items.length})</button>`,
      ...[...subjCounts.entries()].sort((a, b) => b[1] - a[1]).map(([sid, cnt]) =>
        `<button type="button" class="chip ${app.bookmarkSubject === sid ? "active" : ""}" data-bsubj="${esc(sid)}"><span class="ltr-block">${esc(subjMap.get(sid) || sid)}</span> (${cnt})</button>`
      )
    ].join("");

    if (!items.length) {
      document.getElementById("viewStage").innerHTML = `
        <div class="surface-card empty-state ${anim}">
          <h3>${T("bookmarks.emptyTitle")}</h3>
          <p>${T("bookmarks.emptyDesc")}</p>
        </div>`;
      return;
    }

    document.getElementById("viewStage").innerHTML = `
      <div class="surface-card ${anim}">
        <div class="section-head">
          <h2>${T("nav.bookmarks")} (${items.length})</h2>
          ${filtered.length ? `<button type="button" class="btn btn-primary btn-sm" id="startBmBtn">${I.play} ${esc(startLabel)}</button>` : ""}
        </div>
        <div class="chip-row" style="margin-bottom:14px;">${subjChips}</div>
        ${filtered.length ? filtered.slice(0, 80).map((q) => `
          <div class="perf-row">
            <div class="perf-top ltr-block">
              <span>${esc(q.stem.slice(0, 130))}${q.stem.length > 130 ? "..." : ""}</span>
              <button type="button" class="btn btn-sm" data-unbm="${esc(q.id)}">${isAr ? "إزالة" : "Remove"}</button>
            </div>
            <div class="perf-sub ltr-block"><span>${esc(subjMap.get(q.subjectId) || q.subjectId)} · ${esc(q.chapterTitle)} · ${esc(q.topic)}</span></div>
          </div>`).join("") : `
          <div class="empty-state" style="padding:24px 12px;">
            <p>${isAr ? "مفيش أسئلة محفوظة في الاختيار ده" : "No bookmarked questions in this filter"}</p>
          </div>`}
      </div>`;

    document.querySelectorAll("[data-bsubj]").forEach((b) => {
      b.addEventListener("click", () => {
        app.bookmarkSubject = b.dataset.bsubj;
        renderBookmarks(false);
      });
    });
    document.getElementById("startBmBtn")?.addEventListener("click", () => {
      const label = app.bookmarkSubject === "all"
        ? T("nav.bookmarks")
        : `${subjMap.get(app.bookmarkSubject) || app.bookmarkSubject} · ${T("nav.bookmarks")}`;
      startSession(filtered, { label, mode: "training", viewMode: app.setup.viewMode });
    });
    document.querySelectorAll("[data-unbm]").forEach((b) => {
      b.addEventListener("click", () => { toggleBookmark(b.dataset.unbm); renderBookmarks(false); });
    });
  }

  /* ---------- VIEW: Performance ---------- */
  function renderPerformance(animate = true) {
    const anim = animate ? "anim-enter anim-d1" : "";
    const subjectRows = (app.manifest.subjects || []).filter((s) => getSubjectStats(s.id).total > 0).map((s) => {
      const ss = getSubjectStats(s.id);
      return `
        <div class="perf-row">
          <div class="perf-top ltr-block">
            <strong>${esc(s.name)}</strong>
            <span>${ss.acc}% accuracy · ${ss.answered}/${ss.total}</span>
          </div>
          <div class="progress-bar"><span style="width:${ss.pct}%"></span></div>
        </div>`;
    }).join("");

    const historyRows = app.state.sessions.length
      ? app.state.sessions.map((h) => `
          <div class="perf-row">
            <div class="perf-top">
              <strong class="ltr-block">${esc(h.label)}</strong>
              <span class="pill accent">${h.accuracy}%</span>
            </div>
            <div class="perf-sub">
              <span>${h.correct} right · ${h.wrong} wrong · ${formatTime(h.elapsedSec)}</span>
              <span>${new Date(h.date).toLocaleDateString()}</span>
            </div>
          </div>`).join("")
      : `<p style="color:var(--text-muted);font-size:0.86rem;">${T("perf.noHistory")}</p>`;

    document.getElementById("viewStage").innerHTML = `
      <div class="setup-stack ${anim}">
        <section class="surface-card">
          <div class="section-head"><h2>${T("heatmap.title")}</h2><span>${T("heatmap.sub")}</span></div>
          ${renderHeatmapHTML()}
        </section>
        <section class="surface-card">
          <div class="section-head"><h2>${T("perf.title")}</h2></div>
          ${subjectRows || `<p style="color:var(--text-muted);">${T("perf.noHistory")}</p>`}
        </section>
        <section class="surface-card">
          <div class="section-head"><h2>${T("perf.history")}</h2></div>
          ${historyRows}
        </section>
      </div>`;
  }

  /* ---------- VIEW: Settings ---------- */
  function renderSettings(animate = true) {
    const p = app.state.prefs;
    const anim = animate ? "anim-enter anim-d1" : "";
    document.getElementById("viewStage").innerHTML = `
      <div class="surface-card ${anim}" style="max-width:680px;">
        <div class="section-head"><h2>${T("settings.title")}</h2></div>
        <div class="perf-row">
          <div class="perf-top">
            <strong>${T("settings.theme")}</strong>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-sm ${p.theme === "dark" ? "btn-soft" : ""}" id="setDarkBtn">${T("settings.dark")}</button>
              <button type="button" class="btn btn-sm ${p.theme === "light" ? "btn-soft" : ""}" id="setLightBtn">${T("settings.light")}</button>
            </div>
          </div>
        </div>
        <div class="perf-row">
          <div class="perf-top">
            <strong>${T("settings.fontSize")}</strong>
            <span class="font-scale-pill" id="fontScaleValue">${Math.round((p.fontScale || 1) * 100)}%</span>
          </div>
          <div class="font-slider-row">
            <span style="font-size:0.78rem;color:var(--text-muted);font-weight:600;">A</span>
            <input type="range" id="fontScaleRange" min="0.84" max="1.32" step="0.02" value="${p.fontScale || 1}" aria-label="Font size slider" />
            <span style="font-size:1.22rem;color:var(--text-primary);font-weight:700;">A</span>
            <button type="button" class="btn btn-sm" id="fontScaleResetBtn" title="Reset font size">100%</button>
          </div>
          <div class="font-preview-box">
            <p class="font-preview-stem">Q: Which beta-lactam antibiotic is active against Pseudomonas aeruginosa?</p>
            <p class="font-preview-opt">A) Amoxicillin &nbsp;·&nbsp; B) Piperacillin (Correct) &nbsp;·&nbsp; C) Penicillin G</p>
          </div>
        </div>
        <div class="perf-row">
          <label class="perf-top" style="cursor:pointer;">
            <span><strong>${T("settings.lowMotion")}</strong><br/><small style="color:var(--text-muted);">${T("settings.lowMotionDesc")}</small></span>
            <input type="checkbox" id="lowMotionToggle" ${p.lowMotion ? "checked" : ""} style="accent-color:var(--accent);width:18px;height:18px;" />
          </label>
        </div>
        <div class="perf-row">
          <div class="perf-top">
            <span><strong>${T("settings.reset")}</strong><br/><small style="color:var(--text-muted);">${T("settings.resetDesc")}</small></span>
            <button type="button" class="btn btn-danger btn-sm" id="resetAllBtn">${T("settings.reset")}</button>
          </div>
        </div>
      </div>`;

    document.getElementById("setDarkBtn")?.addEventListener("click", (e) => {
      toggleThemeAnimated("dark", e);
      document.getElementById("setDarkBtn")?.classList.add("btn-soft");
      document.getElementById("setLightBtn")?.classList.remove("btn-soft");
    });
    document.getElementById("setLightBtn")?.addEventListener("click", (e) => {
      toggleThemeAnimated("light", e);
      document.getElementById("setLightBtn")?.classList.add("btn-soft");
      document.getElementById("setDarkBtn")?.classList.remove("btn-soft");
    });
    document.getElementById("fontScaleRange")?.addEventListener("input", (e) => {
      const val = Number(e.target.value);
      app.state.prefs.fontScale = val;
      document.documentElement.style.setProperty("--ui-font-scale", String(val));
      const badge = document.getElementById("fontScaleValue");
      if (badge) badge.textContent = `${Math.round(val * 100)}%`;
      window.QBStorage.save(app.state);
    });
    document.getElementById("fontScaleResetBtn")?.addEventListener("click", () => {
      app.state.prefs.fontScale = 1;
      document.documentElement.style.setProperty("--ui-font-scale", "1");
      const range = document.getElementById("fontScaleRange");
      if (range) range.value = "1";
      const badge = document.getElementById("fontScaleValue");
      if (badge) badge.textContent = "100%";
      window.QBStorage.save(app.state);
    });
    document.getElementById("lowMotionToggle")?.addEventListener("change", (e) => {
      app.state.prefs.lowMotion = e.target.checked;
      window.QBStorage.save(app.state);
      applyPreferences();
    });
    document.getElementById("resetAllBtn")?.addEventListener("click", () => {
      if (confirm("Reset all saved progress, mistakes, streaks, and bookmarks?")) {
        app.state = window.QBStorage.reset();
        window.QBStorage.save(app.state);
        updateBadges();
        applyPreferences();
        showToast("Progress reset");
        renderSettings(false);
      }
    });
  }

  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement && isQuizFocusMode) {
      setQuizFocusMode(false, false);
    }
  });
  document.addEventListener("DOMContentLoaded", init);

  /* ---------- Desktop Sidebar Collapse (Focus Mode) ---------- */
  (function initDesktopSidebarToggle() {
    const KEY = "andro_qbank_hub_sidebar_collapsed";
    const shell = document.getElementById("appShell");
    const btn = document.getElementById("toggleSidebarDesktopBtn");
    if (!shell || !btn) return;
    const applyState = (collapsed) => {
      shell.classList.toggle("sidebar-collapsed", Boolean(collapsed));
      btn.setAttribute("aria-pressed", collapsed ? "true" : "false");
      btn.title = collapsed ? "Show sidebar (Shift+S)" : "Hide sidebar (Shift+S)";
    };
    try {
      if (localStorage.getItem(KEY) === "1") applyState(true);
    } catch (_) {}
    btn.addEventListener("click", () => {
      const next = !shell.classList.contains("sidebar-collapsed");
      applyState(next);
      try { localStorage.setItem(KEY, next ? "1" : "0"); } catch (_) {}
    });
    document.addEventListener("keydown", (e) => {
      if (e.shiftKey && e.key.toLowerCase() === "s" && !/input|textarea|select/i.test((e.target && e.target.tagName) || "")) {
        e.preventDefault();
        btn.click();
      }
    });
  })();

  /* =====================================================================
     v10: Subject-Colored Study Timer, Auto-Save & Dashboard Donut Ring
     ===================================================================== */
  const SUBJECT_COLORS = {
    pharmacology: "#2dd4bf",
    pathology: "#f43f5e",
    medicine: "#3b82f6",
    dental_materials: "#f59e0b",
    microbiology: "#10b981",
    oral_histology: "#a855f7"
  };

  let donutScope = "all"; // "today" | "all"
  let studyTickId = null;

  function getSubjectColor(subjectId) {
    return SUBJECT_COLORS[subjectId] || "#2dd4bf";
  }

  function getSubjectName(subjectId) {
    const s = (app.manifest?.subjects || []).find((x) => x.id === subjectId);
    return s ? s.name : subjectId;
  }

  function formatStudyDuration(totalSec) {
    const sec = Math.max(0, Math.round(totalSec || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    if (m > 0) return `${m}m`;
    return `${sec}s`;
  }

  function formatClock(totalSec) {
    const s = Math.max(0, Math.floor(totalSec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const p = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${p(h)}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
  }

  function getTimerState() {
    if (!app.state.timerState || typeof app.state.timerState !== "object") {
      app.state.timerState = {
        subjectId: "pathology",
        mode: "stopwatch", // "stopwatch" | "countdown"
        targetMin: 45,
        running: false,
        startedAt: null,
        elapsedSec: 0
      };
    }
    return app.state.timerState;
  }

  function getLiveTimerElapsedSec() {
    const ts = getTimerState();
    let total = ts.elapsedSec || 0;
    if (ts.running && ts.startedAt) {
      total += Math.max(0, Math.floor((Date.now() - ts.startedAt) / 1000));
    }
    return total;
  }

  function syncTimerLiveBadge() {
    const badge = document.getElementById("timerLiveBadge");
    if (!badge) return;
    badge.hidden = !getTimerState().running;
  }

  function logStudyTime(subjectId, seconds, source = "manual", note = "", silent = false) {
    const cleanSec = Math.max(0, Math.round(seconds || 0));
    if (cleanSec < 5) return false;
    app.state.studyLog = Array.isArray(app.state.studyLog) ? app.state.studyLog : [];
    app.state.studyLog.unshift({
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      subjectId: subjectId || "pathology",
      seconds: cleanSec,
      source,
      note: String(note || "").trim().slice(0, 80),
      date: window.QBStorage.todayStr(0),
      ts: Date.now()
    });
    if (app.state.studyLog.length > 300) app.state.studyLog = app.state.studyLog.slice(0, 300);
    window.QBStorage.save(app.state);
    if (!silent) showToast(`${T("timer.savedToast")}: ${formatStudyDuration(cleanSec)} (${getSubjectName(subjectId)})`);
    return true;
  }

  function deleteStudyLogEntry(id) {
    app.state.studyLog = (app.state.studyLog || []).filter((e) => e.id !== id);
    window.QBStorage.save(app.state);
    if (app.route === "timer") renderTimerView(false);
    if (app.route === "dashboard") {
      const card = document.getElementById("dashboardDonutCard");
      if (card) {
        card.innerHTML = renderStudyDonutInnerHTML();
        bindStudyDonutEvents();
      }
    }
  }

  function getStudyTotalsBySubject(scope = "all") {
    const today = window.QBStorage.todayStr(0);
    const totals = {};
    let grand = 0;
    for (const e of app.state.studyLog || []) {
      if (scope === "today" && e.date !== today) continue;
      const sec = Math.max(0, Number(e.seconds) || 0);
      if (!sec) continue;
      totals[e.subjectId] = (totals[e.subjectId] || 0) + sec;
      grand += sec;
    }
    return { totals, grand };
  }

  function renderStudyDonutInnerHTML() {
    const { totals, grand } = getStudyTotalsBySubject(donutScope);
    const subjects = app.manifest?.subjects || [];
    const r = 74;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    const segs = [];

    if (grand > 0) {
      for (const s of subjects) {
        const val = totals[s.id] || 0;
        if (val <= 0) continue;
        const frac = val / grand;
        const len = frac * circ;
        segs.push(`<circle class="donut-seg" cx="100" cy="100" r="${r}" stroke="${getSubjectColor(s.id)}" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" />`);
        offset += len;
      }
    }

    const legendHTML = subjects.map((s) => {
      const val = totals[s.id] || 0;
      const pct = grand > 0 ? Math.round((val / grand) * 100) : 0;
      return `
        <div class="donut-legend-item">
          <div class="donut-legend-left">
            <span class="subj-dot" style="background:${getSubjectColor(s.id)}"></span>
            <span class="donut-legend-name ltr-block">${esc(s.short || s.name)}</span>
          </div>
          <span class="donut-legend-val">${val > 0 ? `${formatStudyDuration(val)} · ${pct}%` : "0m"}</span>
        </div>`;
    }).join("");

    return `
      <div class="donut-wrap">
        <svg viewBox="0 0 200 200">
          <circle class="donut-track" cx="100" cy="100" r="${r}" />
          ${segs.join("")}
        </svg>
        <div class="donut-center">
          <strong>${grand > 0 ? formatStudyDuration(grand) : "0m"}</strong>
          <span>${donutScope === "today" ? T("donut.today") : T("donut.total")}</span>
        </div>
      </div>
      <div class="donut-side">
        <div class="donut-head">
          <h3>${T("donut.title")}</h3>
          <div class="donut-scope-tabs">
            <button type="button" class="donut-scope-btn ${donutScope === "today" ? "active" : ""}" data-donut-scope="today">${T("donut.today")}</button>
            <button type="button" class="donut-scope-btn ${donutScope === "all" ? "active" : ""}" data-donut-scope="all">${T("donut.all")}</button>
          </div>
        </div>
        ${grand === 0 ? `<p class="donut-empty-msg">${T("donut.empty")}</p>` : ""}
        <div class="donut-legend">${legendHTML}</div>
        <div class="donut-actions">
          <button type="button" class="btn btn-primary" id="donutOpenTimerBtn">${I.clock || ""} ${T("donut.openTimer")}</button>
          <button type="button" class="btn btn-soft" id="donutQuickAddBtn">${I.plus || ""} ${T("donut.addTime")}</button>
        </div>
      </div>`;
  }

  function bindStudyDonutEvents() {
    document.querySelectorAll("[data-donut-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        donutScope = btn.dataset.donutScope;
        const card = document.getElementById("dashboardDonutCard");
        if (card) {
          card.innerHTML = renderStudyDonutInnerHTML();
          bindStudyDonutEvents();
        }
      });
    });
    document.getElementById("donutOpenTimerBtn")?.addEventListener("click", () => navigate("timer"));
    document.getElementById("donutQuickAddBtn")?.addEventListener("click", () => openQuickTimeModal(getTimerState().subjectId));
  }

  function openQuickTimeModal(defaultSubjectId = "pathology") {
    const modal = document.getElementById("quickTimeModal");
    const body = document.getElementById("quickTimeBody");
    const closeBtn = document.getElementById("closeQuickTimeBtn");
    if (!modal || !body) return;
    if (closeBtn) closeBtn.innerHTML = I.x;

    let pickedSubj = defaultSubjectId || "pathology";
    const subjects = app.manifest?.subjects || [];

    const renderBody = () => {
      body.innerHTML = `
        <div class="manual-form">
          <div class="subject-color-pills" style="justify-content:flex-start;">
            ${subjects.map((s) => `
              <button type="button" class="subj-chip ${s.id === pickedSubj ? "active" : ""}" style="--chip-color:${getSubjectColor(s.id)}" data-qm-subj="${s.id}">
                <span class="subj-dot" style="background:${getSubjectColor(s.id)}"></span>
                <span>${esc(s.short || s.name)}</span>
              </button>`).join("")}
          </div>
          <div class="timer-presets" style="justify-content:flex-start;">
            ${[15, 30, 60, 120].map((m) => `<button type="button" class="preset-pill" data-qm-preset="${m}">+${m >= 60 ? `${m / 60}h` : `${m}m`}</button>`).join("")}
          </div>
          <div class="manual-row">
            <label class="field-label">${T("timer.hours")}
              <input type="number" id="qmHours" class="text-input" min="0" max="24" value="0" />
            </label>
            <label class="field-label">${T("timer.minutes")}
              <input type="number" id="qmMins" class="text-input" min="0" max="59" value="30" />
            </label>
          </div>
          <label class="field-label">${T("timer.note")}
            <input type="text" id="qmNote" class="text-input" placeholder="${T("timer.notePh")}" />
          </label>
          <button type="button" class="btn btn-primary" id="qmSubmitBtn">${I.plus || ""} ${T("timer.addBtn")}</button>
        </div>`;

      body.querySelectorAll("[data-qm-subj]").forEach((b) => {
        b.addEventListener("click", () => { pickedSubj = b.dataset.qmSubj; renderBody(); });
      });
      body.querySelectorAll("[data-qm-preset]").forEach((b) => {
        b.addEventListener("click", () => {
          const mins = Number(b.dataset.qmPreset);
          document.getElementById("qmHours").value = Math.floor(mins / 60);
          document.getElementById("qmMins").value = mins % 60;
        });
      });
      document.getElementById("qmSubmitBtn")?.addEventListener("click", () => {
        const h = Math.max(0, Number(document.getElementById("qmHours").value) || 0);
        const m = Math.max(0, Number(document.getElementById("qmMins").value) || 0);
        const note = document.getElementById("qmNote").value || "";
        const totalSec = (h * 3600) + (m * 60);
        if (totalSec <= 0) return;
        logStudyTime(pickedSubj, totalSec, "manual", note);
        modal.hidden = true;
        if (app.route === "dashboard") {
          const card = document.getElementById("dashboardDonutCard");
          if (card) { card.innerHTML = renderStudyDonutInnerHTML(); bindStudyDonutEvents(); }
        } else if (app.route === "timer") {
          renderTimerView(false);
        }
      });
    };

    renderBody();
    modal.hidden = false;
    closeBtn?.addEventListener("click", () => { modal.hidden = true; }, { once: true });
    modal.addEventListener("click", (ev) => { if (ev.target === modal) modal.hidden = true; }, { once: true });
  }

  function ensureStudyTickLoop() {
    if (studyTickId) clearInterval(studyTickId);
    const ts = getTimerState();
    syncTimerLiveBadge();
    if (!ts.running) { studyTickId = null; return; }
    studyTickId = setInterval(() => {
      const cur = getTimerState();
      if (!cur.running) {
        clearInterval(studyTickId);
        studyTickId = null;
        syncTimerLiveBadge();
        return;
      }
      const elapsed = getLiveTimerElapsedSec();
      if (cur.mode === "countdown") {
        const targetSec = (cur.targetMin || 45) * 60;
        if (elapsed >= targetSec) {
          cur.running = false;
          cur.startedAt = null;
          cur.elapsedSec = 0;
          window.QBStorage.save(app.state);
          logStudyTime(cur.subjectId, targetSec, "timer", `${cur.targetMin}m focus`);
          clearInterval(studyTickId);
          studyTickId = null;
          syncTimerLiveBadge();
          if (app.route === "timer") renderTimerView(false);
          return;
        }
      }
      if (app.route === "timer") updateTimerRingLive();
    }, 1000);
  }

  function updateTimerRingLive() {
    const ts = getTimerState();
    const digits = document.getElementById("timerDigits");
    const prog = document.getElementById("timerRingProg");
    if (!digits || !prog) return;
    const elapsed = getLiveTimerElapsedSec();
    const r = 104;
    const circ = 2 * Math.PI * r;
    if (ts.mode === "countdown") {
      const targetSec = (ts.targetMin || 45) * 60;
      const left = Math.max(0, targetSec - elapsed);
      digits.textContent = formatClock(left);
      const ratio = targetSec > 0 ? Math.min(1, elapsed / targetSec) : 0;
      prog.setAttribute("stroke-dashoffset", (circ * (1 - ratio)).toFixed(2));
    } else {
      digits.textContent = formatClock(elapsed);
      const ratio = (elapsed % 3600) / 3600;
      prog.setAttribute("stroke-dashoffset", (circ * (1 - ratio)).toFixed(2));
    }
    const fDigits = document.getElementById("focusTimerDigits");
    const fProg = document.getElementById("focusTimerProg");
    if (fDigits) fDigits.textContent = digits.textContent;
    if (fProg) fProg.setAttribute("stroke-dashoffset", prog.getAttribute("stroke-dashoffset"));
  }

  function renderTimerView(animate = true) {
    const ts = getTimerState();
    const subjects = app.manifest?.subjects || [];
    const activeColor = getSubjectColor(ts.subjectId);
    const anim = (d) => (animate ? `anim-enter anim-d${d}` : "");
    const r = 104;
    const circ = 2 * Math.PI * r;
    const elapsed = getLiveTimerElapsedSec();
    const displayClock = ts.mode === "countdown"
      ? formatClock(Math.max(0, (ts.targetMin || 45) * 60 - elapsed))
      : formatClock(elapsed);
    const initOffset = ts.mode === "countdown"
      ? circ * (1 - Math.min(1, elapsed / Math.max(1, (ts.targetMin || 45) * 60)))
      : circ * (1 - ((elapsed % 3600) / 3600));

    const statusText = ts.running
      ? T("timer.running")
      : (elapsed > 0 ? T("timer.paused") : T("timer.ready"));

    const logs = (app.state.studyLog || []).slice(0, 40);
    const logsHTML = logs.length
      ? logs.map((e) => {
          const srcLabel = e.source === "timer" ? T("timer.srcTimer") : (e.source === "quiz" ? T("timer.srcQuiz") : T("timer.srcManual"));
          return `
            <div class="study-log-row">
              <div class="study-log-left">
                <span class="subj-dot" style="background:${getSubjectColor(e.subjectId)}"></span>
                <div class="study-log-meta">
                  <strong class="ltr-block">${esc(getSubjectName(e.subjectId))}${e.note ? ` · ${esc(e.note)}` : ""}</strong>
                  <small>${srcLabel} · ${esc(e.date)}</small>
                </div>
              </div>
              <div class="study-log-right">
                <span class="study-log-dur">${formatStudyDuration(e.seconds)}</span>
                <button type="button" class="log-del-btn" data-del-log="${esc(e.id)}" aria-label="Delete">${I.trash || "×"}</button>
              </div>
            </div>`;
        }).join("")
      : `<p class="donut-empty-msg">${T("timer.logEmpty")}</p>`;

    document.getElementById("viewStage").innerHTML = `
      <div class="timer-layout">
        <section class="surface-card timer-hero-card ${anim(1)}">
          <div class="timer-mode-switch">
            <button type="button" class="timer-mode-btn ${ts.mode === "stopwatch" ? "active" : ""}" data-tmode="stopwatch">${T("timer.stopwatch")}</button>
            <button type="button" class="timer-mode-btn ${ts.mode === "countdown" ? "active" : ""}" data-tmode="countdown">${T("timer.countdown")}</button>
          </div>

          <div class="subject-color-pills">
            ${subjects.map((s) => `
              <button type="button" class="subj-chip ${s.id === ts.subjectId ? "active" : ""}" style="--chip-color:${getSubjectColor(s.id)}" data-tsubj="${s.id}">
                <span class="subj-dot" style="background:${getSubjectColor(s.id)}"></span>
                <span>${esc(s.short || s.name)}</span>
              </button>`).join("")}
          </div>

          <div class="timer-ring-box">
            <svg viewBox="0 0 240 240">
              <circle class="timer-ring-track" cx="120" cy="120" r="${r}" />
              <circle id="timerRingProg" class="timer-ring-progress" cx="120" cy="120" r="${r}"
                stroke="${activeColor}"
                stroke-dasharray="${circ.toFixed(2)}"
                stroke-dashoffset="${initOffset.toFixed(2)}" />
            </svg>
            <div class="timer-ring-center">
              <div id="timerDigits" class="timer-digits">${displayClock}</div>
              <span class="timer-status-pill" style="color:${ts.running ? activeColor : ""}">${statusText}</span>
            </div>
          </div>

          ${ts.mode === "countdown" ? `
            <div class="timer-presets">
              ${[25, 45, 60, 90, 120].map((m) => `
                <button type="button" class="preset-pill ${(ts.targetMin || 45) === m ? "active" : ""}" data-tpreset="${m}">${m >= 60 ? `${m / 60}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`}</button>`).join("")}
            </div>` : ""}

          <div class="timer-controls">
            <button type="button" class="btn btn-primary" id="timerStartPauseBtn" style="background:${activeColor}; color:#041c1a; border-color:transparent;">
              ${ts.running ? `${I.pause || ""} ${T("timer.pause")}` : `${I.play} ${elapsed > 0 ? T("timer.resume") : T("timer.start")}`}
            </button>
            ${elapsed > 0 ? `<button type="button" class="btn btn-soft" id="timerSaveStopBtn">${I.stop || ""} ${T("timer.saveStop")}</button>` : ""}
            ${elapsed > 0 ? `<button type="button" class="btn" id="timerResetBtn">${I.refresh} ${T("timer.reset")}</button>` : ""}
            <button type="button" class="btn btn-soft" id="timerFocusBtn">${I.eye} ${T("timer.focusMode")}</button>
          </div>
          <p class="donut-empty-msg">${T("timer.sub")}</p>
        </section>

        <div style="display:flex; flex-direction:column; gap:var(--sp-5);">
          <section class="surface-card ${anim(2)}">
            <div class="section-head" style="margin-bottom:12px;">
              <h2 style="font-size:1.05rem;">${T("timer.quickAdd")}</h2>
              <span>${T("timer.quickAddSub")}</span>
            </div>
            <div class="manual-form">
              <div class="timer-presets" style="justify-content:flex-start;">
                ${[15, 30, 60, 120].map((m) => `<button type="button" class="preset-pill" data-mpreset="${m}">+${m >= 60 ? `${m / 60}h` : `${m}m`}</button>`).join("")}
              </div>
              <div class="manual-row">
                <label class="field-label">${T("timer.hours")}
                  <input type="number" id="manualHours" class="text-input" min="0" max="24" value="1" />
                </label>
                <label class="field-label">${T("timer.minutes")}
                  <input type="number" id="manualMins" class="text-input" min="0" max="59" value="0" />
                </label>
              </div>
              <label class="field-label">${T("timer.note")}
                <input type="text" id="manualNote" class="text-input" placeholder="${T("timer.notePh")}" />
              </label>
              <button type="button" class="btn btn-primary" id="manualAddBtn">${I.plus || ""} ${T("timer.addBtn")}</button>
            </div>
          </section>

          <section class="surface-card ${anim(3)}">
            <div class="section-head" style="margin-bottom:12px;">
              <h2 style="font-size:1.05rem;">${T("timer.logTitle")}</h2>
              <span>${(app.state.studyLog || []).length} entries</span>
            </div>
            <div class="study-log-list">${logsHTML}</div>
          </section>
        </div>
      </div>
    `;

    document.querySelectorAll("[data-tmode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (ts.running) return;
        ts.mode = btn.dataset.tmode;
        ts.elapsedSec = 0;
        window.QBStorage.save(app.state);
        renderTimerView(false);
      });
    });

    document.querySelectorAll("[data-tsubj]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ts.subjectId = btn.dataset.tsubj;
        window.QBStorage.save(app.state);
        renderTimerView(false);
      });
    });

    document.querySelectorAll("[data-tpreset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (ts.running) return;
        ts.targetMin = Number(btn.dataset.tpreset);
        ts.elapsedSec = 0;
        window.QBStorage.save(app.state);
        renderTimerView(false);
      });
    });

    document.getElementById("timerStartPauseBtn")?.addEventListener("click", () => {
      if (ts.running) {
        ts.elapsedSec = getLiveTimerElapsedSec();
        ts.running = false;
        ts.startedAt = null;
      } else {
        ts.running = true;
        ts.startedAt = Date.now();
      }
      window.QBStorage.save(app.state);
      ensureStudyTickLoop();
      renderTimerView(false);
    });

    document.getElementById("timerSaveStopBtn")?.addEventListener("click", () => {
      const total = getLiveTimerElapsedSec();
      ts.running = false;
      ts.startedAt = null;
      ts.elapsedSec = 0;
      window.QBStorage.save(app.state);
      ensureStudyTickLoop();
      logStudyTime(ts.subjectId, total, "timer", ts.mode === "countdown" ? `${ts.targetMin}m focus` : "");
      renderTimerView(false);
    });

    document.getElementById("timerResetBtn")?.addEventListener("click", () => {
      ts.running = false;
      ts.startedAt = null;
      ts.elapsedSec = 0;
      window.QBStorage.save(app.state);
      ensureStudyTickLoop();
      renderTimerView(false);
    });

    document.querySelectorAll("[data-mpreset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mins = Number(btn.dataset.mpreset);
        document.getElementById("manualHours").value = Math.floor(mins / 60);
        document.getElementById("manualMins").value = mins % 60;
      });
    });

    document.getElementById("manualAddBtn")?.addEventListener("click", () => {
      const h = Math.max(0, Number(document.getElementById("manualHours").value) || 0);
      const m = Math.max(0, Number(document.getElementById("manualMins").value) || 0);
      const note = document.getElementById("manualNote").value || "";
      const totalSec = (h * 3600) + (m * 60);
      if (totalSec <= 0) return;
      logStudyTime(ts.subjectId, totalSec, "manual", note);
      renderTimerView(false);
    });

    document.getElementById("timerFocusBtn")?.addEventListener("click", openTimerFocusMode);

    document.querySelectorAll("[data-del-log]").forEach((btn) => {
      btn.addEventListener("click", () => deleteStudyLogEntry(btn.dataset.delLog));
    });

    ensureStudyTickLoop();
  }

  // Resume live timer dot across page reloads
  setTimeout(() => { if (getTimerState().running) ensureStudyTickLoop(); }, 250);


  /* ---------- v11: Fullscreen Focus Mode + Inline Question Solving ---------- */
  const focusState = {
    open: false,
    view: "timer", // "timer" | "picker" | "quiz"
    subjectId: "pathology",
    chapterId: "all",
    items: [],
    idx: 0,
    responses: {}, // qid -> { selected, correct }
    correct: 0,
    wrong: 0
  };

  function getFocusClockText() {
    const ts = getTimerState();
    const elapsed = getLiveTimerElapsedSec();
    return ts.mode === "countdown"
      ? formatClock(Math.max(0, (ts.targetMin || 45) * 60 - elapsed))
      : formatClock(elapsed);
  }

  function openTimerFocusMode() {
    const overlay = document.getElementById("timerFocusOverlay");
    if (!overlay) return;
    focusState.open = true;
    focusState.view = "timer";
    focusState.subjectId = getTimerState().subjectId || "pathology";
    overlay.hidden = false;
    try {
      if (!document.fullscreenElement && overlay.requestFullscreen) {
        overlay.requestFullscreen().catch(() => {});
      }
    } catch (_) {}
    renderFocusOverlay();
    ensureStudyTickLoop();
  }

  function closeTimerFocusMode() {
    const overlay = document.getElementById("timerFocusOverlay");
    focusState.open = false;
    if (overlay) overlay.hidden = true;
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) {}
    if (app.route === "timer") renderTimerView(false);
    else if (app.route === "dashboard") {
      const card = document.getElementById("dashboardDonutCard");
      if (card) { card.innerHTML = renderStudyDonutInnerHTML(); bindStudyDonutEvents(); }
    }
  }

  function updateFocusLiveDigitsOnly() {
    const el = document.getElementById("focusTimerDigits");
    if (el) el.textContent = getFocusClockText();
  }

  function startFocusQuiz() {
    const subj = (app.manifest?.subjects || []).find((s) => s.id === focusState.subjectId);
    if (!subj) return;
    let pool = [];
    for (const ch of subj.chapters || []) {
      if (focusState.chapterId !== "all" && ch.id !== focusState.chapterId) continue;
      const bank = app.banks[ch.id];
      if (bank && Array.isArray(bank.questions)) pool.push(...bank.questions);
    }
    if (!pool.length) {
      showToast("No questions in this selection");
      return;
    }
    focusState.items = pool;
    focusState.idx = 0;
    focusState.responses = {};
    focusState.correct = 0;
    focusState.wrong = 0;
    focusState.view = "quiz";
    renderFocusOverlay();
  }

  function renderFocusOverlay() {
    const overlay = document.getElementById("timerFocusOverlay");
    if (!overlay || !focusState.open) return;
    const ts = getTimerState();
    const color = getSubjectColor(ts.subjectId);
    const clock = getFocusClockText();
    const subjects = app.manifest?.subjects || [];
    const r = 104;
    const circ = 2 * Math.PI * r;
    const elapsed = getLiveTimerElapsedSec();
    const initOffset = ts.mode === "countdown"
      ? circ * (1 - Math.min(1, elapsed / Math.max(1, (ts.targetMin || 45) * 60)))
      : circ * (1 - ((elapsed % 3600) / 3600));

    // Keep pinned topbar clock updating even when timer page isn't active
    if (focusState._tickTimer) clearInterval(focusState._tickTimer);
    focusState._tickTimer = setInterval(() => {
      if (!focusState.open) { clearInterval(focusState._tickTimer); return; }
      updateFocusLiveDigitsOnly();
      const prog = document.getElementById("focusTimerProg");
      if (prog) {
        const curEl = getLiveTimerElapsedSec();
        const ratio = ts.mode === "countdown"
          ? Math.min(1, curEl / Math.max(1, (ts.targetMin || 45) * 60))
          : ((curEl % 3600) / 3600);
        prog.setAttribute("stroke-dashoffset", (circ * (1 - ratio)).toFixed(2));
      }
    }, 1000);

    if (focusState.view === "timer") {
      overlay.innerHTML = `
        <div class="focus-topbar">
          <div class="focus-topbar-left">
            <span class="subj-dot" style="background:${color}"></span>
            <strong class="ltr-block">${esc(getSubjectName(ts.subjectId))}</strong>
          </div>
          <div class="focus-topbar-right">
            <button type="button" class="btn btn-soft" id="focusOpenPickerBtn">${I.layers} ${T("timer.solveQs")}</button>
            <button type="button" class="btn" id="focusEndAllBtn">${I.x} ${T("timer.endFocus")}</button>
          </div>
        </div>
        <div class="focus-center-stage">
          <div class="timer-ring-box" style="width:270px;height:270px;">
            <svg viewBox="0 0 240 240">
              <circle class="timer-ring-track" cx="120" cy="120" r="${r}" />
              <circle id="focusTimerProg" class="timer-ring-progress" cx="120" cy="120" r="${r}"
                stroke="${color}"
                stroke-dasharray="${circ.toFixed(2)}"
                stroke-dashoffset="${initOffset.toFixed(2)}" />
            </svg>
            <div class="timer-ring-center">
              <div id="focusTimerDigits" class="timer-digits">${clock}</div>
              <span class="timer-status-pill" style="color:${ts.running ? color : ""}">${ts.running ? T("timer.running") : T("timer.paused")}</span>
            </div>
          </div>
          <div class="timer-controls">
            <button type="button" class="btn btn-primary" id="focusToggleRunBtn" style="background:${color}; color:#041c1a; border-color:transparent;">
              ${ts.running ? `${I.pause || ""} ${T("timer.pause")}` : `${I.play} ${elapsed > 0 ? T("timer.resume") : T("timer.start")}`}
            </button>
            <button type="button" class="btn btn-soft" id="focusSolveNowBtn">${I.layers} ${T("timer.solveQs")}</button>
            <button type="button" class="btn" id="focusEndAllBtn2">${I.x} ${T("timer.endFocus")}</button>
          </div>
        </div>`;

      document.getElementById("focusToggleRunBtn")?.addEventListener("click", () => {
        if (ts.running) {
          ts.elapsedSec = getLiveTimerElapsedSec();
          ts.running = false;
          ts.startedAt = null;
        } else {
          ts.running = true;
          ts.startedAt = Date.now();
        }
        window.QBStorage.save(app.state);
        ensureStudyTickLoop();
        renderFocusOverlay();
      });
      document.getElementById("focusOpenPickerBtn")?.addEventListener("click", () => { focusState.view = "picker"; renderFocusOverlay(); });
      document.getElementById("focusSolveNowBtn")?.addEventListener("click", () => { focusState.view = "picker"; renderFocusOverlay(); });
      document.getElementById("focusEndAllBtn")?.addEventListener("click", closeTimerFocusMode);
      document.getElementById("focusEndAllBtn2")?.addEventListener("click", closeTimerFocusMode);
      return;
    }

    if (focusState.view === "picker") {
      const pickedSubj = subjects.find((s) => s.id === focusState.subjectId) || subjects[0];
      const chs = pickedSubj ? (pickedSubj.chapters || []) : [];
      overlay.innerHTML = `
        <div class="focus-topbar">
          <div class="focus-topbar-left">
            <span class="focus-timer-pill" style="border-color:${color}">
              <span class="subj-dot" style="background:${color}"></span>
              <span id="focusTimerDigits">${clock}</span>
            </span>
          </div>
          <div class="focus-topbar-right">
            <button type="button" class="btn" id="focusBackTimerBtn">${I.arrowLeft} ${T("timer.endQs")}</button>
            <button type="button" class="btn" id="focusEndAllBtn">${I.x} ${T("timer.endFocus")}</button>
          </div>
        </div>
        <div class="focus-center-stage">
          <div class="surface-card focus-picker-card">
            <h2 style="margin:0 0 12px; font-size:1.15rem;">${T("timer.pickChapter")}</h2>
            <div class="subject-color-pills" style="justify-content:flex-start; margin-bottom:14px;">
              ${subjects.map((s) => `
                <button type="button" class="subj-chip ${s.id === focusState.subjectId ? "active" : ""}" style="--chip-color:${getSubjectColor(s.id)}" data-fsubj="${s.id}">
                  <span class="subj-dot" style="background:${getSubjectColor(s.id)}"></span>
                  <span>${esc(s.short || s.name)}</span>
                </button>`).join("")}
            </div>
            <div class="focus-chapter-grid">
              <button type="button" class="preset-pill ${focusState.chapterId === "all" ? "active" : ""}" data-fch="all">${T("timer.allChapters")}</button>
              ${chs.map((c) => `
                <button type="button" class="preset-pill ${focusState.chapterId === c.id ? "active" : ""}" data-fch="${esc(c.id)}">${esc(c.title)} (${c.count || 0})</button>`).join("")}
            </div>
            <button type="button" class="btn btn-primary" id="focusStartQuizBtn">${I.play} ${T("timer.startSolving")}</button>
          </div>
        </div>`;

      overlay.querySelectorAll("[data-fsubj]").forEach((b) => {
        b.addEventListener("click", () => {
          focusState.subjectId = b.dataset.fsubj;
          focusState.chapterId = "all";
          renderFocusOverlay();
        });
      });
      overlay.querySelectorAll("[data-fch]").forEach((b) => {
        b.addEventListener("click", () => { focusState.chapterId = b.dataset.fch; renderFocusOverlay(); });
      });
      document.getElementById("focusStartQuizBtn")?.addEventListener("click", startFocusQuiz);
      document.getElementById("focusBackTimerBtn")?.addEventListener("click", () => { focusState.view = "timer"; renderFocusOverlay(); });
      document.getElementById("focusEndAllBtn")?.addEventListener("click", closeTimerFocusMode);
      return;
    }

    // Inline Quiz Solving View inside Focus Mode with Pinned Timer Bar!
    const q = focusState.items[focusState.idx];
    const resp = q ? focusState.responses[q.id] : null;
    const isBookmarked = q && app.state.bookmarks[q.id];
    const letters = ["A", "B", "C", "D", "E"];

    overlay.innerHTML = `
      <div class="focus-topbar">
        <div class="focus-topbar-left">
          <span class="focus-timer-pill" style="border-color:${color}">
            <span class="subj-dot" style="background:${color}"></span>
            <span id="focusTimerDigits">${clock}</span>
          </span>
          <button type="button" class="btn btn-soft" id="focusToggleRunBtn" style="padding:6px 12px;">
            ${ts.running ? (I.pause || "❚❚") : I.play}
          </button>
          <span class="pill accent">${focusState.idx + 1} / ${focusState.items.length}</span>
          <span class="pill" style="color:var(--ok);">✓ ${focusState.correct}</span>
          <span class="pill" style="color:var(--err);">✗ ${focusState.wrong}</span>
        </div>
        <div class="focus-topbar-right">
          <button type="button" class="btn btn-soft" id="focusEndQsBtn">${T("timer.endQs")}</button>
          <button type="button" class="btn" id="focusEndAllBtn">${I.x} ${T("timer.endFocus")}</button>
        </div>
      </div>
      <div class="focus-quiz-stage">
        <div class="focus-q-card">
          <div class="focus-q-meta">
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <span class="pill accent ltr-block">${esc(q.chapterTitle || "")}</span>
              ${q.sourceTag ? `<span class="pill ltr-block">${esc(q.sourceTag)}</span>` : ""}
              ${q.star || q.pastExam ? `<span class="pill" style="color:var(--warn);">★ Past Exam</span>` : ""}
            </div>
            <button type="button" class="icon-btn" id="focusBmBtn" aria-label="Bookmark">${isBookmarked ? I.bookmarkFill : I.bookmark}</button>
          </div>
          <p class="focus-q-stem ltr-block">${highlightNegatives(esc(q.stem || ""))}</p>
          <div class="focus-opt-list">
            ${(q.options || []).map((opt, oi) => {
              let cls = "";
              if (resp) {
                if (oi === q.answer) cls = "correct";
                else if (oi === resp.selected && !resp.correct) cls = "wrong";
              }
              return `
                <button type="button" class="focus-opt-btn ${cls}" data-fopt="${oi}" ${resp ? "disabled" : ""}>
                  <span class="focus-opt-letter">${letters[oi] || oi + 1}.</span>
                  <span>${esc(typeof opt === "object" ? (opt.text || "") : String(opt))}</span>
                </button>`;
            }).join("")}
          </div>
          <div class="focus-q-nav">
            <button type="button" class="btn" id="focusPrevBtn" ${focusState.idx === 0 ? "disabled" : ""}>${I.arrowLeft} ${T("session.prev")}</button>
            <button type="button" class="btn btn-primary" id="focusNextBtn" ${focusState.idx >= focusState.items.length - 1 ? "disabled" : ""}>${T("session.next")} ${I.arrowRight}</button>
          </div>
        </div>
      </div>`;

    document.getElementById("focusToggleRunBtn")?.addEventListener("click", () => {
      if (ts.running) {
        ts.elapsedSec = getLiveTimerElapsedSec();
        ts.running = false;
        ts.startedAt = null;
      } else {
        ts.running = true;
        ts.startedAt = Date.now();
      }
      window.QBStorage.save(app.state);
      ensureStudyTickLoop();
      renderFocusOverlay();
    });
    document.getElementById("focusBmBtn")?.addEventListener("click", () => {
      toggleBookmark(q.id);
      renderFocusOverlay();
    });
    overlay.querySelectorAll("[data-fopt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (focusState.responses[q.id]) return;
        const oi = Number(btn.dataset.fopt);
        const ok = q.answer >= 0 ? oi === q.answer : true;
        focusState.responses[q.id] = { selected: oi, correct: ok };
        if (ok) focusState.correct++;
        else focusState.wrong++;
        recordAnswer(q, oi, ok);
        renderFocusOverlay();
      });
    });
    document.getElementById("focusPrevBtn")?.addEventListener("click", () => {
      if (focusState.idx > 0) { focusState.idx--; renderFocusOverlay(); }
    });
    document.getElementById("focusNextBtn")?.addEventListener("click", () => {
      if (focusState.idx < focusState.items.length - 1) { focusState.idx++; renderFocusOverlay(); }
    });
    document.getElementById("focusEndQsBtn")?.addEventListener("click", () => {
      focusState.view = "timer";
      renderFocusOverlay();
    });
    document.getElementById("focusEndAllBtn")?.addEventListener("click", closeTimerFocusMode);
  }


  /* ---------- v12: Default-Collapsed Liquid Glass Rail + Boot Splash ---------- */
  (function initV12Chrome() {
    // One-time non-destructive migration to open collapsed as centered 76px Liquid Glass rail
    try {
      if (!localStorage.getItem("sidebarDefaultMigratedV24")) {
        localStorage.setItem("andro_qbank_hub_sidebar_collapsed", "1");
        localStorage.setItem("sidebarDefaultMigratedV24", "1");
      }
      const shell = document.getElementById("appShell");
      const isCol = localStorage.getItem("andro_qbank_hub_sidebar_collapsed") === "1";
      if (shell && isCol) {
        shell.classList.add("sidebar-collapsed");
      }
    } catch (_) {}

    // Real boot splash progress tied to actual app.allQuestions hydration
    const splash = document.getElementById("bootSplash");
    const bar = document.getElementById("bootBarFill");
    const txt = document.getElementById("bootStatusText");
    if (!splash) return;

    let pct = 28;
    const step = setInterval(() => {
      pct = Math.min(88, pct + 14);
      if (bar) bar.style.width = `${pct}%`;
      if (app.allQuestions && app.allQuestions.length > 0) {
        clearInterval(step);
        if (bar) bar.style.width = "100%";
        if (txt) txt.textContent = `${app.allQuestions.length.toLocaleString()} questions ready`;
        setTimeout(() => splash.classList.add("is-hidden"), 220);
      }
    }, 90);

    // Safety timeout so splash never blocks even offline
    setTimeout(() => {
      clearInterval(step);
      splash.classList.add("is-hidden");
    }, 3500);
  })();

})();
