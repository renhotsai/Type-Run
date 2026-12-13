/**
 * Keyboard → letter, with OS auto-repeat filtered out (design doc §5.4).
 *
 * - `event.repeat` drops auto-repeat events from a held key.
 * - A held-key set is a second guard for platforms that emit repeated
 *   keydowns without the repeat flag; it is cleared on keyup and on blur.
 * - There is no time-based cooldown, so fast separate presses of the same
 *   key (keyup in between) always count.
 */
export interface KeyLike {
  key: string;
  code: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
}

/**
 * A–Z from the typed key (so Dvorak etc. work); when the layout or an IME
 * doesn't produce a Latin letter (e.g. "Process", Cyrillic, Bopomofo), fall
 * back to the physical key position.
 */
export function letterFromKey(e: Pick<KeyLike, "key" | "code">): string | null {
  if (/^[a-zA-Z]$/.test(e.key)) return e.key.toUpperCase();
  const nonLatin = e.key === "Process" || e.key === "Unidentified" || (/^\p{L}$/u.test(e.key) && !/^\p{Script=Latin}$/u.test(e.key));
  if (!nonLatin) return null; // ASCII punctuation/digits are real input, not letters
  const m = /^Key([A-Z])$/.exec(e.code);
  return m ? m[1] : null;
}

export class LetterInput {
  private held = new Set<string>();

  constructor(private onLetter: (letter: string) => void) {}

  keydown(e: KeyLike): boolean {
    // macOS drops keyups for keys released while Cmd is held, so forget held keys.
    if (e.key === "Meta" || e.metaKey) this.held.clear();
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const letter = letterFromKey(e);
    if (!letter) return false;
    if (e.repeat || this.held.has(e.code || letter)) return true; // consumed, not a new press
    this.held.add(e.code || letter);
    this.onLetter(letter);
    return true;
  }

  keyup(e: Pick<KeyLike, "key" | "code">): void {
    if (e.key === "Meta") {
      this.held.clear();
      return;
    }
    const letter = letterFromKey(e);
    this.held.delete(e.code || letter || "");
  }

  clear(): void {
    this.held.clear();
  }

  attach(target: Window): () => void {
    const down = (e: KeyboardEvent) => {
      if (this.keydown(e)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => this.keyup(e);
    const blur = () => this.clear();
    target.addEventListener("keydown", down);
    target.addEventListener("keyup", up);
    target.addEventListener("blur", blur);
    return () => {
      target.removeEventListener("keydown", down);
      target.removeEventListener("keyup", up);
      target.removeEventListener("blur", blur);
    };
  }
}
