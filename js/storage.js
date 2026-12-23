/* QBank Hub v9 — 100% Backward-compatible localStorage manager (key: andro_qbank_hub_v1) */
window.QBStorage = (function () {
  const KEY = "andro_qbank_hub_v1";

  const defaultExams = () => {
    const addDays = (days) => {
      const d = new Date(Date.now() + days * 86400000);
      return d.toISOString().slice(0, 10);
    };
    return [
      { id: "exam_pharma", title: "Pharmacology Midterm", date: addDays(10) },
      { id: "exam_med", title: "Internal Medicine Midterm", date: addDays(14) },
      { id: "exam_path", title: "General Pathology Midterm", date: addDays(18) }
    ];
  };

  const defaults = () => ({
    answers: {},          // qid -> { selected, correct, ts }
    mistakes: {},         // qid -> active miss count
    resolvedMistakes: {}, // qid -> { count, resolvedAt } (preserved from GitHub v8!)
    bookmarks: {},        // qid -> true
    notes: {},            // qid -> string (Personal Note per question)
    activity: {},         // YYYY-MM-DD -> count
    sessions: [],         // recent completed sessions
    lastSession: null,    // resumable unfinished session snapshot
    exams: defaultExams(),
    prefs: {
      theme: "system",    // system | light | dark
      lang: "ar",         // ar | en
      viewMode: "focus",  // focus | scroll
      quizMode: "practice", // practice | exam
      showTimer: false,
      timerMinutes: 20,
      fontScale: 1
    }
  });

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const parsed = JSON.parse(raw);
      return {
        ...defaults(),
        ...parsed,
        answers: parsed.answers || {},
        mistakes: parsed.mistakes || {},
        resolvedMistakes: parsed.resolvedMistakes || {},
        bookmarks: parsed.bookmarks || {},
        notes: parsed.notes || {},
        activity: parsed.activity || {},
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        exams: Array.isArray(parsed.exams) && parsed.exams.length ? parsed.exams : defaultExams(),
        prefs: { ...defaults().prefs, ...(parsed.prefs || {}) }
      };
    } catch (e) {
      return defaults();
    }
  }

  function save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("Could not save progress to localStorage", e);
    }
  }

  function todayStr(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function computeStreak(activity) {
    let streak = 0;
    const today = todayStr(0);
    const startOffset = (activity[today] || 0) > 0 ? 0 : -1;
    for (let i = startOffset; i >= -365; i--) {
      if ((activity[todayStr(i)] || 0) > 0) streak++;
      else break;
    }
    return streak;
  }

  function exportBackup(state) {
    const payload = {
      app: "QBank Hub",
      version: 9,
      storageKey: KEY,
      exportedAt: new Date().toISOString(),
      data: state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `qbank_hub_backup_${todayStr(0)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function parseBackup(jsonText) {
    const parsed = JSON.parse(jsonText.replace(/^\uFEFF/, ""));
    const data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || typeof data !== "object") throw new Error("Invalid backup file");
    return {
      ...defaults(),
      ...data,
      answers: data.answers || {},
      mistakes: data.mistakes || {},
      resolvedMistakes: data.resolvedMistakes || {},
      bookmarks: data.bookmarks || {},
      notes: data.notes || {},
      activity: data.activity || {},
      exams: Array.isArray(data.exams) && data.exams.length ? data.exams : defaultExams(),
      prefs: { ...defaults().prefs, ...(data.prefs || {}) }
    };
  }

  return { KEY, load, save, reset: () => defaults(), todayStr, computeStreak, exportBackup, parseBackup };
})();
