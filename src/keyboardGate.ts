/**
 * "Needs a physical keyboard" gate for phones and keyboardless tablets (issue #5).
 *
 * Browsers can't report whether a hardware keyboard is attached, so:
 * - Touch-primary devices (`(pointer: coarse) and (hover: none)`) start locked.
 * - The first real keydown proves a keyboard exists and unlocks the game.
 *   Phones and bare tablets never fire one (the game has no text field, so no
 *   on-screen keyboard), so they stay on the gate screen.
 * Desktops and laptops (touchscreen ones too) are never locked.
 */
export const TOUCH_PRIMARY_QUERY = "(pointer: coarse) and (hover: none)";

type MatchMedia = (query: string) => { matches: boolean };

export function isTouchPrimary(matchMedia: MatchMedia | undefined): boolean {
  return matchMedia ? matchMedia(TOUCH_PRIMARY_QUERY).matches : false;
}

export class KeyboardGate {
  private unlocked: boolean;

  constructor(locked: boolean, private onUnlock: () => void = () => {}) {
    this.unlocked = !locked;
  }

  get locked(): boolean {
    return !this.unlocked;
  }

  /**
   * Feed every keydown here first. Returns true when the event was used by the
   * gate (the unlocking press), so it must not also reach the game.
   */
  keydown(e: { isTrusted: boolean }): boolean {
    if (this.unlocked) return false;
    if (!e.isTrusted) return false; // synthetic events don't prove a keyboard
    this.unlocked = true;
    this.onUnlock();
    return true;
  }
}

/**
 * Wire the gate to the page: show `overlay` while locked and swallow the
 * unlocking keydown (capture phase on window, ahead of the game's listeners).
 */
export function mountKeyboardGate(win: Window, overlay: HTMLElement, copyButton: HTMLButtonElement): KeyboardGate {
  // Hiding the game while locked also stops the wide board from overflowing
  // a phone screen and pushing the gate text off-screen.
  const root = overlay.ownerDocument.documentElement;
  const gate = new KeyboardGate(isTouchPrimary(win.matchMedia?.bind(win)), () => {
    overlay.hidden = true;
    root.classList.remove("keyboard-locked");
  });
  // The unlocking key is swallowed, so the game never marks it as held. Keep
  // swallowing that key until its keyup, in case a platform sends auto-repeat
  // keydowns without `repeat` set. Stop as soon as the held state may be stale
  // (any other key, Meta, or focus loss), so a real later press is never eaten.
  let unlockCode: string | null = null;
  function release(): void {
    win.removeEventListener("keydown", onKeydown, true);
    win.removeEventListener("keyup", onKeyup, true);
    win.removeEventListener("blur", release);
  }
  function onKeydown(e: KeyboardEvent): void {
    if (gate.keydown(e)) {
      unlockCode = e.code;
      win.addEventListener("blur", release); // only after unlocking
    } else if (gate.locked) {
      return;
    } else if (e.code !== unlockCode || e.key === "Meta" || e.metaKey) {
      release();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function onKeyup(e: KeyboardEvent): void {
    if (!gate.locked && (e.code === unlockCode || e.key === "Meta")) release();
  }
  if (!gate.locked) return gate;

  overlay.hidden = false;
  root.classList.add("keyboard-locked");
  win.addEventListener("keydown", onKeydown, true);
  win.addEventListener("keyup", onKeyup, true);

  const label = copyButton.textContent;
  let resetTimer: number | undefined;
  copyButton.addEventListener("click", async () => {
    let text: string;
    try {
      await win.navigator.clipboard.writeText(win.location.href);
      text = "Link copied!";
    } catch {
      text = "Couldn't copy — copy the address bar instead";
    }
    copyButton.textContent = text;
    win.clearTimeout(resetTimer);
    resetTimer = win.setTimeout(() => (copyButton.textContent = label), 2500);
  });
  return gate;
}
