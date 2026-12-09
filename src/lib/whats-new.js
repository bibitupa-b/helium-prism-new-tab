import { compareSemver, REPO_RELEASES_URL } from "./updater.js";

export const LAST_SEEN_VERSION_KEY = "helium_last_seen_version";

export function readLastSeenVersion(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(LAST_SEEN_VERSION_KEY) || "";
  } catch {
    return "";
  }
}

export function writeLastSeenVersion(version, storage = globalThis.localStorage) {
  if (!version) {
    return;
  }

  try {
    storage?.setItem(LAST_SEEN_VERSION_KEY, version);
  } catch {
    /* Ignore storage quota errors. */
  }
}

export function hasWhatsNewEntry(catalog, version) {
  return Boolean(
    catalog &&
    typeof catalog === "object" &&
    Object.hasOwn(catalog, version) &&
    Array.isArray(catalog[version]?.items) &&
    catalog[version].items.length > 0,
  );
}

export function shouldShowWhatsNew({
  currentVersion,
  lastSeenVersion,
  hasExistingPreferences,
  catalog,
}) {
  if (!currentVersion || !/^\d+\.\d+\.\d+/.test(currentVersion)) {
    return false;
  }

  if (catalog && !hasWhatsNewEntry(catalog, currentVersion)) {
    return false;
  }

  // Fresh first-time installs record the version silently; upgrades from older versions show once.
  if (!lastSeenVersion) {
    return Boolean(hasExistingPreferences);
  }

  return compareSemver(currentVersion, lastSeenVersion) > 0;
}

export function resolveWhatsNewEntry(catalog, version) {
  if (!catalog || typeof catalog !== "object") {
    return null;
  }

  if (hasWhatsNewEntry(catalog, version)) {
    return { version, items: catalog[version].items };
  }

  const versions = Object.keys(catalog)
    .filter((key) => hasWhatsNewEntry(catalog, key))
    .sort((a, b) => compareSemver(b, a));
  const fallback = versions[0];

  if (!fallback) {
    return null;
  }

  return { version: fallback, items: catalog[fallback].items };
}

function attachLightDismissFallback(dialog) {
  if ("closedBy" in HTMLDialogElement.prototype) {
    return;
  }

  const isOutside = (event) => {
    const rect = dialog.getBoundingClientRect();

    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  let pressedOutside = false;

  dialog.addEventListener("pointerdown", (event) => {
    pressedOutside = event.target === dialog && isOutside(event);
  });

  dialog.addEventListener("pointerup", (event) => {
    if (pressedOutside && event.target === dialog && isOutside(event)) {
      dialog.close();
    }

    pressedOutside = false;
  });
}

export function createWhatsNewDialog({
  dialog,
  versionEl,
  listEl,
  releaseLinkEl,
  currentVersion,
  catalog,
  storage = globalThis.localStorage,
}) {
  if (!dialog) {
    return {
      open() {},
      checkAndShowOnStartup() {},
    };
  }

  attachLightDismissFallback(dialog);

  dialog.addEventListener("close", () => {
    dialog.returnValue = "";
    writeLastSeenVersion(currentVersion, storage);
  });

  function render() {
    const entry = resolveWhatsNewEntry(catalog, currentVersion);
    const displayVersion = entry?.version || currentVersion;
    const items = entry?.items ?? [];

    if (versionEl) {
      versionEl.textContent = `v${displayVersion}`;
    }

    if (releaseLinkEl) {
      releaseLinkEl.href = `${REPO_RELEASES_URL}/tag/v${displayVersion}`;
    }

    if (listEl) {
      const fragment = document.createDocumentFragment();

      for (const text of items) {
        const li = document.createElement("li");
        li.textContent = text;
        fragment.append(li);
      }

      listEl.replaceChildren(fragment);
    }
  }

  function open() {
    render();

    if (!dialog.open) {
      dialog.showModal();
    }
  }

  function checkAndShowOnStartup(hasExistingPreferences) {
    const lastSeenVersion = readLastSeenVersion(storage);

    if (shouldShowWhatsNew({ currentVersion, lastSeenVersion, hasExistingPreferences, catalog })) {
      open();
    } else if (lastSeenVersion !== currentVersion) {
      writeLastSeenVersion(currentVersion, storage);
    }
  }

  return { open, checkAndShowOnStartup };
}
