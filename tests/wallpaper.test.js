import { expect, test } from "bun:test";
import { extractAccentFromPixels, readWallpaper, useDarkInk } from "../src/lib/wallpaper.js";

const id = "0b2a5c4e-1f3d-4c7a-9e8b-6d5f4a3b2c1d";
const preview = "data:image/webp;base64,UklGRg==";

test("accepts only a well-formed photo record", () => {
  const valid = JSON.stringify({
    id,
    preview,
    darkInk: true,
    accentLight: "#2244AA",
    accentDark: "#99BBFF",
  });

  expect(readWallpaper(valid)).toEqual({
    id,
    preview,
    darkInk: true,
    accentLight: "#2244aa",
    accentDark: "#99bbff",
  });

  const invalidAccent = JSON.stringify({
    id,
    preview,
    darkInk: false,
    accentLight: "javascript:bad",
    accentDark: "#fff",
  });

  expect(readWallpaper(invalidAccent)).toEqual({ id, preview, darkInk: false });

  expect(readWallpaper(JSON.stringify({ id: "../x", preview }))).toBeUndefined();
  expect(
    readWallpaper(JSON.stringify({ id, preview: "data:image/png;base64,iVBORw==" })),
  ).toBeUndefined();
  expect(readWallpaper(JSON.stringify({ id, preview: `${preview}") ; url("x` }))).toBeUndefined();
  expect(readWallpaper("{not json")).toBeUndefined();
  expect(readWallpaper(null)).toBeUndefined();
});

test("picks black text on light colors and white text on dark ones", () => {
  expect(useDarkInk([255, 255, 255])).toBe(true);
  expect(useDarkInk([0, 0, 0])).toBe(false);

  // Black and white contrast equally at about #777777.
  expect(useDarkInk([119, 119, 119])).toBe(true);
  expect(useDarkInk([117, 117, 117])).toBe(false);
});

test("extracts contrasting light and dark accents from chromatic pixels", () => {
  // Vibrant crimson car photo sample.
  const crimson = new Uint8ClampedArray([
    210, 40, 50, 255, 200, 35, 45, 255, 30, 30, 35, 255, 220, 48, 56, 255,
  ]);
  const accent = extractAccentFromPixels(crimson);

  expect(accent.accentLight).toMatch(/^#[0-9a-f]{6}$/);
  expect(accent.accentDark).toMatch(/^#[0-9a-f]{6}$/);
  expect(accent.accentLight).not.toBe(accent.accentDark);

  const toRgb = (hex) =>
    hex
      .slice(1)
      .match(/../g)
      .map((part) => Number.parseInt(part, 16));
  const [lr, lg, lb] = toRgb(accent.accentLight);
  const [dr, dg, db] = toRgb(accent.accentDark);

  expect(lr).toBeGreaterThan(lg);
  expect(lr).toBeGreaterThan(lb);
  expect(dr).toBeGreaterThan(dg);
  expect(dr).toBeGreaterThan(db);
});

test("falls back to neutral monochrome accents on grayscale pixels", () => {
  const gray = new Uint8ClampedArray([120, 120, 120, 255, 40, 40, 40, 255, 220, 220, 220, 255]);
  const accent = extractAccentFromPixels(gray);

  expect(accent).toEqual({ accentLight: "#2c2e2e", accentDark: "#e4e6e6" });
});
