/**
 * The two rows of the rack: word slots at the TOP of the canvas, tiles at the
 * BOTTOM, with room to flick between them. This only knows where things go and
 * draws the empty slots; which tiles are in the word is TileManager's business.
 */

import * as PIXI from "pixi.js";

export interface Point {
  x: number;
  y: number;
}

export interface SlotManagerOptions {
  app: PIXI.Application;
  slotSize: number;
  slotGap: number;
  padding: number;
  bottomPadding: number;
  slotsLayer: PIXI.Container;
  numSlots?: number;
}

export type ValidationState = "neutral" | "valid" | "invalid" | "short";

const STYLES: Record<ValidationState, { color: number; alpha: number; strokeAlpha: number; width: number }> = {
  neutral: { color: 0xffffff, alpha: 0.04, strokeAlpha: 0.22, width: 2 },
  valid: { color: 0xc6f432, alpha: 0.14, strokeAlpha: 1, width: 3 }, // zap
  invalid: { color: 0xfb7185, alpha: 0.1, strokeAlpha: 0.8, width: 2 }, // rose
  short: { color: 0xffffff, alpha: 0.04, strokeAlpha: 0.25, width: 2 },
};

export class SlotManager {
  private app: PIXI.Application;
  private slotSize: number;
  private slotGap: number;
  private padding: number;
  private bottomPadding: number;
  private slotsLayer: PIXI.Container;
  private numSlots: number;
  private graphics: PIXI.Graphics[] = [];

  /** Top-left corner of every word slot, left to right. */
  public slots: Point[] = [];

  constructor(options: SlotManagerOptions) {
    this.app = options.app;
    this.slotSize = options.slotSize;
    this.slotGap = options.slotGap;
    this.padding = options.padding;
    this.bottomPadding = options.bottomPadding;
    this.slotsLayer = options.slotsLayer;
    this.numSlots = options.numSlots ?? 7;
  }

  /** `count` tiles in a centered row. */
  private row(count: number, y: number): Point[] {
    const pitch = this.slotSize + this.slotGap;
    const startX = (this.app.screen.width - (count * pitch - this.slotGap)) / 2;
    return Array.from({ length: count }, (_, i) => ({ x: Math.round(startX + i * pitch), y: Math.round(y) }));
  }

  public layoutSlots(): void {
    for (const g of this.slotsLayer.removeChildren()) g.destroy();
    this.slots = this.row(this.numSlots, this.padding);
    this.graphics = this.slots.map(({ x, y }) => {
      const g = new PIXI.Graphics();
      g.position.set(x, y);
      g.eventMode = "none";
      this.slotsLayer.addChild(g);
      return g;
    });
    this.setValidationState("neutral");
  }

  /** Where the tiles rest, just above the button bar. */
  public getRackPositions(count: number): Point[] {
    return this.row(count, this.app.screen.height - this.bottomPadding - this.slotSize);
  }

  public setValidationState(state: ValidationState): void {
    const { color, alpha, strokeAlpha, width } = STYLES[state];
    const r = Math.round(this.slotSize * 0.22);
    for (const g of this.graphics) {
      g.clear();
      g.roundRect(0, 0, this.slotSize, this.slotSize, r)
        .fill({ color, alpha })
        .stroke({ color, width, alpha: strokeAlpha });
    }
  }

  public updateDimensions(slotSize: number, slotGap: number, padding: number, bottomPadding: number): void {
    this.slotSize = slotSize;
    this.slotGap = slotGap;
    this.padding = padding;
    this.bottomPadding = bottomPadding;
  }

  public getSlotGap(): number {
    return this.slotGap;
  }
}
