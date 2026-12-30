import { PrivacyNoticePage } from "@/components/privacy/notice-page";
import { localizedTitle } from "@/lib/i18n/server";

export const generateMetadata = localizedTitle("titles.privacyNotice");

export default function Page() {
  return <PrivacyNoticePage />;
}
