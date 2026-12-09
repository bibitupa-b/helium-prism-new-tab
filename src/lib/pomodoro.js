// Minimal Pomodoro / Focus Timer synced across all open New Tab pages via timestamp.

export const POMODORO_KEY = "helium-prism-pomodoro";

const DEFAULT_STATE = {
  status: "idle", // "idle" | "running" | "paused"
  mode: "focus", // "focus" | "break"
  endAt: 0,
  remainingMs: 25 * 60 * 1000,
  soundEnabled: true,
};

function formatClock(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;

    if (!AudioCtx) {
      return;
    }
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    for (const [offset, freq] of [
      [0, 880],
      [0.18, 1318.5],
    ]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.09, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.6);
    }

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    /* Ignore audio context restrictions. */
  }
}

function normalizeState(raw, focusMs, breakMs) {
  const next = { ...DEFAULT_STATE, remainingMs: focusMs };

  if (!raw || typeof raw !== "object") {
    return next;
  }

  if (raw.mode === "focus" || raw.mode === "break") {
    next.mode = raw.mode;
  }
  if (raw.status === "idle" || raw.status === "running" || raw.status === "paused") {
    next.status = raw.status;
  }
  if (typeof raw.soundEnabled === "boolean") {
    next.soundEnabled = raw.soundEnabled;
  }
  if (Number.isFinite(raw.endAt) && raw.endAt >= 0) {
    next.endAt = raw.endAt;
  }
  if (Number.isFinite(raw.remainingMs) && raw.remainingMs >= 0) {
    next.remainingMs = raw.remainingMs;
  } else {
    next.remainingMs = next.mode === "break" ? breakMs : focusMs;
  }

  return next;
}

function readLocalState(focusMs, breakMs) {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(POMODORO_KEY)), focusMs, breakMs);
  } catch {
    return normalizeState(null, focusMs, breakMs);
  }
}

function persistState(state) {
  try {
    localStorage.setItem(POMODORO_KEY, JSON.stringify(state));
  } catch {
    /* Ignore storage errors. */
  }

  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      void chrome.storage.local.set({ [POMODORO_KEY]: state });
    }
  } catch {
    /* Ignore storage errors. */
  }
}

export function createPomodoro({
  root,
  pill,
  timeDisplay,
  panel,
  startButton,
  resetButton,
  modeButton,
  soundButton,
  getPreferences,
  getDefaultTitle,
  onNotify,
}) {
  let tickInterval = 0;
  let expanded = false;

  const getDurations = () => {
    const prefs = getPreferences();
    return {
      focusMs: (prefs.pomodoroFocusMinutes || 25) * 60 * 1000,
      breakMs: (prefs.pomodoroBreakMinutes || 5) * 60 * 1000,
    };
  };

  let state = (() => {
    const { focusMs, breakMs } = getDurations();
    return readLocalState(focusMs, breakMs);
  })();

  function currentRemainingMs() {
    if (state.status === "running") {
      return Math.max(0, state.endAt - Date.now());
    }
    return state.remainingMs;
  }

  function updateTitle(remainingMs) {
    if (!getPreferences().showPomodoro || state.status !== "running") {
      const base = getDefaultTitle?.() || "New Tab";
      if (document.title !== base) {
        document.title = base;
      }
      return;
    }

    const label = state.mode === "break" ? "Break" : "Focus";
    document.title = `${formatClock(remainingMs)} · ${label}`;
  }

  function render() {
    const remaining = currentRemainingMs();
    const formatted = formatClock(remaining);
    timeDisplay.textContent = formatted;
    root.dataset.status = state.status;
    root.dataset.mode = state.mode;
    panel.hidden = !expanded;
    pill.setAttribute("aria-expanded", String(expanded));

    startButton.textContent = state.status === "running" ? "Pause" : "Start";
    modeButton.textContent = state.mode === "focus" ? "Focus" : "Break";
    soundButton.setAttribute("aria-pressed", String(state.soundEnabled));
    soundButton.textContent = state.soundEnabled ? "Chime: On" : "Chime: Off";

    updateTitle(remaining);
  }

  function stopTicking() {
    if (tickInterval) {
      clearInterval(tickInterval);
      tickInterval = 0;
    }
  }

  function completeSession() {
    const { focusMs, breakMs } = getDurations();
    const finishedMode = state.mode;
    const nextMode = finishedMode === "focus" ? "break" : "focus";

    state = {
      ...state,
      status: "idle",
      mode: nextMode,
      endAt: 0,
      remainingMs: nextMode === "break" ? breakMs : focusMs,
    };

    stopTicking();
    persistState(state);
    render();

    if (state.soundEnabled && !document.hidden) {
      playGentleChime();
    }

    onNotify?.(
      finishedMode === "focus" ? "Focus session complete — time for a break" : "Break finished",
    );
  }

  function syncTick() {
    stopTicking();
    if (state.status !== "running") {
      render();
      return;
    }

    if (currentRemainingMs() <= 0) {
      completeSession();
      return;
    }

    render();
    tickInterval = window.setInterval(() => {
      if (currentRemainingMs() <= 0) {
        completeSession();
      } else {
        render();
      }
    }, 500);
  }

  function toggleStartPause() {
    const { focusMs, breakMs } = getDurations();

    if (state.status === "running") {
      state = {
        ...state,
        status: "paused",
        remainingMs: currentRemainingMs(),
        endAt: 0,
      };
    } else {
      let base = state.remainingMs;
      if (base <= 0) {
        base = state.mode === "break" ? breakMs : focusMs;
      }
      state = {
        ...state,
        status: "running",
        remainingMs: base,
        endAt: Date.now() + base,
      };
    }

    persistState(state);
    syncTick();
  }

  function reset() {
    const { focusMs, breakMs } = getDurations();
    state = {
      ...state,
      status: "idle",
      endAt: 0,
      remainingMs: state.mode === "break" ? breakMs : focusMs,
    };
    persistState(state);
    syncTick();
  }

  function switchMode() {
    const { focusMs, breakMs } = getDurations();
    const nextMode = state.mode === "focus" ? "break" : "focus";
    state = {
      ...state,
      status: "idle",
      mode: nextMode,
      endAt: 0,
      remainingMs: nextMode === "break" ? breakMs : focusMs,
    };
    persistState(state);
    syncTick();
  }

  function toggleSound() {
    state = { ...state, soundEnabled: !state.soundEnabled };
    persistState(state);
    render();
  }

  pill.addEventListener("click", () => {
    expanded = !expanded;
    render();
  });

  startButton.addEventListener("click", toggleStartPause);
  resetButton.addEventListener("click", reset);
  modeButton.addEventListener("click", switchMode);
  soundButton.addEventListener("click", toggleSound);

  document.addEventListener("pointerdown", (event) => {
    if (expanded && !root.contains(event.target)) {
      expanded = false;
      render();
    }
  });

  function applyExternalState(raw) {
    const { focusMs, breakMs } = getDurations();
    state = normalizeState(raw, focusMs, breakMs);
    syncTick();
  }

  // Hydrate from chrome.storage.local if available.
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    void chrome.storage.local
      .get(POMODORO_KEY)
      .then((data) => {
        if (data?.[POMODORO_KEY]) {
          applyExternalState(data[POMODORO_KEY]);
        }
      })
      .catch(() => {});

    chrome.storage.onChanged?.addListener((changes, areaName) => {
      if (areaName === "local" && changes[POMODORO_KEY]?.newValue) {
        applyExternalState(changes[POMODORO_KEY].newValue);
      }
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === POMODORO_KEY && event.newValue) {
      try {
        applyExternalState(JSON.parse(event.newValue));
      } catch {
        /* Ignore malformed data. */
      }
    }
  });

  syncTick();

  return {
    updatePreferences() {
      const { focusMs, breakMs } = getDurations();
      if (state.status === "idle") {
        state.remainingMs = state.mode === "break" ? breakMs : focusMs;
      }
      render();
    },
  };
}
