"use client";
/** The one refusal screen of the app: what is missing, whom to ask, and the way back to the page this role starts on. */
import Link from "next/link";
import { homeHref } from "@/components/shell/nav-config";
import { buttonVariants } from "@/components/ui/button";
import { focusNextPageHeading } from "@/components/welcome/welcome-store";
import { useT } from "@/lib/i18n/provider";
import { usePermissions } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export function NoAccess({ title, body }: { title: string; body: string }) {
  const t = useT();
  const { can } = usePermissions();
  // R17 NAI-005: the way out leads to the page this role starts on (Özet needs planning.view)
  const home = homeHref(can);
  return (
    <section aria-labelledby="no-access" className="max-w-xl py-10">
      <h1 id="no-access" className="type-title-2 text-label-1">
        {title}
      </h1>
      <p className="mt-2 type-body text-label-2">{body}</p>
      <Link href={home} onClick={focusNextPageHeading} className={cn(buttonVariants({ variant: "default" }), "mt-5")} data-testid="no-access-home">
        {t(home === "/dashboard" ? "crbs.admin.toDashboard" : "crbs.admin.toHome")}
      </Link>
    </section>
  );
}
