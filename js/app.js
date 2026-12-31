/* QBank Hub V22 — Full Merged Engine + Liquid Glass UI + Focus Mode Quiz + Real Persistence */
(() => {
  "use strict";

  const STORAGE_KEY = "andro_qbank_hub_v1";

  const SUBJECT_META = {
    pharmacology:     { name: "Pharmacology",      short: "Pharma",    ar: "الفارماكولوجي",   color: "#2dd4bf" },
    pathology:        { name: "General Pathology", short: "Pathology", ar: "باثولوجي عام",   color: "#f43f5e" },
    medicine:         { name: "Internal Medicine", short: "Medicine",  ar: "باطنة",          color: "#3b82f6" },
    dental_materials: { name: "Dental Materials",  short: "Materials", ar: "ماتيريال",        color: "#f59e0b" },
    microbiology:     { name: "Microbiology",      short: "Micro",     ar: "مايكروبيولوجي",   color: "#10b981" },
    oral_histology:   { name: "Oral Histology",    short: "Oral Histo",ar: "أورال هيستولوجي", color: "#a855f7" }
  };

  const I18N = {
    en: {
      nav_overview: "Overview", nav_subjects: "Subjects", nav_timer: "Study Timer",
      nav_mistakes: "Mistakes Lab", nav_bookmarks: "Bookmarks", nav_splash: "Replay Splash",
      page_overview: "Overview", search_placeholder: "Quick search…",
      hero_badge: "Year 2 Dentistry · Merged QBank", hero_title: "Focus is better when it's structured",
      hero_sub: "Track verified questions by source tag, run distraction-free study sessions, and keep your nearest exam in sight.",
      btn_practice: "Quick Quiz", btn_start_study: "Start Study", card_study_time: "Study Time by Subject",
      btn_timer: "Timer", open_timer: "Open Timer", card_statistics: "Progress Snapshot",
      btn_backup: "Backup / Import", stat_solved: "Solved Qs", stat_remaining: "Remaining",
      card_subjects: "Your 6 Subjects", card_subjects_sub: "Click any subject to choose chapters, filter tags, start quizzes, or review mistakes.",
      btn_view_all: "View All", card_heatmap: "Daily Activity Heatmap",
      card_heatmap_sub: "Real study sessions & solved questions saved in your browser & backup JSON.",
      card_next_exam: "Your next target", btn_set_exam: "Configure Exam Date",
      panel_activity: "Activity & Alerts", btn_clear: "Clear",
      subjects_rule: "Merged chapter view — provenance is separated by tags only, never duplicate chapters.",
      range_all: "All time", range_today: "Today", btn_focus_mode: "Focus Mode"
    },
    ar: {
      nav_overview: "الرئيسية", nav_subjects: "المواد", nav_timer: "مؤقت المذاكرة",
      nav_mistakes: "الأخطاء", nav_bookmarks: "المحفوظات", nav_splash: "إعادة شاشة البداية",
      page_overview: "الرئيسية", search_placeholder: "بحث سريع…",
      hero_badge: "تانية أسنان · بنك أسئلة موحد", hero_title: "المذاكرة المنظمة أسهل وأسرع",
      hero_sub: "تابع الأسئلة الموثقة بالتاجات، وشغل مؤقت المذاكرة، وخلي امتحانك الجاي قدام عينك.",
      btn_practice: "كويز سريع", btn_start_study: "ابدأ مذاكرة", card_study_time: "وقت المذاكرة حسب المادة",
      btn_timer: "المؤقت", open_timer: "افتح المؤقت", card_statistics: "ملخص التقدم",
      btn_backup: "حفظ / استعادة", stat_solved: "أسئلة محلولة", stat_remaining: "متبقي",
      card_subjects: "المواد الستة", card_subjects_sub: "اضغط على أي مادة لاختيار الشباتر والفلاتر وبدء الكويز أو مراجعة الأخطاء.",
      btn_view_all: "عرض الكل", card_heatmap: "خريطة النشاط اليومي",
      card_heatmap_sub: "الجلسات والأسئلة المحلولة المحفوظة فعلياً على جهازك وملف الباك أب.",
      card_next_exam: "هدفك القادم", btn_set_exam: "تحديد موعد الامتحان",
      panel_activity: "النشاط والتنبيهات", btn_clear: "مسح",
      subjects_rule: "عرض فصول موحد — المصدر يُميّز بالتاج فقط بدون تكرار الفصول.",
      range_all: "كل الوقت", range_today: "النهاردة", btn_focus_mode: "وضع التركيز"
    }
  };

  /* Data catalog loaded from manifest.json + data/*.json */
  let subjects = [];      // [{ id, name, short, ar, color, chapters: [{id, title, questions: []}], questions: [] }]
  let questionsById = {}; // { [qid]: normalizedQ }
  let totalValidQs = 0;

  /* Persistent store compatible with qbank_backup_2026-12-26.json */
  function defaultStore() {
    return {
      version: 2,
      theme: "dark",
      answers: {},
      mistakes: {},
      resolvedMistakes: {},
      bookmarks: {},
      notes: {},
      activity: {},
      sessions: [],
      studyLog: [],
      timerState: null,
      reported: {},
      notifications: [
        { id: "n_init", type: "alert", text: "Import your JSON backup anytime from the top-right Settings icon to restore solved Qs & Heatmap.", time: "Ready" }
      ],
      exam: { name: "General Pathology Midterm", subjectId: "pathology", date: "" },
      lastSession: null,
      prefs: {
        lang: "en",
        sidebarHidden: true,
        sidebarDefaultMigratedV24: true,
        donutRange: "all",
        timerSubjectId: "pathology",
        timerPresetMins: 25,
        defaultQuizCount: 30,
        soundMuted: false
      },
      activeSession: null,
      globalStreak: 0,
      bestGlobalStreak: 0
    };
  }

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultStore();
      const parsed = JSON.parse(raw);
      const base = defaultStore();
      const merged = { ...base, ...parsed };
      merged.prefs = { ...base.prefs, ...(parsed.prefs || {}) };
      if (!merged.prefs.sidebarDefaultMigratedV24) {
        merged.prefs.sidebarHidden = true;
        merged.prefs.sidebarDefaultMigratedV24 = true;
      }
      if (!Array.isArray(merged.studyLog)) merged.studyLog = [];
      if (!Array.isArray(merged.notifications)) merged.notifications = base.notifications;
      if (!merged.answers || typeof merged.answers !== "object") merged.answers = {};
      if (!merged.mistakes || typeof merged.mistakes !== "object") merged.mistakes = {};
      if (!merged.resolvedMistakes || typeof merged.resolvedMistakes !== "object") merged.resolvedMistakes = {};
      if (!merged.bookmarks || typeof merged.bookmarks !== "object") merged.bookmarks = {};
      if (!merged.notes || typeof merged.notes !== "object") merged.notes = {};
      if (typeof merged.globalStreak !== "number") merged.globalStreak = 0;
      if (typeof merged.bestGlobalStreak !== "number") merged.bestGlobalStreak = 0;
      if (!merged.activity || typeof merged.activity !== "object") merged.activity = {};
      if (!merged.reported || typeof merged.reported !== "object") merged.reported = {};
      if (!merged.exam || typeof merged.exam !== "object") merged.exam = base.exam;
      return merged;
    } catch {
      return defaultStore();
    }
  }

  let store = loadStore();
  let activeView = "overview";
  let activeSubjectFilter = "ALL";
  let activeWrongFilter = "ALL";
  let activeBookmarkFilter = "ALL";
  let activeActFilter = "ALL";

  /* Timer runtime */
  let timerInterval = null;
  let timerRunning = false;
  let timerSecondsLeft = (store.prefs.timerPresetMins || 25) * 60;
  let timerElapsedSec = 0;

  /* Active quiz session state */
  let activeQuiz = null; // { title, color, subjectId, questions: [], idx: 0, showExp: false, inFocus: false, startTs: number, answeredThisRun: 0 }

  /* Focus picker state */
  let focusSelectedTags = new Set();
  let focusTagMode = "include"; // "include" | "exclude"
  let focusStatusFilters = new Set(); // combinable: "Unsolved", "Bookmarked", "Wrong"
  let focusPickerOpen = false;
  let focusSelectedChapterIds = new Set();
  let focusChapterSearchTerm = "";
  let focusSubjectIdState = store.prefs.timerSubjectId || "pathology";
  let streakToastTimer = null;

  function saveStore() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); } catch {}
  }

  function todayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function fmtHHMMSS(totalSec) {
    const s = Math.max(0, Math.floor(Number(totalSec) || 0));
    const hh = String(Math.floor(s / 3600)).padStart(2, "0");
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }

  function playStreakSound(streak) {
    if (store.prefs.soundMuted) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = streak >= 15 ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.07;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.11, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
      setTimeout(() => { try { ctx.close(); } catch {} }, 600);
    } catch {}
  }

  function showStreakToast(streak) {
    const el = document.getElementById("streakToast");
    const textEl = document.getElementById("streakToastText");
    if (!el || !textEl) return;
    const isAr = store.prefs.lang === "ar";
    textEl.textContent = isAr
      ? `برافو! ${streak} إجابات صح ورا بعض`
      : `Nice! ${streak} correct in a row`;
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
    playStreakSound(streak);
    clearTimeout(streakToastTimer);
    streakToastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function applyQuestionLimit(pool, count) {
    const n = Number(count) || 0;
    if (n <= 0 || pool.length <= n) return pool;
    return pool.slice(0, n);
  }

  function renderCountPickerHTML(prefix, currentVal) {
    const presets = [10, 20, 30, 50, 0];
    const isPreset = presets.includes(Number(currentVal));
    return presets.map(v => {
      const active = Number(currentVal) === v ? "active-chip" : "";
      const label = v === 0 ? "All" : String(v);
      return `<button type="button" data-${prefix}count="${v}" class="chip font-semibold ${active}">${label}</button>`;
    }).join("") + `<input type="number" id="${prefix}CountCustom" min="1" max="2000" placeholder="Custom" value="${isPreset ? "" : (currentVal || "")}" class="count-input-mini" aria-label="Custom question count" />`;
  }

  function persistActiveSession() {
    if (!activeQuiz || activeQuiz.summaryShown) return;
    store.activeSession = {
      title: activeQuiz.title,
      color: activeQuiz.color,
      subjectId: activeQuiz.subjectId,
      questionIds: activeQuiz.questions.map(q => q.id),
      idx: activeQuiz.idx,
      inFocus: !!activeQuiz.inFocus,
      startTs: activeQuiz.startTs,
      streak: activeQuiz.streak || 0,
      bestStreak: activeQuiz.bestStreak || 0,
      sessionWrongIds: activeQuiz.sessionWrongIds || [],
      sessionCorrectIds: activeQuiz.sessionCorrectIds || [],
      meta: activeQuiz.meta || null
    };
    saveStore();
  }

  function renderResumeBanner() {
    const mount = document.getElementById("resumeSessionMount");
    if (!mount) return;
    const ses = store.activeSession;
    if (!ses || !Array.isArray(ses.questionIds) || !ses.questionIds.length) {
      mount.classList.add("hidden");
      mount.innerHTML = "";
      return;
    }
    const validQs = ses.questionIds.map(id => questionsById[id]).filter(Boolean);
    if (!validQs.length) {
      store.activeSession = null;
      saveStore();
      mount.classList.add("hidden");
      return;
    }
    const qPos = Math.min(ses.idx + 1, validQs.length);
    mount.classList.remove("hidden");
    mount.innerHTML = `
      <div class="resume-banner">
        <div class="flex items-center gap-3 min-w-0">
          <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background:${ses.color || "#10b981"};"></span>
          <div class="min-w-0">
            <div class="text-sm font-bold truncate">Resume: ${esc(ses.title)}</div>
            <div class="text-xs" style="color: var(--text-muted);">Question ${qPos} of ${validQs.length} · Best streak: ${ses.bestStreak || 0}</div>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" id="discardSessionBtn" class="btn-ghost px-3 py-1.5 text-xs font-semibold">Discard</button>
          <button type="button" id="resumeSessionBtn" class="btn-emerald px-4 py-1.5 text-xs font-semibold">Resume</button>
        </div>
      </div>`;
    document.getElementById("discardSessionBtn").onclick = () => {
      store.activeSession = null;
      saveStore();
      renderResumeBanner();
      showToast("Saved session discarded");
    };
    document.getElementById("resumeSessionBtn").onclick = () => {
      activeQuiz = {
        title: ses.title,
        color: ses.color || "#10b981",
        subjectId: ses.subjectId,
        questions: validQs,
        idx: Math.min(ses.idx || 0, validQs.length - 1),
        showExp: false,
        inFocus: false,
        startTs: ses.startTs || Date.now(),
        streak: ses.streak || 0,
        bestStreak: ses.bestStreak || 0,
        sessionWrongIds: Array.isArray(ses.sessionWrongIds) ? ses.sessionWrongIds : [],
        sessionCorrectIds: Array.isArray(ses.sessionCorrectIds) ? ses.sessionCorrectIds : [],
        meta: ses.meta || null,
        summaryShown: false
      };
      openOverlay(activeQuiz.title, activeQuiz.color, `<div id="overlayQuizMount"></div>`);
      renderActiveQuiz();
    };
  }

  function fmtDur(totalSec) {
    const sec = Math.max(0, Math.round(totalSec));
    if (sec < 60) return `${sec}s`;
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    return `${m}m`;
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function highlightNeg(str) {
    const safe = esc(str);
    return safe.replace(/\b(EXCEPT|NOT|FALSE|INCORRECT|WRONG|LEAST|ALL OF THE FOLLOWING EXCEPT)\b/gi, m => `<span class="neg-word">${m}</span>`);
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__toastT);
    window.__toastT = setTimeout(() => el.classList.remove("show"), 2400);
  }

  function pushNotif(type, text) {
    store.notifications.unshift({
      id: "n_" + Date.now() + "_" + Math.random().toString(16).slice(2, 6),
      type,
      text,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    });
    store.notifications = store.notifications.slice(0, 30);
  }

  /* Detect tags cleanly from each question */
  function detectTags(q, chapterTitle) {
    const tags = new Set();
    const src = `${q.source || ""} ${q.sourceTag || ""} ${q.examTag || ""} ${q.id || ""} ${chapterTitle || ""}`.toLowerCase();
    if (q.pastExam || q.star || src.includes("past exam") || src.includes("midterm") || src.includes("exam")) tags.add("Past Exams");
    if (src.includes("senny") || src.includes("سني")) tags.add("Senny");
    if (src.includes("elnemr") || src.includes("el-nemr") || src.includes("nemr")) tags.add("Dr. El-Nemr");
    if (src.includes("rabie")) tags.add("Dr. Rabie");
    if (src.includes("tarek")) tags.add("Dr. Tarek");
    if (src.includes("med q") || src.includes("med-422")) tags.add("MED Q");
    if (q.sourceTag && String(q.sourceTag).trim()) tags.add(String(q.sourceTag).trim());
    if (q.solvedByAI) tags.add("AI-Solved");
    return Array.from(tags);
  }

  function normalizeQuestion(raw, subjId, chId, chTitle) {
    if (!raw || !raw.stem) return null;
    const rawType = String(raw.type || "mcq").trim().toLowerCase();
    const isOpenEnded = rawType === "written" || rawType === "complete" || rawType === "scientific_term" || rawType === "enumerate";
    const letters = ["A", "B", "C", "D", "E", "F"];
    const opts = Array.isArray(raw.options)
      ? raw.options.map((o, i) => {
          if (o && typeof o === "object") {
            const key = String(o.key || letters[i] || "").trim().toUpperCase();
            const text = String(o.text ?? o.label ?? o.value ?? "").trim();
            return { key, text };
          }
          return { key: letters[i] || String(i), text: String(o ?? "").trim() };
        }).filter(o => o.text.length > 0)
      : [];

    if (!isOpenEnded && opts.length < 2) return null;

    let ansIdx = -1;
    if (!isOpenEnded) {
      if (typeof raw.answer === "number" && Number.isInteger(raw.answer)) {
        if (raw.answer >= 0 && raw.answer < opts.length) ansIdx = raw.answer;
      } else if (typeof raw.answer === "string") {
        const a = raw.answer.trim().toUpperCase();
        if (a === "MODEL" || a === "" || a === "-1") {
          if (!raw.explanation) return null;
        } else {
          const byKey = opts.findIndex(o => o.key === a);
          if (byKey >= 0) ansIdx = byKey;
          else if (/^[0-9]+$/.test(a)) {
            const n = Number(a);
            if (n >= 0 && n < opts.length) ansIdx = n;
          }
        }
      }
      if (ansIdx < 0) return null;
    }

    const qType = (rawType === "tf" || rawType === "complete" || rawType === "written")
      ? rawType
      : ((rawType === "scientific_term" || rawType === "enumerate")
        ? "written"
        : (opts.length === 2 && opts.every(o => /^(true|false)$/i.test(o.text)) ? "tf" : "mcq"));

    const id = String(raw.id || `${subjId}_${chId}_${Math.random().toString(36).slice(2, 9)}`);
    const expText = raw.explanation ? String(raw.explanation) : (raw.answerText ? String(raw.answerText) : "");
    return {
      id,
      subjectId: subjId,
      chapterId: chId,
      chapterTitle: chTitle,
      topic: raw.topic || "",
      type: qType,
      isOpenEnded: qType === "written" || qType === "complete",
      stem: String(raw.stem),
      options: opts,
      answer: ansIdx,
      explanation: expText,
      pastExam: !!(raw.pastExam || raw.star),
      negative: !!(raw.negative || /\b(EXCEPT|NOT|FALSE|INCORRECT|WRONG)\b/i.test(raw.stem)),
      source: raw.source || raw.sourceTag || "",
      image: raw.image || "",
      tags: detectTags(raw, chTitle)
    };
  }

  async function loadAllData(onProgress) {
    const res = await fetch("manifest.json?v=37");
    if (!res.ok) throw new Error("Failed to load manifest.json");
    const manifest = await res.json();
    const list = manifest.subjects || [];
    subjects = [];
    questionsById = {};
    totalValidQs = 0;

    let doneFiles = 0;
    const totalFiles = list.reduce((acc, s) => acc + ((s.files && s.files.length) || 0), 0) || 1;

    for (const s of list) {
      const meta = SUBJECT_META[s.id] || { name: s.name, short: s.short || s.name, ar: s.name, color: "#10b981" };
      const chMap = new Map();
      const subjTags = new Set();

      for (const file of (s.files || [])) {
        try {
          const fr = await fetch(`${file}?v=34`);
          if (fr.ok) {
            const json = await fr.json();
            for (const ch of (json.chapters || [])) {
              const rawId = String(ch.id || "").trim();
              const normTitle = String(ch.title || rawId || "General").trim();
              // Strict merge by ch.id first so chapters NEVER duplicate
              const key = rawId ? `id:${rawId.toLowerCase()}` : `title:${normTitle.toLowerCase()}`;
              if (!chMap.has(key)) {
                chMap.set(key, {
                  id: rawId || key,
                  title: normTitle,
                  questions: [],
                  seenIds: new Set()
                });
              }
              const bucket = chMap.get(key);
              for (const rq of (ch.questions || [])) {
                const nq = normalizeQuestion(rq, s.id, bucket.id, bucket.title);
                if (!nq) continue;
                if (bucket.seenIds.has(nq.id) || questionsById[nq.id]) continue;
                bucket.seenIds.add(nq.id);
                bucket.questions.push(nq);
                questionsById[nq.id] = nq;
                nq.tags.forEach(t => subjTags.add(t));
                totalValidQs++;
              }
            }
          }
        } catch (e) {
          console.warn("Skipped file:", file, e);
        }
        doneFiles++;
        if (onProgress) {
          const pct = Math.min(92, 18 + Math.round((doneFiles / totalFiles) * 72));
          onProgress(pct, `Loading ${s.name} (${totalValidQs.toLocaleString()} Qs)…`);
        }
      }

      const chapters = Array.from(chMap.values())
        .filter(c => c.questions.length > 0)
        .map(c => ({ id: c.id, title: c.title, questions: c.questions }));
      const allQs = chapters.flatMap(c => c.questions);

      subjects.push({
        id: s.id,
        name: meta.name,
        short: meta.short,
        ar: meta.ar,
        color: meta.color,
        chapters,
        questions: allQs,
        tags: Array.from(subjTags)
      });
    }
  }

  /* Study time helpers */
  function getStudySecondsBySubject(range) {
    const out = {};
    Object.keys(SUBJECT_META).forEach(k => { out[k] = 0; });
    const today = todayKey();
    for (const entry of (store.studyLog || [])) {
      if (!entry || !entry.subjectId) continue;
      if (range === "today" && entry.date !== today) continue;
      const secs = Number(entry.seconds || (entry.minutes ? entry.minutes * 60 : 0));
      if (secs > 0) out[entry.subjectId] = (out[entry.subjectId] || 0) + secs;
    }
    return out;
  }

  function logStudySeconds(subjectId, seconds, note = "", source = "timer") {
    const secs = Math.max(0, Math.round(seconds));
    if (secs <= 0) return;
    const date = todayKey();
    store.studyLog.push({
      id: "st_" + Date.now() + "_" + Math.random().toString(16).slice(2, 6),
      subjectId,
      seconds: secs,
      minutes: Math.round(secs / 60),
      note: note || "",
      source,
      date,
      ts: Date.now()
    });
    // Also bump daily activity heatmap gently
    const pts = Math.max(1, Math.round(secs / 300));
    store.activity[date] = (Number(store.activity[date]) || 0) + pts;
    const m = SUBJECT_META[subjectId];
    pushNotif("study", `Logged ${fmtDur(secs)} of ${m ? m.name : subjectId}${note ? " · " + note : ""}.`);
    saveStore();
    renderAll();
    showToast(`+${fmtDur(secs)} logged to ${m ? m.short : subjectId}`);
  }

  function getWeeklyActivityBars() {
    const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const out = [];
    const now = new Date();
    const todayIdx = (now.getDay() + 6) % 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - todayIdx);
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      out.push({ label: labels[i], key: k, val: Number(store.activity[k]) || 0, active: i === todayIdx });
    }
    return out;
  }

  function getDaysToExam() {
    if (!store.exam || !store.exam.date) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const target = new Date(store.exam.date + "T00:00:00");
    return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
  }

  /* Theme & Lang */
  function applyThemeAndLang() {
    const isDark = store.theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    const lang = store.prefs.lang || "en";
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.documentElement.lang = lang;
    const langBtn = document.getElementById("langToggleBtn");
    if (langBtn) langBtn.textContent = lang === "ar" ? "EN" : "AR";
    const icon = document.getElementById("themeIcon");
    if (icon) icon.setAttribute("data-lucide", isDark ? "sun" : "moon");
    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      if (I18N[lang][key]) el.textContent = I18N[lang][key];
    });
    const sb = document.getElementById("sidebar");
    const sbToggle = document.getElementById("sidebarTopToggleBtn");
    const hidden = !!store.prefs.sidebarHidden;
    if (sb) sb.classList.toggle("sidebar-hidden", hidden);
    if (sbToggle) {
      sbToggle.setAttribute("aria-label", hidden ? "Expand sidebar" : "Collapse sidebar");
      sbToggle.setAttribute("title", hidden ? "Expand Sidebar (Shift+S)" : "Collapse to Liquid Glass (Shift+S)");
      sbToggle.innerHTML = `<i data-lucide="${hidden ? "panel-left-open" : "panel-left-close"}" class="w-5 h-5"></i>`;
    }
    if (window.lucide) lucide.createIcons();
  }

  /* Rock-solid Dark Mode Circular Wave (never leaves corners stuck!) */
  let themeAnimRunning = false;
  function toggleDarkModeWithWave(triggerEl) {
    if (themeAnimRunning) return;
    const targetDark = store.theme !== "dark";
    const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const btn = triggerEl || document.getElementById("themeToggleBtn");

    if (btn) {
      btn.classList.remove("spin-icon");
      void btn.offsetWidth;
      btn.classList.add("spin-icon");
      setTimeout(() => btn.classList.remove("spin-icon"), 480);
    }

    const applyNow = () => {
      store.theme = targetDark ? "dark" : "light";
      saveStore();
      applyThemeAndLang();
      renderHeatmap();
      renderDonut();
    };

    if (prefersReduced) { applyNow(); return; }

    themeAnimRunning = true;
    const rect = btn ? btn.getBoundingClientRect() : { left: window.innerWidth - 40, top: 28, width: 0, height: 0 };
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const vw = Math.max(window.innerWidth, document.documentElement.clientWidth, document.body.clientWidth);
    const vh = Math.max(window.innerHeight, document.documentElement.clientHeight);
    // Huge buffer so every corner on any zoom/DPR/DPI is 100% covered
    const maxRadius = Math.ceil(Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y)) * 1.45) + 320;

    // Guaranteed fallback wave overlay (works smoothly across Chrome/Safari/Edge/Firefox with ZERO stuck corners)
    const wave = document.getElementById("themeWaveOverlay");
    const safetyTimer = setTimeout(() => {
      document.documentElement.classList.remove("theme-transitioning");
      if (wave) { wave.style.opacity = "0"; wave.style.clipPath = "none"; }
      themeAnimRunning = false;
    }, 1750);

    if (typeof document.startViewTransition === "function") {
      try {
        document.documentElement.classList.add("theme-transitioning");
        const transition = document.startViewTransition(() => { applyNow(); });
        transition.ready.then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${maxRadius}px at ${x}px ${y}px)`
              ]
            },
            {
              duration: 1150,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              fill: "forwards",
              pseudoElement: "::view-transition-new(root)"
            }
          );
        }).catch(() => {});
        transition.finished.finally(() => {
          clearTimeout(safetyTimer);
          document.documentElement.classList.remove("theme-transitioning");
          themeAnimRunning = false;
        });
        return;
      } catch {
        document.documentElement.classList.remove("theme-transitioning");
      }
    }

    if (wave) {
      const ox = x + 40;
      const oy = y + 40;
      wave.style.background = targetDark ? "#0e1215" : "#f2f5f7";
      wave.style.transition = "none";
      wave.style.opacity = "1";
      wave.style.clipPath = `circle(0px at ${ox}px ${oy}px)`;
      void wave.offsetWidth;
      requestAnimationFrame(() => {
        wave.style.transition = "clip-path 1.15s cubic-bezier(0.22, 1, 0.36, 1)";
        wave.style.clipPath = `circle(${maxRadius}px at ${ox}px ${oy}px)`;
      });
      setTimeout(() => {
        applyNow();
        wave.style.transition = "opacity 0.32s ease";
        wave.style.opacity = "0";
        setTimeout(() => {
          clearTimeout(safetyTimer);
          wave.style.clipPath = "none";
          themeAnimRunning = false;
        }, 340);
      }, 1100);
    } else {
      applyNow();
      clearTimeout(safetyTimer);
      themeAnimRunning = false;
    }
  }

  /* Render Stats Cards */
  function renderStatsCards() {
    const answerVals = Object.values(store.answers);
    const solvedCount = answerVals.length;
    const wrongCount = Object.keys(store.mistakes).length;
    const secsBySubj = getStudySecondsBySubject("all");
    const totalSecs = Object.values(secsBySubj).reduce((a, b) => a + b, 0);
    const days = getDaysToExam();
    const examValue = days === null ? "Unset" : days > 0 ? `${days}d` : days === 0 ? "Today" : `${Math.abs(days)}d ago`;

    const cards = [
      { title: "Question Pool", value: totalValidQs.toLocaleString(), change: `${subjects.filter(s => s.questions.length > 0).length} synced`, icon: "layers", tint: "rgba(16,185,129,0.14)", color: "#10b981", action: () => switchView("subjects") },
      { title: "Study Logged", value: fmtDur(totalSecs), change: "All time", icon: "clock", tint: "rgba(6,182,212,0.14)", color: "#06b6d4", action: () => switchView("timer") },
      { title: "Solved Qs", value: solvedCount.toLocaleString(), change: `${wrongCount} wrong`, icon: "check-circle-2", tint: "rgba(139,92,246,0.14)", color: "#8b5cf6", action: () => startQuickQuiz() },
      { title: "Next Exam", value: examValue, change: (store.exam.name || "Exam").split(" ")[0], icon: "calendar", tint: "rgba(249,115,82,0.15)", color: "#f97352", action: () => openExamModal() }
    ];

    const row = document.getElementById("statsCardRow");
    if (!row) return;
    row.innerHTML = cards.map((c, i) => `
      <button data-stat-idx="${i}" class="glass-card lift-card p-5 text-start w-full cursor-pointer">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-medium" style="color: var(--text-muted);">${c.title}</span>
          <span class="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0" style="background: ${c.tint}; color: ${c.color};">
            <i data-lucide="${c.icon}" class="w-4 h-4"></i>
          </span>
        </div>
        <div class="text-2xl font-bold mt-3">${c.value}</div>
        <div class="inline-flex items-center gap-1 text-xs font-medium mt-1" style="color: ${c.color};">
          <i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i>
          <span>${esc(c.change)}</span>
        </div>
      </button>
    `).join("");
    row.querySelectorAll("[data-stat-idx]").forEach(b => {
      b.onclick = () => cards[Number(b.dataset.statIdx)].action();
    });
  }

  /* Subject-Colored Donut Ring */
  function renderDonut() {
    const range = store.prefs.donutRange || "all";
    document.querySelectorAll(".donut-range-btn").forEach(b => {
      b.classList.toggle("active-chip", b.dataset.range === range);
    });
    const secsMap = getStudySecondsBySubject(range);
    const totalSecs = Object.values(secsMap).reduce((a, b) => a + b, 0);
    const svg = document.getElementById("donutSvg");
    const totalEl = document.getElementById("donutTotalVal");
    const legend = document.getElementById("donutLegend");
    if (!svg || !totalEl || !legend) return;

    totalEl.textContent = fmtDur(totalSecs);
    const r = 60;
    const circ = 2 * Math.PI * r;
    let markup = `<circle cx="80" cy="80" r="${r}" fill="none" stroke="currentColor" stroke-width="18" style="color: var(--border-subtle);" />`;
    if (totalSecs > 0) {
      let offset = 0;
      Object.keys(SUBJECT_META).forEach(id => {
        const s = secsMap[id] || 0;
        if (s <= 0) return;
        const frac = s / totalSecs;
        const seg = frac * circ;
        markup += `<circle cx="80" cy="80" r="${r}" fill="none" stroke="${SUBJECT_META[id].color}" stroke-width="18" stroke-dasharray="${seg.toFixed(2)} ${(circ - seg).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt" />`;
        offset += seg;
      });
    }
    svg.innerHTML = markup;

    legend.innerHTML = Object.keys(SUBJECT_META).map(id => {
      const m = SUBJECT_META[id];
      const s = secsMap[id] || 0;
      const pct = totalSecs > 0 && s > 0 ? Math.max(1, Math.round((s / totalSecs) * 100)) : 0;
      return `
        <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs" style="background: var(--bg-surface-solid); border-color: var(--border-subtle);">
          <div class="flex items-center gap-2 min-w-0">
            <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background: ${m.color};"></span>
            <span class="font-medium whitespace-nowrap">${m.short}</span>
          </div>
          <span class="font-semibold flex-shrink-0 whitespace-nowrap tabular-nums" style="color: var(--text-muted);">${s > 0 ? `${fmtDur(s)} · ${pct}%` : "0m"}</span>
        </div>`;
    }).join("");

    const tSub = SUBJECT_META[store.prefs.timerSubjectId] || SUBJECT_META.pathology;
    const tLabel = document.getElementById("selectedSubjectTimeLabel");
    if (tLabel) {
      const allMap = getStudySecondsBySubject("all");
      tLabel.textContent = `${tSub.name}: ${fmtDur(allMap[store.prefs.timerSubjectId] || 0)} logged`;
    }
  }

  /* Snapshot & Weekly Bar Chart */
  function renderSnapshotAndBars() {
    const ansVals = Object.values(store.answers);
    const solved = ansVals.length;
    const correct = ansVals.filter(a => a && a.correct).length;
    const acc = solved > 0 ? Math.round((correct / solved) * 100) : 0;

    document.getElementById("statSolvedBig").textContent = solved.toLocaleString();
    document.getElementById("statRemainingBig").textContent = Math.max(0, totalValidQs - solved).toLocaleString();
    document.getElementById("statAccuracyVal").textContent = `${acc}%`;
    document.getElementById("statBookmarkedSmall").textContent = Object.keys(store.bookmarks).length;
    document.getElementById("statWrongSmall").textContent = Object.keys(store.mistakes).length;

    const bars = getWeeklyActivityBars();
    const maxV = Math.max(10, ...bars.map(b => b.val));
    const chart = document.getElementById("weeklyBarChart");
    if (chart) {
      chart.innerHTML = bars.map(b => {
        const pct = b.val > 0 ? Math.max(14, Math.round((b.val / maxV) * 100)) : 8;
        return `
          <div class="flex-1 flex flex-col items-center justify-end gap-1 h-full" title="${b.key}: ${b.val} solved/pts">
            <div class="w-full max-w-[30px] rounded-t-md" style="height: ${pct}%; background: ${b.active ? "linear-gradient(180deg, #10b981, #06b6d4)" : b.val > 0 ? "rgba(16,185,129,0.35)" : "var(--border-subtle)"};"></div>
            <span class="text-[10px]" style="color: ${b.active ? "var(--text-primary)" : "var(--text-muted)"};">${b.label}</span>
          </div>`;
      }).join("");
    }
  }

  /* Subject Cards */
  function renderSubjectsGrids() {
    const lang = store.prefs.lang || "en";
    const secsMap = getStudySecondsBySubject("all");

    const makeCard = (s) => {
      const solvedInS = s.questions.filter(q => !!store.answers[q.id]).length;
      const wrongInS = s.questions.filter(q => !!store.mistakes[q.id]).length;
      const label = lang === "ar" ? s.ar : s.name;
      const pct = s.questions.length ? Math.round((solvedInS / s.questions.length) * 100) : 0;
      return `
        <button data-subj="${s.id}" class="p-4 rounded-2xl text-start transition lift-card border flex flex-col gap-3 w-full cursor-pointer" style="background: var(--bg-surface-solid); border-color: var(--border-subtle);">
          <div class="flex items-start justify-between gap-2 w-full">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="w-3 h-3 rounded-full flex-shrink-0" style="background: ${s.color}; box-shadow: 0 0 0 4px ${s.color}22;"></span>
              <span class="text-sm font-bold truncate">${esc(label)}</span>
            </div>
            <span class="text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0" style="background: ${s.color}18; color: ${s.color};">
              ${s.questions.length.toLocaleString()} Qs
            </span>
          </div>
          <div class="w-full h-1.5 rounded-full overflow-hidden" style="background: var(--border-subtle);">
            <div class="h-full rounded-full" style="width: ${pct}%; background: ${s.color};"></div>
          </div>
          <div class="flex items-center justify-between text-xs w-full" style="color: var(--text-muted);">
            <span>${s.chapters.length} ch · ${solvedInS} solved${wrongInS ? ` · ${wrongInS} wrong` : ""}</span>
            <span>${fmtDur(secsMap[s.id] || 0)}</span>
          </div>
          <div class="flex flex-wrap gap-1.5 w-full">
            ${s.tags.slice(0, 4).map(t => {
              const cls = t === "Past Exams" ? "badge-past" : t === "Senny" ? "badge-senny" : t === "Dr. El-Nemr" ? "badge-elnemr" : "";
              return `<span class="text-[10.5px] font-medium px-2 py-0.5 rounded-full ${cls}" style="${cls ? "" : "background: var(--border-subtle); color: var(--text-secondary);"}">${t === "Past Exams" ? "★ " + t : esc(t)}</span>`;
            }).join("")}
          </div>
        </button>`;
    };

    const ov = document.getElementById("overviewSubjectsGrid");
    if (ov) {
      ov.innerHTML = subjects.map(makeCard).join("");
      ov.querySelectorAll("[data-subj]").forEach(b => { b.onclick = () => openSubjectModal(b.dataset.subj); });
    }

    const filtered = activeSubjectFilter === "ALL"
      ? subjects
      : subjects.filter(s => s.tags.includes(activeSubjectFilter));
    const full = document.getElementById("fullSubjectsGrid");
    if (full) {
      full.innerHTML = filtered.length
        ? filtered.map(makeCard).join("")
        : `<div class="col-span-full text-sm p-6 text-center glass-card" style="color: var(--text-muted);">No subjects match this tag.</div>`;
      full.querySelectorAll("[data-subj]").forEach(b => { b.onclick = () => openSubjectModal(b.dataset.subj); });
    }
  }

  /* Real Heatmap from store.activity */
  function renderHeatmap() {
    const container = document.getElementById("activityHeatmap");
    if (!container) return;
    const cells = [];
    const today = new Date();
    for (let i = 139; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const score = Number(store.activity[k]) || 0;
      const level = score === 0 ? 0 : score < 10 ? 1 : score < 30 ? 2 : score < 70 ? 3 : 4;
      cells.push(`<div class="heat-cell" style="background: var(--heat-${level});" title="${k}: ${score} activity"></div>`);
    }
    container.innerHTML = cells.join("");
  }

  function renderActivityPanel() {
    const feed = document.getElementById("activityFeed");
    if (!feed) return;
    const list = activeActFilter === "ALL"
      ? store.notifications
      : store.notifications.filter(n => n.type === activeActFilter);
    document.getElementById("activityCountBadge").textContent = store.notifications.length;

    if (!list.length) {
      feed.innerHTML = `<div class="text-xs text-center py-6" style="color: var(--text-muted);">No activity yet. Start a timer or quiz!</div>`;
      return;
    }

    feed.innerHTML = list.map(n => `
      <div class="p-3 rounded-2xl border flex items-start gap-2.5" style="background: var(--bg-surface-solid); border-color: var(--border-subtle);">
        <span class="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0" style="background: ${n.type === "study" ? "rgba(16,185,129,0.14)" : "rgba(249,115,82,0.14)"}; color: ${n.type === "study" ? "#10b981" : "#f97352"};">
          <i data-lucide="${n.type === "study" ? "check-circle" : "bell"}" class="w-3.5 h-3.5"></i>
        </span>
        <div class="min-w-0 flex-1">
          <div class="text-xs leading-snug" style="color: var(--text-primary);">${esc(n.text)}</div>
          <div class="text-[10.5px] mt-1" style="color: var(--text-muted);">${esc(n.time || "")}</div>
        </div>
      </div>
    `).join("");
  }

  function renderExamCard() {
    const m = SUBJECT_META[store.exam.subjectId] || SUBJECT_META.pathology;
    document.getElementById("examCardName").textContent = store.exam.name || "Midterm Exam";
    const days = getDaysToExam();
    if (days === null) {
      document.getElementById("examCardCountdown").textContent = "Set exam date";
      document.getElementById("examCardDateText").textContent = "Tap below to configure your exact date & subject.";
    } else {
      document.getElementById("examCardCountdown").textContent = days > 0 ? `${days} days left` : days === 0 ? "Exam is today!" : `${Math.abs(days)} days ago`;
      document.getElementById("examCardDateText").textContent = `${m.name} · ${store.exam.date}`;
    }
  }

  function renderTimerUI() {
    const pills = document.getElementById("timerSubjectPills");
    const curId = store.prefs.timerSubjectId || "pathology";
    if (pills) {
      pills.innerHTML = Object.keys(SUBJECT_META).map(id => {
        const m = SUBJECT_META[id];
        return `<button data-tsub="${id}" class="chip ${id === curId ? "active-chip" : ""} inline-flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full" style="background: ${m.color};"></span>
          <span>${m.name}</span>
        </button>`;
      }).join("");
      pills.querySelectorAll("[data-tsub]").forEach(btn => {
        btn.onclick = () => {
          store.prefs.timerSubjectId = btn.dataset.tsub;
          saveStore();
          renderTimerUI();
          renderDonut();
        };
      });
    }

    const meta = SUBJECT_META[curId] || SUBJECT_META.pathology;
    const txt = fmtHHMMSS(timerSecondsLeft);
    const totalSec = Math.max(60, (store.prefs.timerPresetMins || 25) * 60);
    const chInput = document.getElementById("customTimerHours");
    const cmInput = document.getElementById("customTimerMins");
    if (chInput && document.activeElement !== chInput && cmInput && document.activeElement !== cmInput) {
      const pMins = Number(store.prefs.timerPresetMins) || 25;
      chInput.value = String(Math.floor(pMins / 60));
      cmInput.value = String(pMins % 60);
    }
    const frac = Math.max(0, Math.min(1, timerSecondsLeft / totalSec));

    document.getElementById("timerDisplay").textContent = txt;
    document.getElementById("timerActiveSubjectLabel").textContent = meta.name;
    const c = document.getElementById("timerProgressCircle");
    c.style.stroke = meta.color;
    c.style.strokeDashoffset = String(603.19 * (1 - frac));
    document.getElementById("timerStartPauseBtn").innerHTML = `<i data-lucide="${timerRunning ? "pause" : "play"}" class="w-4 h-4 fill-current"></i><span>${timerRunning ? "Pause" : "Start"}</span>`;

    // Focus timer stage
    document.getElementById("focusSubjectTitle").textContent = store.prefs.lang === "ar" ? meta.ar : meta.name;
    document.getElementById("focusSubjectDot").style.background = meta.color;
    document.getElementById("focusTimerDisplay").textContent = txt;
    document.getElementById("focusTimerStatus").textContent = timerRunning ? "Focusing…" : "Ready to focus";
    const fc = document.getElementById("focusProgressCircle");
    fc.style.stroke = meta.color;
    fc.style.strokeDashoffset = String(603.19 * (1 - frac));
    document.getElementById("focusStartPauseBtn").innerHTML = `<i data-lucide="${timerRunning ? "pause" : "play"}" class="w-4 h-4 fill-current"></i><span>${timerRunning ? "Pause" : "Start"}</span>`;

    // Focus pinned quiz bar
    document.getElementById("focusBarDot").style.background = meta.color;
    document.getElementById("focusBarSubject").textContent = meta.short;
    const focusBarTimerEl = document.getElementById("focusBarTimer");
    focusBarTimerEl.textContent = txt;
    focusBarTimerEl.classList.toggle("running", timerRunning);
    document.getElementById("focusBarPauseBtn").textContent = timerRunning ? "Pause" : "Start";

    // Normal Overlay Quiz topbar timer
    const ovWrap = document.getElementById("overlayTimerWrap");
    const ovTimer = document.getElementById("overlayBarTimer");
    const ovPause = document.getElementById("overlayBarPauseBtn");
    if (ovWrap && ovTimer && ovPause) {
      const showOvTimer = !!(activeQuiz && !activeQuiz.inFocus);
      ovWrap.classList.toggle("hidden", !showOvTimer);
      ovTimer.textContent = txt;
      ovTimer.classList.toggle("running", timerRunning);
      ovPause.textContent = timerRunning ? "Pause" : "Start";
    }

    if (window.lucide) lucide.createIcons();
  }

  /* Mistakes Lab & Bookmarks views */
  function renderWrongAndBookmarks() {
    // Filter pills
    const wFilterRow = document.getElementById("wrongSubjectFilterRow");
    if (wFilterRow) {
      wFilterRow.innerHTML = `<button class="chip ${activeWrongFilter === "ALL" ? "active-chip" : ""}" data-wf="ALL">All</button>` +
        subjects.map(s => `<button class="chip ${activeWrongFilter === s.id ? "active-chip" : ""}" data-wf="${s.id}">${s.short}</button>`).join("");
      wFilterRow.querySelectorAll("[data-wf]").forEach(b => {
        b.onclick = () => { activeWrongFilter = b.dataset.wf; renderWrongAndBookmarks(); };
      });
    }
    const wc = document.getElementById("wrongListContainer");
    const wrongIds = Object.keys(store.mistakes);
    const wrongQs = wrongIds.map(id => questionsById[id]).filter(q => q && (activeWrongFilter === "ALL" || q.subjectId === activeWrongFilter));
    if (wc) {
      wc.innerHTML = wrongQs.length ? wrongQs.slice(0, 60).map(q => {
        const m = SUBJECT_META[q.subjectId] || SUBJECT_META.pathology;
        return `
          <div class="glass-card p-4 flex flex-col gap-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="w-2.5 h-2.5 rounded-full" style="background: ${m.color};"></span>
                <span class="text-xs font-semibold">${m.short}</span>
                ${q.tags.slice(0, 2).map(t => `<span class="chip text-[10.5px]">${esc(t)}</span>`).join("")}
              </div>
              <button data-retry="${esc(q.id)}" class="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline bg-transparent border-none cursor-pointer">Retry</button>
            </div>
            <div class="text-sm font-medium">${highlightNeg(q.stem)}</div>
            ${q.image ? `<div class="my-2.5"><img src="${esc(q.image)}" alt="Question figure" class="max-w-full rounded-xl border" style="max-height:320px;object-fit:contain;background:#fff;padding:6px;border-color:var(--border-subtle);" loading="lazy"></div>` : ""}
            <div class="text-xs" style="color: var(--text-muted);">Correct: ${esc(q.options[q.answer]?.key)}. ${esc(q.options[q.answer]?.text)}</div>
          </div>`;
      }).join("") : `<div class="glass-card p-8 text-center text-sm" style="color: var(--text-muted);">${wrongIds.length ? "No wrong questions match this subject filter." : "No wrong questions yet!"}</div>`;
      wc.querySelectorAll("[data-retry]").forEach(b => {
        b.onclick = () => {
          const q = questionsById[b.dataset.retry];
          if (q) launchQuiz({ title: "Mistake Review", color: SUBJECT_META[q.subjectId]?.color || "#f43f5e", subjectId: q.subjectId, questions: [q], inFocus: false });
        };
      });
    }

    const bmIds = Object.keys(store.bookmarks).filter(id => store.bookmarks[id]);
    const withNotesCount = bmIds.filter(id => !!(store.notes && store.notes[id])).length;
    const bFilterRow = document.getElementById("bookmarkSubjectFilterRow");
    if (bFilterRow) {
      bFilterRow.innerHTML =
        `<button class="chip ${activeBookmarkFilter === "ALL" ? "active-chip" : ""}" data-bf="ALL">All</button>` +
        `<button class="chip ${activeBookmarkFilter === "NOTES" ? "active-chip" : ""}" data-bf="NOTES">📝 Has Note (${withNotesCount})</button>` +
        subjects.map(s => `<button class="chip ${activeBookmarkFilter === s.id ? "active-chip" : ""}" data-bf="${s.id}">${s.short}</button>`).join("");
      bFilterRow.querySelectorAll("[data-bf]").forEach(b => {
        b.onclick = () => { activeBookmarkFilter = b.dataset.bf; renderWrongAndBookmarks(); };
      });
    }
    const bc = document.getElementById("bookmarksListContainer");
    const saved = bmIds.map(id => questionsById[id]).filter(q => {
      if (!q) return false;
      if (activeBookmarkFilter === "ALL") return true;
      if (activeBookmarkFilter === "NOTES") return !!(store.notes && store.notes[q.id]);
      return q.subjectId === activeBookmarkFilter;
    });
    if (bc) {
      bc.innerHTML = saved.length ? saved.slice(0, 60).map(q => {
        const m = SUBJECT_META[q.subjectId] || SUBJECT_META.pathology;
        const noteTxt = (store.notes && store.notes[q.id]) || "";
        return `
          <div class="glass-card p-4 flex flex-col gap-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="w-2.5 h-2.5 rounded-full" style="background: ${m.color};"></span>
                <span class="text-xs font-semibold">${m.short}</span>
                ${q.tags.slice(0, 2).map(t => `<span class="chip text-[10.5px]">${esc(t)}</span>`).join("")}
              </div>
              <div class="flex items-center gap-3">
                <button data-editnote="${esc(q.id)}" class="text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline bg-transparent border-none cursor-pointer">${noteTxt ? "Edit Note" : "+ Note"}</button>
                <button data-openbm="${esc(q.id)}" class="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline bg-transparent border-none cursor-pointer">Open</button>
                <button data-unbm="${esc(q.id)}" class="text-xs font-semibold text-rose-500 hover:underline bg-transparent border-none cursor-pointer">Remove</button>
              </div>
            </div>
            <div class="text-sm font-medium">${highlightNeg(q.stem)}</div>
            ${q.image ? `<div class="my-2.5"><img src="${esc(q.image)}" alt="Question figure" class="max-w-full rounded-xl border" style="max-height:320px;object-fit:contain;background:#fff;padding:6px;border-color:var(--border-subtle);" loading="lazy"></div>` : ""}
            ${noteTxt ? `<div class="q-note-display" dir="auto"><strong>📝</strong> ${esc(noteTxt)}</div>` : ""}
            <div class="hidden q-note-box flex flex-col gap-2" data-noteeditor="${esc(q.id)}">
              <textarea dir="auto" class="q-note-textarea" placeholder="اكتب ملاحظتك هنا...">${esc(noteTxt)}</textarea>
              <div class="flex items-center justify-end gap-2">
                <button type="button" data-cancelnote="${esc(q.id)}" class="btn-ghost px-3 py-1 text-xs font-semibold">Cancel</button>
                <button type="button" data-savenote="${esc(q.id)}" class="btn-emerald px-3 py-1 text-xs font-semibold">Save</button>
              </div>
            </div>
          </div>`;
      }).join("") : `<div class="glass-card p-8 text-center text-sm" style="color: var(--text-muted);">${bmIds.length ? "No saved questions match this filter." : "No bookmarks yet. Bookmark any question while solving!"}</div>`;
      bc.querySelectorAll("[data-openbm]").forEach(b => {
        b.onclick = () => {
          const q = questionsById[b.dataset.openbm];
          if (q) launchQuiz({ title: "Saved Question", color: SUBJECT_META[q.subjectId]?.color || "#06b6d4", subjectId: q.subjectId, questions: [q], inFocus: false });
        };
      });
      bc.querySelectorAll("[data-unbm]").forEach(b => {
        b.onclick = () => {
          delete store.bookmarks[b.dataset.unbm];
          saveStore();
          renderAll();
        };
      });
      bc.querySelectorAll("[data-editnote]").forEach(b => {
        b.onclick = () => {
          const box = bc.querySelector(`[data-noteeditor="${CSS.escape(b.dataset.editnote)}"]`);
          if (box) {
            box.classList.toggle("hidden");
            if (!box.classList.contains("hidden")) box.querySelector("textarea")?.focus();
          }
        };
      });
      bc.querySelectorAll("[data-cancelnote]").forEach(b => {
        b.onclick = () => {
          bc.querySelector(`[data-noteeditor="${CSS.escape(b.dataset.cancelnote)}"]`)?.classList.add("hidden");
        };
      });
      bc.querySelectorAll("[data-savenote]").forEach(b => {
        b.onclick = () => {
          const qid = b.dataset.savenote;
          const box = bc.querySelector(`[data-noteeditor="${CSS.escape(qid)}"]`);
          const val = (box?.querySelector("textarea")?.value || "").trim();
          if (val) {
            store.notes[qid] = val;
            showToast("Note saved");
          } else {
            delete store.notes[qid];
            showToast("Note removed");
          }
          saveStore();
          renderWrongAndBookmarks();
        };
      });
    }
  }

  function attachSpotlight() {
    document.querySelectorAll(".glass-card").forEach(card => {
      card.onmousemove = e => {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
        card.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
      };
    });
  }

  function renderAll() {
    applyThemeAndLang();
    renderStatsCards();
    renderDonut();
    renderSnapshotAndBars();
    renderSubjectsGrids();
    renderHeatmap();
    renderActivityPanel();
    renderExamCard();
    renderTimerUI();
    renderResumeBanner();
    renderWrongAndBookmarks();
    attachSpotlight();
    if (window.lucide) lucide.createIcons();
  }

  /* Animations */
  function moveNavPill(view) {
    const activeBtn = document.querySelector(`#sidebarNav .nav-btn[data-view="${view}"]`);
    const pill = document.getElementById("navActivePill");
    if (!activeBtn || !pill) return;
    pill.style.transform = `translateY(${activeBtn.offsetTop}px)`;
    pill.style.height = `${activeBtn.offsetHeight}px`;
  }

  function applySoftBounce(el, delayMs) {
    if (!el) return;
    el.classList.remove("bounce-item");
    el.style.setProperty("--d", `${delayMs}ms`);
    void el.offsetWidth;
    el.classList.add("bounce-item");
  }

  function animateActivityPanel(baseDelay = 110) {
    const rightAside = document.querySelector("main aside");
    if (!rightAside) return;
    applySoftBounce(rightAside, baseDelay);
    rightAside.querySelectorAll(".act-filter").forEach((chip, i) => applySoftBounce(chip, baseDelay + 60 + i * 32));
    rightAside.querySelectorAll("#activityFeed > div").forEach((item, i) => applySoftBounce(item, baseDelay + 120 + Math.min(i * 42, 320)));
    const form = document.getElementById("addReminderForm");
    if (form) applySoftBounce(form, baseDelay + 220);
  }

  function triggerStaggerBounce(container) {
    if (!container) return;
    const selectors = ".hero-banner, .glass-card, #statsCardRow > button, #overviewSubjectsGrid > button, #fullSubjectsGrid > button, #timerSubjectPills > button, .timer-preset, #wrongListContainer > div, #bookmarksListContainer > div";
    const seen = new Set();
    const targets = [];
    container.querySelectorAll(selectors).forEach(el => {
      if (!seen.has(el)) { seen.add(el); targets.push(el); }
    });
    targets.forEach((el, idx) => applySoftBounce(el, Math.min(idx * 40, 700)));
  }

  function switchView(view) {
    activeView = view;
    document.querySelectorAll(".view-section").forEach(sec => {
      sec.classList.add("hidden");
      sec.classList.remove("view-bounce-in");
    });
    const target = document.getElementById(`view-${view}`);
    target.classList.remove("hidden");
    void target.offsetWidth;
    target.classList.add("view-bounce-in");
    triggerStaggerBounce(target);
    animateActivityPanel(100);
    document.querySelectorAll(".nav-btn[data-view], .dock-btn[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === view));
    requestAnimationFrame(() => moveNavPill(view));
    const lang = store.prefs.lang || "en";
    const titles = {
      overview: I18N[lang].nav_overview,
      subjects: I18N[lang].nav_subjects,
      timer: I18N[lang].nav_timer,
      wrong: I18N[lang].nav_mistakes,
      bookmarks: I18N[lang].nav_bookmarks
    };
    document.getElementById("pageTitle").textContent = titles[view] || "Overview";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* Overlay helpers */
  function openOverlay(title, color, html) {
    document.getElementById("overlayTitle").textContent = title;
    document.getElementById("overlayDot").style.background = color || "#10b981";
    document.getElementById("overlayBody").innerHTML = html;
    document.getElementById("glassOverlay").classList.add("open");
    if (window.lucide) lucide.createIcons();
  }
  function closeOverlay() {
    document.getElementById("glassOverlay").classList.remove("open");
    const ovWrap = document.getElementById("overlayTimerWrap");
    if (ovWrap) ovWrap.classList.add("hidden");
    if (activeQuiz && !activeQuiz.inFocus) activeQuiz = null;
  }

  /* COMPLETE Subject Modal with ALL buttons (chapters, filters, Start Quiz, Unsolved, Mistakes, Bookmarks, Timer, Add Time) */
  function openSubjectModal(subjectId) {
    const s = subjects.find(x => x.id === subjectId);
    if (!s) return;
    const secs = getStudySecondsBySubject("all")[s.id] || 0;
    const wrongCount = s.questions.filter(q => !!store.mistakes[q.id]).length;
    const bmCount = s.questions.filter(q => !!store.bookmarks[q.id]).length;
    const solvedCount = s.questions.filter(q => !!store.answers[q.id]).length;

    let selectedChIds = new Set(s.chapters.map(c => c.id));
    let selectedTags = new Set();
    let tagMode = "include"; // "include" | "exclude"
    let selectedUnsolvedOnly = false;
    let selectedTypes = new Set();
    const filterTags = ["ALL", "Unsolved", ...s.tags];
    const typeCounts = { mcq: 0, tf: 0, complete: 0, written: 0 };
    s.questions.forEach(q => {
      const qt = q.type || "mcq";
      if (typeCounts[qt] !== undefined) typeCounts[qt]++;
    });
    const TYPE_LABELS = {
      ALL: `All Types (${s.questions.length})`,
      mcq: `MCQ (${typeCounts.mcq})`,
      tf: `True / False (${typeCounts.tf})`,
      complete: `Complete (${typeCounts.complete})`,
      written: `Written (${typeCounts.written})`
    };
    const availableTypes = ["ALL", ...["mcq", "tf", "complete", "written"].filter(t => typeCounts[t] > 0)];

    function isTagActive(t) {
      if (t === "ALL") return !selectedUnsolvedOnly && selectedTags.size === 0;
      if (t === "Unsolved") return selectedUnsolvedOnly;
      return selectedTags.has(t);
    }
    function tagChipClass(t) {
      if (t === "ALL" || t === "Unsolved") return isTagActive(t) ? "active-chip" : "";
      if (!selectedTags.has(t)) return "";
      return tagMode === "exclude" ? "exclude-chip" : "active-chip";
    }
    function tagChipLabel(t) {
      const base = t === "Past Exams" ? "★ " + t : esc(t);
      if (t !== "ALL" && t !== "Unsolved" && tagMode === "exclude" && selectedTags.has(t)) return "✕ " + base;
      return base;
    }
    function computeMatchCount() {
      return s.chapters.filter(c => selectedChIds.has(c.id)).flatMap(c => c.questions).filter(q => {
        if (selectedTypes.size > 0 && !selectedTypes.has(q.type || "mcq")) return false;
        if (selectedUnsolvedOnly && !!store.answers[q.id]) return false;
        if (!matchesTagFilter(q, selectedTags, tagMode)) return false;
        return true;
      }).length;
    }
    function isTypeActive(t) {
      if (t === "ALL") return selectedTypes.size === 0;
      return selectedTypes.has(t);
    }

    function renderModalContent() {
      const matchCount = computeMatchCount();
      const modeHint = tagMode === "exclude"
        ? (selectedTags.size > 0 ? `All except: ${Array.from(selectedTags).join(", ")}` : "Tap tags to exclude")
        : "combine Unsolved + sources";
      const html = `
        <div class="flex flex-col gap-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="text-xs font-semibold uppercase tracking-wide" style="color: ${s.color};">${s.chapters.length} merged chapters · ${solvedCount} solved</div>
              <div class="text-2xl font-bold mt-0.5">${s.questions.length.toLocaleString()} Questions</div>
            </div>
            <div class="text-end">
              <div class="text-xs" style="color: var(--text-muted);">Time Logged</div>
              <div class="text-xl font-bold">${fmtDur(secs)}</div>
            </div>
          </div>

          <!-- Question Type Filter Chips (Multi-Select) -->
          ${availableTypes.length > 2 ? `
          <div>
            <div class="text-xs font-semibold mb-2" style="color: var(--text-muted);">Filter by Question Type <span class="opacity-60 font-normal">(multi-select)</span></div>
            <div class="flex flex-wrap gap-1.5" id="smTypeRow">
              ${availableTypes.map(t => `<button type="button" data-smtype="${esc(t)}" class="chip ${isTypeActive(t) ? "active-chip" : ""}">${esc(TYPE_LABELS[t])}</button>`).join("")}
            </div>
          </div>` : ""}

          <!-- Tag Filter Chips (Multi-Select + All Except) -->
          <div>
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div class="text-xs font-semibold" style="color: var(--text-muted);">
                Filter by Source / Status Tag
                <span class="opacity-75 font-normal" id="smTagHint" ${tagMode === "exclude" && selectedTags.size ? 'style="color:#e11d48;"' : ""}>(${esc(modeHint)}) · <span id="smMatchCount">${matchCount}</span> match</span>
              </div>
              <div class="tag-mode-toggle" id="smTagModeToggle" role="group" aria-label="Tag filter mode">
                <button type="button" class="tag-mode-btn ${tagMode === "include" ? "active" : ""}" data-smmode="include">Include</button>
                <button type="button" class="tag-mode-btn ${tagMode === "exclude" ? "active exclude-mode" : ""}" data-smmode="exclude">All except</button>
              </div>
            </div>
            <div class="flex flex-wrap gap-1.5" id="smTagRow">
              ${filterTags.map(t => `<button type="button" data-smtag="${esc(t)}" class="chip ${tagChipClass(t)}">${tagChipLabel(t)}</button>`).join("")}
            </div>
          </div>

          <!-- Merged Chapters Checklist -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-semibold" style="color: var(--text-muted);">Select Chapters</span>
              <div class="flex gap-2 text-xs">
                <button type="button" id="smSelAllBtn" class="font-semibold text-emerald-600 dark:text-emerald-400 bg-transparent border-none cursor-pointer">Select All</button>
                <button type="button" id="smSelNoneBtn" class="font-semibold bg-transparent border-none cursor-pointer" style="color: var(--text-muted);">None</button>
              </div>
            </div>
            <div class="flex flex-col gap-2" id="smChList">
              ${s.chapters.map(c => {
                const cSolved = c.questions.filter(q => !!store.answers[q.id]).length;
                const cNew = Math.max(0, c.questions.length - cSolved);
                const checked = selectedChIds.has(c.id) ? "checked" : "";
                return `
                  <label class="chapter-row">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <input type="checkbox" data-smch="${esc(c.id)}" ${checked} />
                      <span class="text-sm font-medium truncate">${esc(c.title)}</span>
                    </div>
                    <div class="flex items-center gap-1.5 flex-shrink-0">
                      <span class="unsolved-pill ${cNew === 0 ? "done" : ""}">${cNew === 0 ? "Done" : `${cNew} new`}</span>
                      <span class="text-xs font-semibold" style="color: var(--text-muted);">${cSolved}/${c.questions.length}</span>
                    </div>
                  </label>`;
              }).join("")}
            </div>
          </div>

          <!-- Question Count Selector -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-semibold" style="color: var(--text-muted);">Number of Questions</span>
              <span class="text-[11px] font-semibold" style="color: var(--accent);" id="smCountSummary">${(store.prefs.defaultQuizCount || 0) === 0 ? "All selected" : `${store.prefs.defaultQuizCount} Qs`}</span>
            </div>
            <div class="flex flex-wrap items-center gap-1.5" id="smCountRow">
              ${renderCountPickerHTML("sm", store.prefs.defaultQuizCount)}
            </div>
          </div>

          <!-- Primary Quiz Action Buttons -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
            <button type="button" id="smStartSelectedBtn" class="btn-coral py-2.5 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2">
              <i data-lucide="play" class="w-4 h-4 fill-current"></i>
              <span>Start Quiz (Selected)</span>
            </button>
            <button type="button" id="smUnsolvedBtn" class="btn-emerald py-2.5 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2">
              <i data-lucide="sparkles" class="w-4 h-4"></i>
              <span>Unsolved Only</span>
            </button>
            <button type="button" id="smMistakesBtn" class="btn-ghost py-2.5 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2" ${wrongCount === 0 ? "disabled style='opacity:.5;cursor:not-allowed;'" : ""}>
              <i data-lucide="alert-circle" class="w-4 h-4 text-rose-500"></i>
              <span>Mistakes Quiz (${wrongCount})</span>
            </button>
            <button type="button" id="smSavedBtn" class="btn-ghost py-2.5 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2" ${bmCount === 0 ? "disabled style='opacity:.5;cursor:not-allowed;'" : ""}>
              <i data-lucide="bookmark" class="w-4 h-4 text-cyan-500"></i>
              <span>Saved / Bookmarks (${bmCount})</span>
            </button>
          </div>

          <!-- Timer & Quick Add Time -->
          <div class="pt-3 border-t flex flex-wrap items-center justify-between gap-2" style="border-color: var(--border-subtle);">
            <button type="button" id="smOpenTimerBtn" class="btn-ghost px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5">
              <i data-lucide="timer" class="w-3.5 h-3.5"></i>
              <span>Open Study Timer</span>
            </button>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" data-smadd="15" class="chip font-semibold">+15m</button>
              <button type="button" data-smadd="30" class="chip font-semibold">+30m</button>
              <button type="button" data-smadd="60" class="chip font-semibold">+1h</button>
              <button type="button" data-smadd="120" class="chip font-semibold">+2h</button>
            </div>
          </div>
        </div>`;

      openOverlay(s.name, s.color, html);

      function filterPool(mode) {
        let pool = s.chapters.filter(c => selectedChIds.has(c.id)).flatMap(c => c.questions);
        if (mode === "mistakes") pool = s.questions.filter(q => !!store.mistakes[q.id]);
        else if (mode === "saved") pool = s.questions.filter(q => !!store.bookmarks[q.id]);
        else {
          if (selectedTypes.size > 0) pool = pool.filter(q => selectedTypes.has(q.type || "mcq"));
          if (selectedUnsolvedOnly || mode === "unsolved") pool = pool.filter(q => !store.answers[q.id]);
          if (!selectedTags.size) { /* all tags */ } else pool = pool.filter(q => matchesTagFilter(q, selectedTags, tagMode));
        }
        return pool;
      }

      document.querySelectorAll("#smTypeRow [data-smtype]").forEach(b => {
        b.onclick = () => {
          const t = b.dataset.smtype;
          if (t === "ALL") selectedTypes.clear();
          else if (selectedTypes.has(t)) selectedTypes.delete(t);
          else selectedTypes.add(t);
          renderModalContent();
        };
      });
      document.querySelectorAll("#smTagModeToggle [data-smmode]").forEach(b => {
        b.onclick = () => {
          const m = b.dataset.smmode;
          if (m !== tagMode) { tagMode = m; renderModalContent(); }
        };
      });
      document.querySelectorAll("#smTagRow [data-smtag]").forEach(b => {
        b.onclick = () => {
          const t = b.dataset.smtag;
          if (t === "ALL") { selectedTags.clear(); selectedUnsolvedOnly = false; }
          else if (t === "Unsolved") selectedUnsolvedOnly = !selectedUnsolvedOnly;
          else if (selectedTags.has(t)) selectedTags.delete(t);
          else selectedTags.add(t);
          renderModalContent();
        };
      });
      document.querySelectorAll("#smChList [data-smch]").forEach(chk => {
        chk.onchange = () => {
          if (chk.checked) selectedChIds.add(chk.dataset.smch);
          else selectedChIds.delete(chk.dataset.smch);
          const mcEl = document.getElementById("smMatchCount");
          if (mcEl) mcEl.textContent = computeMatchCount();
        };
      });
      document.getElementById("smSelAllBtn").onclick = () => {
        selectedChIds = new Set(s.chapters.map(c => c.id));
        renderModalContent();
      };
      document.getElementById("smSelNoneBtn").onclick = () => {
        selectedChIds = new Set();
        renderModalContent();
      };
      document.querySelectorAll("#smCountRow [data-smcount]").forEach(btn => {
        btn.onclick = () => {
          store.prefs.defaultQuizCount = Number(btn.dataset.smcount);
          saveStore();
          renderModalContent();
        };
      });
      const smCustomInput = document.getElementById("smCountCustom");
      if (smCustomInput) {
        smCustomInput.oninput = () => {
          const val = parseInt(smCustomInput.value, 10);
          if (val > 0) {
            store.prefs.defaultQuizCount = val;
            saveStore();
            document.querySelectorAll("#smCountRow [data-smcount]").forEach(b => b.classList.remove("active-chip"));
            const sumEl = document.getElementById("smCountSummary");
            if (sumEl) sumEl.textContent = `${val} Qs`;
          }
        };
      }

      document.getElementById("smStartSelectedBtn").onclick = () => {
        const fullPool = filterPool("selected");
        if (!fullPool.length) { showToast("No questions match your selection."); return; }
        const reqCount = Number(store.prefs.defaultQuizCount) || 0;
        const pool = applyQuestionLimit(fullPool, reqCount);
        if (reqCount > 0 && fullPool.length < reqCount) showToast(`Starting with all ${fullPool.length} available questions`);
        launchQuiz({
          title: s.name, color: s.color, subjectId: s.id, questions: pool, inFocus: false,
          meta: { chapterIds: Array.from(selectedChIds), tag: formatTagMetaLabel(selectedTags, tagMode, selectedUnsolvedOnly ? ["Unsolved"] : []), requestedCount: reqCount || 30 }
        });
      };
      document.getElementById("smUnsolvedBtn").onclick = () => {
        const fullPool = filterPool("unsolved");
        if (!fullPool.length) { showToast("All selected questions are already solved!"); return; }
        const reqCount = Number(store.prefs.defaultQuizCount) || 0;
        const pool = applyQuestionLimit(fullPool, reqCount);
        if (reqCount > 0 && fullPool.length < reqCount) showToast(`Starting with all ${fullPool.length} unsolved questions`);
        launchQuiz({
          title: `${s.short} · Unsolved`, color: s.color, subjectId: s.id, questions: pool, inFocus: false,
          meta: { chapterIds: Array.from(selectedChIds), tag: "Unsolved", requestedCount: reqCount || 30 }
        });
      };
      document.getElementById("smMistakesBtn").onclick = () => {
        const fullPool = filterPool("mistakes");
        if (!fullPool.length) return;
        const pool = applyQuestionLimit(fullPool, Number(store.prefs.defaultQuizCount) || 0);
        launchQuiz({ title: `${s.short} · Mistakes`, color: "#f43f5e", subjectId: s.id, questions: pool, inFocus: false, meta: { chapterIds: Array.from(selectedChIds), tag: "Wrong", requestedCount: 30 } });
      };
      document.getElementById("smSavedBtn").onclick = () => {
        const fullPool = filterPool("saved");
        if (!fullPool.length) return;
        const pool = applyQuestionLimit(fullPool, Number(store.prefs.defaultQuizCount) || 0);
        launchQuiz({ title: `${s.short} · Saved`, color: "#06b6d4", subjectId: s.id, questions: pool, inFocus: false, meta: { chapterIds: Array.from(selectedChIds), tag: "Bookmarked", requestedCount: 30 } });
      };
      document.getElementById("smOpenTimerBtn").onclick = () => {
        store.prefs.timerSubjectId = s.id;
        saveStore();
        closeOverlay();
        switchView("timer");
        renderTimerUI();
      };
      document.querySelectorAll("[data-smadd]").forEach(b => {
        b.onclick = () => {
          logStudySeconds(s.id, Number(b.dataset.smadd) * 60, "Manual entry", "manual");
          openSubjectModal(s.id);
        };
      });
    }

    renderModalContent();
  }

  /* Add Manual Time Modal */
  function openAddTimeModal(presetSubjId) {
    const defSub = presetSubjId || store.prefs.timerSubjectId || "pathology";
    openOverlay("Add Study Time", "#10b981", `
      <form id="addTimeForm" class="flex flex-col gap-4">
        <label class="flex flex-col gap-1.5 text-xs font-semibold">
          Subject
          <select id="atSubject" class="px-3 py-2.5 rounded-xl border text-sm font-normal outline-none" style="border-color: var(--border-subtle); background: var(--bg-surface); color: var(--text-primary);">
            ${Object.keys(SUBJECT_META).map(id => `<option value="${id}" ${id === defSub ? "selected" : ""}>${SUBJECT_META[id].name}</option>`).join("")}
          </select>
        </label>
        <div class="flex flex-wrap gap-2">
          <button type="button" data-qadd="15" class="chip font-semibold">+15 min</button>
          <button type="button" data-qadd="30" class="chip font-semibold">+30 min</button>
          <button type="button" data-qadd="60" class="chip font-semibold">+1 hour</button>
          <button type="button" data-qadd="120" class="chip font-semibold">+2 hours</button>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <label class="flex flex-col gap-1.5 text-xs font-semibold">
            Hours
            <input id="atHours" type="number" min="0" max="24" value="0" class="px-3 py-2.5 rounded-xl border text-sm font-normal outline-none" style="border-color: var(--border-subtle); background: var(--bg-surface); color: var(--text-primary);" />
          </label>
          <label class="flex flex-col gap-1.5 text-xs font-semibold">
            Minutes
            <input id="atMins" type="number" min="0" max="59" value="30" class="px-3 py-2.5 rounded-xl border text-sm font-normal outline-none" style="border-color: var(--border-subtle); background: var(--bg-surface); color: var(--text-primary);" />
          </label>
        </div>
        <label class="flex flex-col gap-1.5 text-xs font-semibold">
          Note (optional)
          <input id="atNote" type="text" placeholder="e.g. Lecture / Ch. 5 revision" class="px-3 py-2.5 rounded-xl border text-sm font-normal outline-none" style="border-color: var(--border-subtle); background: var(--bg-surface); color: var(--text-primary);" />
        </label>
        <button type="submit" class="btn-emerald py-2.5 text-sm font-semibold">Save Study Time</button>
      </form>
    `);
    document.querySelectorAll("[data-qadd]").forEach(b => {
      b.onclick = () => {
        const tot = Number(b.dataset.qadd);
        document.getElementById("atHours").value = Math.floor(tot / 60);
        document.getElementById("atMins").value = tot % 60;
      };
    });
    document.getElementById("addTimeForm").onsubmit = e => {
      e.preventDefault();
      const subj = document.getElementById("atSubject").value;
      const hrs = Number(document.getElementById("atHours").value) || 0;
      const mins = Number(document.getElementById("atMins").value) || 0;
      const totalSecs = (hrs * 60 + mins) * 60;
      if (totalSecs <= 0) { showToast("Enter a positive duration"); return; }
      logStudySeconds(subj, totalSecs, document.getElementById("atNote").value.trim(), "manual");
      closeOverlay();
    };
  }

  /* Quiz Engine (renders inside either glass overlay OR fullscreen Focus Mode!) */
  function startQuickQuiz() {
    const all = Object.values(questionsById);
    if (!all.length) { showToast("No questions loaded."); return; }
    const unsolved = all.filter(q => !store.answers[q.id]);
    const pool = (unsolved.length ? unsolved : all).slice(0, 30);
    launchQuiz({ title: "Quick Quiz", color: "#10b981", subjectId: pool[0].subjectId, questions: pool, inFocus: false });
  }

  function launchQuiz({ title, color, subjectId, questions, inFocus, meta = null }) {
    if (!questions || !questions.length) { showToast("No matching questions."); return; }
    activeQuiz = {
      title, color, subjectId, questions, idx: 0, showExp: false, inFocus: !!inFocus,
      startTs: Date.now(), streak: store.globalStreak || 0, bestStreak: store.globalStreak || 0,
      showReport: false, reportMode: null, reportSuggested: null,
      sessionWrongIds: [], sessionCorrectIds: [],
      meta, summaryShown: false
    };
    persistActiveSession();
    if (inFocus) {
      document.getElementById("focusTimerStage").classList.add("hidden");
      document.getElementById("focusQuizStage").classList.remove("hidden");
      renderTimerUI();
      renderActiveQuiz();
    } else {
      openOverlay(title, color, `<div id="overlayQuizMount"></div>`);
      renderTimerUI();
      renderActiveQuiz();
    }
  }

  function renderActiveQuiz() {
    if (!activeQuiz) return;
    const mount = activeQuiz.inFocus
      ? document.getElementById("focusQuizBody")
      : document.getElementById("overlayQuizMount");
    if (!mount) return;

    const q = activeQuiz.questions[activeQuiz.idx];
    const m = SUBJECT_META[q.subjectId] || SUBJECT_META.pathology;
    const prev = store.answers[q.id];
    const isBm = !!store.bookmarks[q.id];
    const isRep = !!store.reported[q.id];

    mount.innerHTML = `
      <div class="flex flex-col gap-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="chip font-semibold">Q ${activeQuiz.idx + 1} / ${activeQuiz.questions.length}</span>
            <span class="chip" style="border-color:${m.color}44; color:${m.color};">${m.short}</span>
            ${q.type && q.type !== "mcq" ? `<span class="chip font-semibold" style="background:rgba(99,102,241,0.12); color:#4f46e5; border-color:rgba(99,102,241,0.35);">${q.type === "tf" ? "True / False" : q.type === "complete" ? "Complete" : "Written"}</span>` : ""}
            ${q.tags.map(t => {
              const cls = t === "Past Exams" ? "badge-past" : t === "Senny" ? "badge-senny" : t === "Dr. El-Nemr" ? "badge-elnemr" : "";
              return `<span class="chip ${cls}">${t === "Past Exams" ? "★ " + t : esc(t)}</span>`;
            }).join("")}
          </div>
          <div class="flex items-center gap-1.5">
            ${(store.globalStreak || 0) >= 2 ? `<span class="chip font-bold streak-pill-live" style="background:rgba(16,185,129,0.14); color:#059669; border-color:rgba(16,185,129,0.35);">🔥 ${store.globalStreak}</span>` : ""}
            <button type="button" id="qzSoundBtn" class="chip font-semibold" title="Toggle celebration sound">${store.prefs.soundMuted ? "🔇" : "🔔"}</button>
            <button type="button" id="qzNoteBtn" class="chip inline-flex items-center gap-1 font-semibold" title="Personal note (auto-bookmarks on save)">
              <span>📝 Note</span>${store.notes[q.id] ? `<span class="note-dot"></span>` : ""}
            </button>
            <button type="button" id="qzBmBtn" class="chip inline-flex items-center gap-1 font-semibold">
              <i data-lucide="bookmark" class="w-3.5 h-3.5 ${isBm ? "fill-current text-cyan-500" : ""}"></i>
              <span>${isBm ? "Saved" : "Save"}</span>
            </button>
            <button type="button" id="qzRepBtn" class="chip inline-flex items-center gap-1 font-semibold" title="Report issue with this question" ${isRep ? 'style="border-color:rgba(244,63,94,0.5); color:#e11d48;"' : ""}>
              <span>${isRep ? (store.reported[q.id]?.type === "not_in_curriculum" ? "⚑ Out of Scope" : store.reported[q.id]?.type === "wrong_answer" ? `⚑ Ans: ${esc(q.options[store.reported[q.id]?.suggestedAnswer]?.key || "?")}` : "⚑ Reported") : "⚑ Report"}</span>
            </button>
          </div>
        </div>

        <div class="text-xs font-medium" style="color: var(--text-muted);">${esc(q.chapterTitle)}${q.topic ? ` · ${esc(q.topic)}` : ""}</div>
        <div class="text-base font-semibold leading-relaxed">${highlightNeg(q.stem)}</div>
        ${q.image ? `<div class="my-2.5"><img src="${esc(q.image)}" alt="Question figure" class="max-w-full rounded-xl border" style="max-height:320px;object-fit:contain;background:#fff;padding:6px;border-color:var(--border-subtle);" loading="lazy"></div>` : ""}

        ${q.isOpenEnded ? `
          ${q.options.length ? `
            <div class="flex flex-col gap-1.5 p-3 rounded-xl border text-xs leading-relaxed" style="background: var(--bg-surface); border-color: var(--border-subtle);">
              ${q.options.map(opt => `<div><strong>${esc(opt.key)}.</strong> ${esc(opt.text)}</div>`).join("")}
            </div>` : ""}
          ${!(prev || activeQuiz.showExp) ? `
            <button type="button" id="qzShowModelBtn" class="btn-emerald py-2.5 px-4 text-sm font-semibold self-start inline-flex items-center gap-2">
              <i data-lucide="eye" class="w-4 h-4"></i>
              <span>Show Model Answer</span>
            </button>` : `
            <div class="p-3.5 rounded-xl text-xs leading-relaxed border" style="background: ${prev ? (prev.correct ? "rgba(16,185,129,0.10)" : "rgba(244,63,94,0.10)") : "var(--bg-surface)"}; border-color: ${prev ? (prev.correct ? "rgba(16,185,129,0.35)" : "rgba(244,63,94,0.35)") : "var(--border-subtle)"}; white-space: pre-line;">
              <strong class="block mb-1">${prev ? (prev.correct ? "✓ Marked Got It — Model Answer:" : "✗ Marked Missed — Model Answer:") : "Model Answer:"}</strong>${q.explanation ? esc(q.explanation) : "No model answer recorded for this item."}
            </div>
            ${!prev ? `
              <div class="flex flex-wrap gap-2">
                <button type="button" id="qzSelfGotBtn" class="btn-emerald py-2 px-4 text-xs font-semibold flex-1">✓ Got it right</button>
                <button type="button" id="qzSelfMissBtn" class="btn-coral py-2 px-4 text-xs font-semibold flex-1">✗ Missed it</button>
              </div>` : ""}`}
        ` : `
          <div class="flex flex-col gap-2" id="qzOptions">
            ${q.options.map((opt, i) => {
              let cls = "quiz-opt";
              if (prev) {
                if (i === q.answer) cls += " correct";
                else if (i === prev.selected && !prev.correct) cls += " wrong";
              }
              return `<button type="button" data-qopt="${i}" class="${cls}" ${prev ? "disabled" : ""}>
                <span class="quiz-key">${esc(opt.key)}</span>
                <span>${esc(opt.text)}</span>
              </button>`;
            }).join("")}
          </div>

          ${(prev || activeQuiz.showExp) ? `
            <div class="p-3.5 rounded-xl text-xs leading-relaxed border" style="background: ${prev ? (prev.correct ? "rgba(16,185,129,0.10)" : "rgba(244,63,94,0.10)") : "var(--bg-surface)"}; border-color: ${prev ? (prev.correct ? "rgba(16,185,129,0.35)" : "rgba(244,63,94,0.35)") : "var(--border-subtle)"}; white-space: pre-line;">
              ${prev ? `<strong>${prev.correct ? "Correct!" : `Wrong — Answer: ${esc(q.options[q.answer]?.key)}.`}</strong> ` : ""}
              ${q.explanation ? esc(q.explanation) : "No explanation recorded for this item."}
            </div>` : ""}
        `}

        ${activeQuiz.showReport ? `
          <div class="report-panel flex flex-col gap-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-rose-600 dark:text-rose-400">⚑ Report Question</span>
              <button type="button" id="qzRepCloseBtn" class="text-xs bg-transparent border-none cursor-pointer" style="color: var(--text-muted);">✕</button>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" id="qzRepCurriculumBtn" class="btn-ghost px-3 py-2 text-xs font-semibold flex-1">
                ${store.prefs.lang === "ar" ? "مش في المنهج" : "Not in curriculum"}
              </button>
              <button type="button" id="qzRepWrongAnsBtn" class="btn-ghost px-3 py-2 text-xs font-semibold flex-1" ${activeQuiz.reportMode === "wrong_answer" ? 'style="border-color:#f43f5e; color:#e11d48;"' : ""}>
                ${store.prefs.lang === "ar" ? "الإجابة غلط" : "Wrong answer key"}
              </button>
            </div>
            ${activeQuiz.reportMode === "wrong_answer" ? `
              <div class="flex flex-col gap-2 pt-1 border-t" style="border-color: var(--border-subtle);">
                <div class="text-[11.5px] font-semibold" style="color: var(--text-muted);">${store.prefs.lang === "ar" ? "اختار الإجابة الصح:" : "Select the correct option:"}</div>
                <div class="flex flex-wrap gap-1.5" id="qzRepOptRow">
                  ${q.options.map((opt, idx) => `<button type="button" data-repopt="${idx}" class="report-opt-chip ${activeQuiz.reportSuggested === idx ? "selected" : ""}">${esc(opt.key)}</button>`).join("")}
                </div>
                <input id="qzRepNoteInput" dir="auto" type="text" class="q-note-textarea" style="min-height:36px; padding:6px 10px;" placeholder="${store.prefs.lang === "ar" ? "سبب اختيارك (اختياري)..." : "Short reason (optional)..."}" value="${esc(store.reported[q.id]?.note || "")}" />
                <div class="flex items-center justify-end gap-2">
                  <button type="button" id="qzRepSubmitWrongBtn" class="btn-coral px-3.5 py-1.5 text-xs font-semibold">${store.prefs.lang === "ar" ? "إرسال التبليغ" : "Submit Report"}</button>
                </div>
              </div>` : ""}
            ${isRep ? `
              <div class="flex justify-end pt-1 border-t" style="border-color: var(--border-subtle);">
                <button type="button" id="qzRepRemoveBtn" class="text-xs font-semibold text-rose-500 bg-transparent border-none cursor-pointer">${store.prefs.lang === "ar" ? "إزالة التبليغ" : "Remove Report"}</button>
              </div>` : ""}
          </div>` : ""}

        ${activeQuiz.showNote ? `
          <div class="q-note-box flex flex-col gap-2">
            <div class="flex items-center justify-between text-xs font-semibold">
              <span>📝 Personal Note</span>
              <span class="text-[10.5px]" style="color: var(--text-muted);">Auto-saves to Bookmarks</span>
            </div>
            <textarea id="qzNoteInput" dir="auto" class="q-note-textarea" placeholder="اكتب ملاحظتك أو مفتاح الحفظ هنا... (e.g. side effect or exam trap)">${esc(store.notes[q.id] || "")}</textarea>
            <div class="flex items-center justify-end gap-2">
              ${store.notes[q.id] ? `<button type="button" id="qzNoteDelBtn" class="btn-ghost px-3 py-1.5 text-xs font-semibold text-rose-500">Delete</button>` : ""}
              <button type="button" id="qzNoteSaveBtn" class="btn-emerald px-3.5 py-1.5 text-xs font-semibold">Save Note</button>
            </div>
          </div>` : (store.notes[q.id] ? `
          <div class="q-note-display" dir="auto"><strong>📝 Note:</strong> ${esc(store.notes[q.id])}</div>` : "")}

        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style="border-color: var(--border-subtle);">
          <div class="flex items-center gap-2">
            <button type="button" id="qzPrevBtn" class="btn-ghost px-3.5 py-2 text-xs font-semibold" ${activeQuiz.idx === 0 ? "disabled style='opacity:.4;'" : ""}>← Prev</button>
            <button type="button" id="qzResetBtn" class="btn-ghost px-3 py-2 text-xs font-semibold" title="Shortcut: R">Reset Q</button>
            <button type="button" id="qzExpBtn" class="btn-ghost px-3 py-2 text-xs font-semibold" title="Shortcut: E">${activeQuiz.showExp ? "Hide" : "Show"} Exp</button>
          </div>
          <button type="button" id="qzNextBtn" class="btn-emerald px-4 py-2 text-xs font-semibold">${activeQuiz.idx < activeQuiz.questions.length - 1 ? "Next →" : "Finish"}</button>
        </div>
        <div class="text-[11px] text-center" style="color: var(--text-muted);">Shortcuts: 1–5 answer · Enter/Space next · ← / → nav · R reset · E exp · B bookmark</div>
      </div>`;

    if (window.lucide) lucide.createIcons();

    mount.querySelectorAll("[data-qopt]").forEach(btn => {
      btn.onclick = () => pickQuizOption(Number(btn.dataset.qopt));
    });
    const showModelBtn = document.getElementById("qzShowModelBtn");
    if (showModelBtn) showModelBtn.onclick = () => {
      activeQuiz.showExp = true;
      renderActiveQuiz();
    };
    const selfGotBtn = document.getElementById("qzSelfGotBtn");
    if (selfGotBtn) selfGotBtn.onclick = () => gradeOpenEnded(true);
    const selfMissBtn = document.getElementById("qzSelfMissBtn");
    if (selfMissBtn) selfMissBtn.onclick = () => gradeOpenEnded(false);
    const soundBtn = document.getElementById("qzSoundBtn");
    if (soundBtn) soundBtn.onclick = () => {
      store.prefs.soundMuted = !store.prefs.soundMuted;
      saveStore();
      renderActiveQuiz();
      showToast(store.prefs.soundMuted ? "Celebration sound muted" : "Celebration sound on");
    };
    const noteBtn = document.getElementById("qzNoteBtn");
    if (noteBtn) noteBtn.onclick = () => {
      activeQuiz.showNote = !activeQuiz.showNote;
      renderActiveQuiz();
      if (activeQuiz.showNote) {
        const ta = document.getElementById("qzNoteInput");
        if (ta) ta.focus();
      }
    };
    const noteSaveBtn = document.getElementById("qzNoteSaveBtn");
    if (noteSaveBtn) noteSaveBtn.onclick = () => {
      const val = (document.getElementById("qzNoteInput")?.value || "").trim();
      if (val) {
        store.notes[q.id] = val;
        store.bookmarks[q.id] = true;
        showToast("Note saved & question bookmarked");
      } else {
        delete store.notes[q.id];
        showToast("Note cleared");
      }
      saveStore();
      activeQuiz.showNote = false;
      renderSnapshotAndBars();
      renderActiveQuiz();
    };
    const noteDelBtn = document.getElementById("qzNoteDelBtn");
    if (noteDelBtn) noteDelBtn.onclick = () => {
      delete store.notes[q.id];
      saveStore();
      activeQuiz.showNote = false;
      renderActiveQuiz();
      showToast("Note deleted");
    };
    document.getElementById("qzBmBtn").onclick = () => toggleQuizBookmark();
    document.getElementById("qzRepBtn").onclick = () => {
      activeQuiz.showReport = !activeQuiz.showReport;
      activeQuiz.reportMode = store.reported[q.id]?.type === "wrong_answer" ? "wrong_answer" : null;
      activeQuiz.reportSuggested = typeof store.reported[q.id]?.suggestedAnswer === "number" ? store.reported[q.id].suggestedAnswer : null;
      renderActiveQuiz();
    };
    const repClose = document.getElementById("qzRepCloseBtn");
    if (repClose) repClose.onclick = () => { activeQuiz.showReport = false; renderActiveQuiz(); };
    const repCurr = document.getElementById("qzRepCurriculumBtn");
    if (repCurr) repCurr.onclick = () => {
      store.reported[q.id] = { type: "not_in_curriculum", ts: Date.now(), subjectId: q.subjectId };
      saveStore();
      activeQuiz.showReport = false;
      activeQuiz.reportMode = null;
      renderActiveQuiz();
      showToast(store.prefs.lang === "ar" ? "شكراً! تم تسجيل إن السؤال مش في المنهج" : "Thanks! Marked as not in curriculum");
    };
    const repWrong = document.getElementById("qzRepWrongAnsBtn");
    if (repWrong) repWrong.onclick = () => {
      activeQuiz.reportMode = "wrong_answer";
      renderActiveQuiz();
    };
    mount.querySelectorAll("[data-repopt]").forEach(btn => {
      btn.onclick = () => {
        activeQuiz.reportSuggested = Number(btn.dataset.repopt);
        mount.querySelectorAll("[data-repopt]").forEach(b => b.classList.toggle("selected", b === btn));
      };
    });
    const repSubmitWrong = document.getElementById("qzRepSubmitWrongBtn");
    if (repSubmitWrong) repSubmitWrong.onclick = () => {
      if (activeQuiz.reportSuggested === null || activeQuiz.reportSuggested === undefined) {
        showToast(store.prefs.lang === "ar" ? "اختار الإجابة الصح الأول" : "Pick the correct option first");
        return;
      }
      const note = (document.getElementById("qzRepNoteInput")?.value || "").trim();
      store.reported[q.id] = { type: "wrong_answer", suggestedAnswer: activeQuiz.reportSuggested, note, ts: Date.now(), subjectId: q.subjectId };
      saveStore();
      activeQuiz.showReport = false;
      activeQuiz.reportMode = null;
      renderActiveQuiz();
      const key = q.options[activeQuiz.reportSuggested]?.key || "";
      showToast(store.prefs.lang === "ar" ? `شكراً! تم حفظ اقتراح الإجابة (${key})` : `Thanks! Saved suggested answer (${key})`);
    };
    const repRemove = document.getElementById("qzRepRemoveBtn");
    if (repRemove) repRemove.onclick = () => {
      delete store.reported[q.id];
      saveStore();
      activeQuiz.showReport = false;
      activeQuiz.reportMode = null;
      renderActiveQuiz();
      showToast("Report removed");
    };
    document.getElementById("qzPrevBtn").onclick = () => { if (activeQuiz.idx > 0) { activeQuiz.idx--; activeQuiz.showExp = false; persistActiveSession(); renderActiveQuiz(); } };
    document.getElementById("qzNextBtn").onclick = () => {
      if (activeQuiz.idx < activeQuiz.questions.length - 1) { activeQuiz.idx++; activeQuiz.showExp = false; persistActiveSession(); renderActiveQuiz(); }
      else finishActiveQuiz();
    };
    document.getElementById("qzResetBtn").onclick = () => { delete store.answers[q.id]; saveStore(); renderActiveQuiz(); };
    document.getElementById("qzExpBtn").onclick = () => { activeQuiz.showExp = !activeQuiz.showExp; renderActiveQuiz(); };
  }

  function pickQuizOption(optIdx) {
    if (!activeQuiz) return;
    const q = activeQuiz.questions[activeQuiz.idx];
    if (!q || store.answers[q.id] || optIdx < 0 || optIdx >= q.options.length) return;
    const correct = optIdx === q.answer;
    store.answers[q.id] = { selected: optIdx, correct, ts: Date.now() };
    const today = todayKey();
    store.activity[today] = (Number(store.activity[today]) || 0) + 1;
    if (correct) {
      store.globalStreak = (store.globalStreak || 0) + 1;
      store.bestGlobalStreak = Math.max(store.bestGlobalStreak || 0, store.globalStreak);
      activeQuiz.streak = store.globalStreak;
      activeQuiz.bestStreak = Math.max(activeQuiz.bestStreak || 0, activeQuiz.streak);
      if (!activeQuiz.sessionCorrectIds.includes(q.id)) activeQuiz.sessionCorrectIds.push(q.id);
      if (activeQuiz.streak % 5 === 0) showStreakToast(activeQuiz.streak);
      if (store.mistakes[q.id]) {
        store.resolvedMistakes[q.id] = { count: store.mistakes[q.id], resolvedAt: Date.now() };
        delete store.mistakes[q.id];
      }
    } else {
      store.globalStreak = 0;
      activeQuiz.streak = 0;
      if (!activeQuiz.sessionWrongIds.includes(q.id)) activeQuiz.sessionWrongIds.push(q.id);
      store.mistakes[q.id] = (Number(store.mistakes[q.id]) || 0) + 1;
    }
    persistActiveSession();
    renderSnapshotAndBars();
    renderHeatmap();
    renderActiveQuiz();
  }

  function gradeOpenEnded(correct) {
    if (!activeQuiz) return;
    const q = activeQuiz.questions[activeQuiz.idx];
    if (!q || !q.isOpenEnded || store.answers[q.id]) return;
    store.answers[q.id] = { selected: correct ? 1 : 0, correct: !!correct, ts: Date.now() };
    activeQuiz.showExp = true;
    if (correct) {
      store.globalStreak = (Number(store.globalStreak) || 0) + 1;
      activeQuiz.streak++;
      if (!activeQuiz.sessionCorrectIds.includes(q.id)) activeQuiz.sessionCorrectIds.push(q.id);
      if (activeQuiz.streak % 5 === 0) showStreakToast(activeQuiz.streak);
      if (store.mistakes[q.id]) {
        store.resolvedMistakes[q.id] = { count: store.mistakes[q.id], resolvedAt: Date.now() };
        delete store.mistakes[q.id];
      }
    } else {
      store.globalStreak = 0;
      activeQuiz.streak = 0;
      if (!activeQuiz.sessionWrongIds.includes(q.id)) activeQuiz.sessionWrongIds.push(q.id);
      store.mistakes[q.id] = (Number(store.mistakes[q.id]) || 0) + 1;
    }
    persistActiveSession();
    renderSnapshotAndBars();
    renderHeatmap();
    renderActiveQuiz();
  }

  function toggleQuizBookmark() {
    if (!activeQuiz) return;
    const q = activeQuiz.questions[activeQuiz.idx];
    const adding = !store.bookmarks[q.id];
    if (adding) store.bookmarks[q.id] = true;
    else delete store.bookmarks[q.id];
    saveStore();
    renderSnapshotAndBars();
    renderActiveQuiz();
    if (adding) {
      const bmBtn = document.getElementById("qzBmBtn");
      if (bmBtn) {
        bmBtn.classList.remove("bm-anim-save");
        void bmBtn.offsetWidth;
        bmBtn.classList.add("bm-anim-save");
      }
    }
  }

  function finishActiveQuiz() {
    if (!activeQuiz) return;
    const elapsedSec = Math.max(0, Math.round((Date.now() - activeQuiz.startTs) / 1000));
    if (elapsedSec >= 10 && !activeQuiz.inFocus) {
      logStudySeconds(activeQuiz.subjectId, elapsedSec, `Quiz: ${activeQuiz.title}`, "quiz");
    }
    store.activeSession = null;
    saveStore();

    const mount = activeQuiz.inFocus
      ? document.getElementById("focusQuizBody")
      : document.getElementById("overlayQuizMount");
    if (!mount) {
      const wasFocus = activeQuiz.inFocus;
      activeQuiz = null;
      if (wasFocus) {
        document.getElementById("focusQuizStage").classList.add("hidden");
        document.getElementById("focusTimerStage").classList.remove("hidden");
      } else closeOverlay();
      renderAll();
      return;
    }

    const total = activeQuiz.questions.length;
    const sessionAnswers = activeQuiz.questions.map(q => ({ q, a: store.answers[q.id] })).filter(x => !!x.a);
    const correctCount = sessionAnswers.filter(x => x.a.correct).length;
    const wrongQs = sessionAnswers.filter(x => !x.a.correct).map(x => x.q);
    const wrongCount = wrongQs.length;
    const accuracy = sessionAnswers.length ? Math.round((correctCount / sessionAnswers.length) * 100) : 0;
    const bestStreak = activeQuiz.bestStreak || 0;
    const highScore = accuracy >= 80 && sessionAnswers.length >= 3;

    // Find remaining UNSOLVED questions from the same chapter selection
    const s = subjects.find(x => x.id === activeQuiz.subjectId);
    const chIds = (activeQuiz.meta && Array.isArray(activeQuiz.meta.chapterIds) && activeQuiz.meta.chapterIds.length)
      ? new Set(activeQuiz.meta.chapterIds)
      : null;
    let remainingNew = [];
    if (s) {
      const scope = chIds ? s.chapters.filter(c => chIds.has(c.id)).flatMap(c => c.questions) : s.questions;
      remainingNew = scope.filter(q => !store.answers[q.id]);
    }
    const batchTarget = (activeQuiz.meta && activeQuiz.meta.requestedCount) || Number(store.prefs.defaultQuizCount) || 30;
    const nextBatchCount = remainingNew.length ? Math.min(batchTarget, remainingNew.length) : 0;
    const isAr = store.prefs.lang === "ar";
    const headline = highScore
      ? (isAr ? `أداء ممتاز! جبت ${accuracy}%` : `Awesome score! ${accuracy}%`)
      : (isAr ? `خلصت الجلسة — ${accuracy}%` : `Session Complete — ${accuracy}%`);
    const recLine = highScore && nextBatchCount > 0
      ? (isAr ? `جاهز تكمل كمان ${nextBatchCount} سؤال جديد من نفس الشابتر؟` : `Ready for ${nextBatchCount} more new questions from the same chapter?`)
      : (remainingNew.length === 0
          ? (isAr ? "ممتاز! خلصت كل الأسئلة الجديدة في الشابتر ده." : "All new questions in this chapter are finished!")
          : (isAr ? `متاح لسه ${remainingNew.length} سؤال جديد في نفس الشابتر.` : `${remainingNew.length} new questions remain in this chapter.`));

    activeQuiz.summaryShown = true;
    const ctxRef = activeQuiz;
    renderAll();

    mount.innerHTML = `
      <div class="flex flex-col gap-5 text-center py-2">
        <div class="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center text-2xl" style="background: ${highScore ? "rgba(16,185,129,0.16)" : "rgba(6,182,212,0.14)"};">
          ${highScore ? "🏆" : "📊"}
        </div>
        <div>
          <h3 class="text-xl font-bold">${headline}</h3>
          <p class="text-xs sm:text-sm mt-1.5" style="color: var(--text-muted);">${recLine}</p>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div class="summary-stat-box">
            <div class="text-lg font-bold text-emerald-500">${correctCount}</div>
            <div class="text-[11px]" style="color: var(--text-muted);">Correct</div>
          </div>
          <div class="summary-stat-box">
            <div class="text-lg font-bold text-rose-500">${wrongCount}</div>
            <div class="text-[11px]" style="color: var(--text-muted);">Wrong</div>
          </div>
          <div class="summary-stat-box">
            <div class="text-lg font-bold">🔥 ${bestStreak}</div>
            <div class="text-[11px]" style="color: var(--text-muted);">Best Streak</div>
          </div>
          <div class="summary-stat-box">
            <div class="text-lg font-bold tabular-nums">${fmtHHMMSS(elapsedSec)}</div>
            <div class="text-[11px]" style="color: var(--text-muted);">Time (${sessionAnswers.length}/${total})</div>
          </div>
        </div>

        <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
          ${nextBatchCount > 0 ? `
            <button type="button" id="sumNextNewBtn" class="btn-emerald flex-1 py-2.5 px-4 text-sm font-semibold">
              ${nextBatchCount} New Qs (Same Chapter)
            </button>` : `
            <button type="button" id="sumChooseOtherBtn" class="btn-emerald flex-1 py-2.5 px-4 text-sm font-semibold">
              Choose Another Chapter
            </button>`}
          <button type="button" id="sumReviewWrongBtn" class="btn-ghost flex-1 py-2.5 px-4 text-sm font-semibold" ${wrongCount === 0 ? "disabled style='opacity:.45;cursor:not-allowed;'" : ""}>
            Review Mistakes (${wrongCount})
          </button>
          <button type="button" id="sumChangeChBtn" class="btn-coral flex-1 py-2.5 px-4 text-sm font-semibold">
            Change Chapter
          </button>
        </div>
      </div>`;

    if (window.lucide) lucide.createIcons();

    const nextNewBtn = document.getElementById("sumNextNewBtn");
    if (nextNewBtn) {
      nextNewBtn.onclick = () => {
        const pool = remainingNew.slice(0, nextBatchCount);
        launchQuiz({ title: `${s ? s.short : "Quiz"} · New`, color: ctxRef.color, subjectId: ctxRef.subjectId, questions: pool, inFocus: ctxRef.inFocus, meta: ctxRef.meta });
      };
    }
    const otherBtn = document.getElementById("sumChooseOtherBtn");
    const changeBtn = document.getElementById("sumChangeChBtn");
    const goChange = () => {
      if (ctxRef.inFocus) {
        activeQuiz = null;
        document.getElementById("focusQuizStage").classList.add("hidden");
        document.getElementById("focusTimerStage").classList.remove("hidden");
        focusPickerOpen = true;
        document.getElementById("focusPickerPanel").classList.add("open");
        populateFocusPicker(ctxRef.subjectId);
      } else {
        activeQuiz = null;
        openSubjectModal(ctxRef.subjectId);
      }
    };
    if (otherBtn) otherBtn.onclick = goChange;
    if (changeBtn) changeBtn.onclick = goChange;

    document.getElementById("sumReviewWrongBtn").onclick = () => {
      if (!wrongQs.length) return;
      launchQuiz({ title: "Session Mistakes", color: "#f43f5e", subjectId: ctxRef.subjectId, questions: wrongQs, inFocus: ctxRef.inFocus, meta: ctxRef.meta });
    };
  }

  /* Exam Modal */
  function openExamModal() {
    openOverlay("Configure Exam Countdown", "#f97352", `
      <form id="examForm" class="flex flex-col gap-4">
        <label class="flex flex-col gap-1.5 text-xs font-semibold">
          Exam Name
          <input id="examNameInput" type="text" value="${esc(store.exam.name || "")}" required class="px-3 py-2.5 rounded-xl border text-sm font-normal outline-none" style="border-color: var(--border-subtle); background: var(--bg-surface); color: var(--text-primary);" />
        </label>
        <label class="flex flex-col gap-1.5 text-xs font-semibold">
          Subject
          <select id="examSubjectInput" class="px-3 py-2.5 rounded-xl border text-sm font-normal outline-none" style="border-color: var(--border-subtle); background: var(--bg-surface); color: var(--text-primary);">
            ${Object.keys(SUBJECT_META).map(id => `<option value="${id}" ${id === store.exam.subjectId ? "selected" : ""}>${SUBJECT_META[id].name}</option>`).join("")}
          </select>
        </label>
        <label class="flex flex-col gap-1.5 text-xs font-semibold">
          Exam Date
          <input id="examDateInput" type="date" value="${esc(store.exam.date || "")}" required class="px-3 py-2.5 rounded-xl border text-sm font-normal outline-none" style="border-color: var(--border-subtle); background: var(--bg-surface); color: var(--text-primary);" />
        </label>
        <button type="submit" class="btn-coral py-2.5 text-sm font-semibold">Save Countdown</button>
      </form>
    `);
    document.getElementById("examForm").onsubmit = e => {
      e.preventDefault();
      store.exam = {
        name: document.getElementById("examNameInput").value.trim(),
        subjectId: document.getElementById("examSubjectInput").value,
        date: document.getElementById("examDateInput").value
      };
      pushNotif("alert", `Exam countdown set: ${store.exam.name} (${store.exam.date}).`);
      saveStore();
      renderAll();
      closeOverlay();
      showToast("Exam countdown updated");
    };
  }

  /* Quick Search Modal */
  function openSearchModal() {
    openOverlay("Quick Command Search", "#06b6d4", `
      <div class="flex flex-col gap-3">
        <input id="cmdSearchInput" type="text" placeholder="Type a subject, timer, exam, backup, or quiz…" class="w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none focus:ring-2 focus:ring-emerald-400/50" style="border-color: var(--border-subtle); background: var(--bg-surface); color: var(--text-primary);" autofocus />
        <div id="cmdResults" class="flex flex-col gap-1.5 max-h-64 overflow-y-auto"></div>
      </div>
    `);
    const items = [
      ...subjects.map(s => ({ label: s.name, sub: `${s.questions.length} Qs`, run: () => openSubjectModal(s.id) })),
      { label: "Start Study Timer", sub: "View", run: () => { closeOverlay(); switchView("timer"); } },
      { label: "Add Study Time", sub: "Action", run: () => openAddTimeModal() },
      { label: "Quick Quiz", sub: "Action", run: () => startQuickQuiz() },
      { label: "Import / Export Backup JSON", sub: "Action", run: () => openBackupModal() },
      { label: "Configure Exam Countdown", sub: "Action", run: () => openExamModal() }
    ];
    const renderRes = q => {
      const hits = items.filter(i => i.label.toLowerCase().includes(q.toLowerCase()));
      const box = document.getElementById("cmdResults");
      box.innerHTML = hits.map((h, i) => `
        <button data-hi="${i}" class="px-3.5 py-2.5 rounded-xl text-start flex items-center justify-between hover:bg-emerald-500/10 transition bg-transparent border-none cursor-pointer w-full" style="color: var(--text-primary);">
          <span class="text-sm font-medium">${esc(h.label)}</span>
          <span class="text-xs" style="color: var(--text-muted);">${esc(h.sub)}</span>
        </button>`).join("");
      box.querySelectorAll("[data-hi]").forEach(b => { b.onclick = () => hits[Number(b.dataset.hi)].run(); });
    };
    renderRes("");
    document.getElementById("cmdSearchInput").oninput = e => renderRes(e.target.value);
  }

  /* Backup / Import Modal (100% compatible with qbank_backup_2026-12-26.json!) */
  function openBackupModal() {
    const solved = Object.keys(store.answers).length;
    const days = Object.keys(store.activity).length;
    openOverlay("Progress, Activity & Backup", "#10b981", `
      <div class="flex flex-col gap-4">
        <p class="text-xs leading-relaxed" style="color: var(--text-secondary);">
          Saved locally under <code>andro_qbank_hub_v1</code> (${solved} solved answers · ${Object.keys(store.mistakes).length} mistakes · ${Object.keys(store.bookmarks).length} bookmarks · ${days} active heatmap days · ${(store.studyLog || []).length} study logs).
        </p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button id="exportJsonBtn" class="btn-emerald py-2.5 text-sm font-semibold">Export JSON Backup</button>
          <button id="resetAllDataBtn" class="px-4 py-2.5 rounded-xl text-sm font-semibold border border-rose-400/40 text-rose-500 hover:bg-rose-500/10 transition bg-transparent cursor-pointer">Reset All Data</button>
        </div>
        <label class="flex flex-col gap-1.5 text-xs font-semibold pt-2 border-t" style="border-color: var(--border-subtle);">
          Import JSON Backup (restores Heatmap, Solved Qs, Mistakes, Bookmarks &amp; Study Time)
          <input id="importJsonInput" type="file" accept=".json,application/json" class="text-xs font-normal mt-1" />
        </label>
      </div>
    `);
    document.getElementById("exportJsonBtn").onclick = () => {
      const blob = new Blob([JSON.stringify(store, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `qbank_backup_${todayKey()}.json`;
      a.click();
      showToast("Backup downloaded");
    };
    document.getElementById("importJsonInput").onchange = e => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const imported = JSON.parse(r.result);
          const base = defaultStore();
          store = {
            ...base,
            ...store,
            ...imported,
            answers: { ...store.answers, ...(imported.answers || {}) },
            mistakes: { ...store.mistakes, ...(imported.mistakes || {}) },
            resolvedMistakes: { ...store.resolvedMistakes, ...(imported.resolvedMistakes || {}) },
            bookmarks: { ...store.bookmarks, ...(imported.bookmarks || {}) },
            activity: { ...store.activity, ...(imported.activity || {}) },
            studyLog: Array.isArray(imported.studyLog) ? imported.studyLog : store.studyLog,
            prefs: { ...base.prefs, ...store.prefs, ...(imported.prefs || {}) }
          };
          pushNotif("study", `Restored backup (${Object.keys(store.answers).length} answers · ${Object.keys(store.activity).length} heatmap days).`);
          saveStore();
          renderAll();
          closeOverlay();
          showToast("Backup restored & Heatmap updated!");
        } catch {
          showToast("Invalid JSON file");
        }
      };
      r.readAsText(f);
    };
    document.getElementById("resetAllDataBtn").onclick = () => {
      if (!confirm("Reset all saved progress, activity & study time?")) return;
      store = defaultStore();
      saveStore();
      renderAll();
      closeOverlay();
      showToast("Progress reset");
    };
  }

  /* Timer logic */
  function toggleTimer() {
    if (timerRunning) {
      clearInterval(timerInterval);
      timerRunning = false;
    } else {
      timerRunning = true;
      clearInterval(timerInterval);
      timerInterval = setInterval(() => {
        if (timerSecondsLeft > 0) {
          timerSecondsLeft--;
          timerElapsedSec++;
          renderTimerUI();
        } else {
          clearInterval(timerInterval);
          timerRunning = false;
          logStudySeconds(store.prefs.timerSubjectId, (store.prefs.timerPresetMins || 25) * 60, "Completed timer", "timer");
          timerElapsedSec = 0;
          timerSecondsLeft = (store.prefs.timerPresetMins || 25) * 60;
          renderTimerUI();
        }
      }, 1000);
    }
    renderTimerUI();
  }

  /* Shared multi-select tag include/exclude matcher */
  function matchesTagFilter(q, tagSet, mode) {
    if (!tagSet || tagSet.size === 0) return true;
    const qTags = q.tags || [];
    if (mode === "exclude") return !qTags.some(tg => tagSet.has(tg));
    return qTags.some(tg => tagSet.has(tg));
  }
  function formatTagMetaLabel(tagSet, mode, statusList = []) {
    const parts = [...statusList];
    if (tagSet && tagSet.size > 0) {
      const names = Array.from(tagSet).join(", ");
      parts.push(mode === "exclude" ? `All except: ${names}` : names);
    }
    return parts.length ? parts.join(" · ") : "ALL";
  }

  /* Focus Mode: Glass Cards Picker with Search, Multi-select Tags, All-Except & Question Count */
  function getFocusFilteredPool() {
    const s = subjects.find(x => x.id === focusSubjectIdState) || subjects[0];
    if (!s) return [];
    let pool = s.chapters.filter(c => focusSelectedChapterIds.has(c.id)).flatMap(c => c.questions);
    if (focusStatusFilters.has("Unsolved")) pool = pool.filter(q => !store.answers[q.id]);
    if (focusStatusFilters.has("Bookmarked")) pool = pool.filter(q => !!store.bookmarks[q.id]);
    if (focusStatusFilters.has("Wrong")) pool = pool.filter(q => !!store.mistakes[q.id]);
    pool = pool.filter(q => matchesTagFilter(q, focusSelectedTags, focusTagMode));
    return pool;
  }

  function updateFocusPickerSummary() {
    const countEl = document.getElementById("focusPickerCount");
    const labelEl = document.getElementById("focusStartQuizLabel");
    const pool = getFocusFilteredPool();
    const req = Number(store.prefs.defaultQuizCount) || 0;
    const finalCount = req > 0 ? Math.min(req, pool.length) : pool.length;
    if (countEl) countEl.textContent = `${pool.length} matching`;
    if (labelEl) labelEl.textContent = finalCount > 0 ? `Start Solving (${finalCount} Qs)` : "No Matching Questions";
  }

  function populateFocusPicker(subjectId, resetChapters = false) {
    const subBox = document.getElementById("focusSubjectCards");
    const chBox = document.getElementById("focusChapterList");
    const tagBox = document.getElementById("focusTagChips");
    const countRow = document.getElementById("focusCountRow");
    const searchInput = document.getElementById("focusChapterSearch");
    const s = subjects.find(x => x.id === subjectId) || subjects[0];
    if (!s || !subBox || !chBox) return;

    if (focusSubjectIdState !== s.id || resetChapters || focusSelectedChapterIds.size === 0) {
      focusSubjectIdState = s.id;
      focusSelectedChapterIds = new Set(s.chapters.map(c => c.id));
    }

    subBox.innerHTML = subjects.map(x => `
      <button type="button" data-fsub="${x.id}" class="focus-subject-pill ${x.id === s.id ? "active" : ""}">
        <span class="w-2 h-2 rounded-full flex-shrink-0" style="background:${x.color};"></span>
        <span>${store.prefs.lang === "ar" ? x.ar : x.short}</span>
        <span class="text-[10px]" style="color: var(--text-muted);">${x.questions.length}</span>
      </button>`).join("");

    subBox.querySelectorAll("[data-fsub]").forEach(btn => {
      btn.onclick = () => {
        store.prefs.timerSubjectId = btn.dataset.fsub;
        saveStore();
        focusChapterSearchTerm = "";
        if (searchInput) searchInput.value = "";
        populateFocusPicker(btn.dataset.fsub, true);
        renderTimerUI();
      };
    });

    const term = (focusChapterSearchTerm || "").trim().toLowerCase();
    const visibleCh = s.chapters.filter(c => !term || c.title.toLowerCase().includes(term));
    chBox.innerHTML = visibleCh.length ? visibleCh.map(c => {
      const cSolved = c.questions.filter(q => !!store.answers[q.id]).length;
      const cNew = Math.max(0, c.questions.length - cSolved);
      const checked = focusSelectedChapterIds.has(c.id);
      return `
        <label class="focus-chapter-card ${checked ? "selected" : ""}">
          <div class="flex items-center gap-2 min-w-0">
            <input type="checkbox" data-fch="${esc(c.id)}" ${checked ? "checked" : ""} />
            <span class="text-xs font-semibold truncate">${esc(c.title)}</span>
          </div>
          <div class="flex items-center gap-1.5 flex-shrink-0">
            <span class="unsolved-pill ${cNew === 0 ? "done" : ""}">${cNew === 0 ? "Done" : `${cNew} new`}</span>
            <span class="text-[11px]" style="color: var(--text-muted);">${cSolved}/${c.questions.length}</span>
          </div>
        </label>`;
    }).join("") : `<div class="text-xs py-3 text-center" style="color: var(--text-muted);">No chapters match "${esc(term)}"</div>`;

    chBox.querySelectorAll("[data-fch]").forEach(chk => {
      chk.onchange = () => {
        if (chk.checked) focusSelectedChapterIds.add(chk.dataset.fch);
        else focusSelectedChapterIds.delete(chk.dataset.fch);
        chk.closest(".focus-chapter-card")?.classList.toggle("selected", chk.checked);
        updateFocusPickerSummary();
      };
    });

    // Prune tags that don't belong to the active subject
    const validSrcTags = new Set(s.tags || []);
    Array.from(focusSelectedTags).forEach(tg => { if (!validSrcTags.has(tg)) focusSelectedTags.delete(tg); });

    const modeToggle = document.getElementById("focusTagModeToggle");
    if (modeToggle) {
      modeToggle.querySelectorAll("[data-ftmode]").forEach(btn => {
        const m = btn.dataset.ftmode;
        btn.classList.toggle("active", m === focusTagMode);
        btn.classList.toggle("exclude-mode", m === "exclude" && focusTagMode === "exclude");
        btn.onclick = () => {
          if (focusTagMode !== m) {
            focusTagMode = m;
            populateFocusPicker(s.id, false);
          }
        };
      });
    }
    const modeHintEl = document.getElementById("focusTagModeHint");
    if (modeHintEl) {
      if (focusTagMode === "exclude") {
        modeHintEl.style.color = focusSelectedTags.size ? "#e11d48" : "";
        modeHintEl.textContent = focusSelectedTags.size
          ? `(All except: ${Array.from(focusSelectedTags).join(", ")})`
          : "(Tap tags to exclude)";
      } else {
        modeHintEl.style.color = "";
        modeHintEl.textContent = focusSelectedTags.size ? "(multi-select)" : "(select multiple)";
      }
    }

    const STATUS_TAGS = new Set(["Unsolved", "Bookmarked", "Wrong"]);
    const allTags = ["ALL", "Unsolved", ...s.tags, "Bookmarked", "Wrong"];
    const isFocusTagAll = focusSelectedTags.size === 0 && focusStatusFilters.size === 0;
    tagBox.innerHTML = allTags.map(t => {
      let cls = "";
      let label = t === "Past Exams" ? "★ " + t : esc(t);
      if (t === "ALL") cls = isFocusTagAll ? "active-chip" : "";
      else if (STATUS_TAGS.has(t)) cls = focusStatusFilters.has(t) ? "active-chip" : "";
      else if (focusSelectedTags.has(t)) {
        cls = focusTagMode === "exclude" ? "exclude-chip" : "active-chip";
        if (focusTagMode === "exclude") label = "✕ " + label;
      }
      return `<button type="button" data-ftag="${esc(t)}" class="chip ${cls}">${label}</button>`;
    }).join("");
    tagBox.querySelectorAll("[data-ftag]").forEach(b => {
      b.onclick = () => {
        const t = b.dataset.ftag;
        if (t === "ALL") {
          focusSelectedTags.clear();
          focusStatusFilters.clear();
        } else if (STATUS_TAGS.has(t)) {
          if (focusStatusFilters.has(t)) focusStatusFilters.delete(t);
          else focusStatusFilters.add(t);
        } else {
          if (focusSelectedTags.has(t)) focusSelectedTags.delete(t);
          else focusSelectedTags.add(t);
        }
        populateFocusPicker(s.id, false);
      };
    });

    if (countRow) {
      countRow.innerHTML = renderCountPickerHTML("fc", store.prefs.defaultQuizCount);
      countRow.querySelectorAll("[data-fccount]").forEach(b => {
        b.onclick = () => {
          store.prefs.defaultQuizCount = Number(b.dataset.fccount);
          saveStore();
          populateFocusPicker(s.id, false);
        };
      });
      const fcInput = document.getElementById("fcCountCustom");
      if (fcInput) {
        fcInput.oninput = () => {
          const val = parseInt(fcInput.value, 10);
          if (val > 0) {
            store.prefs.defaultQuizCount = val;
            saveStore();
            countRow.querySelectorAll("[data-fccount]").forEach(b => b.classList.remove("active-chip"));
            updateFocusPickerSummary();
          }
        };
      }
    }

    updateFocusPickerSummary();
  }

  function openFocusMode() {
    focusPickerOpen = false;
    document.getElementById("focusPickerPanel").classList.remove("open");
    document.getElementById("focusQuizStage").classList.add("hidden");
    document.getElementById("focusTimerStage").classList.remove("hidden");
    populateFocusPicker(store.prefs.timerSubjectId);
    renderTimerUI();
    document.getElementById("focusTimerOverlay").classList.add("open");
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {}
  }

  function closeFocusMode() {
    activeQuiz = null;
    document.getElementById("focusTimerOverlay").classList.remove("open");
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {}
    renderAll();
  }

  function toggleSidebar() {
    store.prefs.sidebarHidden = !store.prefs.sidebarHidden;
    saveStore();
    applyThemeAndLang();
    requestAnimationFrame(() => moveNavPill(activeView));
    setTimeout(() => moveNavPill(activeView), 240);
    setTimeout(() => moveNavPill(activeView), 460);
  }

  /* Boot sequence */
  async function boot(forceShow = false) {
    const sp = document.getElementById("splashScreen");
    const statusEl = document.getElementById("splashStatusText");
    const barEl = document.getElementById("splashProgressBar");
    const setStep = (pct, msg) => {
      if (barEl) barEl.style.width = pct + "%";
      if (statusEl) statusEl.textContent = msg;
    };

    sp.classList.remove("hidden-splash");
    setStep(12, "Checking saved progress…");
    applyThemeAndLang();

    if (!subjects.length) {
      try {
        await loadAllData(setStep);
      } catch (err) {
        console.error(err);
        setStep(100, "Failed to load manifest.json");
      }
    }

    setStep(95, `Indexed ${totalValidQs.toLocaleString()} questions…`);
    renderAll();
    setStep(100, "Ready");
    setTimeout(() => {
      sp.classList.add("hidden-splash");
      document.body.classList.add("app-entering");
      triggerStaggerBounce(document.querySelector(".view-section:not(.hidden)"));
      animateActivityPanel(140);
      moveNavPill(activeView);
      setTimeout(() => document.body.classList.remove("app-entering"), 1200);
    }, forceShow ? 360 : 180);
  }

  /* Event bindings */
  document.querySelectorAll(".nav-btn[data-view], .dock-btn[data-view]").forEach(b => { b.onclick = () => switchView(b.dataset.view); });
  document.getElementById("sidebarTopToggleBtn").onclick = toggleSidebar;
  document.getElementById("brandBtn").onclick = () => switchView("overview");
  window.addEventListener("resize", () => moveNavPill(activeView));

  document.getElementById("themeToggleBtn").onclick = function () { toggleDarkModeWithWave(this); };
  document.getElementById("langToggleBtn").onclick = () => {
    store.prefs.lang = store.prefs.lang === "ar" ? "en" : "ar";
    saveStore();
    renderAll();
  };
  const replaySplashBtn = document.getElementById("replaySplashBtn");
  if (replaySplashBtn) replaySplashBtn.onclick = () => boot(true);
  document.getElementById("openSearchBtn").onclick = openSearchModal;
  document.getElementById("openSearchMobileBtn").onclick = openSearchModal;
  document.getElementById("openBackupBtn").onclick = openBackupModal;
  document.getElementById("importProgressQuickBtn").onclick = openBackupModal;
  document.getElementById("closeOverlayBtn").onclick = closeOverlay;
  document.getElementById("glassOverlay").onclick = e => { if (e.target.id === "glassOverlay") closeOverlay(); };

  document.getElementById("heroStartStudyBtn").onclick = () => switchView("timer");
  document.getElementById("heroQuickPracticeBtn").onclick = startQuickQuiz;
  document.getElementById("openAddTimeBtn").onclick = () => openAddTimeModal();
  document.getElementById("timerAddManualBtn").onclick = () => openAddTimeModal();
  document.getElementById("miniTimerToggleBtn").onclick = () => switchView("timer");
  document.getElementById("goTimerViewBtn").onclick = () => switchView("timer");
  document.getElementById("seeAllSubjectsBtn").onclick = () => switchView("subjects");
  document.getElementById("tileBookmarksBtn").onclick = () => switchView("bookmarks");
  document.getElementById("tileWrongBtn").onclick = () => switchView("wrong");
  document.getElementById("editExamBtn").onclick = openExamModal;

  document.querySelectorAll(".donut-range-btn").forEach(b => {
    b.onclick = () => {
      store.prefs.donutRange = b.dataset.range;
      saveStore();
      renderDonut();
    };
  });

  document.querySelectorAll("#subjectTagFilterRow [data-filter]").forEach(btn => {
    btn.onclick = () => {
      activeSubjectFilter = btn.dataset.filter;
      document.querySelectorAll("#subjectTagFilterRow [data-filter]").forEach(b => b.classList.toggle("active-chip", b === btn));
      renderSubjectsGrids();
    };
  });

  document.querySelectorAll(".act-filter").forEach(btn => {
    btn.onclick = () => {
      activeActFilter = btn.dataset.act;
      document.querySelectorAll(".act-filter").forEach(b => b.classList.toggle("active-chip", b === btn));
      renderActivityPanel();
      document.querySelectorAll("#activityFeed > div").forEach((item, i) => applySoftBounce(item, Math.min(i * 42, 260)));
    };
  });
  document.getElementById("clearActivityBtn").onclick = () => {
    store.notifications = [];
    saveStore();
    renderActivityPanel();
  };
  document.getElementById("addReminderForm").onsubmit = e => {
    e.preventDefault();
    const input = document.getElementById("reminderInput");
    const val = input.value.trim();
    if (!val) return;
    pushNotif("alert", val);
    input.value = "";
    saveStore();
    renderActivityPanel();
    showToast("Reminder added");
  };

  document.getElementById("startAllWrongQuizBtn").onclick = () => {
    const pool = Object.keys(store.mistakes).map(id => questionsById[id]).filter(q => q && (activeWrongFilter === "ALL" || q.subjectId === activeWrongFilter));
    if (!pool.length) { showToast("No wrong questions!"); return; }
    launchQuiz({ title: "Mistakes Lab Quiz", color: "#f43f5e", subjectId: pool[0].subjectId, questions: pool, inFocus: false });
  };
  document.getElementById("startBookmarksQuizBtn").onclick = () => {
    const pool = Object.keys(store.bookmarks).filter(id => store.bookmarks[id]).map(id => questionsById[id]).filter(q => q && (activeBookmarkFilter === "ALL" || q.subjectId === activeBookmarkFilter));
    if (!pool.length) { showToast("No saved questions!"); return; }
    launchQuiz({ title: "Saved Bookmarks Quiz", color: "#06b6d4", subjectId: pool[0].subjectId, questions: pool, inFocus: false });
  };

  document.querySelectorAll(".timer-preset").forEach(btn => {
    btn.onclick = () => {
      if (timerRunning) toggleTimer();
      store.prefs.timerPresetMins = Number(btn.dataset.mins);
      timerSecondsLeft = store.prefs.timerPresetMins * 60;
      timerElapsedSec = 0;
      document.querySelectorAll(".timer-preset").forEach(b => b.classList.toggle("active-chip", b === btn));
      saveStore();
      renderTimerUI();
    };
  });
  document.getElementById("timerStartPauseBtn").onclick = toggleTimer;
  document.getElementById("timerResetBtn").onclick = () => {
    if (timerRunning) toggleTimer();
    timerSecondsLeft = (store.prefs.timerPresetMins || 25) * 60;
    timerElapsedSec = 0;
    renderTimerUI();
  };
  document.getElementById("timerSaveSessionBtn").onclick = () => {
    if (timerElapsedSec < 5) { showToast("Run timer first or use + Add Time"); return; }
    logStudySeconds(store.prefs.timerSubjectId, timerElapsedSec, "Timer session", "timer");
    timerElapsedSec = 0;
    renderTimerUI();
  };

  document.getElementById("enterFocusModeBtn").onclick = openFocusMode;
  document.getElementById("exitFocusModeBtn").onclick = closeFocusMode;
  document.getElementById("focusEndAllBtn").onclick = closeFocusMode;
  document.getElementById("focusEndQuestionsBtn").onclick = () => {
    activeQuiz = null;
    document.getElementById("focusQuizStage").classList.add("hidden");
    document.getElementById("focusTimerStage").classList.remove("hidden");
    renderAll();
  };
  document.getElementById("focusBarPauseBtn").onclick = toggleTimer;
  const ovBarPauseEl = document.getElementById("overlayBarPauseBtn");
  if (ovBarPauseEl) ovBarPauseEl.onclick = toggleTimer;
  document.getElementById("focusStartPauseBtn").onclick = toggleTimer;
  document.getElementById("focusResetBtn").onclick = () => {
    if (timerRunning) toggleTimer();
    timerSecondsLeft = (store.prefs.timerPresetMins || 25) * 60;
    timerElapsedSec = 0;
    renderTimerUI();
  };
  document.getElementById("focusSolveToggleBtn").onclick = () => {
    focusPickerOpen = !focusPickerOpen;
    document.getElementById("focusPickerPanel").classList.toggle("open", focusPickerOpen);
    if (focusPickerOpen) populateFocusPicker(store.prefs.timerSubjectId);
  };
  const focusSearchEl = document.getElementById("focusChapterSearch");
  if (focusSearchEl) {
    focusSearchEl.oninput = () => {
      focusChapterSearchTerm = focusSearchEl.value;
      populateFocusPicker(focusSubjectIdState, false);
    };
  }
  const focusSelAllBtn = document.getElementById("focusSelAllBtn");
  if (focusSelAllBtn) {
    focusSelAllBtn.onclick = () => {
      const s = subjects.find(x => x.id === focusSubjectIdState);
      if (!s) return;
      focusSelectedChapterIds = new Set(s.chapters.map(c => c.id));
      populateFocusPicker(s.id, false);
    };
  }
  const focusSelNoneBtn = document.getElementById("focusSelNoneBtn");
  if (focusSelNoneBtn) {
    focusSelNoneBtn.onclick = () => {
      focusSelectedChapterIds = new Set();
      populateFocusPicker(focusSubjectIdState, false);
    };
  }
  document.getElementById("focusStartQuizBtn").onclick = () => {
    const s = subjects.find(x => x.id === focusSubjectIdState) || subjects[0];
    if (!s) return;
    const fullPool = getFocusFilteredPool();
    if (!fullPool.length) { showToast("No questions match your selection."); return; }
    const reqCount = Number(store.prefs.defaultQuizCount) || 0;
    const pool = applyQuestionLimit(fullPool, reqCount);
    if (reqCount > 0 && fullPool.length < reqCount) showToast(`Starting with all ${fullPool.length} available questions`);
    launchQuiz({
      title: s.name, color: s.color, subjectId: s.id, questions: pool, inFocus: true,
      meta: { chapterIds: Array.from(focusSelectedChapterIds), tag: formatTagMetaLabel(focusSelectedTags, focusTagMode, Array.from(focusStatusFilters)), requestedCount: reqCount || 30 }
    });
  };

  const applyCustomTimerBtn = document.getElementById("applyCustomTimerBtn");
  if (applyCustomTimerBtn) {
    applyCustomTimerBtn.onclick = () => {
      const h = Math.max(0, Math.min(12, parseInt(document.getElementById("customTimerHours").value, 10) || 0));
      const m = Math.max(0, Math.min(59, parseInt(document.getElementById("customTimerMins").value, 10) || 0));
      const totalMins = h * 60 + m;
      if (totalMins < 1) { showToast("Enter at least 1 minute"); return; }
      if (timerRunning) toggleTimer();
      store.prefs.timerPresetMins = totalMins;
      timerSecondsLeft = totalMins * 60;
      timerElapsedSec = 0;
      document.querySelectorAll(".timer-preset").forEach(b => b.classList.toggle("active-chip", Number(b.dataset.mins) === totalMins));
      saveStore();
      renderTimerUI();
      showToast(`Timer set to ${fmtHHMMSS(timerSecondsLeft)}`);
    };
  }

  /* Global keyboard shortcuts */
  document.addEventListener("keydown", e => {
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearchModal();
      return;
    }
    if (e.shiftKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      toggleSidebar();
      return;
    }
    if (e.key === "Escape") {
      if (document.getElementById("glassOverlay").classList.contains("open")) closeOverlay();
      else if (document.getElementById("focusTimerOverlay").classList.contains("open")) closeFocusMode();
      return;
    }
    if (activeQuiz && !activeQuiz.summaryShown) {
      const k = e.key.toLowerCase();
      const curQ = activeQuiz.questions[activeQuiz.idx];
      if ((e.key === "Enter" || e.key === " ") && curQ && store.answers[curQ.id]) {
        e.preventDefault();
        if (activeQuiz.idx < activeQuiz.questions.length - 1) {
          activeQuiz.idx++;
          activeQuiz.showExp = false;
          persistActiveSession();
          renderActiveQuiz();
        } else {
          finishActiveQuiz();
        }
        return;
      }
      if (e.key === "ArrowRight") {
        if (activeQuiz.idx < activeQuiz.questions.length - 1) { activeQuiz.idx++; activeQuiz.showExp = false; renderActiveQuiz(); }
      } else if (e.key === "ArrowLeft") {
        if (activeQuiz.idx > 0) { activeQuiz.idx--; activeQuiz.showExp = false; renderActiveQuiz(); }
      } else if (["1","2","3","4","5"].includes(k)) {
        pickQuizOption(Number(k) - 1);
      } else if (["a","b","c","d","e"].includes(k) && !e.ctrlKey && !e.metaKey) {
        if (k === "b" && !activeQuiz.questions[activeQuiz.idx]?.options?.[1]) toggleQuizBookmark();
        else if (k === "b" && store.answers[activeQuiz.questions[activeQuiz.idx]?.id]) toggleQuizBookmark();
        else if (k === "e" && store.answers[activeQuiz.questions[activeQuiz.idx]?.id]) { activeQuiz.showExp = !activeQuiz.showExp; renderActiveQuiz(); }
        else pickQuizOption(["a","b","c","d","e"].indexOf(k));
      } else if (k === "r") {
        delete store.answers[activeQuiz.questions[activeQuiz.idx].id];
        saveStore();
        renderActiveQuiz();
      } else if (k === "l") {
        activeQuiz.showExp = !activeQuiz.showExp;
        renderActiveQuiz();
      }
    }
  });

  document.getElementById("liveDateText").textContent = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  boot(false);
})();
