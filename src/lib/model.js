import { languages } from "../i18n/languages.js";

export const PREFERENCES_KEY = "helium-tab";
// Pinned sites sync as their own item, so the list stays within sync's per-item size limit.
export const PINNED_SITES_KEY = "helium-tab-sites";
export const DEFAULT_PAGE_COLOR = "#dbe4ff";
export const DEFAULT_CUSTOM_ACCENT = "#7a95f8";
export const DEFAULT_SHIMMER_BASE = "#151932";
export const DEFAULT_SHIMMER_BAND = "#2d3c7f";

export const backdrops = { theme: "theme", shimmer: "shimmer", solid: "solid" };
export const clockPositions = { below: "below", above: "above" };
export const tabTrayModes = { auto: "auto", pinned: "pinned" };
export const accentModes = {
  prism: "prism",
  monochrome: "monochrome",
  wallpaper: "wallpaper",
  custom: "custom",
};
export const shimmerModes = { auto: "auto", oled: "oled", custom: "custom" };

export const LAYOUT_OFFSET_X_LIMIT = { min: -35, max: 35 };
export const LAYOUT_OFFSET_Y_LIMIT = { min: -20, max: 35 };

export const fonts = {
  system: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
};

export const defaults = {
  theme: "dark",
  background: "helium",
  backdrop: backdrops.shimmer,
  pageColor: "",
  accentMode: accentModes.prism,
  customAccentColor: "",
  shimmerMode: shimmerModes.auto,
  shimmerBaseColor: "",
  shimmerBandColor: "",
  language: "auto",
  showClock: true,
  clockPosition: clockPositions.below,
  timeFormat: "auto",
  showSeconds: false,
  showDate: true,
  showSearchBar: true,
  showServiceIcons: false,
  typeToSearch: true,
  showPinnedSites: false,
  show3dLogo: true,
  showTabTray: true,
  tabTrayMode: tabTrayModes.auto,
  layoutOffsetX: 0,
  layoutOffsetY: 0,
  showSuggestions: true,
  showCalculator: true,
  showScratchpad: true,
  showPomodoro: true,
  pomodoroFocusMinutes: 25,
  pomodoroBreakMinutes: 5,
  showWeather: false,
  weatherCity: "",
  weatherUnit: "C",
  checkUpdates: false,
  uiFont: "custom",
  monoFont: "custom",
  uiCustomFont: "JetBrains Mono",
  monoCustomFont: "JetBrains Mono",
  clockFont: "inherit",
  dateFont: "inherit",
  searchFont: "inherit",
  clockCustomFont: "",
  dateCustomFont: "",
  searchCustomFont: "",
};

const fontSources = ["system", "custom"];
const componentFonts = ["inherit", "ui", "mono", "custom"];

// Every accepted value of the preferences that pick one of a fixed set of choices.
const ALLOWED = {
  background: ["blend", "helium", "oled"],
  backdrop: Object.values(backdrops),
  accentMode: Object.values(accentModes),
  shimmerMode: Object.values(shimmerModes),
  clockPosition: Object.values(clockPositions),
  tabTrayMode: Object.values(tabTrayModes),
  theme: ["system", "light", "dark"],
  timeFormat: ["auto", "12h", "24h"],
  weatherUnit: ["C", "F"],
  uiFont: fontSources,
  monoFont: fontSources,
  clockFont: componentFonts,
  dateFont: componentFonts,
  searchFont: componentFonts,
};

const HEX_COLOR = /^#[\da-f]{6}$/i;

function readHexColor(value) {
  return typeof value === "string" && HEX_COLOR.test(value) ? value.toLowerCase() : "";
}

function readClampedInt(value, { min, max }) {
  if (typeof value === "boolean" || value === null || value === "") {
    return null;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed)) {
    return null;
  }

  return Math.min(max, Math.max(min, Math.round(parsed)));
}

// When and on which device a synced item last changed; see createChangeOrder.
function readChangeOrder(value, result) {
  if (Number.isFinite(value.changedAt)) {
    result.changedAt = value.changedAt;
  }

  if (typeof value.changedBy === "string") {
    result.changedBy = value.changedBy.slice(0, 64);
  }
}

export function readPreferences(value) {
  const result = structuredClone(defaults);

  if (!value || typeof value !== "object") {
    return result;
  }

  for (const [key, choices] of Object.entries(ALLOWED)) {
    if (choices.includes(value[key])) {
      result[key] = value[key];
    }
  }

  if (Object.hasOwn(languages, value.language)) {
    result.language = value.language;
  }

  for (const key of ["pageColor", "customAccentColor", "shimmerBaseColor", "shimmerBandColor"]) {
    const color = readHexColor(value[key]);

    if (color) {
      result[key] = color;
    }
  }

  if (typeof value.showClock === "boolean") {
    result.showClock = value.showClock;
  }

  for (const key of [
    "showSeconds",
    "showDate",
    "showSearchBar",
    "showServiceIcons",
    "typeToSearch",
    "showPinnedSites",
    "show3dLogo",
    "showTabTray",
    "showSuggestions",
    "showCalculator",
    "showScratchpad",
    "showPomodoro",
    "showWeather",
    "checkUpdates",
  ]) {
    if (typeof value[key] === "boolean") {
      result[key] = value[key];
    }
  }

  const offsetX = readClampedInt(value.layoutOffsetX, LAYOUT_OFFSET_X_LIMIT);

  if (offsetX !== null) {
    result.layoutOffsetX = offsetX;
  }

  const offsetY = readClampedInt(value.layoutOffsetY, LAYOUT_OFFSET_Y_LIMIT);

  if (offsetY !== null) {
    result.layoutOffsetY = offsetY;
  }

  if (Number.isFinite(Number(value.pomodoroFocusMinutes))) {
    const mins = Math.round(Number(value.pomodoroFocusMinutes));
    if (mins >= 5 && mins <= 90) {
      result.pomodoroFocusMinutes = mins;
    }
  }

  if (Number.isFinite(Number(value.pomodoroBreakMinutes))) {
    const mins = Math.round(Number(value.pomodoroBreakMinutes));
    if (mins >= 1 && mins <= 30) {
      result.pomodoroBreakMinutes = mins;
    }
  }

  if (typeof value.weatherCity === "string") {
    result.weatherCity = value.weatherCity.slice(0, 80);
  }

  readChangeOrder(value, result);

  for (const key of [
    "uiCustomFont",
    "monoCustomFont",
    "clockCustomFont",
    "dateCustomFont",
    "searchCustomFont",
  ]) {
    if (typeof value[key] === "string") {
      result[key] = value[key].slice(0, 120);
    }
  }

  return result;
}

// Pinned sites keep one row tidy and their synced item small.
export const PINNED_SITES_LIMIT = 8;
// chrome.storage.sync takes 8,192 bytes per item, its key plus its JSON value. pinnedSitesBytes
// follows Chromium's serializer; the margin covers anything that estimate still misses.
export const PINNED_SITES_BYTES = 7680;
export const SITE_TITLE_LIMIT = 40;
export const SITE_URL_LIMIT = 2048;

// The normalized http(s) address of a pinned site, or "" for anything else.
export function siteUrl(value) {
  if (typeof value !== "string" || value.length > SITE_URL_LIMIT) {
    return "";
  }

  try {
    const url = new URL(value);
    const isWebsite = url.protocol === "https:" || url.protocol === "http:";

    if (!isWebsite || !url.hostname || url.username || url.password) {
      return "";
    }

    return url.href.length > SITE_URL_LIMIT ? "" : url.href;
  } catch {
    return "";
  }
}

// The hostname without a leading www., which names and colors a site by default.
export function siteHost(url) {
  return new URL(url).hostname.replace(/^www\./, "");
}

// A one-line title of limited length, or the site's hostname when none is left.
export function siteTitle(value, url) {
  const text = typeof value === "string" ? value : "";
  const printable = [...text.trim()].filter((char) => char.charCodeAt(0) >= 32 && char !== "\x7f");
  const title = printable.slice(0, SITE_TITLE_LIMIT).join("").trim();

  return title || siteHost(url);
}

export function readPinnedSites(value) {
  const result = { sites: [] };

  if (!value || typeof value !== "object") {
    return result;
  }

  const entries = Array.isArray(value.sites) ? value.sites : [];
  const seen = new Set();

  for (const entry of entries) {
    const url = siteUrl(entry?.url);

    if (!url || seen.has(url)) {
      continue;
    }

    seen.add(url);
    result.sites.push({ url, title: siteTitle(entry.title, url) });

    if (result.sites.length === PINNED_SITES_LIMIT) {
      break;
    }
  }

  readChangeOrder(value, result);

  return result;
}

export function fontFamily(customName = "", fallback = fonts.system) {
  const name = [...customName.trim()]
    .filter((char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127)
    .join("");

  if (!name) {
    return fallback;
  }

  // A custom entry is one literal family name, never a CSS expression or URL.
  const escaped = name.replace(/[\\"]/g, "\\$&");

  return `"${escaped}", ${fallback}`;
}

export function resolvedFonts(preferences) {
  const ui = preferences.uiFont === "custom" ? fontFamily(preferences.uiCustomFont) : fonts.system;
  const mono =
    preferences.monoFont === "custom"
      ? fontFamily(preferences.monoCustomFont, fonts.mono)
      : fonts.mono;
  const result = { interface: ui, mono };

  // Components default to the UI font. The clock's tabular numbers keep it steady without Mono.
  for (const key of ["clock", "date", "search"]) {
    const choice = preferences[`${key}Font`];

    switch (choice) {
      case "custom":
        result[key] = fontFamily(preferences[`${key}CustomFont`], ui);
        break;

      case "mono":
        result[key] = mono;
        break;

      default:
        result[key] = ui;
    }
  }

  return result;
}
