// Validated JSON backup export & import for preferences, pinned sites, and scratchpad.

import { readPinnedSites, readPreferences } from "./model.js";

export const BACKUP_SCHEMA = "helium-prism-new-tab-backup";
export const BACKUP_VERSION = 1;

export function buildBackupPayload({ preferences, pinnedSites, scratchpad = "" }) {
  const cleanPrefs = readPreferences(preferences);
  delete cleanPrefs.changedAt;
  delete cleanPrefs.changedBy;

  const cleanSites = readPinnedSites({ sites: pinnedSites }).sites;

  return {
    schema: BACKUP_SCHEMA,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    preferences: cleanPrefs,
    pinnedSites: cleanSites,
    scratchpad: typeof scratchpad === "string" ? scratchpad.slice(0, 50000) : "",
  };
}

export function parseBackupPayload(rawText) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { error: "empty" };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { error: "invalid_json" };
  }

  if (!parsed || typeof parsed !== "object" || parsed.schema !== BACKUP_SCHEMA) {
    return { error: "invalid_schema" };
  }

  const preferences = readPreferences(parsed.preferences);
  const pinnedSites = readPinnedSites({ sites: parsed.pinnedSites }).sites;
  const scratchpad =
    typeof parsed.scratchpad === "string" ? parsed.scratchpad.slice(0, 50000) : null;

  return { preferences, pinnedSites, scratchpad };
}

export function downloadBackup(payload) {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const link = document.createElement("a");
  link.href = url;
  link.download = `helium-prism-new-tab-backup-${dateStamp}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
