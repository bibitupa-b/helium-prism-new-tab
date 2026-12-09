export const LATEST_FEED_URL = "https://bibitupa-b.github.io/helium-prism-new-tab/latest.json";
export const REPO_RELEASES_URL = "https://github.com/bibitupa-b/helium-prism-new-tab/releases";

const ALLOWED_REPO_PREFIX = "https://github.com/bibitupa-b/helium-prism-new-tab/";
const UPDATE_CACHE_KEY = "helium_update_check";
const REMINDER_DISMISSED_KEY = "helium_ota_reminder_dismissed";
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export const UPDATE_STATUS = {
  idle: "idle",
  checking: "checking",
  upToDate: "up_to_date",
  available: "available",
  error: "error",
};

function parseSemver(value) {
  if (typeof value !== "string") {
    return null;
  }

  const match = value.trim().match(/^v?(\d+)\.(\d+)\.(\d+)/i);

  if (!match) {
    return null;
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareSemver(a, b) {
  const left = parseSemver(a);
  const right = parseSemver(b);

  if (!left || !right) {
    return 0;
  }

  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) {
      return left[i] > right[i] ? 1 : -1;
    }
  }

  return 0;
}

export function safeRepoUrl(value) {
  if (typeof value !== "string") {
    return "";
  }

  try {
    const parsed = new URL(value);

    if (parsed.protocol !== "https:" || !parsed.href.startsWith(ALLOWED_REPO_PREFIX)) {
      return "";
    }

    return parsed.href;
  } catch {
    return "";
  }
}

export function validateLatestPayload(payload) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const version = typeof payload.version === "string" ? payload.version.trim() : "";

  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    return null;
  }

  const releaseUrl = safeRepoUrl(payload.releaseUrl) || `${REPO_RELEASES_URL}/tag/v${version}`;
  const crxUrl = safeRepoUrl(payload.crxUrl);
  const zipUrl = safeRepoUrl(payload.zipUrl);
  const tag =
    typeof payload.tag === "string" && /^v\d+\.\d+\.\d+$/.test(payload.tag)
      ? payload.tag
      : `v${version}`;
  const publishedAt = typeof payload.publishedAt === "string" ? payload.publishedAt : "";

  return { version, tag, publishedAt, releaseUrl, crxUrl, zipUrl };
}

export function getInstallInfo(fallbackVersion = "0.0.0") {
  let manifest = null;

  try {
    if (typeof chrome !== "undefined" && typeof chrome.runtime?.getManifest === "function") {
      manifest = chrome.runtime.getManifest();
    }
  } catch {
    manifest = null;
  }

  const version = typeof manifest?.version === "string" ? manifest.version : fallbackVersion;
  const hasNativeOta = typeof manifest?.update_url === "string" && manifest.update_url.length > 0;

  return { version, hasNativeOta };
}

export function readCachedUpdateCheck(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(UPDATE_CACHE_KEY);

    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw);
    const latest = validateLatestPayload(parsed?.latest);

    if (!latest || !Number.isFinite(parsed?.checkedAt)) {
      return null;
    }

    return { checkedAt: parsed.checkedAt, latest };
  } catch {
    return null;
  }
}

function writeCachedUpdateCheck(record, storage = globalThis.localStorage) {
  try {
    storage?.setItem(UPDATE_CACHE_KEY, JSON.stringify(record));
  } catch {
    /* Ignore storage quota errors. */
  }
}

export function isOtaReminderDismissed(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(REMINDER_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissOtaReminder(storage = globalThis.localStorage) {
  try {
    storage?.setItem(REMINDER_DISMISSED_KEY, "1");
  } catch {
    /* Ignore storage quota errors. */
  }
}

export function shouldShowOtaReminder({ hasNativeOta, checkUpdates, dismissed }) {
  return !hasNativeOta && !checkUpdates && !dismissed;
}

export async function checkForUpdates({
  currentVersion,
  force = false,
  now = Date.now(),
  fetchImpl = globalThis.fetch,
  storage = globalThis.localStorage,
} = {}) {
  if (!force) {
    const cached = readCachedUpdateCheck(storage);

    if (cached && now - cached.checkedAt < CHECK_INTERVAL_MS) {
      const hasUpdate = compareSemver(cached.latest.version, currentVersion) > 0;

      return {
        status: hasUpdate ? UPDATE_STATUS.available : UPDATE_STATUS.upToDate,
        currentVersion,
        latest: cached.latest,
        checkedAt: cached.checkedAt,
        fromCache: true,
      };
    }
  }

  if (typeof fetchImpl !== "function") {
    return { status: UPDATE_STATUS.error, currentVersion };
  }

  try {
    const response = await fetchImpl(LATEST_FEED_URL, { cache: "no-store" });

    if (!response.ok) {
      return { status: UPDATE_STATUS.error, currentVersion };
    }

    const latest = validateLatestPayload(await response.json());

    if (!latest) {
      return { status: UPDATE_STATUS.error, currentVersion };
    }

    writeCachedUpdateCheck({ checkedAt: now, latest }, storage);
    const hasUpdate = compareSemver(latest.version, currentVersion) > 0;

    return {
      status: hasUpdate ? UPDATE_STATUS.available : UPDATE_STATUS.upToDate,
      currentVersion,
      latest,
      checkedAt: now,
      fromCache: false,
    };
  } catch {
    return { status: UPDATE_STATUS.error, currentVersion };
  }
}
