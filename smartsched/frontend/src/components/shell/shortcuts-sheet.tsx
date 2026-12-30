"use client";
/**
 * "?" / the user menu: the keyboard shortcuts. The keycaps come from ui/kbd-hint, so the modifier reads ⌘ on Apple
 * platforms and Ctrl elsewhere (T-R1-06, R1-A-40: the sheet printed ⌘ on Linux and Windows), and the g-sequences
 * list every page this user may open, Taleplerim included (g t for an academician, nav-config).
 * Round 19: the keys of the booking grid, of the date picker and of the period chips (NAI-006), and the switch for the
 * single-key shortcuts (NAI-001); switched off, their rows leave the list.
 */
import { KbdHint } from "@/components/ui/kbd-hint";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { useUiStore } from "@/stores/ui";
import { usePermissions } from "@/lib/api/shell-extra";
import { visibleNavGroups } from "./nav-config";
import { SingleKeySwitch } from "./single-key-switch";

/** `keys`: one keycap group, or several that do the same kind of thing (Home and End) */
type Row = { id: string; keys: string[][]; sequence?: boolean; label: string };

/** what booking-grid.tsx (moveFocus, onKeyDown), date-picker.tsx (onKey) and chip-toggle-group.tsx answer to */
const PLACES: { title: MessageKey; rows: [string[][], MessageKey][] }[] = [
  {
    title: "shortcuts.grid.title",
    rows: [
      [[["←"], ["→"], ["↑"], ["↓"]], "shortcuts.grid.move"],
      [[["home"], ["end"]], "shortcuts.grid.ends"],
      [[["shift", "← / →"]], "shortcuts.grid.span"],
      [[["enter"]], "shortcuts.grid.open"],
      [[["esc"]], "shortcuts.grid.clear"],
    ],
  },
  {
    title: "shortcuts.picker.title",
    rows: [
      [[["←"], ["→"]], "shortcuts.picker.day"],
      [[["↑"], ["↓"]], "shortcuts.picker.week"],
      [[["pageup"], ["pagedown"]], "shortcuts.picker.month"],
      [[["enter"]], "shortcuts.picker.pick"],
    ],
  },
  {
    title: "shortcuts.periods.title",
    rows: [
      [[["←"], ["→"]], "shortcuts.periods.move"],
      [[["home"], ["end"]], "shortcuts.periods.ends"],
      [[["enter"]], "shortcuts.periods.toggle"],
    ],
  },
];

export function ShortcutsSheet() {
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);
  const single = useUiStore((s) => s.singleKeys);
  const { t } = useI18n();
  const { can } = usePermissions();
  const always: Row[] = [
    { id: "palette", keys: [["mod", "K"]], label: t("shortcuts.palette") },
    { id: "sidebar", keys: [["mod", "B"]], label: t("shortcuts.sidebar") },
  ];
  const singles: Row[] = [
    ...visibleNavGroups(can)
      .flatMap((g) => g.items)
      .filter((i) => i.key)
      .map((i): Row => ({ id: `goto-${i.href}`, keys: [["G", i.key!.toUpperCase()]], sequence: true, label: t("shortcuts.goto", { page: t(i.labelKey) }) })),
    { id: "help", keys: [["?"]], label: t("shortcuts.help") },
  ];
  const list = (rows: Row[]) => (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 type-callout">
      {rows.map((r) => (
        <div key={r.id} className="contents">
          <dt className="flex flex-wrap items-center gap-1">
            {r.keys.map((k) => (
              <KbdHint key={k.join()} keys={k} sequence={r.sequence} thenLabel={t("glass.shell.then")} size="md" />
            ))}
          </dt>
          <dd className="text-label-2">{r.label}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="w-full sm:max-w-sm" data-testid="shortcuts-sheet">
        <SheetHeader>
          <SheetTitle>{t("shortcuts.title")}</SheetTitle>
          <SheetDescription className="sr-only">{t("shortcuts.title")}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-6">
          {list(always)}
          <section aria-label={t("shortcuts.single")} className="flex flex-col gap-3">
            <SingleKeySwitch />
            {single ? list(singles) : null}
          </section>
          {PLACES.map((p) => (
            <section key={p.title} className="flex flex-col gap-2">
              <h3 className="type-caption font-semibold text-label-3">{t(p.title)}</h3>
              {list(p.rows.map(([keys, label]) => ({ id: label, keys, label: t(label) })))}
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
