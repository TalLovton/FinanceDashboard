/** One import point for API shapes, all derived from the generated contract types. */
import type { components, paths } from "./api";

export type Dashboard = paths["/v1/dashboard"]["get"]["responses"][200]["content"]["application/json"];
export type Kpis = Dashboard["kpis"];
export type PlanSnapshot = Dashboard["plan"];
export type CategoryRow = Dashboard["categoryBreakdown"][number];
export type Warnings = Dashboard["warnings"];
export type TopExpense = Dashboard["topExpenses"][number];
export type TrendPoint = Dashboard["trend"][number];
export type Coverage = Dashboard["coverage"];
export type SourceInfo = Dashboard["sources"][number];
export type Transaction = components["schemas"]["TransactionOut"];
export type TransactionPage = components["schemas"]["TransactionPage"];
export type PlanIn = components["schemas"]["PlanIn"];
export type PlanOut = components["schemas"]["PlanOut"];
export type ImportCreated = components["schemas"]["ImportCreated"];
export type UploadCreated = components["schemas"]["UploadCreated"];
export type PresignedPost = components["schemas"]["PresignedPost"];
export type Preview = components["schemas"]["PreviewOut"];
export type PreviewRow = components["schemas"]["PreviewRow"];
export type PreviewError = components["schemas"]["PreviewError"];
export type CommitAccepted = components["schemas"]["CommitAccepted"];
export type Job = components["schemas"]["JobOut"];
