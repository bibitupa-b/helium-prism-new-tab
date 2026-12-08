import {
  accentModes,
  backdrops,
  DEFAULT_CUSTOM_ACCENT,
  DEFAULT_PAGE_COLOR,
  DEFAULT_SHIMMER_BAND,
  DEFAULT_SHIMMER_BASE,
  PINNED_SITES_KEY,
  PREFERENCES_KEY,
  readPinnedSites,
  readPreferences,
  resolvedFonts,
  shimmerModes,
} from "./model.js";
import { useDarkInk } from "./wallpaper.js";

// Validates a locally stored item, falling back to its defaults when it is missing or broken.
function readStored(key, read) {
  try {
    return read(JSON.parse(localStorage.getItem(key)));
  } catch {
    return read(null);
  }
}

export function loadPreferences() {
  return readStored(PREFERENCES_KEY, readPreferences);
}

export function loadPinnedSites() {
  return readStored(PINNED_SITES_KEY, readPinnedSites);
}

export function applyAppearance(preferences) {
  const root = document.documentElement;

  if (preferences.theme === "system") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = preferences.theme;
  }

  for (const [key, family] of Object.entries(resolvedFonts(preferences))) {
    root.style.setProperty(`--${key}-font`, family);
  }

  root.dataset.background = preferences.background;
  root.dataset.backdrop = preferences.backdrop;
  root.dataset.accentMode = preferences.accentMode;
  root.dataset.shimmerMode = preferences.shimmerMode;
  root.dataset.clockPosition = preferences.clockPosition;
  root.dataset.showSearchBar = String(preferences.showSearchBar);
  root.dataset.tabTrayMode = preferences.tabTrayMode;

  root.style.setProperty("--layout-offset-x", `${preferences.layoutOffsetX}vw`);
  root.style.setProperty("--layout-offset-y", `${preferences.layoutOffsetY}svh`);

  if (preferences.accentMode === accentModes.custom) {
    root.style.setProperty(
      "--custom-accent",
      preferences.customAccentColor || DEFAULT_CUSTOM_ACCENT,
    );
  } else {
    root.style.removeProperty("--custom-accent");
  }

  if (preferences.shimmerMode === shimmerModes.custom) {
    root.style.setProperty(
      "--custom-shimmer-base",
      preferences.shimmerBaseColor || DEFAULT_SHIMMER_BASE,
    );
    root.style.setProperty(
      "--custom-shimmer-band",
      preferences.shimmerBandColor || DEFAULT_SHIMMER_BAND,
    );
  } else {
    root.style.removeProperty("--custom-shimmer-base");
    root.style.removeProperty("--custom-shimmer-band");
  }

  if (preferences.backdrop === backdrops.solid) {
    const color = preferences.pageColor || DEFAULT_PAGE_COLOR;
    root.style.setProperty("--page-color", color);
    const rgb = color
      .slice(1)
      .match(/../g)
      .map((hex) => Number.parseInt(hex, 16));
    root.dataset.colorInk = useDarkInk(rgb) ? "dark" : "light";
  } else {
    root.style.removeProperty("--page-color");
    delete root.dataset.colorInk;
  }

  root.dataset.showClock = String(preferences.showClock);
  root.dataset.showDate = String(preferences.showDate);
  root.dataset.showPinnedSites = String(preferences.showPinnedSites);
  root.dataset.show3dLogo = String(preferences.show3dLogo);
  root.dataset.showTabTray = String(preferences.showTabTray);
  root.dataset.showScratchpad = String(preferences.showScratchpad);
  root.dataset.showPomodoro = String(preferences.showPomodoro);
}
