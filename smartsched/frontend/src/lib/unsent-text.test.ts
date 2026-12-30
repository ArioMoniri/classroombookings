// #303: the text typed before a session ended. What is kept, for whom, and when it goes back into its field.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearUnsent, dropKept, KEEP_MS, keepUnsent, keptFor, putBack, setPerson, unsentOf, watchTyping } from "./unsent-text";

let stop: () => void;
beforeEach(() => {
  sessionStorage.clear();
  document.body.innerHTML = `
    <main>
      <label for="pf-ext">Dahili</label><input id="pf-ext" value="12">
      <label for="note">Ne istediğinizi yazın</label><textarea id="note"></textarea>
      <input id="cur" type="password" autocomplete="current-password">
      <input id="rs-token" autocomplete="one-time-code">
      <label for="k">API key</label><input id="k">
      <input id="find" data-no-keep>
      <input id="tick" type="checkbox">
    </main>
    <div role="dialog" aria-modal="true"><label for="why">Gerekçe</label><textarea id="why"></textarea></div>`;
  stop = watchTyping();
});
afterEach(() => {
  stop();
  clearUnsent();
});

const at = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, text: string) => {
  at(id).focus();
  at(id).value = text;
  at(id).dispatchEvent(new Event("input", { bubbles: true }));
};

describe("what is kept", () => {
  it("typed text with its label; nothing while the session lives", () => {
    type("pf-ext", "1234");
    type("note", "Yarın 40 kişilik derslik");
    expect(sessionStorage).toHaveLength(0);
    expect(keepUnsent("7", "/reserve")).toBe(2);
    expect(unsentOf("7")).toMatchObject({ path: "/reserve", fields: [{ label: "Dahili", value: "1234", was: "12" }, { label: "Ne istediğinizi yazın", value: "Yarın 40 kişilik derslik" }] });
  });

  it("never a password (also not one that is being shown), a code, a key or a field that opts out", () => {
    at("cur").focus();
    at("cur").type = "text"; // "Parolayı göster"
    for (const id of ["cur", "rs-token", "k", "find"]) type(id, "abc-def-1234");
    expect(keepUnsent("7", "/profile")).toBe(0);
    expect(sessionStorage).toHaveLength(0);
  });

  it("nothing for a field that is back at what it showed", () => {
    type("pf-ext", "1234");
    type("pf-ext", "12");
    expect(keepUnsent("7", "/profile")).toBe(0);
  });
});

describe("for whom", () => {
  it("another account gets nothing, and the text is gone for the first one too", () => {
    type("note", "bir not");
    keepUnsent("7", "/reserve");
    expect(unsentOf("8")).toBeNull();
    expect(sessionStorage).toHaveLength(0);
    expect(unsentOf("7")).toBeNull();
  });

  it("nothing without a known account, after a sign-out, or after half a day", () => {
    type("note", "bir not");
    expect(keepUnsent("", "/reserve")).toBe(0);
    keepUnsent("7", "/reserve");
    clearUnsent();
    expect(unsentOf("7")).toBeNull();
    type("note", "bir not daha");
    keepUnsent("7", "/reserve");
    const key = sessionStorage.key(0)!;
    sessionStorage.setItem(key, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(key)!), at: Date.now() - KEEP_MS - 1 }));
    expect(unsentOf("7")).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });
});

describe("putting it back", () => {
  const kept = (id: string, text: string) => {
    type(id, text);
    keepUnsent("7", "/profile");
    return unsentOf("7")!.fields[0]!;
  };

  it("fills the field as typing would, once it shows what it showed before", () => {
    const f = kept("pf-ext", "1234");
    at("pf-ext").value = "";
    expect(putBack(f)).toBe(false); // the page has not loaded its data yet
    expect(at("pf-ext").value).toBe("");
    at("pf-ext").value = "12";
    let heard = 0;
    at("pf-ext").addEventListener("input", () => heard++);
    putBack(f);
    expect(at("pf-ext").value).toBe("1234");
    expect(heard).toBe(1);
    expect(putBack(f)).toBe(true);
  });

  it("never over another value", () => {
    const f = kept("pf-ext", "1234");
    at("pf-ext").value = "99";
    expect(putBack(f)).toBe(false);
    expect(at("pf-ext").value).toBe("99");
  });

  it("a text from a dialog is only offered: the address does not say whose record it was", () => {
    const f = kept("why", "Sınav haftası");
    expect(f.offer).toBe(true);
    at("why").value = "";
    expect(putBack(f)).toBe(false);
    expect(at("why").value).toBe("");
  });
});

describe("a field that names its record (R15 NAI-002)", () => {
  beforeEach(() => {
    at("why").dataset.keep = "book|2027-03-04|5|7";
    at("why").dataset.keepPlace = "A 107 · 04.03.2027 · P5";
    setPerson("7");
  });
  afterEach(() => setPerson(""));

  it("is kept for that record until it was saved, with the place in its label", () => {
    type("why", "Seminer");
    keepUnsent("7", "/bookings?date=2027-03-04");
    expect(unsentOf("7")!.fields).toMatchObject([{ label: "Gerekçe · A 107 · 04.03.2027 · P5", value: "Seminer", keep: "book|2027-03-04|5|7" }]);
    expect(keptFor("book|2027-03-04|5|7")).toBe("Seminer");
    expect(keptFor("book|2027-03-04|6|7")).toBeNull();
    dropKept("book|2027-03-04|5|7");
    expect(keptFor("book|2027-03-04|5|7")).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });

  it("is still the record's after a second session end, and never another person's", () => {
    type("why", "Seminer");
    keepUnsent("7", "/bookings");
    type("pf-ext", "1234");
    keepUnsent("7", "/profile");
    expect(keptFor("book|2027-03-04|5|7")).toBe("Seminer");
    setPerson("8");
    expect(keptFor("book|2027-03-04|5|7")).toBeNull();
    setPerson("");
    expect(keptFor("book|2027-03-04|5|7")).toBeNull();
  });

  it("is gone after signing out", () => {
    type("why", "Seminer");
    keepUnsent("7", "/bookings");
    clearUnsent();
    expect(keptFor("book|2027-03-04|5|7")).toBeNull();
  });
});
