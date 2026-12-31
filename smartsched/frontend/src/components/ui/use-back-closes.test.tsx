/**
 * R18 ACA-001: browser / phone Back closes the topmost dialog or sheet and the page stays.
 * The app router's part is played by `installRouter`: it wraps the history functions and listens to `popstate` the way
 * next/dist/client/components/app-router.js does (16.4).
 */
import { readdirSync, readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useUnsavedGuard } from "@/components/admin/use-unsaved-guard";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { installBackClose } from "@/lib/back-close";

vi.mock("@/lib/i18n/provider", () => ({ useT: () => (k: string) => k, useI18n: () => ({ t: (k: string) => k, locale: "tr" }) }));

const TREE = "__PRIVATE_NEXTJS_INTERNALS_TREE";
type S = Record<string, unknown> | null;
/** addresses the router went to because of Back / Forward */
const traversed: string[] = [];
let undo = () => {};
const at = () => `${window.location.pathname}${window.location.search}`;

function installRouter() {
  const h = window.history;
  const push = h.pushState.bind(h);
  const replace = h.replaceState.bind(h);
  const copy = (data: S) => ({ ...data, __NA: h.state?.__NA, [TREE]: h.state?.[TREE] });
  h.pushState = (d: S, u: string, url?: string | URL | null) => push(d?.__NA ? d : copy(d), u, url);
  h.replaceState = (d: S, u: string, url?: string | URL | null) => replace(d?.__NA ? d : copy(d), u, url);
  const pop = (e: PopStateEvent) => {
    if (!e.state) return;
    if (!e.state.__NA) throw new Error("the app router would reload the page");
    traversed.push(at());
  };
  window.addEventListener("popstate", pop);
  undo = () => window.removeEventListener("popstate", pop);
}
/** router.push / router.replace once the new page is ready (HistoryUpdater) */
const router = {
  push: (url: string) => window.history.pushState({ __NA: true, [TREE]: url }, "", url),
  replace: (url: string) => window.history.replaceState({ __NA: true, [TREE]: url }, "", url),
};

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));
const back = async () => {
  act(() => window.history.back());
  await settle();
};
const forward = async () => {
  act(() => window.history.forward());
  await settle();
};

beforeAll(() => {
  installBackClose();
  installRouter();
});
afterAll(() => undo());

let n = 0;
let before = "";
beforeEach(async () => {
  await settle();
  n += 1;
  before = `/before-${n}`;
  router.push(before);
  router.push(`/page-${n}`);
  traversed.length = 0;
});
const page = () => `/page-${n}`;

function Layers({ onUrl }: { onUrl?: boolean }) {
  const [sheet, setSheet] = useState(false);
  const [ask, setAsk] = useState(false);
  const toggle = (o: boolean) => {
    if (onUrl) router.replace(`${window.location.pathname}${o ? "?publish=1" : ""}`);
    setSheet(o);
  };
  return (
    <>
      <button onClick={() => toggle(true)}>open</button>
      <Sheet open={sheet} onOpenChange={toggle}>
        <SheetContent>
          <SheetTitle>Wish</SheetTitle>
          <SheetDescription>text</SheetDescription>
          <input aria-label="note" />
          <button onClick={() => setAsk(true)}>ask</button>
          <button onClick={() => toggle(false)}>done</button>
          <Dialog open={ask} onOpenChange={setAsk}>
            <DialogContent role="alertdialog">
              <DialogTitle>Sure</DialogTitle>
              <DialogDescription>text</DialogDescription>
            </DialogContent>
          </Dialog>
        </SheetContent>
      </Sheet>
    </>
  );
}
const open = async (name = "open") => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};
const sheetGone = () => waitFor(() => expect(screen.queryByText("Wish")).toBeNull());

describe("Back with a dialog or sheet open", () => {
  it("closes the sheet; the page and the router stay; the next Back leaves", async () => {
    render(<Layers />);
    await open();
    expect(screen.getByText("Wish")).toBeInTheDocument();
    await back();
    await sheetGone();
    expect(at()).toBe(page());
    expect(traversed).toEqual([]);
    await back();
    expect(at()).toBe(before);
    expect(traversed).toEqual([before]);
  });

  it("closes the topmost first, one per Back", async () => {
    render(<Layers />);
    await open();
    await open("ask");
    await back();
    await waitFor(() => expect(screen.queryByText("Sure")).toBeNull());
    expect(screen.getByText("Wish")).toBeInTheDocument();
    await back();
    await sheetGone();
    expect(at()).toBe(page());
  });

  it("strict mode: still one Back per dialog and no dead step", async () => {
    render(<Layers />, { wrapper: StrictMode });
    await open();
    await back();
    await sheetGone();
    await back();
    expect(at()).toBe(before);
  });

  it("an uncontrolled dialog closes too", async () => {
    render(
      <Dialog>
        <DialogTrigger>open</DialogTrigger>
        <DialogContent>
          <DialogTitle>Free</DialogTitle>
          <DialogDescription>text</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    await open();
    expect(screen.getByText("Free")).toBeInTheDocument();
    await back();
    await waitFor(() => expect(screen.queryByText("Free")).toBeNull());
    expect(at()).toBe(page());
  });

  it("closed by its button, twice: Back leaves the page in one step", async () => {
    render(<Layers />);
    for (let i = 0; i < 2; i++) {
      await open();
      await open("ask");
      fireEvent.keyDown(screen.getByText("Sure"), { key: "Escape" });
      await settle();
      fireEvent.click(screen.getByText("done"));
      await settle();
    }
    const length = window.history.length;
    await open();
    fireEvent.click(screen.getByText("done"));
    await settle();
    expect(window.history.length).toBe(length); // the same entry again
    await back();
    expect(at()).toBe(before);
    expect(traversed).toEqual([before]);
  });
});

describe("the address changes on top of an open dialog", () => {
  it("a dialog whose open state is in the address closes with one Back, and the parameter goes", async () => {
    render(<Layers onUrl />);
    await open();
    expect(at()).toBe(`${page()}?publish=1`);
    await back();
    await sheetGone();
    expect(at()).toBe(page());
    await back();
    expect(at()).toBe(before);
  });

  it("filters set in the sheet stay after Back, for the router and for a reload", async () => {
    render(<Layers />);
    await open();
    act(() => window.history.replaceState(null, "", `${page()}?q=606`));
    await back();
    await sheetGone();
    expect(at()).toBe(`${page()}?q=606`);
    expect(window.history.state).toMatchObject({ __NA: true });
  });

  it("a week chosen after the dialog closed is kept, and Back from the next page shows it", async () => {
    render(<Layers />);
    await open();
    fireEvent.click(screen.getByText("done"));
    await settle();
    act(() => router.replace(`${page()}?date=2`));
    act(() => router.push("/next"));
    await back();
    expect(at()).toBe(`${page()}?date=2`);
    expect(traversed).toEqual([`${page()}?date=2`]);
    await back();
    expect(at()).toBe(before);
  });
});

describe("leaving from inside the dialog", () => {
  it("a link or router.push in the dialog opens its page; Back returns, Back again leaves", async () => {
    const { unmount } = render(<Layers />);
    await open();
    act(() => {
      router.push("/target");
      unmount();
    });
    await settle();
    expect(at()).toBe("/target");
    await back();
    expect(at()).toBe(page());
    await back();
    expect(at()).toBe(before);
    expect(traversed).toEqual([page(), before]);
  });

  it("router.replace in the dialog: Back goes to the page before", async () => {
    const { unmount } = render(<Layers />);
    await open();
    act(() => {
      router.replace("/target");
      unmount();
    });
    await settle();
    await back();
    expect(at()).toBe(before);
  });

  it("a sheet of the shell that stays open over the new page closes there first", async () => {
    render(<Layers />);
    await open();
    act(() => router.push("/target"));
    await settle();
    await back();
    await sheetGone();
    expect(at()).toBe("/target");
    await back();
    expect(at()).toBe(page());
  });
});

describe("a dialog that asks before it closes", () => {
  function Form() {
    const [form, setForm] = useState(true);
    const [ask, setAsk] = useState(false);
    return (
      <Sheet open={form} onOpenChange={(o) => (o ? setForm(true) : setAsk(true))}>
        <SheetContent>
          <SheetTitle>Wish</SheetTitle>
          <SheetDescription>text</SheetDescription>
          <Dialog open={ask} onOpenChange={setAsk}>
            <DialogContent role="alertdialog">
              <DialogTitle>Sure</DialogTitle>
              <DialogDescription>text</DialogDescription>
              <button onClick={() => (setAsk(false), setForm(false))}>drop</button>
            </DialogContent>
          </Dialog>
        </SheetContent>
      </Sheet>
    );
  }
  it("Back asks, Back again answers no, and the text stays", async () => {
    render(<Form />);
    await settle();
    await back();
    expect(screen.getByText("Sure")).toBeInTheDocument();
    expect(at()).toBe(page());
    await back();
    await waitFor(() => expect(screen.queryByText("Sure")).toBeNull());
    expect(screen.getByText("Wish")).toBeInTheDocument();
    await back();
    fireEvent.click(screen.getByText("drop"));
    await settle();
    await sheetGone();
    await back();
    expect(at()).toBe(before);
  });

  it("a blocking dialog does not hold the person on the page", async () => {
    render(
      <Dialog open onOpenChange={() => undefined} backCloses={false}>
        <DialogContent>
          <DialogTitle>Notice</DialogTitle>
          <DialogDescription>text</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    await settle();
    await back();
    expect(at()).toBe(before);
  });

  it("the unsaved-changes guard of a page asks on Back: no stays, yes leaves", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    function Settings() {
      const [name, setName] = useState("");
      useUnsavedGuard(name !== "", "unsaved");
      return <input aria-label="name" value={name} onChange={(e) => setName(e.target.value)} />;
    }
    render(<Settings />);
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "ACU" } });
    await settle();
    await back();
    expect(confirm).toHaveBeenCalledWith("unsaved");
    expect(at()).toBe(page());
    confirm.mockReturnValue(true);
    await back();
    expect(at()).toBe(before);
    expect(confirm).toHaveBeenCalledTimes(2);
    confirm.mockRestore();
  });
});

describe("reload and Forward", () => {
  it("after a reload with a dialog open Back leaves in one step", async () => {
    const { unmount } = render(<Layers />);
    await open();
    unmount(); // the reloaded page: same entries, nothing open
    await settle();
    await back();
    expect(at()).toBe(before);
  });

  it("Forward after Back does not open or break anything", async () => {
    render(<Layers />);
    await open();
    await back();
    await sheetGone();
    await forward();
    expect(at()).toBe(page());
    expect(screen.queryByText("Wish")).toBeNull();
    await open();
    await back();
    await sheetGone();
    await back();
    expect(at()).toBe(before);
  });
});

describe("every modal goes through the shared dialog and sheet", () => {
  it("no component opens the library's dialog on its own (it would miss Back)", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.startsWith("components/ui/"));
    const own = /@base-ui\/react\/(dialog|alert-dialog|drawer)"|<dialog\b/;
    expect(files.filter((f) => own.test(readFileSync(`src/${f}`, "utf8")))).toEqual([]);
  });
  // R18 NAI-004: the two sheets the round found
  it.each(["bookings/book-sheet.tsx", "calendar-export/export-sheet.tsx"])("%s uses the shared sheet and does not opt out", (f) => {
    const src = readFileSync(`src/components/${f}`, "utf8");
    expect(src).toContain("@/components/ui/sheet");
    expect(src).not.toContain("backCloses");
  });
});
