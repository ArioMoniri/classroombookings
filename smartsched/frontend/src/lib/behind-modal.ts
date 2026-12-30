/**
 * Whether `el` lies behind an open modal popup (#299). A control that takes the focus on its own (a new row's name
 * field, the target after a save) must not pull it out of a dialog that opened at the same moment: the keyboard then
 * works on a page the person cannot reach. A popup that is closing, or an anchored panel (`aria-modal="false"`), does
 * not count.
 */
const OPEN_MODAL = '[aria-modal="true"]:not([data-closed]):not([data-ending-style])';

export function behindModal(el: Element): boolean {
  const open = [...document.querySelectorAll(OPEN_MODAL)];
  return open.length > 0 && !open.some((m) => m.contains(el));
}
