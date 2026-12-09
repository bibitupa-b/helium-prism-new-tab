import { expect, test } from "bun:test";
import { readPreferences, fontFamily, fonts, resolvedFonts } from "../src/lib/model.js";

test("validates display and font preferences, ignoring legacy shortcuts", () => {
  const value = readPreferences({
    theme: "bad",
    showClock: "no",
    showSeconds: true,
    showDate: false,
    showServiceIcons: false,
    clockFont: "mono",
    dateFont: "serif",
    shortcuts: [],
  });

  expect(value.theme).toBe("dark");
  expect(value.showClock).toBe(true);
  expect(value.showSeconds).toBe(true);
  expect(value.showDate).toBe(false);
  expect(value.showServiceIcons).toBe(false);
  expect(readPreferences({ showServiceIcons: "true" }).showServiceIcons).toBe(false);
  expect(value.typeToSearch).toBe(true);
  expect(readPreferences({ typeToSearch: false }).typeToSearch).toBe(false);
  expect(readPreferences({ typeToSearch: "no" }).typeToSearch).toBe(true);

  expect(value.clockFont).toBe("mono");
  expect(value.dateFont).toBe("inherit");
  expect(value.dateCustomFont).toBe("");
  expect(value.uiFont).toBe("custom");
  expect(value.uiCustomFont).toBe("JetBrains Mono");
  expect(value.showWeather).toBe(false);
  expect(value.showScratchpad).toBe(true);
  expect(value.showPomodoro).toBe(true);
  expect(value.showCalculator).toBe(true);
  expect(value.pomodoroFocusMinutes).toBe(25);
  expect(value.pomodoroBreakMinutes).toBe(5);

  expect(value).not.toHaveProperty("shortcuts");
  expect(readPreferences({ clockFont: "__proto__" }).clockFont).toBe("inherit");
  expect(readPreferences(null).showSeconds).toBe(false);
});

test("custom font names survive preferences and stay literal CSS families", () => {
  const saved = readPreferences({
    clockFont: "custom",
    clockCustomFont: "JetBrains Mono",
    dateCustomFont: 123,
  });

  expect(saved.clockFont).toBe("custom");
  expect(saved.clockCustomFont).toBe("JetBrains Mono");
  expect(saved.dateCustomFont).toBe("");

  expect(fontFamily(" JetBrains Mono ")).toBe(`"JetBrains Mono", ${fonts.system}`);
  expect(fontFamily("   ")).toBe(fonts.system);
  expect(fontFamily('A"B')).toBe(`"A\\"B", ${fonts.system}`);
  expect(fontFamily("Georgia, serif")).toBe(`"Georgia, serif", ${fonts.system}`);
  expect(fontFamily("日本語フォント")).toBe(`"日本語フォント", ${fonts.system}`);
});

test("global fonts cascade unless a component overrides them", () => {
  const preferences = readPreferences({
    uiFont: "custom",
    uiCustomFont: "Inter",
    monoFont: "custom",
    monoCustomFont: "JetBrains Mono",
  });

  const resolved = resolvedFonts(preferences);

  expect(resolved.clock).toBe(resolved.interface);
  expect(resolved.date).toBe(resolved.interface);
  expect(resolved.search).toBe(resolved.interface);

  preferences.dateFont = "custom";
  preferences.dateCustomFont = "Georgia";
  preferences.uiCustomFont = "Avenir";

  expect(resolvedFonts(preferences).date).toStartWith('"Georgia",');
  expect(resolvedFonts(preferences).search).toStartWith('"Avenir",');

  preferences.dateFont = "inherit";

  expect(resolvedFonts(preferences).date).toBe(resolvedFonts(preferences).interface);

  preferences.clockFont = "mono";
  preferences.monoCustomFont = "";

  expect(resolvedFonts(preferences).clock).toBe(fonts.mono);
});

test("pinned sites are off unless turned on", () => {
  expect(readPreferences(null).showPinnedSites).toBe(false);
  expect(readPreferences({ showPinnedSites: true }).showPinnedSites).toBe(true);
  expect(readPreferences({ showPinnedSites: "true" }).showPinnedSites).toBe(false);
});

test("keeps a valid dark background style", () => {
  expect(readPreferences(null).background).toBe("helium");
  expect(readPreferences({ background: "blend" }).background).toBe("blend");
  expect(readPreferences({ background: "oled" }).background).toBe("oled");
  expect(readPreferences({ background: "separate" }).background).toBe("helium");
});

test("accepts only a six-digit page color", () => {
  expect(readPreferences({}).pageColor).toBe("");
  expect(readPreferences({ pageColor: "#DDEEFF" }).pageColor).toBe("#ddeeff");
  expect(readPreferences({ backdrop: "shimmer" }).backdrop).toBe("shimmer");
  expect(readPreferences({ pageColor: "transparent" }).pageColor).toBe("");
});

test("validates layout, clock position, search bar, and quick-access tray preferences", () => {
  const defaults = readPreferences(null);

  expect(defaults.clockPosition).toBe("below");
  expect(defaults.showSearchBar).toBe(true);
  expect(defaults.tabTrayMode).toBe("auto");
  expect(defaults.layoutOffsetX).toBe(0);
  expect(defaults.layoutOffsetY).toBe(0);

  const custom = readPreferences({
    clockPosition: "above",
    showSearchBar: false,
    tabTrayMode: "pinned",
    layoutOffsetX: -25,
    layoutOffsetY: 18,
  });

  expect(custom.clockPosition).toBe("above");
  expect(custom.showSearchBar).toBe(false);
  expect(custom.tabTrayMode).toBe("pinned");
  expect(custom.layoutOffsetX).toBe(-25);
  expect(custom.layoutOffsetY).toBe(18);

  const clamped = readPreferences({
    clockPosition: "left",
    showSearchBar: "no",
    tabTrayMode: "recent",
    layoutOffsetX: 999,
    layoutOffsetY: -999,
  });

  expect(clamped.clockPosition).toBe("below");
  expect(clamped.showSearchBar).toBe(true);
  expect(clamped.tabTrayMode).toBe("auto");
  expect(clamped.layoutOffsetX).toBe(35);
  expect(clamped.layoutOffsetY).toBe(-20);

  const invalidOffsets = readPreferences({
    layoutOffsetX: true,
    layoutOffsetY: "",
  });

  expect(invalidOffsets.layoutOffsetX).toBe(0);
  expect(invalidOffsets.layoutOffsetY).toBe(0);
});

test("validates accent and shimmer color preferences", () => {
  const defaults = readPreferences(null);

  expect(defaults.accentMode).toBe("prism");
  expect(defaults.customAccentColor).toBe("");
  expect(defaults.shimmerMode).toBe("auto");
  expect(defaults.shimmerBaseColor).toBe("");
  expect(defaults.shimmerBandColor).toBe("");

  const custom = readPreferences({
    accentMode: "custom",
    customAccentColor: "#FF8800",
    shimmerMode: "custom",
    shimmerBaseColor: "#000000",
    shimmerBandColor: "#1A1A2E",
  });

  expect(custom.accentMode).toBe("custom");
  expect(custom.customAccentColor).toBe("#ff8800");
  expect(custom.shimmerMode).toBe("custom");
  expect(custom.shimmerBaseColor).toBe("#000000");
  expect(custom.shimmerBandColor).toBe("#1a1a2e");

  expect(readPreferences({ accentMode: "monochrome" }).accentMode).toBe("monochrome");
  expect(readPreferences({ accentMode: "wallpaper" }).accentMode).toBe("wallpaper");
  expect(readPreferences({ shimmerMode: "oled" }).shimmerMode).toBe("oled");
  expect(readPreferences({ accentMode: "rainbow", customAccentColor: "red" })).toMatchObject({
    accentMode: "prism",
    customAccentColor: "",
  });
  expect(defaults.checkUpdates).toBe(false);
  expect(readPreferences({ checkUpdates: true }).checkUpdates).toBe(true);
  expect(readPreferences({ checkUpdates: "yes" }).checkUpdates).toBe(false);
});
