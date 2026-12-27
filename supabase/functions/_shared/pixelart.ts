// Draws Zaggle characters from text instructions: the same 32x32 canvas, shapes,
// outline and 7x GIF as tools/character-art/draw.py. Shapes follow Pillow's
// (Draw.c) rules so a character lands on the same pixels in both.

/** What the AI writes. Every line is checked before anything is drawn. */
export interface Drawing {
  palette: string[]; // "o F59331": a one-character key and its colour. K (black) and W (white) are built in.
  parts: { name: string; draw: string[] }[]; // a part can build on others with "use"
  frames: string[]; // "600 body eyes@-1,0": milliseconds, then parts from back to front, each with an optional offset
}

/** Changes `d` by only what `edit` names: colours and parts are added or replaced, frames replaced if there are any. */
export function applyEdit(d: Drawing, edit: Drawing): Drawing {
  const key = (p: string) => p.trim()[0];
  const colours = new Set(edit.palette.map(key));
  const parts = new Map(d.parts.map((p) => [p.name, p]));
  for (const p of edit.parts) parts.set(p.name, p);
  return {
    palette: [...d.palette.filter((p) => !colours.has(key(p))), ...edit.palette],
    parts: tidy([...parts.values()], edit.frames.length ? edit.frames : d.frames),
    frames: edit.frames.length ? edit.frames : d.frames,
  };
}

/** Drops parts nothing shows any more, so edits don't pile up. */
function tidy(parts: Drawing["parts"], frames: string[]): Drawing["parts"] {
  const used = new Set<string>();
  const visit = (name: string) => {
    if (used.has(name)) return;
    used.add(name);
    for (const line of parts.find((p) => p.name === name)?.draw ?? []) {
      const [op, what] = line.trim().split(/\s+/);
      if (op === "use" && what) visit(what.split("@")[0]);
    }
  };
  for (const f of frames) f.trim().split(/\s+/).slice(1).forEach((item) => visit(item.split("@")[0]));
  return parts.filter((p) => used.has(p.name));
}

export const SIZE = 32;
const SCALE = 7;
const LIMITS = { parts: 70, lines: 90, frames: 48, colours: 48 };

type Grid = Int32Array; // 0 = clear, otherwise 0x1rrggbb
type Point = [number, number];
export interface Frame { ms: number; grid: Grid }

const blank = (): Grid => new Int32Array(SIZE * SIZE);
const set = (g: Grid, x: number, y: number, c: number) => {
  if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) g[y * SIZE + x] = c;
};
const hline = (g: Grid, x0: number, y: number, x1: number, c: number) => {
  for (let x = Math.max(0, x0); x <= Math.min(SIZE - 1, x1); x++) set(g, x, y, c);
};

// ---- Pillow's shapes ----
const roundUp = (f: number) => (f >= 0 ? Math.floor(f + 0.5) : -Math.floor(-f + 0.5));
const roundDown = (f: number) => (f >= 0 ? Math.ceil(f - 0.5) : -Math.ceil(-f - 0.5));

function ellipse(g: Grid, x0: number, y0: number, x1: number, y1: number, c: number) {
  const a = x1 - x0, b = y1 - y0;
  if (a < 0 || b < 0) return;
  const off = (x: number, y: number) => Math.abs(a * a * y * y + b * b * x * x - a * a * b * b);
  let cx = a, cy = b % 2, row = -1;
  for (;;) {
    if (cy !== row) { // the first point of a row is its widest
      row = cy;
      for (const y of [y0 + (b + cy) / 2, y0 + (b - cy) / 2]) hline(g, x0 + (a - cx) / 2, y, x0 + (a + cx) / 2, c);
    }
    if (cy >= b && cx <= a % 2) return;
    let nx = cx, ny = cy + 2, best = off(nx, ny);
    if (cx > 1) {
      if (best > off(cx - 2, cy + 2)) { nx = cx - 2; best = off(nx, ny); }
      if (best > off(cx - 2, cy)) { nx = cx - 2; ny = cy; }
    }
    cx = nx; cy = ny;
    if (cy > b) return;
  }
}

interface Edge { xmin: number; xmax: number; ymin: number; ymax: number; dx: number; x0: number; y0: number }
const edge = ([x0, y0]: Point, [x1, y1]: Point): Edge => ({
  xmin: Math.min(x0, x1), xmax: Math.max(x0, x1), ymin: Math.min(y0, y1), ymax: Math.max(y0, y1),
  dx: y0 === y1 ? 0 : Math.fround((x1 - x0) / (y1 - y0)), x0, y0,
});

function fillEdges(g: Grid, all: Edge[], c: number) {
  const edges = all.filter((e) => {
    if (e.ymin === e.ymax) hline(g, e.xmin, e.ymin, e.xmax, c);
    return e.ymin !== e.ymax;
  });
  const top = Math.max(0, Math.min(...all.map((e) => e.ymin)));
  const bottom = Math.min(SIZE, Math.max(...all.map((e) => e.ymax)));
  const at = (e: Edge, y: number) => Math.fround((y - e.y0) * e.dx + e.x0);
  for (let y = top; y <= bottom; y++) {
    const xs: number[] = [];
    edges.forEach((e, i) => {
      if (y < e.ymin || y > e.ymax) return;
      let x = at(e, y);
      if (y === e.ymax && y < bottom) {
        xs.push(x, x);
        return;
      }
      if ((y === e.ymin || y === e.ymax) && e.dx !== 0) {
        for (const o of edges.slice(0, i)) {
          if ((y !== o.ymin && y !== o.ymax) || o.dx === 0 || roundUp(x) !== roundUp(at(o, y))) continue;
          const next = y + (y === e.ymax ? -1 : 1);
          if (next < o.ymin || next > o.ymax) continue;
          const p = at(e, next), q = at(o, next);
          if (x > p + 1 && x > q + 1) x = roundUp(Math.max(p, q)) + 1;
          else if (x < p - 1 && x < q - 1) x = roundUp(Math.min(p, q)) - 1;
          break;
        }
      }
      xs.push(x);
    });
    xs.sort((m, n) => m - n);
    for (let i = 1; i < xs.length; i += 2) hline(g, roundUp(xs[i - 1]), y, roundDown(xs[i]), c);
  }
}

function polygon(g: Grid, pts: Point[], c: number) {
  const edges: Edge[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p, q, before] = [pts[i], pts[i + 1], pts[i - 1]];
    if (before && p[1] === q[1] && p[1] === before[1]) {
      const last = edges[edges.length - 1];
      if (q[0] > p[0] && p[0] > before[0]) { last.xmax = q[0]; continue; }
      if (q[0] < p[0] && p[0] < before[0]) { last.xmin = q[0]; continue; }
    }
    edges.push(edge(p, q));
  }
  const end = pts[pts.length - 1];
  if (end[0] !== pts[0][0] || end[1] !== pts[0][1]) edges.push(edge(end, pts[0]));
  if (edges.length) fillEdges(g, edges, c);
}

function line(g: Grid, [x0, y0]: Point, [x1, y1]: Point, width: number, c: number) {
  const dx = x1 - x0, dy = y1 - y0;
  if (dx === 0 && dy === 0) return set(g, x0, y0, c);
  if (width > 1) {
    const long = Math.hypot(dx, dy), half = (width - 1) / 2;
    const hi = roundUp(half) / long, lo = roundDown(half) / long;
    const xl = roundDown(lo * dy), xh = roundDown(hi * dy), yl = roundDown(lo * dx), yh = roundDown(hi * dx);
    const v: Point[] = [[x0 - xl, y0 + yh], [x1 - xl, y1 + yh], [x1 + xh, y1 - yl], [x0 + xh, y0 - yl]];
    return fillEdges(g, v.map((p, i) => edge(p, v[(i + 1) % 4])), c);
  }
  const ax = Math.abs(dx), ay = Math.abs(dy), sx = Math.sign(dx), sy = Math.sign(dy);
  const n = Math.max(ax, ay), minor = Math.min(ax, ay) * 2;
  let e = minor - n, x = x0, y = y0;
  for (let i = 0; i < n; i++) {
    set(g, x, y, c);
    const step = e >= 0 && minor > 0;
    if (step) e -= n * 2;
    e += minor;
    if (ax > ay) { x += sx; if (step) y += sy; } else { y += sy; if (step) x += sx; }
  }
  set(g, x1, y1, c);
}

function outline(g: Grid, c: number) {
  const was = g.slice();
  const solid = (x: number, y: number) => x >= 0 && x < SIZE && y >= 0 && y < SIZE && was[y * SIZE + x] !== 0;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      if (!solid(x, y) && (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1))) set(g, x, y, c);
    }
  }
}

function mirror(g: Grid) {
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < 16; x++) g[y * SIZE + 31 - x] = g[y * SIZE + x];
}

function flip(g: Grid) {
  for (let y = 0; y < SIZE; y++) g.subarray(y * SIZE, (y + 1) * SIZE).reverse();
}

/** Puts `top` over `g`, moved by dx,dy. */
function stamp(g: Grid, top: Grid, dx = 0, dy = 0) {
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) if (top[y * SIZE + x]) set(g, x + dx, y + dy, top[y * SIZE + x]);
  }
}

/** A curved stroke just inside an ellipse's edge. Degrees run clockwise from 3 o'clock, as in Pillow. */
function arc(g: Grid, w: number, x0: number, y0: number, x1: number, y1: number, from: number, to: number, c: number) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0 + 1) / 2, ry = (y1 - y0 + 1) / 2;
  const inside = (x: number, y: number, a: number, b: number) => a > 0 && b > 0 && (x / a) ** 2 + (y / b) ** 2 <= 1;
  const sweep = to - from >= 360 ? 360 : (((to - from) % 360) + 360) % 360;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx, dy = y - cy;
      if (!inside(dx, dy, rx, ry) || inside(dx, dy, rx - w, ry - w)) continue;
      const angle = Math.atan2(dy / ry, dx / rx) * 180 / Math.PI;
      if ((((angle - from) % 360) + 360) % 360 <= sweep) set(g, x, y, c);
    }
  }
}

// ---- Reading the instructions ----
class Bad extends Error {}
const num = (s: string | undefined) => {
  if (!/^-?\d{1,3}$/.test(s ?? "")) throw new Bad(`"${s ?? ""}" should be a whole number`);
  return Number(s);
};
const point = (s: string): Point => {
  const xy = s.split(",");
  if (xy.length !== 2) throw new Bad(`"${s}" should be a point like 4,3`);
  return [num(xy[0]), num(xy[1])];
};

function drawLine(g: Grid, text: string, palette: Map<string, number>, partNamed: (name: string) => Grid) {
  const [op, ...args] = text.trim().split(/\s+/);
  const colour = (key: string | undefined) => {
    if (key === "-") return 0; // erase
    const c = palette.get(key ?? "");
    if (c === undefined) throw new Bad(`colour "${key ?? ""}" isn't in the palette`);
    return c;
  };
  switch (op) {
    case "ellipse":
    case "rect": {
      if (args.length !== 5) throw new Bad(`${op} needs a colour and x0 y0 x1 y1`);
      const c = colour(args[0]);
      const [x0, y0, x1, y1] = args.slice(1).map(num);
      if (x1 < x0 || y1 < y0) throw new Bad(`${op} has its corners the wrong way round`);
      if (op === "ellipse") ellipse(g, x0, y0, x1, y1, c);
      else for (let y = y0; y <= y1; y++) hline(g, x0, y, x1, c);
      return;
    }
    case "poly": {
      const pts = args.slice(1).map(point);
      if (pts.length < 3) throw new Bad("poly needs at least 3 points");
      return polygon(g, pts, colour(args[0]));
    }
    case "line": {
      const c = colour(args[0]), width = num(args[1]), pts = args.slice(2).map(point);
      if (width < 1 || width > 6 || pts.length < 2) throw new Bad("line needs a colour, a width of 1 to 6 and at least 2 points");
      for (let i = 1; i < pts.length; i++) line(g, pts[i - 1], pts[i], width, c);
      return;
    }
    case "px": {
      const c = colour(args[0]);
      if (args.length < 2) throw new Bad("px needs at least one point");
      for (const p of args.slice(1)) set(g, ...point(p), c);
      return;
    }
    case "art": {
      const x = num(args[0]), y = num(args[1]);
      if (args.length < 3) throw new Bad("art needs x y and at least one row");
      args.slice(2).forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== ".") set(g, x + i, y + j, colour(ch)); }));
      return;
    }
    case "arc": {
      if (args.length !== 8) throw new Bad("arc needs a colour, a width, x0 y0 x1 y1 and two angles");
      const c = colour(args[0]);
      const [w, x0, y0, x1, y1, from, to] = args.slice(1).map(num);
      if (w < 1 || w > 6 || x1 < x0 || y1 < y0) throw new Bad("arc needs a width of 1 to 6 and its corners the right way round");
      return arc(g, w, x0, y0, x1, y1, from, to, c);
    }
    case "use": {
      const [name, at] = (args[0] ?? "").split("@");
      return stamp(g, partNamed(name), ...(at === undefined ? [0, 0] as Point : point(at)));
    }
    case "swap": {
      const from = colour(args[0]), to = colour(args[1]);
      if (!from) throw new Bad("swap needs two colours");
      g.forEach((v, i) => { if (v === from) g[i] = to; });
      return;
    }
    case "flip": return flip(g);
    case "mirror": return mirror(g);
    case "outline": return outline(g, args[0] ? colour(args[0]) : palette.get("K")!);
    default: throw new Bad(`"${op}" isn't a drawing command`);
  }
}

/** Draws every frame. `problems` lists each instruction that couldn't be followed; those are skipped. */
export function render(d: Drawing): { frames: Frame[]; problems: string[] } {
  const problems: string[] = [];
  const attempt = (where: string, fn: () => void) => {
    try { fn(); } catch (e) {
      if (!(e instanceof Bad)) throw e;
      problems.push(`${where}: ${e.message}`);
    }
  };
  const palette = new Map([["K", 0x1000000], ["W", 0x1ffffff]]);
  for (const p of d.palette.slice(0, LIMITS.colours)) {
    attempt(`palette "${p}"`, () => {
      const m = /^([A-Za-z0-9]) #?([0-9A-Fa-f]{6})$/.exec(p.trim());
      if (!m) throw new Bad('should look like "o F59331"');
      palette.set(m[1], 0x1000000 + parseInt(m[2], 16));
    });
  }
  if (d.parts.length > LIMITS.parts) problems.push(`Too many parts: the most is ${LIMITS.parts}`);
  const recipes = new Map(d.parts.slice(0, LIMITS.parts).map((p) => [p.name, p.draw]));
  const parts = new Map<string, Grid | null>(); // null while it's being drawn
  /** Each part is drawn once, the first time something needs it. */
  const partNamed = (name: string): Grid => {
    const done = parts.get(name);
    if (done) return done;
    const recipe = recipes.get(name);
    if (!recipe) throw new Bad(`there is no part called "${name}"`);
    if (done === null) throw new Bad(`"${name}" can't use itself`);
    parts.set(name, null);
    if (recipe.length > LIMITS.lines) problems.push(`Part ${name} has more than ${LIMITS.lines} lines`);
    const below = blank();
    let g = blank();
    for (const text of recipe.slice(0, LIMITS.lines)) {
      if (text.trim() === "layer") { // what's drawn so far is finished; the next lines go on top of it
        stamp(below, g);
        g = blank();
      } else attempt(`part ${name}, "${text.slice(0, 60)}"`, () => drawLine(g, text, palette, partNamed));
    }
    stamp(below, g);
    parts.set(name, below);
    return below;
  };
  if (d.frames.length > LIMITS.frames) problems.push(`Too many frames: the most is ${LIMITS.frames}`);
  const frames = d.frames.slice(0, LIMITS.frames).map((text, n) => {
    const [ms, ...show] = text.trim().split(/\s+/);
    const grid = blank();
    let time = 200;
    attempt(`frame ${n + 1}`, () => {
      if (!/^\d+$/.test(ms)) throw new Bad("should start with milliseconds");
      time = Math.min(2000, Math.max(50, Number(ms)));
    });
    for (const item of show) {
      attempt(`frame ${n + 1}`, () => {
        const [name, at] = item.split("@");
        stamp(grid, partNamed(name), ...(at === undefined ? [0, 0] as Point : point(at)));
      });
    }
    return { ms: time, grid };
  });
  return { frames, problems };
}

/** Ways a drawing that renders fine still wouldn't look like a Zaggle character. */
export function styleProblems(frames: Frame[]): string[] {
  if (frames.length === 0) return ["There are no frames"];
  const out: string[] = [];
  const total = frames.reduce((n, f) => n + f.ms, 0);
  if (frames.length < 8) out.push(`Only ${frames.length} frames: existing characters have 10 to 32`);
  if (total < 2000 || total > 9000) out.push(`The loop lasts ${total} ms: existing characters last 3000 to 7000`);
  if (new Set(frames.map((f) => f.grid.join())).size < 4) out.push("There are fewer than 4 different pictures, so it barely moves");
  const first = frames[0].grid;
  let x0 = SIZE, x1 = -1, y0 = SIZE, y1 = -1, edgePixels = 0, dark = 0;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const c = first[y * SIZE + x];
      if (!c) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) =>
        x + i >= 0 && x + i < SIZE && y + j >= 0 && y + j < SIZE && !first[(y + j) * SIZE + x + i]);
      if (!open) continue;
      edgePixels++;
      if (((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255) < 260) dark++;
    }
  }
  if (x1 < 0) return ["The first frame is empty"];
  if (Math.max(x1 - x0, y1 - y0) < 25) out.push(`The first frame is only ${x1 - x0 + 1}x${y1 - y0 + 1} pixels: fill most of the 32x32 canvas`);
  if (dark < edgePixels * 0.7) out.push("The silhouette is missing its black outline in places");
  return out;
}

// ---- Files ----
/** Animated GIF, 224x224 with a clear background, like the built-in characters. */
export function toGif(frames: Frame[]): Uint8Array {
  const colours = [...new Set(frames.flatMap((f) => [...f.grid].filter(Boolean)))].slice(0, 255);
  const index = new Map(colours.map((c, i) => [c, i + 1]));
  const side = SIZE * SCALE;
  const out: number[] = [];
  const u16 = (n: number) => out.push(n & 255, n >> 8);
  out.push(...new TextEncoder().encode("GIF89a"));
  u16(side); u16(side);
  out.push(0xf7, 0, 0, 255, 0, 255); // 256 colours; 0 is the clear one
  for (let i = 0; i < 255; i++) {
    const c = colours[i] ?? 0;
    out.push((c >> 16) & 255, (c >> 8) & 255, c & 255);
  }
  out.push(0x21, 0xff, 11, ...new TextEncoder().encode("NETSCAPE2.0"), 3, 1, 0, 0, 0);
  for (const f of frames) {
    out.push(0x21, 0xf9, 4, 0x09); u16(Math.round(f.ms / 10)); out.push(0, 0);
    out.push(0x2c); u16(0); u16(0); u16(side); u16(side); out.push(0, 8);
    const pixels = new Uint8Array(side * side);
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        pixels[y * side + x] = index.get(f.grid[Math.floor(y / SCALE) * SIZE + Math.floor(x / SCALE)]) ?? 0;
      }
    }
    const data = lzw(pixels);
    for (let i = 0; i < data.length; i += 255) {
      const block = data.slice(i, i + 255);
      out.push(block.length, ...block);
    }
    out.push(0);
  }
  out.push(0x3b);
  return new Uint8Array(out);
}

function lzw(pixels: Uint8Array): number[] {
  const CLEAR = 256, END = 257;
  const out: number[] = [];
  let bits = 0, held = 0, size = 9, next = 258;
  let table = new Map<number, number>();
  const emit = (code: number) => {
    held |= code << bits; bits += size;
    while (bits >= 8) { out.push(held & 255); held >>>= 8; bits -= 8; }
  };
  emit(CLEAR);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const key = prefix * 256 + pixels[i];
    const known = table.get(key);
    if (known !== undefined) { prefix = known; continue; }
    emit(prefix);
    if (next < 4096) {
      table.set(key, next++);
      if (next > 1 << size && size < 12) size++;
    } else {
      emit(CLEAR);
      table = new Map(); size = 9; next = 258;
    }
    prefix = pixels[i];
  }
  emit(prefix); emit(END);
  if (bits > 0) out.push(held & 255);
  return out;
}

/** One frame as rows of palette keys, so the AI can read exact coordinates. */
export function toText(d: Drawing, grid: Grid): string {
  const keys = new Map<number, string>([[0, "."], [0x1000000, "K"], [0x1ffffff, "W"]]);
  for (const p of d.palette) {
    const [key, hex] = p.trim().split(/\s+/);
    const c = 0x1000000 + parseInt((hex ?? "").replace("#", ""), 16);
    if (!keys.has(c)) keys.set(c, key);
  }
  const rows = Array.from({ length: SIZE }, (_, y) =>
    String(y).padStart(2) + " " + Array.from(grid.subarray(y * SIZE, (y + 1) * SIZE), (c) => keys.get(c) ?? "?").join(""));
  return ["   0         1         2         3 ", "   " + "0123456789".repeat(4).slice(0, SIZE), ...rows].join("\n");
}

/** A PNG of the frames side by side on grey, for the AI to look at. */
export async function toSheet(frames: Frame[], columns = 4, scale = 8): Promise<Uint8Array> {
  const cell = SIZE * scale + 8;
  const rows = Math.ceil(frames.length / columns);
  const width = cell * columns, height = cell * rows;
  const raw = new Uint8Array((width * 3 + 1) * height).fill(0x90);
  for (let y = 0; y < height; y++) raw[y * (width * 3 + 1)] = 0;
  frames.forEach((f, n) => {
    const left = (n % columns) * cell + 4, top = Math.floor(n / columns) * cell + 4;
    for (let y = 0; y < SIZE * scale; y++) {
      for (let x = 0; x < SIZE * scale; x++) {
        const c = f.grid[Math.floor(y / scale) * SIZE + Math.floor(x / scale)];
        if (c) raw.set([(c >> 16) & 255, (c >> 8) & 255, c & 255], (top + y) * (width * 3 + 1) + 1 + (left + x) * 3);
      }
    }
  });
  const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const chunk = (type: string, data: Uint8Array) => {
    const body = new Uint8Array([...new TextEncoder().encode(type), ...data]);
    return [...u32(data.length), ...body, ...u32(crc32(body))];
  };
  return new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk("IHDR", new Uint8Array([...u32(width), ...u32(height), 8, 2, 0, 0, 0])),
    ...chunk("IDAT", packed),
    ...chunk("IEND", new Uint8Array()),
  ]);
}

function crc32(data: Uint8Array): number {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}
