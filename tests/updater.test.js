import { expect, test } from "bun:test";
import {
  checkForUpdates,
  compareSemver,
  shouldShowOtaReminder,
  UPDATE_STATUS,
  validateLatestPayload,
} from "../src/lib/updater.js";
import {
  hasWhatsNewEntry,
  resolveWhatsNewEntry,
  shouldShowWhatsNew,
} from "../src/lib/whats-new.js";

function memoryStorage() {
  const map = new Map();

  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

test("compares semantic versions accurately", () => {
  expect(compareSemver("1.2.0", "1.1.0")).toBe(1);
  expect(compareSemver("v1.2.0", "1.2.0")).toBe(0);
  expect(compareSemver("1.1.9", "1.2.0")).toBe(-1);
  expect(compareSemver("2.0.0", "1.99.99")).toBe(1);
  expect(compareSemver("invalid", "1.0.0")).toBe(0);
});

test("validates latest.json payload and strips untrusted external URLs", () => {
  const valid = validateLatestPayload({
    version: "1.2.0",
    tag: "v1.2.0",
    releaseUrl: "https://github.com/bibitupa-b/helium-prism-new-tab/releases/tag/v1.2.0",
    crxUrl:
      "https://github.com/bibitupa-b/helium-prism-new-tab/releases/download/v1.2.0/helium-prism-new-tab-1.2.0.crx",
    zipUrl: "https://evil.example/payload.zip",
  });

  expect(valid).toEqual({
    version: "1.2.0",
    tag: "v1.2.0",
    publishedAt: "",
    releaseUrl: "https://github.com/bibitupa-b/helium-prism-new-tab/releases/tag/v1.2.0",
    crxUrl:
      "https://github.com/bibitupa-b/helium-prism-new-tab/releases/download/v1.2.0/helium-prism-new-tab-1.2.0.crx",
    zipUrl: "",
  });

  expect(validateLatestPayload({ version: "bad" })).toBeNull();
  expect(validateLatestPayload(null)).toBeNull();
});

test("caches update checks for 24h unless forced", async () => {
  const storage = memoryStorage();
  let calls = 0;

  const fetchImpl = async () => {
    calls++;

    return {
      ok: true,
      async json() {
        return {
          version: "1.2.0",
          tag: "v1.2.0",
          releaseUrl: "https://github.com/bibitupa-b/helium-prism-new-tab/releases/tag/v1.2.0",
        };
      },
    };
  };

  const first = await checkForUpdates({
    currentVersion: "1.1.0",
    now: 1000,
    fetchImpl,
    storage,
  });

  expect(first.status).toBe(UPDATE_STATUS.available);
  expect(first.fromCache).toBe(false);
  expect(calls).toBe(1);

  const cached = await checkForUpdates({
    currentVersion: "1.1.0",
    now: 1000 + 60_000,
    fetchImpl,
    storage,
  });

  expect(cached.status).toBe(UPDATE_STATUS.available);
  expect(cached.fromCache).toBe(true);
  expect(calls).toBe(1);

  const forced = await checkForUpdates({
    currentVersion: "1.2.0",
    force: true,
    now: 1000 + 60_000,
    fetchImpl,
    storage,
  });

  expect(forced.status).toBe(UPDATE_STATUS.upToDate);
  expect(forced.fromCache).toBe(false);
  expect(calls).toBe(2);
});

test("shows OTA reminder only when native OTA and daily checks are off and not dismissed", () => {
  expect(shouldShowOtaReminder({ hasNativeOta: false, checkUpdates: false, dismissed: false })).toBe(
    true,
  );
  expect(shouldShowOtaReminder({ hasNativeOta: true, checkUpdates: false, dismissed: false })).toBe(
    false,
  );
  expect(shouldShowOtaReminder({ hasNativeOta: false, checkUpdates: true, dismissed: false })).toBe(
    false,
  );
  expect(shouldShowOtaReminder({ hasNativeOta: false, checkUpdates: false, dismissed: true })).toBe(
    false,
  );
});

test("shows What's new dialog strictly once on upgrade and never on brand-new install", () => {
  expect(
    shouldShowWhatsNew({
      currentVersion: "1.2.0",
      lastSeenVersion: "",
      hasExistingPreferences: false,
    }),
  ).toBe(false);

  expect(
    shouldShowWhatsNew({
      currentVersion: "1.2.0",
      lastSeenVersion: "",
      hasExistingPreferences: true,
    }),
  ).toBe(true);

  expect(
    shouldShowWhatsNew({
      currentVersion: "1.2.0",
      lastSeenVersion: "1.1.0",
      hasExistingPreferences: true,
    }),
  ).toBe(true);

  expect(
    shouldShowWhatsNew({
      currentVersion: "1.2.0",
      lastSeenVersion: "1.2.0",
      hasExistingPreferences: true,
    }),
  ).toBe(false);

  const catalog = {
    "1.2.0": { items: ["OTA updates"] },
    "1.1.0": { items: ["Clock position"] },
  };

  expect(hasWhatsNewEntry(catalog, "1.2.0")).toBe(true);
  expect(hasWhatsNewEntry(catalog, "1.2.1")).toBe(false);
  expect(hasWhatsNewEntry(catalog, "toString")).toBe(false);

  expect(
    shouldShowWhatsNew({
      currentVersion: "1.2.1",
      lastSeenVersion: "1.2.0",
      hasExistingPreferences: true,
      catalog,
    }),
  ).toBe(false);

  expect(
    shouldShowWhatsNew({
      currentVersion: "1.2.0",
      lastSeenVersion: "1.1.0",
      hasExistingPreferences: true,
      catalog,
    }),
  ).toBe(true);

  expect(resolveWhatsNewEntry(catalog, "1.2.0")).toEqual({
    version: "1.2.0",
    items: ["OTA updates"],
  });
  expect(resolveWhatsNewEntry(catalog, "1.2.1")).toEqual({
    version: "1.2.0",
    items: ["OTA updates"],
  });
});
