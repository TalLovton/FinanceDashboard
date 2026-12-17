import { he } from "@/copy/he";

/** What a change means, not just its sign (06 §9): spend up is overrun, savings up is success. */
export type DeltaKind = "spend" | "savings";
export type DeltaTone = "overrun" | "success" | "neutral";
export type DeltaArrow = "up" | "down" | "flat";

export interface DeltaMeaning {
  tone: DeltaTone;
  arrow: DeltaArrow;
  /** Words always accompany colour and arrow. */
  word: string;
}

export function deltaMeaning(kind: DeltaKind, tenths: number): DeltaMeaning {
  if (tenths === 0) return { tone: "neutral", arrow: "flat", word: he.kpi.unchanged };
  const up = tenths > 0;
  if (kind === "spend") {
    return { tone: up ? "overrun" : "success", arrow: up ? "up" : "down", word: up ? he.kpi.expenseUp : he.kpi.expenseDown };
  }
  return { tone: up ? "success" : "overrun", arrow: up ? "up" : "down", word: up ? he.kpi.savingsUp : he.kpi.savingsDown };
}

export const TONE_CLASS: Record<DeltaTone, string> = {
  overrun: "text-overrun",
  success: "text-success",
  neutral: "text-fg-muted",
};
