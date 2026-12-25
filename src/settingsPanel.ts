/** The settings, in a small panel over its button. It pauses nothing: whoever types on or clicks elsewhere closes it. */
export class SettingsPanel {
  constructor(
    private root: HTMLElement,
    private opener: HTMLElement,
    private panel: HTMLElement,
  ) {
    // A click leaves the focus where it is, or Space and Enter would press the button again during a run.
    root.addEventListener("mousedown", (e) => {
      if ((e.target as Element).closest("button")) e.preventDefault();
    });
    opener.addEventListener("click", () => this.toggle(!!panel.hidden));
    window.addEventListener("pointerdown", (e) => {
      if (!root.contains(e.target as Node)) this.toggle(false);
    }, true);
    window.addEventListener("input", () => this.toggle(false)); // typing a name for the leaderboard
    root.addEventListener("focusout", (e) => {
      if (e.relatedTarget && !root.contains(e.relatedTarget as Node)) this.toggle(false);
    });
  }

  /** For Esc. False when there was nothing to close. */
  dismiss(): boolean {
    if (this.panel.hidden) return false;
    this.leave();
    return true;
  }

  /** The player goes on, so the keyboard belongs to the game again. */
  leave(): void {
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.toggle(false);
  }

  private toggle(open: boolean): void {
    this.panel.hidden = !open;
    this.opener.setAttribute("aria-expanded", String(open));
  }
}
