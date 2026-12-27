"use client";

/**
 * PixiTileRack - Mobile-friendly drag-and-drop tile rack for Zaggle.
 *
 * Layout:
 * - Word slots at TOP
 * - Letter tiles at BOTTOM
 * - Flick up to place, tap to return
 * - On a computer: type, Enter to play, Backspace / Esc to undo
 */

import React, {
  useEffect,
  useRef,
  useCallback,
  useState,
  forwardRef,
  useImperativeHandle,
} from "react";
import * as PIXI from "pixi.js";
import { SlotManager } from "./SlotManager";
import { TileManager } from "./TileManager";
import { calculatePoints } from "@/utils/scoring";
import { resolveWord } from "@/lib/gameRules";

export interface PixiTileRackProps {
  hand: string[];
  /** Null if the word list couldn't load: any 3+ letters can be sent for the server to check. */
  dictionary: Set<string> | null;
  onWordSubmit: (word: string) => void;
  onWordChange?: (word: string, isValid: boolean, points: number) => void;
  disabled?: boolean;
  /** Where the free space between the word slots and the tiles is, for things that float over the rack. */
  onBandChange?: (band: RackBand) => void;
}

/** In px, from the top of the rack. */
export interface RackBand {
  top: number;
  height: number;
}

export interface PixiTileRackRef {
  clearWord: () => void;
  /** Call right before giving the rack the hand that follows a played word. */
  spendWord: () => void;
  shakeInvalidWord: () => void;
  getWord: () => string;
}

const TILES = 7;
const GAP = 0.15; // of a tile
const SIDE_MARGIN = 8;
const MAX_TILE = 60;

/** The biggest tile that lets a full row fit, however narrow the screen (iPhone Display Zoom is 320px). */
function getTileSize(width: number, availableHeight: number): number {
  const fits = Math.floor((width - 2 * SIDE_MARGIN) / (TILES + (TILES - 1) * GAP));
  // Reserve space between both rows for the 44px tools and the cost tag.
  const vertical = Math.floor((availableHeight - 64) / 2);
  return Math.max(16, Math.min(MAX_TILE, fits, vertical));
}

/** A mouse or trackpad means there's almost certainly a keyboard too. */
function useHasKeyboard(): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => setHas(window.matchMedia("(hover: hover) and (pointer: fine)").matches), []);
  return has;
}

const PixiTileRack = forwardRef<PixiTileRackRef, PixiTileRackProps>(
  ({ hand, dictionary, onWordSubmit, onWordChange, disabled = false, onBandChange }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const barRef = useRef<HTMLDivElement>(null);
    const onBandChangeRef = useRef(onBandChange);
    onBandChangeRef.current = onBandChange;
    const appRef = useRef<PIXI.Application | null>(null);
    const slotManagerRef = useRef<SlotManager | null>(null);
    const tileManagerRef = useRef<TileManager | null>(null);
    const [currentWord, setCurrentWord] = useState("");
    const [isValidWord, setIsValidWord] = useState(false);
    const [points, setPoints] = useState(0);
    // The word as shown under the tiles: which letters are wildcards, and what they stand for.
    const [preview, setPreview] = useState<{ letter: string; wild: boolean }[]>([]);
    const hasKeyboard = useHasKeyboard();
    const handRef = useRef(hand);
    handRef.current = hand;

    // Expose methods to parent via ref
    useImperativeHandle(ref, () => ({
      clearWord: () => {
        tileManagerRef.current?.returnAllTilesHome();
        slotManagerRef.current?.clearSlots();
        setCurrentWord("");
        setIsValidWord(false);
        setPoints(0);
      },
      spendWord: () => tileManagerRef.current?.spendWord(),
      shakeInvalidWord: () => {
        tileManagerRef.current?.shakeTilesInSlots();
        slotManagerRef.current?.setValidationState("invalid");
        setTimeout(() => {
          slotManagerRef.current?.setValidationState("neutral");
        }, 300);
      },
      getWord: () => {
        return tileManagerRef.current?.getWord() || "";
      },
    }));

    // Handle word change from tile manager
    const handleWordChange = useCallback(
      (word: string) => {
        setCurrentWord(word);
        const tiles = slotManagerRef.current?.getTileLetters() ?? "";
        const showPreview = (spelled: string | null) => {
          tileManagerRef.current?.showWildcards(spelled);
          setPreview(
            tiles.split("").map((t, i) => {
              const letter = spelled?.[i] ?? word[i];
              return { letter: letter === "_" ? "\u2605" : letter, wild: t === "_" };
            })
          );
        };
        showPreview(null);

        if (word.length === 0) {
          setIsValidWord(false);
          setPoints(0);
          slotManagerRef.current?.setValidationState("neutral");
          onWordChange?.(word, false, 0);
          return;
        }

        if (word.length < 3) {
          setIsValidWord(false);
          setPoints(0);
          slotManagerRef.current?.setValidationState("short");
          onWordChange?.(word, false, 0);
          return;
        }

        const spelled = dictionary && resolveWord(dictionary, word.toUpperCase());
        const valid = !dictionary || spelled !== null;
        // Wildcards score 0, so count the tiles, not the letters they stand for.
        const wordPoints = valid ? calculatePoints(tiles) : 0;
        showPreview(spelled);

        setIsValidWord(valid);
        setPoints(wordPoints);

        slotManagerRef.current?.setValidationState(valid ? "valid" : "invalid");
        onWordChange?.(word, valid, wordPoints);
      },
      [dictionary, onWordChange]
    );

    // The stage lives for the whole round. Keep input validation in sync
    // with the async dictionary without recreating the tiles.
    const latestChange = useRef(handleWordChange);
    latestChange.current = handleWordChange;

    // Initialize Pixi app
    useEffect(() => {
      if (!containerRef.current) return;

      const container = containerRef.current;

      // Clear any existing canvas (handles React Strict Mode double-mount)
      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }

      // Clean up any existing app
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
      }

      // The tiles sit just above the button bar (whose height includes the safe area).
      // On a short screen both rows move outwards to leave room for the buttons between them.
      const rowPadding = (height: number, tileSize: number) => {
        const bar = barRef.current?.offsetHeight ?? 176;
        const roomy = { top: 20, bottom: bar + 4 };
        const between = height - roomy.top - roomy.bottom - 2 * tileSize;
        return between < 80 ? { top: 6, bottom: bar - 5 } : roomy;
      };
      const reportBand = (height: number, tileSize: number) => {
        const { top, bottom } = rowPadding(height, tileSize);
        onBandChangeRef.current?.({ top: top + tileSize, height: Math.max(0, height - top - bottom - 2 * tileSize) });
      };

      // Create Pixi application
      const app = new PIXI.Application();
      let mounted = true;

      const initApp = async () => {
        const width = container.clientWidth;
        const height = container.clientHeight || 300;
        const SLOT_SIZE = getTileSize(width, height - (barRef.current?.offsetHeight ?? 176));
        const SLOT_GAP = Math.round(SLOT_SIZE * GAP);
        const pad = rowPadding(height, SLOT_SIZE);

        await app.init({
          width,
          height,
          backgroundAlpha: 0,
          resolution: window.devicePixelRatio || 1,
          autoDensity: true,
          antialias: true,
        });

        // Check if component was unmounted during async init
        if (!mounted) {
          app.destroy(true, { children: true });
          return;
        }

        container.appendChild(app.canvas as HTMLCanvasElement);
        appRef.current = app;

        // Enable stage interactivity
        app.stage.eventMode = "static";
        app.stage.hitArea = app.screen;

        // Create layers
        const slotsLayer = new PIXI.Container();
        const tilesLayer = new PIXI.Container();
        tilesLayer.sortableChildren = true;

        app.stage.addChild(slotsLayer, tilesLayer);

        // Create slot manager
        const slotManager = new SlotManager({
          app,
          slotSize: SLOT_SIZE,
          slotGap: SLOT_GAP,
          padding: pad.top,
          bottomPadding: pad.bottom,
          slotsLayer,
        });

        slotManager.layoutSlots();
        slotManagerRef.current = slotManager;

        // Create tile manager
        const tileManager = new TileManager({
          slotSize: SLOT_SIZE,
          tilesLayer,
          slotManager,
          onWordChange: (word) => latestChange.current(word),
        });

        tileManagerRef.current = tileManager;

        // Create tiles for initial hand
        const dealt = handRef.current;
        if (dealt.length > 0) {
          tileManager.createTiles(dealt, slotManager.getRackPositions(dealt.length));
        }
        reportBand(height, SLOT_SIZE);
        handleResize(); // in case the space changed while Pixi was starting
      };

      initApp();

      // Handle resize
      let barHeight = barRef.current?.offsetHeight;
      const handleResize = () => {
        if (!appRef.current || !containerRef.current) return;

        const width = containerRef.current.clientWidth;
        const height = containerRef.current.clientHeight || 300;
        const SLOT_SIZE = getTileSize(width, height - (barRef.current?.offsetHeight ?? 176));
        const SLOT_GAP = Math.round(SLOT_SIZE * GAP);
        // Same size: don't disturb a word that's being spelled.
        if (width === appRef.current.screen.width && height === appRef.current.screen.height
            && barHeight === barRef.current?.offsetHeight) return;
        barHeight = barRef.current?.offsetHeight;

        appRef.current.renderer.resize(width, height);

        // Update stage hit area
        appRef.current.stage.hitArea = appRef.current.screen;

        if (slotManagerRef.current) {
          const pad = rowPadding(height, SLOT_SIZE);
          slotManagerRef.current.updateDimensions(SLOT_SIZE, SLOT_GAP, pad.top, pad.bottom);
          slotManagerRef.current.layoutSlots();
          reportBand(height, SLOT_SIZE);
        }

        if (tileManagerRef.current && slotManagerRef.current) {
          tileManagerRef.current.updateDimensions(SLOT_SIZE);
          const letters = tileManagerRef.current.lettersInOrder();
          tileManagerRef.current.createTiles(letters, slotManagerRef.current.getRackPositions(letters.length));
          latestChange.current("");
        }
      };

      // Covers window resizes, Safari's moving toolbars, and content above the
      // rack (the practice coach) growing or shrinking.
      const observer = new ResizeObserver(handleResize);
      observer.observe(container);
      if (barRef.current) observer.observe(barRef.current);

      return () => {
        mounted = false;
        observer.disconnect();
        if (appRef.current) {
          appRef.current.destroy(true, { children: true });
          appRef.current = null;
        }
        slotManagerRef.current = null;
        tileManagerRef.current = null;
      };
    }, []);

    // Update tiles when hand changes
    useEffect(() => {
      if (!tileManagerRef.current || !slotManagerRef.current) return;

      tileManagerRef.current.updateHand(hand, slotManagerRef.current.getRackPositions(hand.length));
    }, [hand]);

    // Handle submit button click
    const handleSubmit = useCallback(() => {
      if (!isValidWord || disabled) return;
      onWordSubmit(currentWord);
    }, [currentWord, isValidWord, disabled, onWordSubmit]);

    // Handle clear button click
    const handleClear = useCallback(() => {
      tileManagerRef.current?.returnAllTilesHome();
      slotManagerRef.current?.clearSlots();
      setCurrentWord("");
      setIsValidWord(false);
      setPoints(0);
      slotManagerRef.current?.setValidationState("neutral");
    }, []);

    // Typing, for players on a computer.
    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest?.("input, textarea, select, [contenteditable]")) return;
        if (document.querySelector('[role="dialog"]')) return; // a sheet is open on top
        const tiles = tileManagerRef.current;
        if (!tiles) return;

        if (e.key === "Enter") {
          if (!currentWord && target?.closest("button, a")) return;
          // Also stops Enter from pressing whichever button was clicked last.
          e.preventDefault();
          if (e.repeat || disabled || currentWord.length === 0) return;
          if (isValidWord) handleSubmit();
          else tiles.shakeTilesInSlots();
        } else if (e.key === "Backspace") {
          e.preventDefault();
          tiles.backspace();
        } else if (e.key === "Escape") {
          handleClear();
        } else if (!e.repeat && !disabled && /^[a-z]$/i.test(e.key)) {
          tiles.typeLetter(e.key.toUpperCase());
        } else if (!e.repeat && !disabled && ["*", "?", "_"].includes(e.key)) {
          e.preventDefault();
          tiles.typeLetter("_");
        }
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [currentWord, isValidWord, disabled, handleSubmit, handleClear]);

    return (
      <>
        {/* Pixi canvas container */}
        <div
          ref={containerRef}
          className="w-full h-full"
          style={{ touchAction: "none" }}
        />

        {/* Fixed bottom bar - always visible */}
        <div
          ref={barRef}
          className="rack-controls fixed left-0 right-0 bottom-0 z-50 bg-gradient-to-t from-ink via-ink/95 to-transparent pt-6"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {/* Word preview */}
          <div aria-live="polite" className="flex items-center justify-center gap-2 h-8 mb-2">
            {currentWord.length > 0 ? (
              <>
                <span
                  className={`text-2xl max-[379px]:text-xl font-black tracking-[0.15em] transition-colors ${
                    isValidWord ? "text-zap" : currentWord.length >= 3 ? "text-rose-400" : "text-white/50"
                  }`}
                >
                  {preview.map((p, i) => (
                    <span key={i} className={p.wild ? "text-grape-400 underline decoration-2 underline-offset-4" : undefined}>
                      {p.letter}
                    </span>
                  ))}
                </span>
                {!isValidWord && (
                  <span className="text-white/75 text-xs font-semibold">
                    {currentWord.length < 3 ? `Add ${3 - currentWord.length} more` : "Not in word list"}
                  </span>
                )}
                {isValidWord && (
                  <span className="chip bg-zap text-ink text-xs animate-pop-in">+{points}</span>
                )}
              </>
            ) : (
              <span className="text-white/65 text-sm font-semibold">
                {hasKeyboard ? "Type a word, then press Enter" : "Tap or flick tiles up to spell"}
              </span>
            )}
          </div>

          {/* Actions */}
          <div className="flex justify-center gap-3 px-5 pb-5 max-w-md mx-auto">
            <button
              onClick={handleClear}
              disabled={currentWord.length === 0}
              className="btn-ghost flex-1 py-3.5"
            >
              Clear
            </button>
            <button
              onClick={handleSubmit}
              disabled={!isValidWord || disabled}
              className="btn-zap flex-[2] py-3.5 text-lg"
            >
              Play word
            </button>
          </div>
        </div>
      </>
    );
  }
);

PixiTileRack.displayName = "PixiTileRack";

export default PixiTileRack;
