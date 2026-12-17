import { Construction } from "lucide-react";
import { he } from "@/copy/he";
import { EmptyState } from "@/design-system/patterns";

export function PlaceholderPage({ title }: { title: string }) {
  return <EmptyState icon={<Construction />} title={`${title}: ${he.pages.emptyTitle}`} description={he.pages.emptyBody} />;
}
