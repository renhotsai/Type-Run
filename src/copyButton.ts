/** Copy text when `button` is clicked, and show the result on the button for a moment. */
export function mountCopyButton(
  win: Window,
  button: HTMLButtonElement,
  getText: () => string,
  messages: { copied: string; failed: string },
  onFail: (text: string) => void = () => {},
): void {
  const label = button.textContent;
  let resetTimer: number | undefined;
  button.addEventListener("click", async () => {
    const text = getText();
    let message = messages.copied;
    try {
      await win.navigator.clipboard.writeText(text);
    } catch {
      message = messages.failed;
      onFail(text);
    }
    button.textContent = message;
    win.clearTimeout(resetTimer);
    resetTimer = win.setTimeout(() => (button.textContent = label), 2500);
  });
}
