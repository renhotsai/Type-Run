import { element } from "./dom";
import { RACKS, itemsOn, loadOutfit, lookOn, plainOutfit, randomOutfit, saveOutfit, wardrobeDate, withColor, withItem, type Look, type Outfit } from "./outfit";

type Rack = (typeof RACKS)[number];

interface Row {
  rack: Rack;
  items: ReturnType<typeof itemsOn>;
  root: HTMLElement;
  name: HTMLElement;
}

/** What the runner wears, part by part. Every change counts at once and is kept in this browser. */
export class WardrobeScreen {
  private outfit: Outfit = plainOutfit();
  /** The day it was opened, or clothes could vanish at midnight. */
  private today = new Date();
  private rows: Row[] = [];
  private current = 0;
  private list = element("div", "racks");
  private colorsTitle = element("h3", "");
  private colors = element("div", "swatches");

  constructor(
    root: HTMLElement,
    private onWear: (look: Look) => void,
    private onTurn: () => void,
    onBack: () => void,
  ) {
    const button = (look: string, label: string, click: () => void) => {
      const el = element("button", look, label);
      el.type = "button";
      el.addEventListener("click", click);
      return el;
    };
    this.colors.setAttribute("role", "group");
    this.colors.setAttribute("aria-label", "Color");
    root.replaceChildren(
      element("h2", "", "Wardrobe"),
      this.list,
      element("div", "dye", this.colorsTitle, this.colors),
      element(
        "div",
        "actions",
        button("secondary", "Turn around (T)", onTurn),
        button("secondary", "Surprise me (S)", () => this.surprise()),
        button("secondary", "Start over (O)", () => this.wear(plainOutfit())),
        button("primary", "Done (Esc)", onBack),
      ),
    );
  }

  open(): void {
    this.today = wardrobeDate(location.href);
    this.outfit = loadOutfit();
    this.current = 0;
    this.rows = RACKS.map((rack) => ({ rack, items: itemsOn(rack, this.today) }))
      // Nothing to choose, such as a rack with only "No hat".
      .filter(({ items }) => items.length > 1 || items[0].dyed)
      .map(({ rack, items }, i) => this.row(rack, items, i));
    this.list.replaceChildren(...this.rows.map(({ root }) => root));
    this.update();
  }

  type(letter: string): void {
    if (letter === "T") this.onTurn();
    if (letter === "S") this.surprise();
    if (letter === "O") this.wear(plainOutfit());
  }

  /** An arrow key or a number. False for any other key. */
  press({ key, code }: KeyboardEvent): boolean {
    // By place on the keyboard too, since some need Shift for the numbers.
    const number = Number(/^[1-9]$/.exec(key)?.[0] ?? /^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1]);
    if (key === "ArrowUp" || key === "ArrowDown") this.select((this.current + (key === "ArrowUp" ? -1 : 1) + this.rows.length) % this.rows.length);
    else if (key === "ArrowLeft" || key === "ArrowRight") this.step(this.current, key === "ArrowLeft" ? -1 : 1);
    else if (number) (this.colors.children[number - 1] as HTMLElement | undefined)?.click();
    else return false;
    return true;
  }

  private surprise(): void {
    this.wear(randomOutfit(this.outfit, this.today));
  }

  private row(rack: Rack, items: Row["items"], i: number): Row {
    const name = element("span", "rack-item");
    name.setAttribute("aria-live", "polite");
    const pick = element("button", "rack-pick", element("span", "rack-name", rack.name), name);
    pick.type = "button";
    pick.addEventListener("click", () => this.select(i));
    const arrow = (sign: string, label: string, by: 1 | -1) => {
      const button = element("button", "rack-step", sign);
      button.type = "button";
      button.setAttribute("aria-label", `${label} ${rack.name.toLowerCase()}`);
      button.addEventListener("click", () => this.step(i, by));
      return button;
    };
    const arrows = items.length > 1 ? [arrow("‹", "Previous", -1), arrow("›", "Next", 1)] : [];
    return { rack, items, name, root: element("div", "rack", pick, ...arrows) };
  }

  private select(i: number): void {
    this.current = i;
    this.update();
  }

  private step(i: number, by: 1 | -1): void {
    this.current = i;
    const { rack, items } = this.rows[i];
    const worn = lookOn(this.outfit, this.today)[rack.slot].item;
    const next = items[(items.findIndex(({ id }) => id === worn) + by + items.length) % items.length];
    if (next.id === worn) this.update();
    else this.wear(withItem(this.outfit, rack.slot, next));
  }

  private wear(outfit: Outfit): void {
    this.outfit = outfit;
    saveOutfit(outfit);
    this.update();
  }

  private update(): void {
    const look = lookOn(this.outfit, this.today);
    this.onWear(look);
    this.rows.forEach(({ rack, items, root, name }, i) => {
      const { item, color } = look[rack.slot];
      const worn = items.find(({ id }) => id === item)!;
      // A rack with one item only has colors to tell about.
      name.textContent = items.length > 1 ? worn.name : rack.colors.find(({ value }) => value === color)!.name;
      root.classList.toggle("current", i === this.current);
      root.querySelector(".rack-pick")!.setAttribute("aria-pressed", String(i === this.current));
      if (i === this.current) this.showColors(rack, worn, color);
    });
  }

  private showColors({ slot, name, colors }: Rack, { dyed }: Row["items"][number], worn: string): void {
    this.colorsTitle.textContent = dyed ? `${name} color` : "No colors for this one";
    const focused = [...this.colors.children].indexOf(document.activeElement as Element);
    this.colors.replaceChildren(
      ...(dyed ? colors : []).map(({ name, value }, i) => {
        const swatch = element("button", "swatch", String(i + 1));
        swatch.type = "button";
        swatch.style.setProperty("--dye", value);
        swatch.title = name;
        swatch.setAttribute("aria-label", name);
        swatch.setAttribute("aria-pressed", String(value === worn));
        swatch.addEventListener("click", () => this.wear(withColor(this.outfit, slot, value)));
        return swatch;
      }),
    );
    (this.colors.children[focused] as HTMLElement | undefined)?.focus();
  }
}
