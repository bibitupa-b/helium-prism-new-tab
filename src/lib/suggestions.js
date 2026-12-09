import { evaluateExpression } from "./calculator.js";

const SUGGEST_URL = "https://suggestqueries.google.com/complete/search?client=firefox&q=";
const CATALOG_URL = new URL("../data/bangs.json", import.meta.url);
const MAX_SUGGESTIONS = 6;
const DEBOUNCE_MS = 140;

let bangIndexPromise;

async function loadBangIndex() {
  if (!bangIndexPromise) {
    bangIndexPromise = fetch(CATALOG_URL)
      .then((response) => (response.ok ? response.json() : []))
      .then((catalog) => {
        const items = [];

        for (const entry of catalog) {
          for (const trigger of entry.ts) {
            items.push({
              trigger: `!${trigger.toLowerCase()}`,
              name: entry.s,
            });
          }
        }

        return items;
      })
      .catch(() => {
        bangIndexPromise = undefined;

        return [];
      });
  }

  return bangIndexPromise;
}

function isLikelyUrl(text) {
  return /^(https?:\/\/|localhost[:/]|(\d{1,3}\.){3}\d{1,3})/i.test(text);
}

export function createSuggestions({
  form,
  input,
  list,
  wrapper,
  getPreferences,
  onSelectSubmit,
  onVisualState,
  onCopyResult,
}) {
  let selectedIndex = -1;
  let items = [];
  let isBangMode = false;
  let activeCalc = null;
  let debounceTimer = 0;
  let requestId = 0;

  function clear() {
    selectedIndex = -1;
    items = [];
    isBangMode = false;
    activeCalc = null;
    list.replaceChildren();
    list.classList.remove("active");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-activedescendant", "");
    wrapper?.classList.remove("has-suggestions");
  }

  function updateSelection(index) {
    const nodes = list.querySelectorAll(".suggestion-item");

    for (const node of nodes) {
      node.classList.remove("selected");
    }

    selectedIndex = index;

    if (index >= 0 && index < nodes.length) {
      const active = nodes[index];
      active.classList.add("selected");
      input.setAttribute("aria-activedescendant", active.id);
    } else {
      input.setAttribute("aria-activedescendant", "");
    }
  }

  async function copyCalcResult(rawValue) {
    try {
      await navigator.clipboard.writeText(rawValue);
      onCopyResult?.(`Copied ${rawValue}`);
    } catch {
      onCopyResult?.(`= ${rawValue}`);
    }
    clear();
  }

  function buildCalcRow(calc, index) {
    const li = document.createElement("li");
    li.className = "suggestion-item suggestion-calc";
    li.setAttribute("role", "option");
    li.id = `suggestion-${index}`;
    li.dataset.kind = "calc";
    li.dataset.value = calc.raw;

    const badge = document.createElement("span");
    badge.className = "suggestion-calc-badge";
    badge.textContent = "=";

    const result = document.createElement("span");
    result.className = "suggestion-calc-value";
    result.textContent = calc.raw;

    const hint = document.createElement("span");
    hint.className = "suggestion-calc-hint";
    hint.textContent = "Enter to copy";

    li.append(badge, result, hint);

    li.addEventListener("mousedown", (event) => {
      event.preventDefault();
      void copyCalcResult(calc.raw);
    });
    li.addEventListener("mouseenter", () => updateSelection(index));
    return li;
  }

  function render(nextItems, { bangs = false, calc = null } = {}) {
    selectedIndex = -1;
    items = nextItems;
    isBangMode = bangs;
    activeCalc = calc;
    list.replaceChildren();

    const total = (calc ? 1 : 0) + nextItems.length;

    if (total === 0) {
      list.classList.remove("active");
      input.setAttribute("aria-expanded", "false");
      wrapper?.classList.remove("has-suggestions");

      return;
    }

    const fragment = document.createDocumentFragment();
    let rowIndex = 0;

    if (calc) {
      fragment.append(buildCalcRow(calc, rowIndex++));
    }

    for (const item of nextItems) {
      const index = rowIndex++;
      const li = document.createElement("li");
      li.className = "suggestion-item";
      li.setAttribute("role", "option");
      li.id = `suggestion-${index}`;

      if (bangs) {
        const badge = document.createElement("span");
        badge.className = "suggestion-bang-trigger";
        badge.textContent = item.trigger;

        const label = document.createElement("span");
        label.className = "suggestion-bang-name";
        label.textContent = item.name;

        li.append(badge, label);
        li.dataset.value = `${item.trigger} `;
      } else {
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        icon.setAttribute("fill", "none");
        icon.setAttribute("stroke", "currentColor");
        icon.setAttribute("stroke-width", "2");
        icon.setAttribute("aria-hidden", "true");
        icon.classList.add("suggestion-search-icon");

        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        path.setAttribute("d", "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z");
        icon.append(path);

        const text = document.createElement("span");
        text.className = "suggestion-text";
        text.textContent = item;

        li.append(icon, text);
        li.dataset.value = item;
      }

      li.addEventListener("mousedown", (event) => {
        event.preventDefault();
        input.value = li.dataset.value;
        input.dispatchEvent(new Event("input", { bubbles: true }));

        if (bangs) {
          input.focus();
          clear();
        } else {
          clear();
          onSelectSubmit();
        }
      });

      li.addEventListener("mouseenter", () => updateSelection(index));
      fragment.append(li);
    }

    list.append(fragment);
    list.classList.add("active");
    input.setAttribute("aria-expanded", "true");
    wrapper?.classList.add("has-suggestions");

    // Pre-highlight the calculator result when it is the sole instant match.
    if (calc && nextItems.length === 0) {
      updateSelection(0);
    }
  }

  async function fetchQuerySuggestions(query, currentRequest, calc) {
    try {
      const response = await fetch(`${SUGGEST_URL}${encodeURIComponent(query)}`);

      if (!response.ok || currentRequest !== requestId) {
        return;
      }

      const data = await response.json();

      if (currentRequest !== requestId) {
        return;
      }

      const suggestions = Array.isArray(data?.[1])
        ? data[1].filter((entry) => typeof entry === "string").slice(0, MAX_SUGGESTIONS)
        : [];

      render(suggestions, { bangs: false, calc });
    } catch {
      if (currentRequest === requestId) {
        if (calc) {
          render([], { calc });
        } else {
          clear();
        }
      }
    }
  }

  async function handleInput() {
    clearTimeout(debounceTimer);
    const currentRequest = ++requestId;
    const raw = input.value;
    const query = raw.trim();

    onVisualState?.(Boolean(query));

    if (!query) {
      clear();

      return;
    }

    // Offline !bang autocomplete from Helium's catalog always works when typing a bare bang.
    if (query.startsWith("!") && !raw.includes(" ")) {
      const prefix = query.toLowerCase();
      const index = await loadBangIndex();

      if (currentRequest !== requestId) {
        return;
      }

      const exact = [];
      const partial = [];

      for (const entry of index) {
        if (entry.trigger === prefix) {
          exact.push(entry);
        } else if (entry.trigger.startsWith(prefix)) {
          partial.push(entry);
        }

        if (exact.length + partial.length >= MAX_SUGGESTIONS * 4) {
          break;
        }
      }

      partial.sort((a, b) => a.trigger.length - b.trigger.length);
      render([...exact, ...partial].slice(0, MAX_SUGGESTIONS), { bangs: true });

      return;
    }

    const prefs = getPreferences();
    const calc = prefs.showCalculator ? evaluateExpression(query) : null;

    // Explicit "= expr" stays purely local with instant copyable result.
    if (query.startsWith("=")) {
      if (calc) {
        render([], { calc });
      } else {
        clear();
      }

      return;
    }

    if (query.startsWith("!") || isLikelyUrl(query)) {
      clear();

      return;
    }

    if (calc) {
      render([], { calc });
    }

    if (!prefs.showSuggestions) {
      if (!calc) {
        clear();
      }

      return;
    }

    debounceTimer = window.setTimeout(() => {
      void fetchQuerySuggestions(query, currentRequest, calc);
    }, DEBOUNCE_MS);
  }

  input.addEventListener("input", () => {
    void handleInput();
  });

  input.addEventListener("keydown", (event) => {
    if (!list.classList.contains("active")) {
      return;
    }

    const nodes = list.querySelectorAll(".suggestion-item");
    if (nodes.length === 0) {
      return;
    }

    if (event.key === "ArrowDown" || (event.key === "Tab" && !event.shiftKey)) {
      event.preventDefault();
      const next = selectedIndex < nodes.length - 1 ? selectedIndex + 1 : 0;
      updateSelection(next);
      if (nodes[next].dataset.kind !== "calc") {
        input.value = nodes[next].dataset.value;
        input.dispatchEvent(new Event("input", { bubbles: false }));
      }
    } else if (event.key === "ArrowUp" || (event.key === "Tab" && event.shiftKey)) {
      event.preventDefault();
      const prev = selectedIndex > 0 ? selectedIndex - 1 : nodes.length - 1;
      updateSelection(prev);
      if (nodes[prev].dataset.kind !== "calc") {
        input.value = nodes[prev].dataset.value;
        input.dispatchEvent(new Event("input", { bubbles: false }));
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      clear();
    } else if (event.key === "Enter") {
      const selectedNode = selectedIndex >= 0 ? nodes[selectedIndex] : null;
      if (
        selectedNode?.dataset.kind === "calc" ||
        (activeCalc && selectedIndex === -1 && items.length === 0)
      ) {
        event.preventDefault();
        event.stopPropagation();
        void copyCalcResult(activeCalc.raw);
      } else if (isBangMode && selectedIndex >= 0) {
        event.preventDefault();
        input.value = nodes[selectedIndex].dataset.value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        clear();
      }
    }
  });

  document.addEventListener("click", (event) => {
    if (!form.contains(event.target) && !list.contains(event.target)) {
      clear();
    }
  });

  return { clear };
}
