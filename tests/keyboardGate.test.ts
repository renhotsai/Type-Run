import { describe, expect, it, vi } from "vitest";
import { KeyboardGate, TOUCH_PRIMARY_QUERY, isTouchPrimary } from "../src/keyboardGate";

describe("isTouchPrimary", () => {
  it("asks for a coarse pointer without hover", () => {
    const mm = vi.fn(() => ({ matches: true }));
    expect(isTouchPrimary(mm)).toBe(true);
    expect(mm).toHaveBeenCalledWith(TOUCH_PRIMARY_QUERY);
    expect(TOUCH_PRIMARY_QUERY).toBe("(pointer: coarse) and (hover: none)");
  });
  it("is false on desktops and when matchMedia is missing", () => {
    expect(isTouchPrimary(() => ({ matches: false }))).toBe(false);
    expect(isTouchPrimary(undefined)).toBe(false);
  });
});

describe("KeyboardGate", () => {
  it("never interferes when not locked (desktop)", () => {
    const onUnlock = vi.fn();
    const gate = new KeyboardGate(false, onUnlock);
    expect(gate.locked).toBe(false);
    expect(gate.keydown({ isTrusted: true })).toBe(false);
    expect(onUnlock).not.toHaveBeenCalled();
  });
  it("unlocks on the first real keypress and swallows only that press", () => {
    const onUnlock = vi.fn();
    const gate = new KeyboardGate(true, onUnlock);
    expect(gate.locked).toBe(true);
    expect(gate.keydown({ isTrusted: true })).toBe(true);
    expect(gate.locked).toBe(false);
    expect(onUnlock).toHaveBeenCalledTimes(1);
    expect(gate.keydown({ isTrusted: true })).toBe(false);
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });
  it("ignores synthetic key events", () => {
    const gate = new KeyboardGate(true);
    expect(gate.keydown({ isTrusted: false })).toBe(false);
    expect(gate.locked).toBe(true);
  });
});
