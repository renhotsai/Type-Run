import { describe, expect, it } from "vitest";
import { LetterInput, charFromKey } from "../src/input";

const key = (k: string, extra: Partial<{ repeat: boolean; code: string; ctrlKey: boolean }> = {}) => ({
  key: k,
  code: extra.code ?? (/^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : k),
  repeat: extra.repeat ?? false,
  ctrlKey: extra.ctrlKey ?? false,
  metaKey: false,
  altKey: false,
});

describe("charFromKey", () => {
  it("accepts A–Z, space, comma and period only", () => {
    expect(charFromKey(key("a"))).toBe("A");
    expect(charFromKey(key("Q"))).toBe("Q");
    expect(charFromKey(key(" ", { code: "Space" }))).toBe(" ");
    expect(charFromKey(key(",", { code: "Comma" }))).toBe(",");
    expect(charFromKey(key(".", { code: "Period" }))).toBe(".");
    expect(charFromKey(key("<", { code: "Comma" }))).toBeNull();
    expect(charFromKey(key("Enter"))).toBeNull();
    expect(charFromKey(key("1", { code: "Digit1" }))).toBeNull();
  });
  it("falls back to the physical key under an IME", () => {
    expect(charFromKey({ key: "Process", code: "KeyJ" })).toBe("J");
    expect(charFromKey({ key: "ф", code: "KeyA" })).toBe("A");
    expect(charFromKey({ key: "ㄇ", code: "KeyA" })).toBe("A");
    expect(charFromKey({ key: "ㄝ", code: "Comma" })).toBe(",");
    expect(charFromKey({ key: "。", code: "Period" })).toBe(".");
    expect(charFromKey({ key: "，", code: "KeyW" })).toBe(","); // Dvorak under a Chinese IME
    expect(charFromKey({ key: "Process", code: "Space" })).toBe(" ");
  });
  it("does not turn ASCII punctuation on letter keys into letters (Dvorak/AZERTY)", () => {
    expect(charFromKey({ key: "'", code: "KeyQ" })).toBeNull();
    expect(charFromKey({ key: ",", code: "KeyM" })).toBe(","); // AZERTY: the comma itself
    expect(charFromKey({ key: ";", code: "KeyZ" })).toBeNull();
    expect(charFromKey({ key: "ğ", code: "KeyE" })).toBeNull(); // Turkish F: non-ASCII Latin is a real letter key
  });
});

describe("LetterInput", () => {
  it("drops auto-repeat but keeps fast separate presses", () => {
    const got: string[] = [];
    const input = new LetterInput((l) => got.push(l));
    input.keydown(key("a"));
    input.keydown(key("a", { repeat: true }));
    input.keydown(key("a", { repeat: true }));
    input.keyup(key("a"));
    input.keydown(key("a"));
    input.keyup(key("a"));
    expect(got).toEqual(["A", "A"]);
  });

  it("drops repeated keydowns without the repeat flag until keyup", () => {
    const got: string[] = [];
    const input = new LetterInput((l) => got.push(l));
    input.keydown(key("b"));
    input.keydown(key("b"));
    expect(got).toEqual(["B"]);
  });

  it("handles rolled keys (next key down before previous key up)", () => {
    const got: string[] = [];
    const input = new LetterInput((l) => got.push(l));
    input.keydown(key("a"));
    input.keydown(key("s"));
    input.keyup(key("a"));
    input.keydown(key("d"));
    expect(got).toEqual(["A", "S", "D"]);
  });

  it("leaves characters the game doesn't want to the page", () => {
    const got: string[] = [];
    const input = new LetterInput((l) => got.push(l));
    expect(input.keydown(key(" ", { code: "Space" }))).toBe(false);
    const all = new LetterInput((l) => got.push(l), () => true);
    expect(all.keydown(key(" ", { code: "Space" }))).toBe(true);
    expect(got).toEqual([" "]);
  });

  it("ignores shortcuts with modifiers", () => {
    const got: string[] = [];
    const input = new LetterInput((l) => got.push(l));
    expect(input.keydown(key("r", { ctrlKey: true }))).toBe(false);
    expect(got).toEqual([]);
  });

  it("recovers when macOS swallows a keyup under Cmd", () => {
    const got: string[] = [];
    const input = new LetterInput((l) => got.push(l));
    input.keydown(key("a"));
    input.keydown({ ...key("Meta", { code: "MetaLeft" }), metaKey: true });
    input.keyup({ key: "Meta", code: "MetaLeft" }); // A's keyup never arrives
    input.keydown(key("a"));
    expect(got).toEqual(["A", "A"]);
  });

  it("clears held keys on blur so a lost keyup can't swallow the next press", () => {
    const got: string[] = [];
    const input = new LetterInput((l) => got.push(l));
    input.keydown(key("a"));
    input.clear();
    input.keydown(key("a"));
    expect(got).toEqual(["A", "A"]);
  });
});
