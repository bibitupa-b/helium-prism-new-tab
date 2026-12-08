import { describe, expect, test } from "bun:test";
import { evaluateExpression } from "../src/lib/calculator.js";

describe("inline calculator", () => {
  test("evaluates basic arithmetic and operator precedence", () => {
    expect(evaluateExpression("2 + 3 * 4")?.raw).toBe("14");
    expect(evaluateExpression("(1920 / 16) * 9")?.raw).toBe("1080");
    expect(evaluateExpression("2 ^ 10")?.raw).toBe("1024");
    expect(evaluateExpression("2 ** 8")?.raw).toBe("256");
    expect(evaluateExpression("0.1 + 0.2")?.raw).toBe("0.3");
  });

  test("supports functions, constants, percentages, and explicit = prefix", () => {
    expect(evaluateExpression("sqrt(144)")?.raw).toBe("12");
    expect(evaluateExpression("20% of 450")?.raw).toBe("90");
    expect(evaluateExpression("200 * 15%")?.raw).toBe("30");
    expect(evaluateExpression("= 42")?.raw).toBe("42");
    expect(evaluateExpression("round(pi * 100)")?.raw).toBe("314");
  });

  test("ignores plain numbers, dates, IP addresses, and invalid input", () => {
    expect(evaluateExpression("2026")).toBeNull();
    expect(evaluateExpression("127.0.0.1")).toBeNull();
    expect(evaluateExpression("2026-12-08")).toBeNull();
    expect(evaluateExpression("10 / 0")).toBeNull();
    expect(evaluateExpression("hello world")).toBeNull();
  });
});
