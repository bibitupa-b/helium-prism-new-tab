import { createTranslator, languages, resolveLanguage } from "./i18n/index.js";
import { createClock } from "./lib/clock.js";
import {
  accentModes,
  backdrops,
  DEFAULT_CUSTOM_ACCENT,
  DEFAULT_SHIMMER_BAND,
  DEFAULT_SHIMMER_BASE,
  PINNED_SITES_KEY,
  PREFERENCES_KEY,
  readPinnedSites,
  readPreferences,
  shimmerModes,
} from "./lib/model.js";
import { createSearchForm } from "./lib/search-form.js";
import {
  hasServiceIcons,
  onServiceIconsRevoked,
  requestServiceIcons,
  serviceIconsSupported,
} from "./lib/service-icons.js";
import { showSiteFavicons } from "./lib/site-favicons.js";
import { renderPinnedSites } from "./lib/site-tiles.js";
import { applyWallpaper, WALLPAPER_KEY } from "./lib/wallpaper.js";
import {
  createChangeOrder,
  createSyncWriter,
  deviceId,
  mergeSynced,
  onSyncedChange,
  readSyncedSnapshot,
} from "./lib/sync.js";
import { applyAppearance, loadPinnedSites } from "./lib/preferences.js";
import { createSuggestions } from "./lib/suggestions.js";
import { createTabTray } from "./lib/tab-tray.js";
import { createScratchpad } from "./lib/scratchpad.js";
import { createPomodoro } from "./lib/pomodoro.js";
import { createWeather } from "./lib/weather.js";
import { buildBackupPayload, downloadBackup, parseBackupPayload } from "./lib/backup.js";
import {
  checkForUpdates,
  compareSemver,
  dismissOtaReminder,
  getInstallInfo,
  isOtaReminderDismissed,
  readCachedUpdateCheck,
  shouldShowOtaReminder,
  UPDATE_STATUS,
} from "./lib/updater.js";
import { createWhatsNewDialog } from "./lib/whats-new.js";
import whatsNewCatalog from "./data/whats-new.json";

function showStoredWallpaper() {
  const id = document.documentElement.dataset.wallpaper;
  void import("./lib/wallpaper-file.js").then(({ showWallpaperFile }) => showWallpaperFile(id));
}

if (document.documentElement.dataset.wallpaper) {
  showStoredWallpaper();
}

const shimmerMotion = matchMedia(
  "(prefers-reduced-motion: no-preference) and (forced-colors: none)",
);
let shimmer;
let shimmerUnavailable = false;
let introRequestedInSettings = false;
const canShowShimmer = () =>
  document.documentElement.dataset.backdrop === backdrops.shimmer &&
  !document.documentElement.dataset.wallpaper &&
  !document.hidden &&
  shimmerMotion.matches;

function requestShimmerIntro() {
  if (shimmer || shimmerUnavailable || !shimmerMotion.matches) {
    return;
  }

  introRequestedInSettings = true;
  document.documentElement.dataset.shimmerIntro = "";
}

function endShimmerIntro() {
  introRequestedInSettings = false;
  delete document.documentElement.dataset.shimmerIntro;
}

const afterNextPaint = () =>
  new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

async function syncShimmer() {
  if (shimmerUnavailable) {
    endShimmerIntro();

    return;
  }

  if (!canShowShimmer()) {
    shimmer?.stop();
    shimmer = undefined;
    endShimmerIntro();

    return;
  }

  if (shimmer) {
    shimmer.updateColor();

    return;
  }

  await afterNextPaint();

  const renderer = await import("./lib/shimmer.js").catch(() => null);

  if (canShowShimmer() && !shimmer && !shimmerUnavailable) {
    shimmer = renderer?.startShimmer(
      () => {
        shimmer = undefined;
      },
      { intro: introRequestedInSettings },
    );
    shimmerUnavailable = !shimmer;
  }

  endShimmerIntro();
}

new MutationObserver(syncShimmer).observe(document.documentElement, {
  attributes: true,
  attributeFilter: [
    "data-backdrop",
    "data-wallpaper",
    "data-theme",
    "data-background",
    "data-accent-mode",
    "data-shimmer-mode",
    "data-has-wallpaper-accent",
    "style",
  ],
});
shimmerMotion.addEventListener("change", syncShimmer);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncShimmer);
document.addEventListener("visibilitychange", syncShimmer);
void syncShimmer();

const $ = (id) => document.getElementById(id);

// bootstrap.js runs first and has already validated and applied these.
let preferences = window.__heliumTabPreferences;
let pinned = window.__heliumTabSites ?? loadPinnedSites();
const hadStoredPreferences = Boolean(window.__heliumTabHadPreferences);
delete window.__heliumTabPreferences;
delete window.__heliumTabSites;
delete window.__heliumTabHadPreferences;

const installInfo = getInstallInfo(typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0");
let updateState = {
  status: UPDATE_STATUS.idle,
  currentVersion: installInfo.version,
  latest: null,
};

const cachedUpdate = readCachedUpdateCheck();

if (cachedUpdate) {
  const hasUpdate = compareSemver(cachedUpdate.latest.version, installInfo.version) > 0;
  updateState = {
    status: hasUpdate ? UPDATE_STATUS.available : UPDATE_STATUS.upToDate,
    currentVersion: installInfo.version,
    latest: cachedUpdate.latest,
    checkedAt: cachedUpdate.checkedAt,
  };
}

const whatsNew = createWhatsNewDialog({
  dialog: $("whats-new-dialog"),
  versionEl: $("whats-new-version"),
  listEl: $("whats-new-list"),
  releaseLinkEl: $("whats-new-release-link"),
  currentVersion: installInfo.version,
  catalog: whatsNewCatalog,
});

function syncOtaReminder() {
  const reminder = $("ota-reminder");
  const settingsBtn = $("open-settings");

  if (settingsBtn) {
    settingsBtn.classList.toggle("has-update", updateState.status === UPDATE_STATUS.available);
  }

  if (!reminder) {
    return;
  }

  const show =
    updateState.status !== UPDATE_STATUS.available &&
    shouldShowOtaReminder({
      hasNativeOta: installInfo.hasNativeOta,
      checkUpdates: preferences.checkUpdates,
      dismissed: isOtaReminderDismissed(),
    });

  reminder.hidden = !show;
}

async function runUpdateCheck({ force = false } = {}) {
  updateState = { ...updateState, status: UPDATE_STATUS.checking };
  settings?.refresh();

  const result = await checkForUpdates({
    currentVersion: installInfo.version,
    force,
  });

  updateState = result;
  syncOtaReminder();
  settings?.refresh();

  return result;
}

$("ota-reminder-open")?.addEventListener("click", () => {
  void openSettings("updates-settings");
});

$("ota-reminder-dismiss")?.addEventListener("click", () => {
  dismissOtaReminder();
  syncOtaReminder();
});

const translator = createTranslator();
const clock = createClock({ clock: $("clock"), date: $("date"), container: $("clock-block") });
const tabTray = createTabTray($("tab-tray"), {
  getMode: () => preferences.tabTrayMode,
  getPinnedSites: () => pinned.sites,
  showsFavicons: () => showsSiteFavicons(),
  onOpenSettings: () => openSettings("search-settings"),
  getEmptyLabel: () => translator.text("quickAccessEmpty"),
});
const scratchpad = createScratchpad({
  toggleButton: $("open-scratchpad"),
  drawer: $("scratchpad-drawer"),
  textarea: $("scratchpad-input"),
  stats: $("scratchpad-stats"),
  copyButton: $("scratchpad-copy"),
  clearButton: $("scratchpad-clear"),
  closeButton: $("scratchpad-close"),
  onNotify: (msg) => notify(msg),
});
const pomodoro = createPomodoro({
  root: $("pomodoro-widget"),
  pill: $("pomodoro-pill"),
  timeDisplay: $("pomodoro-time"),
  panel: $("pomodoro-panel"),
  startButton: $("pomodoro-start"),
  resetButton: $("pomodoro-reset"),
  modeButton: $("pomodoro-mode"),
  soundButton: $("pomodoro-sound"),
  getPreferences: () => preferences,
  getDefaultTitle: () => translator.text("newTab") || "New Tab",
  onNotify: (msg) => notify(msg),
});
const weather = createWeather({
  element: $("weather-inline"),
  getPreferences: () => preferences,
});
const searchWrapper = document.querySelector(".search-wrapper");

document.addEventListener("keydown", (event) => {
  if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "n") {
    if (!preferences.showScratchpad) {return;}
    event.preventDefault();
    scratchpad.toggle();
    return;
  }

  if (event.key === "Escape" && scratchpad.isOpen()) {
    event.preventDefault();
    scratchpad.close();
  }
});
const logoContainer = document.querySelector(".helium-logo");
let logo3D;
let logo3DLoading = false;

async function syncLogo3D() {
  if (!preferences.show3dLogo) {
    logo3D?.stop();
    logo3D = undefined;

    return;
  }

  if (logo3D || logo3DLoading) {
    return;
  }

  logo3DLoading = true;

  try {
    const { startLogo3D } = await import("./lib/logo-3d.js");

    if (preferences.show3dLogo && !logo3D) {
      logo3D = startLogo3D(logoContainer);
    }
  } finally {
    logo3DLoading = false;
  }
}

void syncLogo3D();

const searchInput = $("search");
let logoPulseTimer = 0;

searchInput.addEventListener("focus", () => {
  logo3D?.canvas.classList.add("focused");
});

searchInput.addEventListener("blur", () => {
  logo3D?.canvas.classList.remove("focused");
  setTimeout(() => {
    if (document.activeElement !== searchInput) {
      logo3D?.canvas.classList.remove("searching");
      searchWrapper?.classList.remove("is-searching");
    }
  }, 150);
});

searchInput.addEventListener("keydown", () => {
  if (!logo3D) {
    return;
  }

  logo3D.canvas.classList.add("active");
  clearTimeout(logoPulseTimer);
  logoPulseTimer = setTimeout(() => logo3D?.canvas.classList.remove("active"), 150);
});

const searchForm = createSearchForm({
  form: $("search-form"),
  input: searchInput,
  icon: $("search-icon"),
  service: $("search-service"),
  getPreferences: () => preferences,
  onError: () => notify(translator.text("searchError")),
  onNavigate: (url, service) => tabTray.trackVisit(url, service),
});

createSuggestions({
  form: $("search-form"),
  input: searchInput,
  list: $("suggestions-list"),
  wrapper: searchWrapper,
  getPreferences: () => preferences,
  onSelectSubmit: () => $("search-form").requestSubmit(),
  onCopyResult: (msg) => notify(msg),
  onVisualState(isSearching) {
    logo3D?.canvas.classList.toggle("searching", isSearching);
    searchWrapper?.classList.toggle("is-searching", isSearching);
  },
});
const device = deviceId();
// Synced items whose latest write sync rejected, so their changes are only on this device.
const unsyncedItems = new Set();
const syncWriter = createSyncWriter(
  () => preferences,
  PREFERENCES_KEY,
  (synced) => reportSync(PREFERENCES_KEY, synced),
);
const changeOrder = createChangeOrder(device, preferences);
const sitesWriter = createSyncWriter(
  () => pinned,
  PINNED_SITES_KEY,
  (synced) => reportSync(PINNED_SITES_KEY, synced),
);
const sitesOrder = createChangeOrder(device, pinned);
// Changes this tab made, and current copies it received from another tab or device, even
// copies of what it already shows; see readSyncedSnapshot.
let preferenceChanges = 0;
let siteChanges = 0;
let activeLocale;
let toastTimer;

function notify(message) {
  $("status").textContent = message;

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("status").textContent = "";
  }, 3500);
}

function saveLocal(key = PREFERENCES_KEY, value = preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    notify(translator.text("storageError"));
  }
}

// Continuous inputs (fonts, offsets, colors) wait for a pause; toggles sync immediately.
function save(key) {
  saveLocal();
  syncWriter.write();

  const shouldDebounce =
    key.endsWith("CustomFont") || key.startsWith("layoutOffset") || key.endsWith("Color");

  if (!shouldDebounce) {
    syncWriter.flush();
  }
}

// Customize says when a change is saved here but has not synced, and clears it once one does.
function reportSync(key, synced) {
  if (synced) {
    unsyncedItems.delete(key);
  } else {
    unsyncedItems.add(key);
  }

  settings?.showSyncStatus();
}

window.addEventListener("pagehide", syncWriter.flush);
window.addEventListener("pagehide", sitesWriter.flush);

function applyPreferences(updateAppearance = true) {
  if (updateAppearance) {
    applyAppearance(preferences);
  }

  clock.update(preferences, activeLocale);
  pomodoro.updatePreferences();
  void weather.update();
  void searchForm.updatePreview();
  void syncLogo3D();
  logo3D?.updateColors();
  shimmer?.updateColor();
  tabTray.render();

  if (!preferences.showSearchBar) {
    if (document.activeElement === searchInput) {
      searchInput.blur();
    }

    searchWrapper?.classList.remove("is-searching", "has-suggestions");
    logo3D?.canvas.classList.remove("focused", "searching", "active");
  }

  if (!preferences.showScratchpad && scratchpad.isOpen()) {
    scratchpad.close();
  }

  syncOtaReminder();
}

let settings;
let settingsLoading = false;
let settingsStyle;

function loadSettingsStyle() {
  settingsStyle ??= new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "settings/panel.css";
    link.onload = resolve;
    link.onerror = () => {
      link.remove();
      settingsStyle = undefined;
      reject(new Error("Could not load Customize styles"));
    };
    document.head.append(link);
  });

  return settingsStyle;
}

async function openSettings(sectionId) {
  if (settingsLoading) {
    return;
  }

  settingsLoading = true;
  $("open-settings").setAttribute("aria-busy", "true");

  try {
    if (!settings) {
      const [{ createSettings }] = await Promise.all([
        import("./settings/panel.js"),
        loadSettingsStyle(),
      ]);

      settings = createSettings({
        getPreferences: () => preferences,
        getPinnedSites: () => pinned.sites,
        getInstallInfo: () => installInfo,
        getUpdateState: () => updateState,
        hasUnsyncedChanges: () => unsyncedItems.size > 0,
        translator,
        languages,
        onChange(key, value) {
          if (key === "showServiceIcons" && value) {
            return requestServiceIcons().then((granted) => updatePreference(key, granted));
          }

          updatePreference(key, value);

          if (key === "checkUpdates" && value) {
            void runUpdateCheck({ force: false });
          }
        },
        onCheckUpdates: () => runUpdateCheck({ force: true }),
        onOpenWhatsNew() {
          whatsNew.open();
        },
        onPinnedSitesChange: updatePinnedSites,
        onExportBackup() {
          const payload = buildBackupPayload({
            preferences,
            pinnedSites: pinned.sites,
            scratchpad: scratchpad.getValue(),
          });
          downloadBackup(payload);
          notify("Backup exported");
        },
        onImportBackup(rawText) {
          const parsed = parseBackupPayload(rawText);

          if (parsed.error) {
            return { error: parsed.error };
          }

          preferences = { ...parsed.preferences };
          changeOrder.stamp(preferences);
          preferenceChanges++;
          void updateLanguage(true);
          save("backup");

          updatePinnedSites(parsed.pinnedSites);

          if (parsed.scratchpad !== null) {
            scratchpad.setValue(parsed.scratchpad);
          }

          notify("Backup restored");

          return { ok: true };
        },
      });
    }

    settings.open(sectionId);
  } catch {
    notify(translator.text("settingsError"));
  } finally {
    settingsLoading = false;
    $("open-settings").removeAttribute("aria-busy");
  }
}

$("open-settings").addEventListener("click", () => {
  void openSettings();
});

function updatePreference(key, value) {
  if (key === "backdrop" && value === backdrops.shimmer) {
    requestShimmerIntro();
  }

  if (key === "backdrop" && value === backdrops.solid && !preferences.pageColor) {
    // The first swatch for this appearance, synced like any chosen color.
    preferences.pageColor = getComputedStyle(document.documentElement)
      .getPropertyValue("--solid-default")
      .trim();
  }

  if (key === "accentMode" && value === accentModes.custom && !preferences.customAccentColor) {
    preferences.customAccentColor = DEFAULT_CUSTOM_ACCENT;
  }

  if (key === "shimmerMode" && value === shimmerModes.custom) {
    if (!preferences.shimmerBaseColor) {
      preferences.shimmerBaseColor = DEFAULT_SHIMMER_BASE;
    }

    if (!preferences.shimmerBandColor) {
      preferences.shimmerBandColor = DEFAULT_SHIMMER_BAND;
    }
  }

  preferences[key] = value;
  changeOrder.stamp(preferences);
  preferenceChanges++;

  if (key === "language") {
    void updateLanguage().then(() => {
  syncOtaReminder();
  whatsNew.checkAndShowOnStartup(hadStoredPreferences);

  if (preferences.checkUpdates) {
    void runUpdateCheck({ force: false });
  }
});
  } else if (key.endsWith("Font")) {
    applyAppearance(preferences);
  } else {
    applyPreferences();
  }

  if (key === "showServiceIcons" || key === "showPinnedSites") {
    renderSites();
  }

  save(key);
}

// Turn icons off when the permission was removed, such as from the extensions page.
function disableServiceIcons() {
  if (preferences.showServiceIcons) {
    updatePreference("showServiceIcons", false);
  }
}

onServiceIconsRevoked(disableServiceIcons);

if (preferences.showServiceIcons) {
  void hasServiceIcons().then((granted) => {
    if (!granted) {
      disableServiceIcons();
    }
  });
}

// Apply preferences changed by another tab or device. Returns whether anything changed.
function applyExternal(value) {
  if (!changeOrder.isCurrent(value)) {
    return false;
  }

  // A current copy is at least as new as a pending startup read, even when it changes nothing.
  preferenceChanges++;

  const next = readPreferences(value);

  if (JSON.stringify(next) === JSON.stringify(preferences)) {
    return false;
  }

  const rowChanged =
    next.showServiceIcons !== preferences.showServiceIcons ||
    next.showPinnedSites !== preferences.showPinnedSites;

  preferences = next;
  void updateLanguage(true);
  settings?.refresh();

  if (rowChanged) {
    renderSites();
  }

  return true;
}

window.addEventListener("storage", (event) => {
  if (event.key === WALLPAPER_KEY || event.key === null) {
    applyWallpaper(event.newValue);
    showStoredWallpaper();
    settings?.refresh();
  }

  if (event.key !== PREFERENCES_KEY && event.key !== null) {
    return;
  }

  try {
    applyExternal(JSON.parse(event.newValue));
  } catch {
    /* Ignore malformed external data. */
  }
});

onSyncedChange((value) => {
  const merged = mergeSynced(value, preferences);

  if (merged && applyExternal(merged)) {
    saveLocal();
  }
});

// Synced preferences win once they exist; otherwise this device seeds them. A snapshot that
// arrives after a change in this tab is older than that change, so the tab's value seeds it.
void readSyncedSnapshot(() => preferenceChanges).then(({ value, stale }) => {
  const merged = mergeSynced(value, preferences);

  if (stale || !merged) {
    syncWriter.write();
    syncWriter.flush();
  } else if (applyExternal(merged)) {
    saveLocal();
  }
});

// Pinned sites. bootstrap.js has already drawn them with letter tiles when they are on. While
// they are off, the list is kept and synced but the row stays empty.
function showsSiteFavicons() {
  return preferences.showServiceIcons && serviceIconsSupported();
}

function renderSites() {
  const row = $("pinned-sites");
  const links = [...row.querySelectorAll("a")];
  const focused = links.indexOf(document.activeElement);

  renderPinnedSites(row, preferences.showPinnedSites ? pinned.sites : []);

  // Keep keyboard focus in the row when another tab or device changes it.
  if (focused !== -1) {
    const next = row.querySelectorAll("a");
    next[Math.min(focused, next.length - 1)]?.focus();
  }

  if (showsSiteFavicons()) {
    void showSiteFavicons(row);
  }

  tabTray.render();
}

if (showsSiteFavicons()) {
  void showSiteFavicons($("pinned-sites"));
}

function updatePinnedSites(sites) {
  pinned = { ...pinned, sites };
  sitesOrder.stamp(pinned);
  siteChanges++;
  renderSites();

  saveLocal(PINNED_SITES_KEY, pinned);
  sitesWriter.write();
  sitesWriter.flush();
}

// Apply pinned sites changed by another tab or device. Returns whether anything changed.
function applyExternalSites(value) {
  if (!sitesOrder.isCurrent(value)) {
    return false;
  }

  // A current copy is at least as new as a pending startup read, even when it changes nothing.
  siteChanges++;

  const next = readPinnedSites(value);

  if (JSON.stringify(next) === JSON.stringify(pinned)) {
    return false;
  }

  pinned = next;
  renderSites();
  settings?.refresh();

  return true;
}

window.addEventListener("storage", (event) => {
  if (event.key !== PINNED_SITES_KEY && event.key !== null) {
    return;
  }

  try {
    applyExternalSites(JSON.parse(event.newValue));
  } catch {
    /* Ignore malformed external data. */
  }
});

onSyncedChange((value) => {
  if (value && typeof value === "object" && applyExternalSites(value)) {
    saveLocal(PINNED_SITES_KEY, pinned);
  }
}, PINNED_SITES_KEY);

// Synced sites win once they exist. Only a list with sites seeds them, so a new device cannot
// replace another device's list with an empty one before sync delivers it. A snapshot that
// arrives after a change in this tab is older than that change, so the tab's list seeds it.
void readSyncedSnapshot(() => siteChanges, PINNED_SITES_KEY).then(({ value, stale }) => {
  const hasSyncedSites = Boolean(value) && typeof value === "object";
  const seedsSync = stale || (!hasSyncedSites && pinned.sites.length > 0);

  if (seedsSync) {
    sitesWriter.write();
    sitesWriter.flush();
  } else if (hasSyncedSites && applyExternalSites(value)) {
    saveLocal(PINNED_SITES_KEY, pinned);
  }
});

void updateLanguage().then(() => {
  syncOtaReminder();
  whatsNew.checkAndShowOnStartup(hadStoredPreferences);

  if (preferences.checkUpdates) {
    void runUpdateCheck({ force: false });
  }
});

async function updateLanguage(updateAppearance = false) {
  const selection = resolveLanguage(preferences.language, navigator.languages);
  activeLocale = selection.locale;

  applyPreferences(updateAppearance);

  const result = await translator.select(selection.language);

  if (result.stale) {
    return;
  }

  document.documentElement.lang = result.failed ? "en" : selection.locale;
  translator.apply(document);

  if (result.failed) {
    notify(translator.text("languageError"));
  }
}

window.addEventListener("languagechange", () => {
  if (preferences.language === "auto") {
    void updateLanguage().then(() => {
  syncOtaReminder();
  whatsNew.checkAndShowOnStartup(hadStoredPreferences);

  if (preferences.checkUpdates) {
    void runUpdateCheck({ force: false });
  }
});
  }
});
