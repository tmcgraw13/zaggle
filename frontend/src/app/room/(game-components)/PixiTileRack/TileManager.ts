/**
 * Tile management for PixiTileRack.
 *
 * Mobile-friendly interactions:
 * - TAP tile in rack → place in first slot
 * - TAP tile in slot → return to rack
 * - DRAG tile → drop on slot or return home
 * - FLICK UP → place in first slot
 * - FLICK DOWN → return to rack
 * On a computer, letters are typed (see typeLetter / backspace).
 */

import * as PIXI from "pixi.js";
import { Slot, SlotManager } from "./SlotManager";
import { getLetterValue } from "@/utils/scoring";

/** The page's display font (next/font hashes the family name, so read it from the DOM). */
function tileFont(): string {
  if (typeof document === "undefined") return "system-ui, sans-serif";
  return getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
}

/** Wildcards look nothing like a letter: a star on purple, marked "ANY". */
const WILD_FACE = "\u2605";

export interface Tile {
  container: PIXI.Container;
  graphics: PIXI.Graphics;
  letterText: PIXI.Text;
  pointsText: PIXI.Text;
  letter: string;
  /** For a wildcard: the letter the player typed it as. */
  as: string | null;
  home: { x: number; y: number };
  homeIndex: number;
  /** Used in a word that was just played; replaced by the next hand. */
  spent: boolean;
  slot: Slot | null;
}

export interface TileManagerOptions {
  slotSize: number;
  tilesLayer: PIXI.Container;
  slotManager: SlotManager;
  onWordChange?: (word: string) => void;
}

export class TileManager {
  private slotSize: number;
  private tilesLayer: PIXI.Container;
  private slotManager: SlotManager;
  private onWordChange?: (word: string) => void;

  public tiles: Tile[] = [];

  constructor(options: TileManagerOptions) {
    this.slotSize = options.slotSize;
    this.tilesLayer = options.tilesLayer;
    this.slotManager = options.slotManager;
    this.onWordChange = options.onWordChange;
  }

  /**
   * Create tiles for the given letters.
   */
  public createTiles(
    letters: string[],
    rackPositions: { x: number; y: number }[]
  ): void {
    // Clear existing tiles
    this.clearTiles();

    // Create new tiles
    for (let i = 0; i < letters.length; i++) {
      const letter = letters[i].toUpperCase();
      const home = rackPositions[i];
      this.createTile(letter, home, i);
    }
  }

  /**
   * Deal a new hand. Tiles that are still in it stay exactly where they are;
   * new letters drop into the gaps the used ones left. Does nothing if the
   * letters haven't changed, so a word being spelled isn't disturbed.
   */
  public updateHand(hand: string[], rackPositions: { x: number; y: number }[]): void {
    if (hand.length !== this.tiles.length) {
      this.createTiles(hand, rackPositions);
      this.notifyWordChange();
      return;
    }
    const incoming = hand.map((l) => l.toUpperCase());
    // Of two equal letters, keep the one that isn't in the word.
    const rackFirst = this.tiles.filter((t) => !t.spent).sort((a, b) => Number(!!a.slot) - Number(!!b.slot));
    const kept: Tile[] = [];
    for (const tile of rackFirst) {
      const i = incoming.indexOf(tile.letter);
      if (i < 0) continue;
      incoming.splice(i, 1);
      kept.push(tile);
    }
    if (incoming.length === 0) return;

    for (const tile of this.tiles) {
      if (tile.slot) {
        tile.slot.occupiedBy = null;
        tile.slot = null;
        if (kept.includes(tile)) this.sendHome(tile);
      }
      if (!kept.includes(tile)) {
        this.tilesLayer.removeChild(tile.container);
        tile.container.destroy({ children: true });
      }
    }
    this.tiles = kept;
    const taken = new Set(kept.map((t) => t.homeIndex));
    const gaps = rackPositions.map((_, i) => i).filter((i) => !taken.has(i));
    incoming.forEach((letter, n) => {
      const tile = this.createTile(letter, rackPositions[gaps[n]], gaps[n]);
      this.dropIn(tile, n * 45);
    });
    this.notifyWordChange();
  }

  /** The word was played: its tiles are used up, even if the next hand has the same letters. */
  public spendWord(): void {
    for (const tile of this.tiles) if (tile.slot) tile.spent = true;
  }

  /** The letters as the player sees them, left to right. */
  public lettersInOrder(): string[] {
    return [...this.tiles].sort((a, b) => a.homeIndex - b.homeIndex).map((t) => t.letter);
  }

  /**
   * Keyboard: place the tile for a typed letter, or a wildcard standing in for
   * it if there's no such tile left. "_" places a wildcard as itself.
   */
  public typeLetter(letter: string): boolean {
    const slot = this.slotManager.firstAvailableSlot();
    const free = this.tiles.filter((t) => !t.slot).sort((a, b) => a.homeIndex - b.homeIndex);
    const tile = free.find((t) => t.letter === letter) ?? free.find((t) => t.letter === "_");
    if (!slot || !tile) return false;
    if (tile.letter === "_" && letter !== "_") tile.as = letter;
    this.placeTileInSlot(tile, slot);
    this.notifyWordChange();
    return true;
  }

  /** Keyboard: take back the last tile of the word. */
  public backspace(): void {
    const last = this.slotManager.slots.filter((s) => s.occupiedBy).pop();
    if (!last) return;
    const tile = last.occupiedBy as Tile;
    last.occupiedBy = null;
    tile.slot = null;
    this.sendHome(tile);
    this.notifyWordChange();
  }

  /** Show which letters the wildcards in the word stand for (null: back to the star). */
  public showWildcards(spelled: string | null): void {
    const placed = this.slotManager.getTilesInSlots() as Tile[];
    for (const tile of this.tiles) {
      if (tile.letter !== "_") continue;
      const i = placed.indexOf(tile);
      tile.letterText.text = i < 0 ? WILD_FACE : tile.as ?? spelled?.[i] ?? WILD_FACE;
    }
  }

  /** Back to the rack; a wildcard forgets the letter it was typed as. */
  private sendHome(tile: Tile): void {
    tile.as = null;
    if (tile.letter === "_") tile.letterText.text = WILD_FACE;
    this.animateTo(tile.container, tile.home);
  }

  /** A freshly dealt tile falls into its place in the rack. */
  private dropIn(tile: Tile, delay: number): void {
    const { container } = tile;
    const { y } = tile.home;
    const start = performance.now() + delay;
    container.alpha = 0;
    const animate = () => {
      if (container.destroyed) return;
      const t = Math.min(Math.max((performance.now() - start) / 220, 0), 1);
      container.alpha = t;
      // Tapped or typed before it landed: let that movement win.
      if (!tile.slot) container.y = y - this.slotSize * 0.7 * (1 - t) * (1 - t);
      if (t < 1) requestAnimationFrame(animate);
    };
    requestAnimationFrame(animate);
  }

  /**
   * Create a single tile.
   */
  private createTile(letter: string, home: { x: number; y: number }, homeIndex: number): Tile {
    const wild = letter === "_";
    const container = new PIXI.Container();

    // Tile background
    const graphics = new PIXI.Graphics();
    const r = Math.round(this.slotSize * 0.22);
    const lip = Math.max(3, Math.round(this.slotSize * 0.08));
    graphics
      // soft drop shadow
      .roundRect(0, lip + 2, this.slotSize, this.slotSize, r)
      .fill({ color: 0x000000, alpha: 0.35 })
      // 3D lip
      .roundRect(0, lip, this.slotSize, this.slotSize, r)
      .fill({ color: wild ? 0x5b33c4 : 0xc9c9da })
      // face
      .roundRect(0, 0, this.slotSize, this.slotSize, r)
      .fill({ color: wild ? 0x8b5cf6 : 0xffffff });

    // Main letter text style
    const textStyle = new PIXI.TextStyle({
      fontFamily: tileFont(),
      fontSize: Math.round(this.slotSize * 0.52),
      fontWeight: "900",
      fill: wild ? 0xffffff : 0x0b0b12, // ink
    });

    // Letter text
    const letterText = new PIXI.Text({ text: wild ? WILD_FACE : letter, style: textStyle });
    letterText.anchor.set(0.5);
    letterText.x = this.slotSize / 2;
    letterText.y = this.slotSize / 2 - (wild ? Math.round(this.slotSize * 0.08) : 2);

    // Point value
    const pointsStyle = new PIXI.TextStyle({
      fontFamily: tileFont(),
      fontSize: Math.round(this.slotSize * 0.2),
      fontWeight: wild ? "900" : "700",
      fill: wild ? 0xffffff : 0x9a9ab0,
    });

    const pointValue = getLetterValue(letter);
    const pointsText = new PIXI.Text({
      text: wild ? "ANY" : pointValue.toString(),
      style: pointsStyle,
    });
    pointsText.anchor.set(wild ? 0.5 : 1, 1);
    pointsText.x = wild ? this.slotSize / 2 : this.slotSize - 6;
    pointsText.y = this.slotSize - 4;

    container.addChild(graphics, letterText, pointsText);
    container.cursor = "pointer";
    container.eventMode = "static";
    container.zIndex = 1;
    container.position.set(home.x, home.y);

    this.tilesLayer.addChild(container);

    const tile: Tile = {
      container,
      graphics,
      letterText,
      pointsText,
      letter,
      as: null,
      home: { ...home },
      homeIndex,
      spent: false,
      slot: null,
    };

    this.setupTileInteraction(tile);
    this.tiles.push(tile);

    return tile;
  }

  /**
   * Setup interactions for a tile.
   */
  private setupTileInteraction(tile: Tile): void {
    const container = tile.container;
    let dragging = false;
    let dragStart = { x: 0, y: 0, time: 0 };
    let dragOffset = { x: 0, y: 0 };
    let hasMoved = false;

    // Pointer down - start potential drag
    container.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
      dragging = true;
      hasMoved = false;
      container.zIndex = 100;

      const pos = e.global;
      dragStart = { x: pos.x, y: pos.y, time: performance.now() };
      dragOffset = { x: pos.x - container.x, y: pos.y - container.y };

      // Visual feedback
      container.scale.set(1.1);
    });

    // Pointer move - drag
    container.on("globalpointermove", (e: PIXI.FederatedPointerEvent) => {
      if (!dragging) return;

      const pos = e.global;
      const dx = pos.x - dragStart.x;
      const dy = pos.y - dragStart.y;

      // Only start actual movement after threshold
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        hasMoved = true;
        container.position.set(pos.x - dragOffset.x, pos.y - dragOffset.y);
      }
    });

    // Pointer up - handle drop or tap
    const handlePointerUp = (e: PIXI.FederatedPointerEvent) => {
      if (!dragging) return;
      dragging = false;
      container.zIndex = 1;
      container.scale.set(1);

      const pos = e.global;
      const dt = performance.now() - dragStart.time;
      const dx = pos.x - dragStart.x;
      const dy = pos.y - dragStart.y;

      // Calculate velocity for flick detection
      const vx = dt > 0 ? (dx / dt) * 1000 : 0;
      const vy = dt > 0 ? (dy / dt) * 1000 : 0;

      // FLICK UP - place in slot (negative Y = up)
      if (vy < -400 && Math.abs(vy) > Math.abs(vx)) {
        this.handleFlickUp(tile);
        return;
      }

      // FLICK DOWN - return to rack
      if (vy > 400 && Math.abs(vy) > Math.abs(vx)) {
        this.handleFlickDown(tile);
        return;
      }

      // TAP (no significant movement)
      if (!hasMoved && dt < 300) {
        this.handleTap(tile);
        return;
      }

      // DRAG DROP - check if dropped on a slot
      if (hasMoved) {
        this.handleDragDrop(tile, container.x + this.slotSize / 2, container.y + this.slotSize / 2);
      }
    };

    container.on("pointerup", handlePointerUp);
    container.on("pointerupoutside", handlePointerUp);
  }

  /**
   * Handle tap on tile - toggle between rack and slot.
   */
  private handleTap(tile: Tile): void {
    if (tile.slot) {
      // Tile is in slot - return to rack
      tile.slot.occupiedBy = null;
      tile.slot = null;
      this.sendHome(tile);
    } else {
      // Tile is in rack - place in first available slot
      const slot = this.slotManager.firstAvailableSlot();
      if (slot) {
        this.placeTileInSlot(tile, slot);
      }
    }
    this.notifyWordChange();
  }

  /**
   * Handle flick up - place in first available slot.
   */
  private handleFlickUp(tile: Tile): void {
    // Release from current slot if any
    if (tile.slot) {
      tile.slot.occupiedBy = null;
      tile.slot = null;
    }

    const slot = this.slotManager.firstAvailableSlot();
    if (slot) {
      this.placeTileInSlot(tile, slot);
    } else {
      this.sendHome(tile);
    }
    this.notifyWordChange();
  }

  /**
   * Handle flick down - return to rack.
   */
  private handleFlickDown(tile: Tile): void {
    if (tile.slot) {
      tile.slot.occupiedBy = null;
      tile.slot = null;
    }
    this.sendHome(tile);
    this.notifyWordChange();
  }

  /**
   * Handle drag drop - place in slot or return home.
   */
  private handleDragDrop(tile: Tile, x: number, y: number): void {
    // Release from current slot if any
    if (tile.slot) {
      tile.slot.occupiedBy = null;
      tile.slot = null;
    }

    // Check if dropped on an empty slot
    const slot = this.slotManager.hitTestSlot(x, y);
    if (slot && !slot.occupiedBy) {
      this.placeTileInSlot(tile, slot);
    } else {
      // Return to rack
      this.sendHome(tile);
    }
    this.notifyWordChange();
  }

  /**
   * Place a tile in a slot.
   */
  private placeTileInSlot(tile: Tile, slot: Slot): void {
    slot.occupiedBy = tile;
    tile.slot = slot;
    this.animateTo(tile.container, { x: slot.x, y: slot.y });
  }

  /**
   * Animate container to position.
   */
  private animateTo(
    container: PIXI.Container,
    to: { x: number; y: number }
  ): void {
    const from = { x: container.x, y: container.y };
    const duration = 150;
    const start = performance.now();

    const animate = () => {
      if (!container || container.destroyed) return;

      const elapsed = performance.now() - start;
      const t = Math.min(elapsed / duration, 1);

      // Ease out quad
      const ease = 1 - (1 - t) * (1 - t);

      container.x = from.x + (to.x - from.x) * ease;
      container.y = from.y + (to.y - from.y) * ease;

      if (t < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }

  /**
   * Return all tiles to their home positions.
   */
  public returnAllTilesHome(): void {
    for (const tile of this.tiles) {
      if (tile.slot) {
        tile.slot.occupiedBy = null;
        tile.slot = null;
      }
      this.sendHome(tile);
    }
    this.notifyWordChange();
  }

  /**
   * Shake tiles in slots (invalid word feedback).
   */
  public shakeTilesInSlots(): void {
    const tilesInSlots = this.slotManager.getTilesInSlots();
    for (const tile of tilesInSlots) {
      this.shake(tile.container);
    }
  }

  /**
   * Shake animation.
   */
  private shake(container: PIXI.Container): void {
    const originalX = container.x;
    const duration = 300;
    const start = performance.now();

    const animate = () => {
      if (!container || container.destroyed) return;

      const elapsed = performance.now() - start;
      const t = elapsed / duration;

      if (t < 1) {
        const decay = 1 - t;
        const offset = Math.sin(t * Math.PI * 6) * 6 * decay;
        container.x = originalX + offset;
        requestAnimationFrame(animate);
      } else {
        container.x = originalX;
      }
    };

    requestAnimationFrame(animate);
  }

  /**
   * Clear all tiles.
   */
  public clearTiles(): void {
    for (const tile of this.tiles) {
      if (tile.container && !tile.container.destroyed) {
        this.tilesLayer.removeChild(tile.container);
        tile.container.destroy({ children: true });
      }
    }
    this.tiles = [];
  }

  /**
   * Update dimensions.
   */
  public updateDimensions(slotSize: number): void {
    this.slotSize = slotSize;
  }

  /**
   * Notify word change.
   */
  private notifyWordChange(): void {
    if (this.onWordChange) {
      const word = this.slotManager.getWord();
      this.onWordChange(word);
    }
  }

  /**
   * Get the current word.
   */
  public getWord(): string {
    return this.slotManager.getWord();
  }
}
