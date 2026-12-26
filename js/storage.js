/* Backward-compatible localStorage state manager (key: andro_qbank_hub_v1) */
window.QBStorage = (function () {
  const KEY = "andro_qbank_hub_v1";

  const defaults = () => ({
    answers: {},          // qid -> { selected, correct, ts }
    mistakes: {},         // qid -> active miss count
    resolvedMistakes: {}, // qid -> { count, resolvedAt } (previously wrong, now solved right)
    bookmarks: {},        // qid -> true
    activity: {},         // YYYY-MM-DD -> count
    sessions: [],         // recent completed quiz sessions
    studyLog: [],         // [{ id, subjectId, seconds, source, note, date, ts }]
    timerState: null,     // { subjectId, mode, targetMin, running, startedAt, elapsedSec }
    lastSession: null,    // resumable unfinished session snapshot
    prefs: {
      theme: "dark",
      lang: "en",
      fontScale: 1,
      lowMotion: false,
      viewMode: "horizontal",
      repeatMistakes: false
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
        prefs: { ...defaults().prefs, ...(parsed.prefs || {}) },
        answers: parsed.answers || {},
        mistakes: parsed.mistakes || {},
        resolvedMistakes: parsed.resolvedMistakes || {},
        bookmarks: parsed.bookmarks || {},
        activity: parsed.activity || {},
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        studyLog: Array.isArray(parsed.studyLog) ? parsed.studyLog : [],
        timerState: parsed.timerState && typeof parsed.timerState === "object" ? parsed.timerState : null
      };
    } catch (e) {
      return defaults();
    }
  }

  function save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("Could not save progress", e);
    }
  }

  function todayStr(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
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

  return { KEY, load, save, reset: () => defaults(), todayStr, computeStreak };
})();
