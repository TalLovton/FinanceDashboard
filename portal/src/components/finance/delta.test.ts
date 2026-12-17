import { describe, expect, it } from "vitest";
import { deltaMeaning } from "./delta";
import { maskId, txnDisplay } from "./txnDisplay";

describe("deltaMeaning: colour follows meaning, not sign", () => {
  it("spend up is overrun, spend down is success", () => {
    expect(deltaMeaning("spend", 92)).toMatchObject({ tone: "overrun", arrow: "up" });
    expect(deltaMeaning("spend", -50)).toMatchObject({ tone: "success", arrow: "down" });
  });
  it("savings up is success, savings down is overrun", () => {
    expect(deltaMeaning("savings", 120)).toMatchObject({ tone: "success", arrow: "up" });
    expect(deltaMeaning("savings", -120)).toMatchObject({ tone: "overrun", arrow: "down" });
  });
  it("zero is neutral and every case carries words", () => {
    expect(deltaMeaning("spend", 0)).toMatchObject({ tone: "neutral", arrow: "flat" });
    for (const k of ["spend", "savings"] as const) for (const t of [-1, 0, 1]) expect(deltaMeaning(k, t).word).not.toBe("");
  });
});

describe("txnDisplay", () => {
  it("shows expenses unsigned and income/refund with a plus", () => {
    expect(txnDisplay({ kind: "expense", amountAgorot: -12000, status: "posted" })).toMatchObject({ agorot: 12000, explicitPlus: false });
    expect(txnDisplay({ kind: "income", amountAgorot: 1400000, status: "posted" })).toMatchObject({ agorot: 1400000, explicitPlus: true });
    expect(txnDisplay({ kind: "refund", amountAgorot: 5000, status: "posted" })).toMatchObject({ explicitPlus: true, tags: ["זיכוי"] });
  });
  it("tags settlements, transfers and pending rows; settlements and transfers are muted", () => {
    expect(txnDisplay({ kind: "settlement", amountAgorot: -66000, status: "posted" })).toMatchObject({ tags: ["סילוק"], muted: true });
    expect(txnDisplay({ kind: "transfer", amountAgorot: -1, status: "posted" }).tags).toEqual(["העברה"]);
    expect(txnDisplay({ kind: "expense", amountAgorot: -1, status: "pending" }).tags).toEqual(["ממתין"]);
  });
  it("masks identifiers to the last four characters", () => {
    expect(maskId("1234567890")).toBe("•• 7890");
    expect(maskId("C1")).toBe("•• C1");
  });
});
