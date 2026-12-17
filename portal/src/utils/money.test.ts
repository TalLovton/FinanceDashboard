import { describe, expect, it } from "vitest";
import { formatAgorot, formatAgorotPlain, formatPctTenths, MASK, parseAgorot } from "./money";

const strip = (s: string) => s.replace(/[\u200e\u200f]/g, "").replace(/\u00a0/g, " ").trim();

describe("formatAgorot", () => {
  it("formats whole shekels without decimals and fractions with two", () => {
    expect(strip(formatAgorot(654000))).toBe("6,540 ₪");
    expect(strip(formatAgorot(39733))).toBe("397.33 ₪");
  });
  it("handles zero, negative and large values", () => {
    expect(strip(formatAgorot(0))).toBe("0 ₪");
    expect(strip(formatAgorot(-12345))).toContain("123.45");
    expect(formatAgorot(-12345)).toContain("-");
    expect(strip(formatAgorot(Number.MAX_SAFE_INTEGER - 1))).toContain("₪");
  });
  it("adds an explicit plus only when asked and only for positive values", () => {
    expect(formatAgorot(100, { explicitPlus: true })).toMatch(/^\+/);
    expect(formatAgorot(0, { explicitPlus: true })).not.toMatch(/^\+/);
    expect(formatAgorot(100)).not.toMatch(/^\+/);
  });
  it("masks in privacy mode with a fixed-width string, whatever the amount", () => {
    expect(formatAgorot(5, { masked: true })).toBe(MASK);
    expect(formatAgorot(123456789, { masked: true })).toBe(MASK);
  });
  it("rejects non-integer or unsafe amounts", () => {
    expect(() => formatAgorot(1.5)).toThrow(RangeError);
    expect(() => formatAgorot(Number.MAX_SAFE_INTEGER + 2)).toThrow(RangeError);
  });
});

describe("parseAgorot", () => {
  it("parses plain, comma and shekel-sign input into integer agorot", () => {
    expect(parseAgorot("1500")).toBe(150000);
    expect(parseAgorot("1,500.5")).toBe(150050);
    expect(parseAgorot("₪ 12.34")).toBe(1234);
    expect(parseAgorot("0.07")).toBe(7);
    expect(parseAgorot("0")).toBe(0);
  });
  it("rejects malformed input instead of returning 0", () => {
    for (const bad of ["", "abc", "1.234", "1..2", "--1", "12a", "1e3", ".5", "NaN"]) {
      expect(parseAgorot(bad)).toBeNull();
    }
  });
  it("rejects negatives unless allowed", () => {
    expect(parseAgorot("-5")).toBeNull();
    expect(parseAgorot("-5", { allowNegative: true })).toBe(-500);
  });
  it("rejects values beyond the safe integer range", () => {
    expect(parseAgorot("90071992547409.92")).toBeNull();
    expect(parseAgorot("9007199254740.99")).toBe(900719925474099);
  });
});

describe("formatAgorotPlain / formatPctTenths", () => {
  it("round-trips through parseAgorot", () => {
    for (const v of [0, 7, 150050, 150000, 123456789]) expect(parseAgorot(formatAgorotPlain(v))).toBe(v);
  });
  it("formats tenths of a percent with integer math", () => {
    expect(formatPctTenths(92)).toBe("9.2%");
    expect(formatPctTenths(-5)).toBe("-0.5%");
    expect(formatPctTenths(100, { explicitPlus: true })).toBe("+10.0%");
    expect(() => formatPctTenths(9.2)).toThrow(RangeError);
  });
});

describe("formatAgorotCompact", () => {
  it("shortens axis labels, masks in privacy mode and rejects unsafe values", async () => {
    const { formatAgorotCompact } = await import("./money");
    expect(formatAgorotCompact(1200000)).toContain("12");
    expect(formatAgorotCompact(1200000)).toContain("₪");
    expect(formatAgorotCompact(1200000, { masked: true })).toBe("••••");
    expect(() => formatAgorotCompact(0.5)).toThrow(RangeError);
  });
});

describe("pctTenthsToCssWidth", () => {
  it("converts tenths to a clamped CSS percentage", async () => {
    const { pctTenthsToCssWidth } = await import("./money");
    expect(pctTenthsToCssWidth(452)).toBe("45.2%");
    expect(pctTenthsToCssWidth(-5)).toBe("0%");
    expect(pctTenthsToCssWidth(1500)).toBe("100%");
  });
});
