import { PINNED_SITES_LIMIT, siteTitle, siteUrl, tabTrayModes } from "./model.js";
import { showSiteFavicons } from "./site-favicons.js";
import { createSiteIcon } from "./site-tiles.js";

const STORAGE_KEY = "helium_h_history";
const SVG_NS = "http://www.w3.org/2000/svg";

const DEFAULT_TABS = [
  {
    url: "https://github.com",
    name: "GitHub",
    iconShapes: [
      {
        tag: "path",
        attrs: {
          d: "M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z",
        },
      },
    ],
  },
  {
    url: "https://youtube.com",
    name: "YouTube",
    iconShapes: [
      {
        tag: "path",
        attrs: {
          d: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
        },
      },
    ],
  },
  {
    url: "https://reddit.com",
    name: "Reddit",
    iconShapes: [
      {
        tag: "path",
        attrs: {
          d: "M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.688-.561-1.249-1.249-1.249zm-2.752 4.398c-1.514 0-2.624-.715-2.673-.751l-.427.697c.105.064 1.341.838 3.1.838 1.769 0 3.014-.783 3.118-.847l-.412-.7c-.049.03-1.159.763-2.706.763z",
        },
      },
    ],
  },
  {
    url: "https://news.ycombinator.com",
    name: "HN",
    iconShapes: [
      { tag: "rect", attrs: { width: "24", height: "24", rx: "4" } },
      {
        tag: "path",
        attrs: {
          d: "M13.44 13.91V20h-2.8v-6.09L6.15 4h3.18l2.67 6.13L14.67 4h3.18z",
          fill: "var(--bg, #111)",
        },
      },
    ],
  },
];

function createDefaultIcon(shapes) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");

  for (const { tag, attrs } of shapes) {
    const node = document.createElementNS(SVG_NS, tag);

    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, value);
    }

    svg.append(node);
  }

  return svg;
}

export function sanitizeTrayHistory(entries) {
  if (!Array.isArray(entries)) {
    return [];
  }

  const clean = [];
  const seen = new Set();

  for (const entry of entries) {
    const url = siteUrl(entry?.url);

    if (!url) {
      continue;
    }

    const key = normalizeUrl(url);

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    clean.push({
      url,
      name: siteTitle(entry?.name, url),
      count: Number.isFinite(entry?.count) && entry.count > 0 ? Math.floor(entry.count) : 0,
      lastVisit:
        Number.isFinite(entry?.lastVisit) && entry.lastVisit > 0 ? Math.floor(entry.lastVisit) : 0,
    });

    if (clean.length >= 20) {
      break;
    }
  }

  return clean;
}

function readHistory() {
  try {
    return sanitizeTrayHistory(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"));
  } catch {
    return [];
  }
}

function saveHistory(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 20)));
  } catch {
    /* Ignore storage quota errors. */
  }
}

function normalizeUrl(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, "");
    const path = parsed.pathname.replace(/\/$/, "") || "/";

    return `${host}${path}`.toLowerCase();
  } catch {
    return String(url || "")
      .toLowerCase()
      .replace(/\/$/, "");
  }
}

export function createTabTray(
  container,
  {
    getMode = () => tabTrayModes.auto,
    getPinnedSites = () => [],
    showsFavicons = () => false,
    onOpenSettings = null,
    getEmptyLabel = () => "Add pinned sites in Customize",
  } = {},
) {
  function trackVisit(url, name) {
    const validUrl = siteUrl(url);

    if (!validUrl) {
      return;
    }

    const normKey = normalizeUrl(validUrl);
    const history = readHistory();
    const index = history.findIndex((item) => normalizeUrl(item.url) === normKey);

    if (index !== -1) {
      history[index].count = (history[index].count || 0) + 1;
      history[index].lastVisit = Date.now();

      if (name && name.length > 2) {
        history[index].name = siteTitle(name, validUrl);
      }
    } else {
      history.push({
        url: validUrl,
        name: siteTitle(name, validUrl),
        count: 1,
        lastVisit: Date.now(),
      });
    }

    history.sort(
      (a, b) => (b.count || 0) - (a.count || 0) || (b.lastVisit || 0) - (a.lastVisit || 0),
    );
    saveHistory(history);

    if (getMode() === tabTrayModes.auto) {
      render();
    }
  }

  function renderPinnedMode() {
    const sites = getPinnedSites().slice(0, PINNED_SITES_LIMIT);
    container.dataset.mode = tabTrayModes.pinned;
    container.dataset.count = String(sites.length);

    if (sites.length === 0) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tab-empty-button";
      button.dataset.i18n = "quickAccessEmpty";
      button.textContent = getEmptyLabel();
      button.addEventListener("click", () => onOpenSettings?.());
      container.replaceChildren(button);

      return;
    }

    const fragment = document.createDocumentFragment();

    for (const site of sites) {
      const link = document.createElement("a");
      link.href = site.url;
      link.rel = "noopener noreferrer";
      link.className = "tab-link";
      link.title = site.title;

      const icon = createSiteIcon(site);
      icon.classList.add("tab-site-icon");
      link.append(icon);

      const label = document.createElement("span");
      label.className = "tab-name";
      label.textContent = site.title;
      link.append(label);

      fragment.append(link);
    }

    container.replaceChildren(fragment);

    if (showsFavicons()) {
      void showSiteFavicons(container);
    }
  }

  function renderAutoMode() {
    const items = [...readHistory()];

    if (items.length < 4) {
      for (const def of DEFAULT_TABS) {
        if (items.length >= 4) {
          break;
        }

        if (!items.some((entry) => normalizeUrl(entry.url) === normalizeUrl(def.url))) {
          items.push({ ...def, count: 0, lastVisit: 0 });
        }
      }
    }

    items.sort(
      (a, b) => (b.count || 0) - (a.count || 0) || (b.lastVisit || 0) - (a.lastVisit || 0),
    );
    const trayItems = items.slice(0, 4).map((item) => {
      const def = DEFAULT_TABS.find((d) => normalizeUrl(d.url) === normalizeUrl(item.url));

      return def?.iconShapes ? { ...item, iconShapes: def.iconShapes } : item;
    });

    container.dataset.mode = tabTrayModes.auto;
    container.dataset.count = String(trayItems.length);

    const fragment = document.createDocumentFragment();

    for (const item of trayItems) {
      const link = document.createElement("a");
      link.href = item.url;
      link.rel = "noopener noreferrer";
      link.className = "tab-link";
      link.title = item.name;

      if (item.iconShapes) {
        const iconWrap = document.createElement("span");
        iconWrap.className = "tab-icon";
        iconWrap.append(createDefaultIcon(item.iconShapes));
        link.append(iconWrap);
      } else {
        const letter = document.createElement("span");
        letter.className = "tab-letter";
        letter.textContent = (item.name || "?").charAt(0).toUpperCase();
        link.append(letter);
      }

      const label = document.createElement("span");
      label.className = "tab-name";
      label.textContent = item.name;
      link.append(label);

      link.addEventListener("click", () => {
        trackVisit(item.url, item.name);
      });

      fragment.append(link);
    }

    container.replaceChildren(fragment);
  }

  function render() {
    if (!container) {
      return;
    }

    if (getMode() === tabTrayModes.pinned) {
      renderPinnedMode();
    } else {
      renderAutoMode();
    }
  }

  render();

  return { render, trackVisit };
}
