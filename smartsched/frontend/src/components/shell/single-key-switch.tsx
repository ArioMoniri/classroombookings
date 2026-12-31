"use client";
/** WCAG 2.1.4 (FL-R19-NAI-001): single-key shortcuts on or off, kept in this browser. Stands in both lists of shortcuts. */
import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/lib/i18n/provider";
import { useUiStore } from "@/stores/ui";

export function SingleKeySwitch() {
  const { t } = useI18n();
  const on = useUiStore((s) => s.singleKeys);
  const setOn = useUiStore((s) => s.setSingleKeys);
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <span id={id} className="type-callout font-medium text-label-1">
          {t("shortcuts.single")}
        </span>
        <Switch checked={on} onCheckedChange={setOn} aria-labelledby={id} aria-describedby={`${id}-d`} data-testid="single-keys-switch" />
      </div>
      <p id={`${id}-d`} className="type-footnote text-label-2">
        {t("shortcuts.singleHint")}
      </p>
    </div>
  );
}
