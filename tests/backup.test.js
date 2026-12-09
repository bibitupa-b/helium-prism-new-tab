import { describe, expect, test } from "bun:test";
import { BACKUP_SCHEMA, buildBackupPayload, parseBackupPayload } from "../src/lib/backup.js";
import { defaults } from "../src/lib/model.js";

describe("settings JSON backup", () => {
  test("round-trips preferences, pinned sites, and scratchpad safely", () => {
    const payload = buildBackupPayload({
      preferences: {
        ...defaults,
        showWeather: true,
        weatherCity: "Berlin",
        weatherUnit: "C",
        pomodoroFocusMinutes: 30,
        clockPosition: "above",
        showSearchBar: false,
        tabTrayMode: "pinned",
        layoutOffsetX: -12,
        layoutOffsetY: 16,
        accentMode: "monochrome",
        shimmerMode: "oled",
        checkUpdates: true,
      },
      pinnedSites: [{ url: "https://github.com/", title: "GitHub" }],
      scratchpad: "Ship Helium Prism New Tab",
    });

    expect(payload.schema).toBe(BACKUP_SCHEMA);

    const parsed = parseBackupPayload(JSON.stringify(payload));
    expect(parsed.error).toBeUndefined();
    expect(parsed.preferences.showWeather).toBe(true);
    expect(parsed.preferences.weatherCity).toBe("Berlin");
    expect(parsed.preferences.pomodoroFocusMinutes).toBe(30);
    expect(parsed.preferences.clockPosition).toBe("above");
    expect(parsed.preferences.showSearchBar).toBe(false);
    expect(parsed.preferences.tabTrayMode).toBe("pinned");
    expect(parsed.preferences.layoutOffsetX).toBe(-12);
    expect(parsed.preferences.layoutOffsetY).toBe(16);
    expect(parsed.preferences.accentMode).toBe("monochrome");
    expect(parsed.preferences.shimmerMode).toBe("oled");
    expect(parsed.preferences.checkUpdates).toBe(true);
    expect(parsed.pinnedSites).toEqual([{ url: "https://github.com/", title: "GitHub" }]);
    expect(parsed.scratchpad).toBe("Ship Helium Prism New Tab");
  });

  test("rejects malformed JSON and wrong schema", () => {
    expect(parseBackupPayload("{bad").error).toBe("invalid_json");
    expect(parseBackupPayload(JSON.stringify({ schema: "other" })).error).toBe("invalid_schema");
  });

  test("sanitizes invalid preference values during import", () => {
    const raw = JSON.stringify({
      schema: BACKUP_SCHEMA,
      version: 1,
      preferences: {
        theme: "neon-invalid",
        pomodoroFocusMinutes: 9999,
        weatherUnit: "K",
      },
      pinnedSites: [{ url: "javascript:alert(1)", title: "Bad" }],
    });

    const parsed = parseBackupPayload(raw);
    expect(parsed.preferences.theme).toBe(defaults.theme);
    expect(parsed.preferences.pomodoroFocusMinutes).toBe(defaults.pomodoroFocusMinutes);
    expect(parsed.preferences.weatherUnit).toBe(defaults.weatherUnit);
    expect(parsed.pinnedSites).toEqual([]);
  });
});
