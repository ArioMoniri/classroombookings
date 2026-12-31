/**
 * FL-R17-ADM-002, FL-R17-ACA-002: a double press on publish activated the plan twice and one on "Talebi geri çek"
 * withdrew twice. A mutation's `isPending` reaches the button one task after the press; the second click comes before.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetFooter, SheetTitle } from "@/components/ui/sheet";
import { PRESS_ONCE } from "@/components/ui/press-once";

describe("a double press on a button that starts work", () => {
  beforeEach(() => {
    PRESS_ONCE.ms = 500;
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    PRESS_ONCE.ms = 0;
    vi.useRealTimers();
  });
  const double = (el: HTMLElement) => (fireEvent.click(el), fireEvent.click(el));

  it("counts once on a button with a busy prop, and again later", () => {
    const send = vi.fn();
    render(<Button busy={false} onClick={send}>Yayınla</Button>);
    double(screen.getByRole("button"));
    expect(send).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(PRESS_ONCE.ms + 1));
    fireEvent.click(screen.getByRole("button"));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("submits a form once", () => {
    const submit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(<form onSubmit={submit}><Button type="submit">Kaydet</Button></form>);
    double(screen.getByRole("button"));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("a held Enter in a field submits once; something typed in between makes the next press a new one", () => {
    const send = vi.fn();
    render(<><input aria-label="Gerekçe" /><Button busy={false} onClick={send}>Gönder</Button></>);
    const [field, button] = [screen.getByLabelText("Gerekçe"), screen.getByRole("button")];
    for (let i = 0; i < 3; i++) (fireEvent.keyDown(field, { key: "Enter" }), fireEvent.click(button));
    expect(send).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(field, { key: "a" });
    fireEvent.click(button);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("text pasted with the mouse or dictated in between makes the next press a new one", () => {
    const send = vi.fn();
    render(<><input aria-label="Adres" /><Button busy={false} onClick={send}>Kaydet</Button></>);
    const button = screen.getByRole("button");
    fireEvent.click(button);
    fireEvent.input(screen.getByLabelText("Adres"), { target: { value: "https://example.invalid" } }); // no key, no pointer
    fireEvent.click(button);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("leaves buttons that are pressed in a row alone (next week, one more)", () => {
    const next = vi.fn();
    render(<><Button onClick={next}>Sonraki</Button><IconButton label="Bir artır" onClick={next} /></>);
    screen.getAllByRole("button").forEach(double);
    expect(next).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["dialog", (send: () => void) => <Dialog open><DialogContent showCloseButton={false}><DialogTitle>x</DialogTitle><DialogFooter><Button onClick={send}>Onayla</Button><Button>Vazgeç</Button></DialogFooter></DialogContent></Dialog>],
    ["sheet", (send: () => void) => <Sheet open><SheetContent showCloseButton={false}><SheetTitle>x</SheetTitle><SheetFooter><Button onClick={send}>Onayla</Button><Button>Vazgeç</Button></SheetFooter></SheetContent></Sheet>],
  ])("counts once in the footer of a %s, busy prop or not; another button there answers at once", (_, view) => {
    const send = vi.fn();
    render(view(send));
    double(screen.getByRole("button", { name: "Onayla" }));
    expect(send).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Vazgeç" }));
    fireEvent.click(screen.getByRole("button", { name: "Onayla" }));
    expect(send).toHaveBeenCalledTimes(2);
  });
});
