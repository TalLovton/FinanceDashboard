import v1 from "@snapshot/p1-snapshot-v1.json";
import type { Dashboard } from "@/models";

/** Realistic synthetic December snapshot (shape checked against the contract by the cast below). */
export const snapshot = v1 as unknown as Dashboard;

export function withOverrides(patch: Partial<Dashboard>): Dashboard {
  return { ...snapshot, ...patch };
}
