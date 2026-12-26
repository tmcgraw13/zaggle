/**
 * Slot management for PixiTileRack.
 *
 * Mobile-first layout:
 * - Word slots at TOP of canvas
 * - Tile rack at BOTTOM of canvas
 * - Large gap for flicking
 */

import * as PIXI from "pixi.js";

export interface Slot {
  graphics: PIXI.Graphics;
  x: number;
  y: number;
  occupiedBy: Tile | null;
  index: number;
}

export interface Tile {
  container: PIXI.Container;
  letter: string;
  /** For a wildcard: the letter the player typed it as. */
  as: string | null;
  home: { x: number; y: number };
  slot: Slot | null;
}

export interface SlotManagerOptions {
  app: PIXI.Application;
  slotSize: number;
  slotGap: number;
  padding: number;
  bottomPadding?: number;
  slotsLayer: PIXI.Container;
  numSlots?: number;
}

export class SlotManager {
  private app: PIXI.Application;
  private slotSize: number;
  private slotGap: number;
  private padding: number;
  private bottomPadding: number;
  private slotsLayer: PIXI.Container;
  private numSlots: number;

  public slots: Slot[] = [];

  constructor(options: SlotManagerOptions) {
    this.app = options.app;
    this.slotSize = options.slotSize;
    this.slotGap = options.slotGap;
    this.padding = options.padding;
    this.bottomPadding = options.bottomPadding ?? options.padding;
    this.slotsLayer = options.slotsLayer;
    this.numSlots = options.numSlots ?? 7;
  }

  /**
   * Get the Y position for word slots (at the top).
   */
  private getSlotsY(): number {
    return this.padding;
  }

  /**
   * Get the Y position for the rack (at the bottom, above the button bar).
   */
  private getRackY(): number {
    return this.app.renderer.height - this.bottomPadding - this.slotSize;
  }

  /**
   * Layout the word slots at the top.
   */
  public layoutSlots(): void {
    this.slots = [];
    this.slotsLayer.removeChildren();

    const totalWidth =
      this.numSlots * this.slotSize + (this.numSlots - 1) * this.slotGap;
    const startX = (this.app.renderer.width - totalWidth) / 2;

    for (let i = 0; i < this.numSlots; i++) {
      const g = new PIXI.Graphics();

      // Slot appearance - dashed border look
      g.roundRect(0, 0, this.slotSize, this.slotSize, Math.round(this.slotSize * 0.22))
        .fill({ color: 0xffffff, alpha: 0.04 })
        .stroke({ color: 0xffffff, width: 2, alpha: 0.12 });

      g.x = Math.round(startX + i * (this.slotSize + this.slotGap));
      g.y = Math.round(this.getSlotsY());
      g.eventMode = "none";

      this.slotsLayer.addChild(g);

      this.slots.push({
        graphics: g,
        x: g.x,
        y: g.y,
        occupiedBy: null,
        index: i,
      });
    }
  }

  /**
   * Get rack positions for tiles (at the bottom).
   */
  public getRackPositions(count: number): { x: number; y: number }[] {
    const totalWidth = count * this.slotSize + (count - 1) * this.slotGap;
    const startX = (this.app.renderer.width - totalWidth) / 2;

    return Array.from({ length: count }, (_, i) => ({
      x: Math.round(startX + i * (this.slotSize + this.slotGap)),
      y: Math.round(this.getRackY()),
    }));
  }

  /**
   * Hit test for a slot at given position.
   */
  public hitTestSlot(x: number, y: number): Slot | null {
    const tolerance = this.slotSize * 0.3;

    for (const slot of this.slots) {
      const centerX = slot.x + this.slotSize / 2;
      const centerY = slot.y + this.slotSize / 2;

      if (
        Math.abs(x - centerX) <= this.slotSize / 2 + tolerance &&
        Math.abs(y - centerY) <= this.slotSize / 2 + tolerance
      ) {
        return slot;
      }
    }
    return null;
  }

  /**
   * Find the first empty slot.
   */
  public firstAvailableSlot(): Slot | null {
    return this.slots.find((s) => !s.occupiedBy) || null;
  }

  /**
   * Get the word formed by tiles in slots.
   */
  public getWord(): string {
    return this.slots
      .filter((s) => s.occupiedBy)
      .map((s) => s.occupiedBy!.as ?? s.occupiedBy!.letter)
      .join("");
  }

  /** The same tiles as getWord(), with "_" for every wildcard. */
  public getTileLetters(): string {
    return this.getTilesInSlots().map((t) => t.letter).join("");
  }

  /**
   * Get all tiles currently in slots.
   */
  public getTilesInSlots(): Tile[] {
    return this.slots
      .filter((s) => s.occupiedBy)
      .map((s) => s.occupiedBy as Tile);
  }

  /**
   * Clear all slots.
   */
  public clearSlots(): void {
    for (const slot of this.slots) {
      if (slot.occupiedBy) {
        slot.occupiedBy.slot = null;
        slot.occupiedBy = null;
      }
    }
  }

  /**
   * Highlight slots based on validation state.
   */
  public setValidationState(
    state: "neutral" | "valid" | "invalid" | "short"
  ): void {
    const colors = {
      neutral: { fill: 0xffffff, alpha: 0.04, stroke: 0xffffff, strokeAlpha: 0.12 },
      valid: { fill: 0xc6f432, alpha: 0.14, stroke: 0xc6f432, strokeAlpha: 1 }, // zap
      invalid: { fill: 0xfb7185, alpha: 0.1, stroke: 0xfb7185, strokeAlpha: 0.8 }, // rose
      short: { fill: 0xffffff, alpha: 0.04, stroke: 0xffffff, strokeAlpha: 0.25 },
    };

    const { fill, alpha, stroke, strokeAlpha } = colors[state];
    const r = Math.round(this.slotSize * 0.22);

    for (const slot of this.slots) {
      slot.graphics.clear();
      slot.graphics
        .roundRect(0, 0, this.slotSize, this.slotSize, r)
        .fill({ color: fill, alpha })
        .stroke({ color: stroke, width: state === "valid" ? 3 : 2, alpha: strokeAlpha });
    }
  }

  /**
   * Update dimensions.
   */
  public updateDimensions(
    slotSize: number,
    slotGap: number,
    padding: number,
    bottomPadding?: number
  ): void {
    this.slotSize = slotSize;
    this.slotGap = slotGap;
    this.padding = padding;
    this.bottomPadding = bottomPadding ?? padding;
  }

  /**
   * Get slot size.
   */
  public getSlotSize(): number {
    return this.slotSize;
  }
}
