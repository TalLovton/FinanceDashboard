import { describe, expect, it } from "vitest";
import { formatLongDate, formatMonth, formatShortDate, formatTimestamp } from "./dates";

describe("dates", () => {
  it("formats accounting dates without timezone drift", () => {
    expect(formatShortDate("2026-12-08")).toBe("8.12");
    expect(formatShortDate("2026-01-01")).toBe("1.1");
    expect(formatLongDate("2026-12-08")).toBe("8 בדצמבר 2026");
    expect(formatMonth("2026-12")).toBe("דצמבר 2026");
  });
  it("handles leap days and year boundaries and rejects impossible dates", () => {
    expect(formatShortDate("2028-02-29")).toBe("29.2");
    expect(() => formatShortDate("2026-02-29")).toThrow(RangeError);
    expect(() => formatShortDate("2026-13-01")).toThrow(RangeError);
    expect(() => formatShortDate("26-1-1")).toThrow(RangeError);
    expect(() => formatMonth("2026-00")).toThrow(RangeError);
  });
  it("renders UTC timestamps in Asia/Jerusalem (winter UTC+2, summer UTC+3)", () => {
    expect(formatTimestamp("2026-12-15T22:30:00Z")).toContain("0:30"); // next day 00:30
    expect(formatTimestamp("2026-07-15T22:30:00Z")).toContain("1:30");
    expect(() => formatTimestamp("nope")).toThrow(RangeError);
  });
});
