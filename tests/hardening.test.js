import { expect, test } from "bun:test";
import { sanitizeTrayHistory } from "../src/lib/tab-tray.js";
import { describeWeather } from "../src/lib/weather.js";

test("weather labels cover freezing precipitation, snow showers, and unknown keys safely", () => {
  expect(describeWeather(56)).toBe("Freezing drizzle");
  expect(describeWeather(57)).toBe("Freezing drizzle");
  expect(describeWeather(66)).toBe("Freezing rain");
  expect(describeWeather(67)).toBe("Freezing rain");
  expect(describeWeather(77)).toBe("Snow grains");
  expect(describeWeather(85)).toBe("Snow showers");
  expect(describeWeather(86)).toBe("Heavy snow showers");
  expect(describeWeather(999)).toBe("Clear");
  expect(describeWeather("toString")).toBe("Clear");
});

test("tab tray history validation drops unsafe URLs, duplicates, and malformed entries", () => {
  const cleaned = sanitizeTrayHistory([
    null,
    { url: "javascript:alert(1)", name: "XSS", count: 99 },
    { url: "data:text/html,hi", name: "Data", count: 10 },
    { url: "https://user:pass@example.com", name: "Auth", count: 5 },
    { url: "https://github.com", name: "GitHub", count: 4.9, lastVisit: 1000 },
    { url: "https://www.github.com/", name: "Duplicate", count: 99, lastVisit: 2000 },
    { url: "https://example.org/docs", name: "\u0000\n", count: -3, lastVisit: "bad" },
  ]);

  expect(cleaned).toEqual([
    { url: "https://github.com/", name: "GitHub", count: 4, lastVisit: 1000 },
    { url: "https://example.org/docs", name: "example.org", count: 0, lastVisit: 0 },
  ]);

  expect(sanitizeTrayHistory("not-an-array")).toEqual([]);
});
