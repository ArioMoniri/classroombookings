"use client";
/**
 * FL-R20-ADM-003 (MOBILE.md M-15): a page of cards, each with its own query. A card that fills in above painted cards
 * pushes all of them down (CLS 0.2-0.9 at 390 on the administration screens). One rule instead of a guessed height per
 * card: **nothing is painted below a card that can still change its height**.
 *
 * - `SettleStack` is the column. Until its parts have settled it hides everything that follows the first part still
 *   marked `data-settling`; what is above stays, so the page appears from the top, card by card, and never moves.
 *   Hidden parts are mounted (`display: none`), so their queries start at once.
 * - A part says that it can still grow with `data-settling`: on its placeholder (`SettlingCard`, kit `Loading`), on the
 *   card itself when it is readable while it loads, or with `<Settling when={…} />` where it renders nothing yet.
 * - One slow query does not hold the page: after `capMs` everything shows and only the slow card is a placeholder.
 * - Once settled it stays so: a refetch or another tab's loading state hides nothing again.
 * - It is CSS on markup the server renders too: right before hydration, and nested stacks need no wiring.
 *
 * SettleGate (one placeholder for a whole block) stays for blocks that make no sense in parts.
 */
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { SETTLE_CAP_MS } from "./settle-gate";

/** What a stack hides at the moment (the selector of the classes below, for tests and measuring scripts). */
export const HELD_BACK = "[data-holding] > :is([data-settling], :has([data-settling])) ~ *";

/** `lg` / `xl`: the parts stand side by side from that width on, so only the widths below it are one column. */
const HOLD = {
  always: "data-holding:[&>:is([data-settling],:has([data-settling]))~*]:hidden",
  lg: "max-lg:data-holding:[&>:is([data-settling],:has([data-settling]))~*]:hidden",
  xl: "max-xl:data-holding:[&>:is([data-settling],:has([data-settling]))~*]:hidden",
} as const;

export function SettleStack({
  as: Tag = "div",
  below = "always",
  capMs = SETTLE_CAP_MS,
  className,
  ...props
}: ComponentProps<"div"> & { as?: "div" | "section"; below?: keyof typeof HOLD; capMs?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [holding, setHolding] = useState(true);
  useEffect(() => {
    const root = ref.current;
    if (!holding || !root) return;
    const check = () => {
      if (!root.querySelector("[data-settling]")) setHolding(false);
    };
    const seen = new MutationObserver(check);
    seen.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-settling"] });
    const cap = setTimeout(() => setHolding(false), capMs);
    check();
    return () => {
      seen.disconnect();
      clearTimeout(cap);
    };
  }, [holding, capMs]);
  return <Tag ref={ref} data-holding={holding || undefined} className={cn(HOLD[below], className)} {...props} />;
}

/** For a part that renders nothing until its query answers: it may still appear here, so what follows waits. */
export function Settling({ when }: { when: boolean }) {
  return when ? <span hidden data-settling /> : null;
}

/**
 * The placeholder of a settings card: its real heading at once (the page's first words come no later than its data) and
 * a label and a field per row. Every size follows the text size, so nothing is cut at 200 %.
 */
export function SettlingCard({ title, description, rows = 3, className, ...props }: Omit<ComponentProps<typeof Card>, "title" | "children"> & { title?: ReactNode; description?: ReactNode; rows?: number }) {
  const t = useT();
  return (
    <Card data-settling aria-busy="true" className={className} {...props}>
      {title ? (
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
      ) : null}
      <CardContent className="flex flex-col gap-4">
        <span role="status" className="sr-only">
          {t("busy.loading")}
        </span>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} data-slot="settling-row" className="flex flex-col gap-1.5">
            <Skeleton className="h-[1lh] w-2/5 type-footnote" />
            <Skeleton className="h-(--control-h-md) w-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
