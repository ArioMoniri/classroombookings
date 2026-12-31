"use client";
/** Back closes this layer instead of leaving the page (lib/back-close). For dialogs and sheets use ui/dialog, ui/sheet. */
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Dialog } from "@base-ui/react/dialog";
import { addLayer, type Layer } from "@/lib/back-close";

export function useBackCloses(open: boolean, close: Layer["close"]): void {
  const latest = useRef(close);
  useLayoutEffect(() => {
    latest.current = close;
  });
  // a layout effect: a dialog that leaves with its page is off the list in the commit that shows the next page
  useLayoutEffect(() => (open ? addLayer({ close: () => latest.current() }) : undefined), [open]);
}

export interface BackCloses {
  /** `false`: Back is not a way out of this dialog (one that ignores every close request). Default `true`. */
  backCloses?: boolean;
}
type RootProps = Pick<Dialog.Root.Props, "open" | "defaultOpen" | "onOpenChange" | "actionsRef"> & BackCloses;

/** The root props of a base-ui dialog, with Back asking it to close through `onOpenChange`, as Esc does. */
export function useBackClosesRoot({ open, defaultOpen, onOpenChange, actionsRef, backCloses = true }: RootProps): Omit<RootProps, "backCloses"> {
  const own = useRef<Dialog.Root.Actions | null>(null);
  const actions: RefObject<Dialog.Root.Actions | null> = actionsRef ?? own;
  const [uncontrolled, setUncontrolled] = useState(defaultOpen ?? false);
  useBackCloses(backCloses && (open ?? uncontrolled), () => actions.current?.close());
  const change = useCallback<NonNullable<Dialog.Root.Props["onOpenChange"]>>(
    (next, details) => {
      onOpenChange?.(next, details);
      if (!details.isCanceled) setUncontrolled(next);
    },
    [onOpenChange],
  );
  return { open, defaultOpen, onOpenChange: change, actionsRef: actions };
}
