import { Badge } from "@/design-system/primitives/badge";
import { he } from "@/copy/he";

export function TransactionTags({ tags, duplicate }: { tags: readonly string[]; duplicate?: boolean }) {
  if (tags.length === 0 && !duplicate) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {tags.map((t) => <Badge key={t} variant="outline">{t}</Badge>)}
      {duplicate ? <Badge variant="warning">{he.transactions.duplicateCandidate}</Badge> : null}
    </span>
  );
}
