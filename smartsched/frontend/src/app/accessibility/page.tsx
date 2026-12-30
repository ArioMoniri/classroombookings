import { AccessibilityStatement } from "@/components/accessibility/statement";
import { localizedTitle } from "@/lib/i18n/server";

export const generateMetadata = localizedTitle("titles.accessibility");

export default function AccessibilityPage() {
  return <AccessibilityStatement />;
}
