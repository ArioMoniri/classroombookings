"use client";
/**
 * How strictly a studio run follows the planning list (roadmap: run modes as draft switches): four draft params the
 * solver bridge already knows (`MODE_DEFAULTS` in `app/services/solver_bridge.py`), shown only in the studio's
 * advanced box. A switch at its default is stored as null, so the draft carries nothing it does not change.
 */
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import type { DraftParams } from "@/lib/api/studio-schemas";
import { useI18n } from "@/lib/i18n/provider";
import { useStudio } from "./studio-context";

const SWITCHES = ["trust_locked_rooms", "fixed_conflicts_as_warnings", "best_effort"] as const;
const ROOMS = ["lock", "prefer", "ignore"] as const;

export function RunModes() {
  const { t } = useI18n();
  const { local, dispatch } = useStudio();
  const set = (params: Partial<DraftParams>) => dispatch({ type: "setParams", params });
  const rooms = local.params.definitive_rooms ?? "lock";
  return (
    <fieldset className="grid gap-3 border-t pt-3" data-testid="run-modes">
      <legend className="sr-only">{t("studio.modes.title")}</legend>
      <div className="grid gap-1.5 pointer-coarse:[--control-h-sm:var(--control-h-md)]">
        <span id="run-mode-rooms" className="type-footnote font-semibold text-label-2">
          {t("studio.modes.definitive_rooms")}
        </span>
        <SegmentedControl
          size="sm"
          semantics="radiogroup"
          aria-labelledby="run-mode-rooms"
          aria-describedby="run-mode-rooms-desc"
          value={rooms}
          onValueChange={(v) => set({ definitive_rooms: v === "lock" ? null : v })}
          options={ROOMS.map((value) => ({ value, label: t(`studio.modes.rooms.${value}`), testId: `rooms-${value}` }))}
        />
        <p id="run-mode-rooms-desc" className="type-footnote text-label-2">
          {t(`studio.modes.roomsHelp.${rooms}`)}
        </p>
      </div>
      {SWITCHES.map((k) => (
        <label key={k} className="flex items-start gap-2.5 text-sm">
          <Switch checked={local.params[k] !== false} onCheckedChange={(v) => set({ [k]: v ? null : false })} className="mt-0.5" data-testid={`mode-${k}`} />
          <span>
            {t(`studio.modes.${k}`)}
            <span className="block text-xs text-label-2">{t(`studio.modes.help.${k}`)}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
