/**
 * Tiles and the word being spelled, for PixiTileRack.
 *
 * The word is an ordered list that always fills the slots from the left, so
 * taking a letter out slides the rest over and there are never blanks.
 *
 * - TAP a tile in the rack → add it to the end of the word
 * - TAP a tile in the word → back to the rack
 * - DRAG a tile over the word → the letters part to show where it will go
 * - DRAG a tile off the word, or FLICK it down → back to the rack
 * - FLICK a tile up → add it to the end
 * On a computer, letters are typed (see typeLetter / backspace).
 */

import * as PIXI from "pixi.js";
import { Point, SlotManager } from "./SlotManager";
import { getLetterValue } from "@/utils/scoring";

/** The page's display font (next/font hashes the family name, so read it from the DOM). */
function tileFont(): string {
  if (typeof document === "undefined") return "system-ui, sans-serif";
  return getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
}

/** Wildcards look nothing like a letter: a star on purple, marked "ANY". */
const WILD_FACE = "\u2605";

/** A finger wobbles more than this many px only when it means to drag. */
const DRAG_THRESHOLD = 8;
/** px per ms, over the last moments of a drag. Faster is a flick, slower is placing. */
const FLICK_SPEED = 0.7;
const FLICK_WINDOW_MS = 100;
const GLIDE_MS = 140;

/** What just happened to the word. "arrange" is a letter put between others or moved. */
export type WordChange = "add" | "remove" | "arrange" | "reset";

export interface Tile {
  /** Its pivot is the middle of the tile, so it grows in place when picked up. */
  container: PIXI.Container;
  letterText: PIXI.Text;
  letter: string;
  /** For a wildcard: the letter the player typed it as. */
  as: string | null;
  /** Top-left corner of its place in the rack. */
  home: Point;
  homeIndex: number;
  /** Used in a word that was just played; replaced by the next hand. */
  spent: boolean;
  /** Bumped by every new movement, so an older animation stops instead of fighting it. */
  move: number;
}

interface Drag {
  tile: Tile;
  start: Point;
  /** From the finger to the middle of the tile. */
  offset: Point;
  /** Past the threshold: the tile is off its spot and following the finger. */
  lifted: boolean;
  /** Where in the word it would land if let go now. */
  gap: number | null;
  trail: (Point & { t: number })[];
}

export interface TileManagerOptions {
  slotSize: number;
  tilesLayer: PIXI.Container;
  slotManager: SlotManager;
  onWordChange?: (word: string, change: WordChange) => void;
  /** A tile was picked up, placed or sent back by hand (for a light tap). */
  onTouch?: () => void;
}

export class TileManager {
  private slotSize: number;
  private tilesLayer: PIXI.Container;
  private slotManager: SlotManager;
  private onWordChange?: TileManagerOptions["onWordChange"];
  private onTouch?: () => void;
  /** By pointer, so two thumbs can tap quickly without disturbing each other. */
  private drags = new Map<number, Drag>();
  private word: Tile[] = [];

  public tiles: Tile[] = [];

  constructor(options: TileManagerOptions) {
    this.slotSize = options.slotSize;
    this.tilesLayer = options.tilesLayer;
    this.slotManager = options.slotManager;
    this.onWordChange = options.onWordChange;
    this.onTouch = options.onTouch;
  }

  // ------------------------------------------------------------ dealing

  public createTiles(letters: string[], rackPositions: Point[]): void {
    this.clearTiles();
    letters.forEach((letter, i) => this.createTile(letter.toUpperCase(), rackPositions[i], i));
  }

  /**
   * Deal a new hand. Tiles that are still in it stay exactly where they are;
   * new letters drop into the gaps the used ones left. Does nothing if the
   * letters haven't changed, so a word being spelled isn't disturbed.
   */
  public updateHand(hand: string[], rackPositions: Point[]): void {
    if (hand.length !== this.tiles.length) {
      this.createTiles(hand, rackPositions);
      this.notify("reset");
      return;
    }
    const incoming = hand.map((l) => l.toUpperCase());
    // Of two equal letters, keep the one that isn't in the word.
    const rackFirst = this.tiles
      .filter((t) => !t.spent)
      .sort((a, b) => Number(this.word.includes(a)) - Number(this.word.includes(b)));
    const kept: Tile[] = [];
    for (const tile of rackFirst) {
      const i = incoming.indexOf(tile.letter);
      if (i < 0) continue;
      incoming.splice(i, 1);
      kept.push(tile);
    }
    if (incoming.length === 0) return;

    const moved = new Set(this.word.concat(this.cancelDrags()));
    this.word = [];
    for (const tile of this.tiles) {
      if (!kept.includes(tile)) this.destroyTile(tile);
      else if (moved.has(tile)) this.sendHome(tile);
    }
    this.tiles = kept;
    const taken = new Set(kept.map((t) => t.homeIndex));
    const gaps = rackPositions.map((_, i) => i).filter((i) => !taken.has(i));
    incoming.forEach((letter, n) => {
      const tile = this.createTile(letter, rackPositions[gaps[n]], gaps[n]);
      this.dropIn(tile, n * 45);
    });
    this.notify("reset");
  }

  /** The canvas changed size: put everything where it belongs, keeping the word. */
  public relayout(slotSize: number, rackPositions: Point[]): void {
    const word = this.word.map((t) => ({ home: t.homeIndex, as: t.as }));
    this.cancelDrags();
    if (slotSize !== this.slotSize) {
      this.slotSize = slotSize;
      const old = [...this.tiles].sort((a, b) => a.homeIndex - b.homeIndex);
      this.createTiles(old.map((t) => t.letter), rackPositions);
      this.tiles.forEach((t, i) => (t.spent = old[i].spent));
      this.word = word.map(({ home, as }) => Object.assign(this.tiles[home], { as }));
    }
    for (const tile of this.tiles) {
      tile.home = { ...rackPositions[tile.homeIndex] };
      const i = this.word.indexOf(tile);
      this.snap(tile, i < 0 ? tile.home : this.slotManager.slots[i]);
    }
    this.onWordChange?.(this.getWord(), "add");
  }

  /** The word was played: its tiles are used up, even if the next hand has the same letters. */
  public spendWord(): void {
    for (const tile of this.word) tile.spent = true;
  }

  // ------------------------------------------------------------ the word

  /** What's spelled: a wildcard is "_" unless it was typed as a letter. */
  public getWord(): string {
    return this.word.map((t) => t.as ?? t.letter).join("");
  }

  /** The same tiles as getWord(), with "_" for every wildcard. */
  public getTileLetters(): string {
    return this.word.map((t) => t.letter).join("");
  }

  /**
   * Keyboard: place the tile for a typed letter, or a wildcard standing in for
   * it if there's no such tile left. "_" places a wildcard as itself.
   */
  public typeLetter(letter: string): boolean {
    const held = this.held().map((d) => d.tile);
    const free = this.tiles
      .filter((t) => !this.word.includes(t) && !held.includes(t))
      .sort((a, b) => a.homeIndex - b.homeIndex);
    const tile = free.find((t) => t.letter === letter) ?? free.find((t) => t.letter === "_");
    if (!tile) return false;
    if (tile.letter === "_" && letter !== "_") tile.as = letter;
    this.insert(tile, this.word.length);
    return true;
  }

  /** Keyboard: take back the last tile of the word. */
  public backspace(): void {
    const last = this.word[this.word.length - 1];
    if (last) this.remove(last);
  }

  public returnAllTilesHome(): void {
    this.cancelDrags();
    this.word = [];
    for (const tile of this.tiles) this.sendHome(tile);
    this.notify("reset");
  }

  /** Show which letters the wildcards in the word stand for (null: back to the star). */
  public showWildcards(spelled: string | null): void {
    for (const tile of this.tiles) {
      if (tile.letter !== "_") continue;
      const i = this.word.indexOf(tile);
      tile.letterText.text = i < 0 ? WILD_FACE : tile.as ?? spelled?.[i] ?? WILD_FACE;
    }
  }

  public getSlotSize(): number {
    return this.slotSize;
  }

  /** Where the first wildcard belongs right now, for the practice tips. */
  public wildcardSpot(): Point | null {
    const inWord = this.word.findIndex((t) => t.letter === "_");
    if (inWord >= 0) return this.slotManager.slots[inWord];
    return this.tiles.find((t) => t.letter === "_")?.home ?? null;
  }

  private insert(tile: Tile, index: number): void {
    const from = this.word.indexOf(tile);
    if (from >= 0) this.word.splice(from, 1);
    const arranged = from >= 0 ? from !== index : index < this.word.length;
    this.word.splice(index, 0, tile);
    this.layoutWord();
    this.notify(arranged ? "arrange" : "add");
  }

  private remove(tile: Tile): void {
    const from = this.word.indexOf(tile);
    if (from >= 0) this.word.splice(from, 1);
    this.sendHome(tile);
    this.layoutWord();
    if (from >= 0) this.notify("remove");
  }

  private held(): Drag[] {
    return Array.from(this.drags.values());
  }

  /** The word without tiles that are off following a finger. */
  private resting(): Tile[] {
    const lifted = new Set(this.held().filter((d) => d.lifted).map((d) => d.tile));
    return this.word.filter((t) => !lifted.has(t));
  }

  private openGap(): number | null {
    return this.held().find((d) => d.gap !== null)?.gap ?? null;
  }

  /** Slide the word's tiles into the slots from the left, leaving the open gap. */
  private layoutWord(): void {
    const gap = this.openGap();
    this.resting().forEach((tile, i) => {
      this.glide(tile, this.slotManager.slots[gap !== null && i >= gap ? i + 1 : i]);
    });
  }

  private notify(change: WordChange): void {
    this.onWordChange?.(this.getWord(), change);
  }

  // ------------------------------------------------------------ touch

  private setupTileInteraction(tile: Tile): void {
    const { container } = tile;
    container.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
      // A second finger on a tile that's already held doesn't count.
      if (this.held().some((d) => d.tile === tile)) return;
      const { x, y } = e.global;
      // On a touch screen, carry the tile a little above the finger so it can be seen.
      const lift = e.pointerType === "touch" ? this.slotSize * 0.35 : 0;
      this.drags.set(e.pointerId, {
        tile,
        start: { x, y },
        offset: { x: container.x - x, y: container.y - y - lift },
        lifted: false,
        gap: null,
        trail: [{ x, y, t: performance.now() }],
      });
      container.zIndex = 100;
      container.scale.set(1.08);
    });
    container.on("globalpointermove", (e: PIXI.FederatedPointerEvent) => {
      const drag = this.drags.get(e.pointerId);
      if (drag?.tile === tile) this.dragTo(drag, e.global);
    });
    const release = (e: PIXI.FederatedPointerEvent) => {
      const drag = this.drags.get(e.pointerId);
      if (drag?.tile === tile) this.drop(e.pointerId, drag, e.global);
    };
    container.on("pointerup", release);
    container.on("pointerupoutside", release);
  }

  /** The system took the touch away (a call, a swipe from the edge): put the tile back. */
  public cancelPointer(pointerId: number): void {
    const drag = this.drags.get(pointerId);
    if (!drag) return;
    this.endDrag(pointerId, drag);
    if (!this.word.includes(drag.tile)) this.sendHome(drag.tile);
    this.layoutWord();
  }

  private dragTo(drag: Drag, { x, y }: Point): void {
    drag.trail.push({ x, y, t: performance.now() });
    if (drag.trail.length > 30) drag.trail.shift();
    const { container } = drag.tile;
    if (!drag.lifted) {
      if (Math.hypot(x - drag.start.x, y - drag.start.y) <= DRAG_THRESHOLD) return;
      drag.lifted = true;
      drag.tile.move++; // stop any movement it was still finishing
      container.alpha = 1;
      container.scale.set(1.14);
      this.layoutWord(); // the letters behind it close up
    }
    container.position.set(x + drag.offset.x, y + drag.offset.y);

    // While flicking past, don't shove the word around.
    let gap: number | null = null;
    if (this.overWord(container)) {
      const { vx, vy } = this.speed(drag);
      if (drag.gap !== null || Math.hypot(vx, vy) < FLICK_SPEED) gap = this.gapAt(container.x);
    }
    if (gap !== drag.gap) {
      drag.gap = gap;
      this.layoutWord();
    }
  }

  private drop(pointerId: number, drag: Drag, at: Point): void {
    const { tile, lifted } = drag;
    const wasInWord = this.word.includes(tile);
    if (lifted) this.dragTo(drag, at);
    const { gap } = drag;
    const { vx, vy } = this.speed(drag);
    const steep = Math.abs(vy) > Math.abs(vx);
    const over = gap ?? (lifted && this.overWord(tile.container) ? this.gapAt(tile.container.x) : null);
    this.endDrag(pointerId, drag);
    this.onTouch?.();

    if (!lifted) {
      // A tap, however slow.
      if (wasInWord) this.remove(tile);
      else this.insert(tile, this.word.length);
    } else if (wasInWord && steep && vy > FLICK_SPEED) {
      this.remove(tile);
    } else if (gap === null && steep && vy < -FLICK_SPEED) {
      this.insert(tile, wasInWord ? this.word.indexOf(tile) : this.word.length);
    } else if (over !== null) {
      this.insert(tile, over);
    } else {
      this.remove(tile);
    }
  }

  private endDrag(pointerId: number, { tile }: Drag): void {
    this.drags.delete(pointerId);
    tile.container.zIndex = 1;
    tile.container.scale.set(1);
  }

  private cancelDrags(): Tile[] {
    return Array.from(this.drags).map(([id, drag]) => {
      this.endDrag(id, drag);
      return drag.tile;
    });
  }

  /** In or near the row of word slots. Forgiving above it, where there's nothing else to hit. */
  private overWord({ y }: Point): boolean {
    return y < this.slotManager.slots[0].y + this.slotSize * 1.5;
  }

  /** The place in the word for a tile held at x: after every letter whose middle is to its left. */
  private gapAt(x: number): number {
    const open = this.openGap();
    const { slots } = this.slotManager;
    return this.resting().filter((_, i) => {
      const slot = slots[open !== null && i >= open ? i + 1 : i];
      return slot.x + this.slotSize / 2 < x;
    }).length;
  }

  /** px per ms over the last moments of the drag. */
  private speed({ trail }: Drag): { vx: number; vy: number } {
    const now = performance.now();
    const recent = trail.filter((p) => now - p.t <= FLICK_WINDOW_MS);
    if (recent.length < 2) return { vx: 0, vy: 0 };
    const first = recent[0];
    const last = recent[recent.length - 1];
    const dt = Math.max(now - first.t, 8);
    return { vx: (last.x - first.x) / dt, vy: (last.y - first.y) / dt };
  }

  // ------------------------------------------------------------ movement

  private middle({ x, y }: Point): Point {
    return { x: x + this.slotSize / 2, y: y + this.slotSize / 2 };
  }

  /** Runs `step` with 0 → 1 until it's done or the tile starts another movement. */
  private animate(tile: Tile, ms: number, delay: number, step: (t: number) => void): void {
    const move = ++tile.move;
    const start = performance.now() + delay;
    const frame = () => {
      if (tile.container.destroyed || tile.move !== move) return;
      const t = Math.min(Math.max((performance.now() - start) / ms, 0), 1);
      step(t);
      if (t < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private snap(tile: Tile, to: Point): void {
    tile.move++;
    const { x, y } = this.middle(to);
    tile.container.position.set(x, y);
    tile.container.alpha = 1;
  }

  private glide(tile: Tile, spot: Point): void {
    const { container } = tile;
    const from = { x: container.x, y: container.y };
    const to = this.middle(spot);
    container.alpha = 1;
    this.animate(tile, GLIDE_MS, 0, (t) => {
      const ease = 1 - (1 - t) * (1 - t);
      container.position.set(from.x + (to.x - from.x) * ease, from.y + (to.y - from.y) * ease);
    });
  }

  /** Back to the rack; a wildcard forgets the letter it was typed as. */
  private sendHome(tile: Tile): void {
    tile.as = null;
    if (tile.letter === "_") tile.letterText.text = WILD_FACE;
    this.glide(tile, tile.home);
  }

  /** A freshly dealt tile falls into its place in the rack. */
  private dropIn(tile: Tile, delay: number): void {
    const { container } = tile;
    const { y } = this.middle(tile.home);
    container.alpha = 0;
    this.animate(tile, 220, delay, (t) => {
      container.alpha = t;
      container.y = y - this.slotSize * 0.7 * (1 - t) * (1 - t);
    });
  }

  /** Invalid word feedback. */
  public shakeTilesInSlots(): void {
    this.word.forEach((tile, i) => {
      const { x, y } = this.middle(this.slotManager.slots[i]);
      this.animate(tile, 300, 0, (t) => {
        tile.container.position.set(x + Math.sin(t * Math.PI * 6) * 6 * (1 - t), y);
      });
    });
  }

  // ------------------------------------------------------------ drawing

  private createTile(letter: string, home: Point, homeIndex: number): Tile {
    const wild = letter === "_";
    const size = this.slotSize;
    const container = new PIXI.Container();

    const graphics = new PIXI.Graphics();
    const r = Math.round(size * 0.22);
    const lip = Math.max(3, Math.round(size * 0.08));
    graphics
      // soft drop shadow
      .roundRect(0, lip + 2, size, size, r)
      .fill({ color: 0x000000, alpha: 0.35 })
      // 3D lip
      .roundRect(0, lip, size, size, r)
      .fill({ color: wild ? 0x5b33c4 : 0xe6af69 })
      // face
      .roundRect(0, 0, size, size, r)
      .fill({ color: wild ? 0x8b5cf6 : 0xfff6e4 });

    const letterText = new PIXI.Text({
      text: wild ? WILD_FACE : letter,
      style: new PIXI.TextStyle({
        fontFamily: tileFont(),
        fontSize: Math.round(size * 0.52),
        fontWeight: "900",
        fill: wild ? 0xffffff : 0x24173e, // ink
      }),
    });
    letterText.anchor.set(0.5);
    letterText.x = size / 2;
    letterText.y = size / 2 - (wild ? Math.round(size * 0.08) : 2);

    const pointsText = new PIXI.Text({
      text: wild ? "ANY" : getLetterValue(letter).toString(),
      style: new PIXI.TextStyle({
        fontFamily: tileFont(),
        fontSize: Math.round(size * 0.2),
        fontWeight: wild ? "900" : "700",
        fill: wild ? 0xffffff : 0x655572,
      }),
    });
    pointsText.anchor.set(wild ? 0.5 : 1, 1);
    pointsText.x = wild ? size / 2 : size - 6;
    pointsText.y = size - 4;

    container.addChild(graphics, letterText, pointsText);
    container.pivot.set(size / 2);
    container.cursor = "pointer";
    container.eventMode = "static";
    container.zIndex = 1;
    // Tiles are easy to hit: no dead space between them, and some slack above and below.
    const side = this.slotManager.getSlotGap() / 2;
    const slack = size * 0.25;
    container.hitArea = new PIXI.Rectangle(-side, -slack, size + 2 * side, size + 2 * slack);

    this.tilesLayer.addChild(container);

    const tile: Tile = { container, letterText, letter, as: null, home: { ...home }, homeIndex, spent: false, move: 0 };
    this.snap(tile, home);
    this.setupTileInteraction(tile);
    this.tiles.push(tile);
    return tile;
  }

  private destroyTile(tile: Tile): void {
    if (tile.container.destroyed) return;
    this.tilesLayer.removeChild(tile.container);
    tile.container.destroy({ children: true });
  }

  private clearTiles(): void {
    this.drags.clear();
    this.word = [];
    for (const tile of this.tiles) this.destroyTile(tile);
    this.tiles = [];
  }
}
