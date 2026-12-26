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
}

export interface PixiTileRackRef {
  clearWord: () => void;
  /** Call right before giving the rack the hand that follows a played word. */
  spendWord: () => void;
  shakeInvalidWord: () => void;
  getWord: () => string;
}

// Get responsive tile size
function getTileSize(): number {
  if (typeof window === "undefined") return 56;
  const width = window.innerWidth;
  // Scale tile size based on screen width
  if (width < 360) return 44;
  if (width < 400) return 48;
  if (width < 500) return 52;
  return 60;
}

/** A mouse or trackpad means there's almost certainly a keyboard too. */
function useHasKeyboard(): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => setHas(window.matchMedia("(hover: hover) and (pointer: fine)").matches), []);
  return has;
}

const PixiTileRack = forwardRef<PixiTileRackRef, PixiTileRackProps>(
  ({ hand, dictionary, onWordSubmit, onWordChange, disabled = false }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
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

      const SLOT_SIZE = getTileSize();
      const SLOT_GAP = Math.round(SLOT_SIZE * 0.15);

      // Create Pixi application
      const app = new PIXI.Application();
      let mounted = true;

      const initApp = async () => {
        const width = container.clientWidth;
        const height = container.clientHeight || 300;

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

        // Create slot manager - leave 180px at bottom for fixed button bar + extra safety margin
        const slotManager = new SlotManager({
          app,
          slotSize: SLOT_SIZE,
          slotGap: SLOT_GAP,
          padding: 20,
          bottomPadding: 180,
          slotsLayer,
        });

        slotManager.layoutSlots();
        slotManagerRef.current = slotManager;

        // Create tile manager
        const tileManager = new TileManager({
          slotSize: SLOT_SIZE,
          tilesLayer,
          slotManager,
          onWordChange: handleWordChange,
        });

        tileManagerRef.current = tileManager;

        // Create tiles for initial hand
        const dealt = handRef.current;
        if (dealt.length > 0) {
          tileManager.createTiles(dealt, slotManager.getRackPositions(dealt.length));
        }
        handleResize(); // in case the space changed while Pixi was starting
      };

      initApp();

      // Handle resize
      const handleResize = () => {
        if (!appRef.current || !containerRef.current) return;

        const SLOT_SIZE = getTileSize();
        const SLOT_GAP = Math.round(SLOT_SIZE * 0.15);
        const width = containerRef.current.clientWidth;
        const height = containerRef.current.clientHeight || 300;
        // Same size: don't disturb a word that's being spelled.
        if (width === appRef.current.screen.width && height === appRef.current.screen.height) return;

        appRef.current.renderer.resize(width, height);

        // Update stage hit area
        appRef.current.stage.hitArea = appRef.current.screen;

        if (slotManagerRef.current) {
          slotManagerRef.current.updateDimensions(SLOT_SIZE, SLOT_GAP, 20, 180);
          slotManagerRef.current.layoutSlots();
        }

        if (tileManagerRef.current && slotManagerRef.current) {
          tileManagerRef.current.updateDimensions(SLOT_SIZE);
          const letters = tileManagerRef.current.lettersInOrder();
          tileManagerRef.current.createTiles(letters, slotManagerRef.current.getRackPositions(letters.length));
          handleWordChange("");
        }
      };

      // Covers window resizes, Safari's moving toolbars, and content above the
      // rack (the practice coach) growing or shrinking.
      const observer = new ResizeObserver(handleResize);
      observer.observe(container);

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
          className="fixed left-0 right-0 bottom-0 z-50 bg-gradient-to-t from-ink via-ink/95 to-transparent pt-6"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          {/* Word preview */}
          <div className="flex items-center justify-center gap-2 h-8 mb-2">
            {currentWord.length > 0 ? (
              <>
                <span
                  className={`text-2xl font-black tracking-[0.15em] transition-colors ${
                    isValidWord ? "text-zap" : currentWord.length >= 3 ? "text-rose-400" : "text-white/50"
                  }`}
                >
                  {preview.map((p, i) => (
                    <span key={i} className={p.wild ? "text-grape-400 underline decoration-2 underline-offset-4" : undefined}>
                      {p.letter}
                    </span>
                  ))}
                </span>
                {isValidWord && (
                  <span className="chip bg-zap text-ink text-xs animate-pop-in">+{points}</span>
                )}
              </>
            ) : (
              <span className="text-white/40 text-sm font-semibold">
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
