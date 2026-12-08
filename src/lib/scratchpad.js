// Minimal persistent Scratchpad drawer synced across open New Tab pages.

export const SCRATCHPAD_KEY = "helium-prism-scratchpad";
const SAVE_DEBOUNCE_MS = 220;
const MAX_NOTE_LENGTH = 50000;

function readLocalNote() {
  try {
    return localStorage.getItem(SCRATCHPAD_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeLocalNote(text) {
  try {
    localStorage.setItem(SCRATCHPAD_KEY, text);
  } catch {
    /* Ignore storage quota errors. */
  }
}

async function readStoredNote() {
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      const data = await chrome.storage.local.get(SCRATCHPAD_KEY);
      if (typeof data?.[SCRATCHPAD_KEY] === "string") {
        writeLocalNote(data[SCRATCHPAD_KEY]);
        return data[SCRATCHPAD_KEY];
      }
    }
  } catch {
    /* Fallback to localStorage. */
  }

  return readLocalNote();
}

function persistNote(text) {
  const safe = typeof text === "string" ? text.slice(0, MAX_NOTE_LENGTH) : "";
  writeLocalNote(safe);

  try {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      void chrome.storage.local.set({ [SCRATCHPAD_KEY]: safe });
    }
  } catch {
    /* Ignore storage errors. */
  }
}

function countStats(text) {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return `${words} ${words === 1 ? "word" : "words"} · ${text.length} chars`;
}

export function createScratchpad({
  toggleButton,
  drawer,
  textarea,
  stats,
  copyButton,
  clearButton,
  closeButton,
  onNotify,
}) {
  let saveTimer = 0;
  let clearConfirmTimer = 0;
  let pendingClearConfirm = false;

  function updateStats() {
    stats.textContent = countStats(textarea.value);
    toggleButton.classList.toggle("has-note", textarea.value.trim().length > 0);
  }

  function resetClearButton() {
    pendingClearConfirm = false;
    clearTimeout(clearConfirmTimer);
    clearButton.textContent = "Clear";
    clearButton.classList.remove("is-danger");
  }

  function setOpen(open) {
    drawer.hidden = !open;
    drawer.classList.toggle("is-open", open);
    toggleButton.setAttribute("aria-expanded", String(open));

    if (open) {
      requestAnimationFrame(() => textarea.focus());
    } else {
      resetClearButton();
    }
  }

  function isOpen() {
    return !drawer.hidden;
  }

  function toggle() {
    setOpen(!isOpen());
  }

  function setValue(nextText, shouldPersist = false) {
    const safe = typeof nextText === "string" ? nextText.slice(0, MAX_NOTE_LENGTH) : "";
    if (textarea.value !== safe) {
      textarea.value = safe;
    }
    updateStats();
    if (shouldPersist) {
      persistNote(safe);
    }
  }

  // Hydrate immediately from localStorage, then reconcile with chrome.storage.local.
  setValue(readLocalNote(), false);
  void readStoredNote().then((stored) => {
    if (stored !== textarea.value) {
      setValue(stored, false);
    }
  });

  textarea.addEventListener("input", () => {
    updateStats();
    resetClearButton();
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      persistNote(textarea.value);
    }, SAVE_DEBOUNCE_MS);
  });

  toggleButton.addEventListener("click", toggle);
  closeButton.addEventListener("click", () => setOpen(false));

  copyButton.addEventListener("click", async () => {
    if (!textarea.value) {
      onNotify?.("Scratchpad is empty");
      return;
    }

    try {
      await navigator.clipboard.writeText(textarea.value);
      onNotify?.("Scratchpad copied");
    } catch {
      onNotify?.("Could not copy note");
    }
  });

  clearButton.addEventListener("click", () => {
    if (!textarea.value) {
      return;
    }

    if (!pendingClearConfirm) {
      pendingClearConfirm = true;
      clearButton.textContent = "Confirm?";
      clearButton.classList.add("is-danger");
      clearConfirmTimer = window.setTimeout(resetClearButton, 3000);
      return;
    }

    resetClearButton();
    setValue("", true);
    onNotify?.("Scratchpad cleared");
    textarea.focus();
  });

  // Sync changes across open New Tab instances.
  window.addEventListener("storage", (event) => {
    if (event.key === SCRATCHPAD_KEY && typeof event.newValue === "string") {
      setValue(event.newValue, false);
    }
  });

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName === "local" && changes[SCRATCHPAD_KEY]) {
        const next = changes[SCRATCHPAD_KEY].newValue;
        if (typeof next === "string") {
          setValue(next, false);
        }
      }
    });
  }

  window.addEventListener("pagehide", () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      persistNote(textarea.value);
    }
  });

  return {
    isOpen,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle,
    getValue: () => textarea.value,
    setValue: (text) => setValue(text, true),
  };
}
