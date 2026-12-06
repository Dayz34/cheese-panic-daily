// Draws the day's heist as a plan sketched on an old sheet of paper:
// brown-ink walls, pencil grid, the cat's beat in red marker, the thieves as pinned portraits.
import {
  DX,
  DY,
  hashString,
  hides,
  isBelt,
  beltDir,
  patrolCycle,
  sightCells,
  tileAt,
  type Dir,
  type Level,
  type MouseClass,
  type State,
  type Theme,
  type FoodKind,
} from '../../shared/game';
import { THEME_PROPS, type Sprites } from './art';

const INK = '#3b2a1e';
const MARKER = '#c63a2b';
const BLUE = '#2c4f8f';
const PAPER = '#f3e6c8';
const VASE = '#c97a4a';

export type Anim = {
  from: { mx: number; my: number; cats: { x: number; y: number }[] };
  start: number;
  dur: number;
};

export type Float = { x: number; y: number; text: string; color: string; start: number };

export type View = {
  level: Level;
  state: State;
  cls: MouseClass;
  sprites: Sprites;
  size: number; // cell size in css px
  dpr: number;
  anim: Anim | null;
  floats: Float[];
  hints: { x: number; y: number; danger: boolean; kind: 'step' | 'dash' | 'knock' | 'launch' | 'trap' }[];
  aim: 'move' | 'dash' | 'toss';
  tossCells: [number, number][];
  caughtAt: number; // ms timestamp of the catch, 0 if none
  /** today's best thief, replayed in step with you */
  ghost: { x: number; y: number; px: number; py: number; carry: FoodKind | null; head: HTMLImageElement } | null;
  /** where other thieves got caught today: x, y, how many */
  fallen: [number, number, number][];
};

const SLICK: Record<Theme, { fill: string; shine: string; name: string }> = {
  house: { fill: 'rgba(252,252,246,0.92)', shine: '#ffffff', name: 'Spilled milk' },
  factory: { fill: 'rgba(45,40,36,0.85)', shine: 'rgba(170,140,255,0.8)', name: 'Oil slick' },
  dungeon: { fill: 'rgba(196,235,250,0.9)', shine: '#ffffff', name: 'Ice' },
  bakery: { fill: 'rgba(252,252,246,0.92)', shine: '#ffffff', name: 'Spilled milk' },
  bathroom: { fill: 'rgba(214,241,250,0.92)', shine: '#ffffff', name: 'Soapy floor' },
  market: { fill: 'rgba(170,215,240,0.75)', shine: '#ffffff', name: 'Wet floor' },
  picnic: { fill: 'rgba(110,74,45,0.88)', shine: 'rgba(255,230,200,0.6)', name: 'Mud' },
  christmas: { fill: 'rgba(205,238,250,0.92)', shine: '#ffffff', name: 'Ice' },
  diner: { fill: 'rgba(214,170,60,0.75)', shine: '#fff6c8', name: 'Grease' },
};
export const slickName = (t: Theme) => SLICK[t].name;

function drawPuddle(ctx: CanvasRenderingContext2D, rows: string[], theme: Theme, x: number, y: number, S: number, now: number) {
  const st = SLICK[theme];
  const m = S * 0.08;
  ctx.fillStyle = st.fill;
  ctx.beginPath();
  ctx.roundRect(x * S + m, y * S + m, S - 2 * m, S - 2 * m, S * 0.35);
  ctx.fill();
  // melt into neighbouring puddle cells
  if (tileAt(rows, x + 1, y) === '~') ctx.fillRect(x * S + S / 2, y * S + m, S, S - 2 * m);
  if (tileAt(rows, x, y + 1) === '~') ctx.fillRect(x * S + m, y * S + S / 2, S - 2 * m, S);
  // a moving glint
  const ph = ((now / 1400 + (x * 7 + y * 3) * 0.13) % 1) * Math.PI * 2;
  ctx.strokeStyle = st.shine;
  ctx.globalAlpha = 0.55 + Math.sin(ph) * 0.25;
  ctx.lineWidth = Math.max(1.5, S * 0.05);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x * S + S * 0.4, y * S + S * 0.42, S * 0.16, Math.PI * 1.1, Math.PI * 1.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x * S + S * 0.66, y * S + S * 0.62, S * 0.05, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawTrap(ctx: CanvasRenderingContext2D, cx: number, cy: number, S: number, sprung: boolean, now: number) {
  ctx.save();
  ctx.translate(cx, cy);
  if (sprung) ctx.rotate(0.25);
  const w = S * 0.74;
  const h = S * 0.5;
  ctx.fillStyle = 'rgba(40,25,10,0.25)';
  ctx.fillRect(-w / 2 + 2, -h / 2 + 3, w, h);
  ctx.fillStyle = '#d2a36a';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 3);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,80,40,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 3, -h * 0.1);
  ctx.lineTo(w / 2 - 3, -h * 0.1);
  ctx.moveTo(-w / 2 + 3, h * 0.2);
  ctx.lineTo(w / 2 - 3, h * 0.2);
  ctx.stroke();
  // the spring bar
  ctx.strokeStyle = '#d9dde0';
  ctx.lineWidth = Math.max(2, S * 0.06);
  ctx.beginPath();
  if (sprung) ctx.rect(-w * 0.38, -h * 0.4, w * 0.76, h * 0.55);
  else ctx.rect(-w * 0.38, -h * 0.4 - h * 0.65, w * 0.76, h * 0.6);
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.stroke();
  // bait
  if (!sprung) {
    const wob = Math.sin(now / 400) * 0.06;
    ctx.fillStyle = '#f2b43a';
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.moveTo(-S * 0.1, h * 0.25);
    ctx.lineTo(S * 0.12, h * 0.25);
    ctx.lineTo(S * 0.02, -h * 0.05 + wob * S);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = MARKER;
    ctx.font = `700 ${Math.round(S * 0.3)}px Caveat, cursive`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('snap', 0, h * 0.85);
  }
  ctx.restore();
}

function zzz(ctx: CanvasRenderingContext2D, x: number, y: number, S: number, now: number) {
  ctx.font = `700 ${Math.round(S * 0.34)}px Caveat, cursive`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let k = 0; k < 3; k++) {
    const t = ((now / 1600 + k / 3) % 1);
    ctx.globalAlpha = Math.sin(t * Math.PI);
    ctx.fillStyle = '#2c4f8f';
    ctx.font = `700 ${Math.round(S * (0.24 + t * 0.2))}px Caveat, cursive`;
    ctx.fillText('z', x + S * 0.25 + t * S * 0.35, y - S * 0.35 - t * S * 0.55);
  }
  ctx.globalAlpha = 1;
}

// ---------- hand-drawn helpers

function noise(seed: number, i: number): number {
  const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

function sketchLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  amp: number
) {
  const mx = (x1 + x2) / 2 + (noise(seed, 1) - 0.5) * amp;
  const my = (y1 + y2) / 2 + (noise(seed, 2) - 0.5) * amp;
  ctx.moveTo(x1 + (noise(seed, 3) - 0.5) * amp * 0.5, y1 + (noise(seed, 4) - 0.5) * amp * 0.5);
  ctx.quadraticCurveTo(mx, my, x2 + (noise(seed, 5) - 0.5) * amp * 0.5, y2 + (noise(seed, 6) - 0.5) * amp * 0.5);
}

function sketchRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number, amp: number) {
  ctx.beginPath();
  sketchLine(ctx, x, y, x + w, y, seed, amp);
  sketchLine(ctx, x + w, y, x + w, y + h, seed + 1, amp);
  sketchLine(ctx, x + w, y + h, x, y + h, seed + 2, amp);
  sketchLine(ctx, x, y + h, x, y, seed + 3, amp);
  ctx.stroke();
}

// ---------- paper (cached per size)

let paperCache: { key: string; canvas: HTMLCanvasElement } | null = null;

function paperTexture(w: number, h: number, dpr: number, seed: number): HTMLCanvasElement {
  const key = `${w}x${h}@${dpr}#${seed}`;
  if (paperCache?.key === key) return paperCache.canvas;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * dpr);
  c.height = Math.ceil(h * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  // mottling
  for (let i = 0; i < 70; i++) {
    const x = noise(seed, i) * w;
    const y = noise(seed + 7, i) * h;
    const r = 10 + noise(seed + 3, i) * 50;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.03 + noise(seed + 9, i) * 0.05;
    grad.addColorStop(0, `rgba(160,115,50,${a})`);
    grad.addColorStop(1, 'rgba(160,115,50,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // grain
  for (let i = 0; i < (w * h) / 60; i++) {
    g.fillStyle = `rgba(90,60,30,${0.04 + noise(seed + 2, i) * 0.06})`;
    g.fillRect(noise(seed + 4, i) * w, noise(seed + 5, i) * h, 1, 1);
  }
  // browned edges
  const edge = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  edge.addColorStop(0, 'rgba(140,95,35,0)');
  edge.addColorStop(1, 'rgba(140,95,35,0.32)');
  g.fillStyle = edge;
  g.fillRect(0, 0, w, h);
  // a coffee ring, because every heist plan has one
  const cx = w * (0.65 + noise(seed, 40) * 0.25);
  const cy = h * (0.08 + noise(seed, 41) * 0.2);
  const cr = Math.min(w, h) * 0.13;
  g.strokeStyle = 'rgba(120,70,25,0.13)';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(cx, cy, cr, 0.3, Math.PI * 1.85);
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = 'rgba(120,70,25,0.18)';
  g.beginPath();
  g.arc(cx + 2, cy + 1, cr + 2, 0.1, Math.PI * 1.6);
  g.stroke();
  paperCache = { key, canvas: c };
  return c;
}

// ---------- places: floor, walls and the game's own props as stickers

type Floor = 'checker' | 'tiles' | 'planks' | 'stones' | 'grass' | 'concrete';
type WallKind = 'brick' | 'stone' | 'steel' | 'tile' | 'hedge';
type HoleKind = 'mouse' | 'drain' | 'mole';

const STYLE: Record<Theme, { floor: Floor; a: string; b: string; line: string; wall: WallKind; top: string; face: string; hole: HoleKind }> = {
  house: { floor: 'checker', a: '#f1e2c2', b: '#e4c99d', line: 'rgba(120,80,40,0.18)', wall: 'brick', top: '#c98763', face: '#8f5539', hole: 'mouse' },
  factory: { floor: 'concrete', a: '#d8d4c8', b: '#c9c3b4', line: 'rgba(70,70,70,0.16)', wall: 'steel', top: '#7d8794', face: '#4f5864', hole: 'mouse' },
  dungeon: { floor: 'stones', a: '#cdbf9f', b: '#bdae8c', line: 'rgba(70,55,35,0.30)', wall: 'stone', top: '#8a7d6c', face: '#574c40', hole: 'mouse' },
  bakery: { floor: 'checker', a: '#f8e7df', b: '#efc9bd', line: 'rgba(150,80,70,0.15)', wall: 'brick', top: '#e0a07f', face: '#a8664a', hole: 'mouse' },
  bathroom: { floor: 'tiles', a: '#e3f2f4', b: '#cfe7ec', line: 'rgba(80,140,160,0.30)', wall: 'tile', top: '#8cc4d2', face: '#4f8d9e', hole: 'drain' },
  market: { floor: 'tiles', a: '#eef0e8', b: '#e2e6da', line: 'rgba(90,100,90,0.22)', wall: 'steel', top: '#7ea37a', face: '#4d6f4a', hole: 'mouse' },
  picnic: { floor: 'grass', a: '#a9d17c', b: '#97c26a', line: 'rgba(60,110,40,0.35)', wall: 'hedge', top: '#5c9a44', face: '#3b6d2c', hole: 'mole' },
  christmas: { floor: 'planks', a: '#e6c79b', b: '#d8b583', line: 'rgba(110,70,30,0.30)', wall: 'brick', top: '#b9473b', face: '#7c2a22', hole: 'mouse' },
  diner: { floor: 'checker', a: '#f0ece2', b: '#c9c2b4', line: 'rgba(60,60,60,0.12)', wall: 'tile', top: '#4f9a9c', face: '#2f6668', hole: 'mouse' },
};

export const THEME_INK: Record<Theme, string> = Object.fromEntries(
  Object.entries(STYLE).map(([k, v]) => [k, v.top])
) as Record<Theme, string>;

type Rect = { x: number; y: number; w: number; h: number };

/** Cover every furniture cell with 2x2, 2x1, 1x2 or 1x1 pieces, greedily, top-left first. */
function furniturePieces(rows: string[]): Rect[] {
  const h = rows.length;
  const w = rows[0]!.length;
  const used = new Uint8Array(w * h);
  const isT = (x: number, y: number) => tileAt(rows, x, y) === 'T' && !used[y * w + x];
  const out: Rect[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!isT(x, y)) continue;
      let r: Rect = { x, y, w: 1, h: 1 };
      if (isT(x + 1, y) && isT(x, y + 1) && isT(x + 1, y + 1)) r = { x, y, w: 2, h: 2 };
      else if (isT(x + 1, y)) r = { x, y, w: 2, h: 1 };
      else if (isT(x, y + 1)) r = { x, y, w: 1, h: 2 };
      for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) used[yy * w + xx] = 1;
      out.push(r);
    }
  return out;
}

/** A sticker drawn to fit a box, keeping its shape; turned a quarter when the box stands upright. */
export function sticker(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  tilt: number,
  grow = 1.08
) {
  const upright = h > w * 1.3 && img.naturalWidth > img.naturalHeight * 1.15;
  const bw = (upright ? h : w) * grow;
  const bh = (upright ? w : h) * grow;
  const k = Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
  const iw = img.naturalWidth * k;
  const ih = img.naturalHeight * k;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate((upright ? Math.PI / 2 : 0) + tilt);
  ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  ctx.restore();
}

function drawFloor(g: CanvasRenderingContext2D, level: Level, S: number, seed: number) {
  const st = STYLE[level.theme];
  const x0 = S;
  const y0 = S;
  const W = (level.w - 2) * S;
  const H = (level.h - 2) * S;
  g.save();
  g.beginPath();
  g.rect(x0, y0, W, H);
  g.clip();
  g.globalAlpha = 0.9;
  g.fillStyle = st.a;
  g.fillRect(x0, y0, W, H);
  g.strokeStyle = st.line;
  g.fillStyle = st.b;
  g.lineWidth = 1;
  if (st.floor === 'checker') {
    const q = S / 2;
    for (let y = 0; y < H / q; y++) for (let x = 0; x < W / q; x++) if ((x + y) % 2) g.fillRect(x0 + x * q, y0 + y * q, q, q);
  } else if (st.floor === 'tiles') {
    const q = S / 3;
    for (let i = 0; i < 22; i++)
      g.fillRect(x0 + Math.floor((noise(seed, i) * W) / q) * q, y0 + Math.floor((noise(seed + 1, i) * H) / q) * q, q, q);
    g.beginPath();
    for (let x = x0; x <= x0 + W; x += q) {
      g.moveTo(x, y0);
      g.lineTo(x, y0 + H);
    }
    for (let y = y0; y <= y0 + H; y += q) {
      g.moveTo(x0, y);
      g.lineTo(x0 + W, y);
    }
    g.stroke();
  } else if (st.floor === 'planks') {
    const q = S / 2.5;
    for (let r = 0; r * q < H; r++) {
      if (r % 2) g.fillRect(x0, y0 + r * q, W, q);
      g.beginPath();
      g.moveTo(x0, y0 + r * q);
      g.lineTo(x0 + W, y0 + r * q);
      for (let k = 0; k < 4; k++) {
        const jx = x0 + ((noise(seed + r, k) + k) / 4) * W;
        g.moveTo(jx, y0 + r * q);
        g.lineTo(jx, y0 + r * q + q);
      }
      g.stroke();
    }
  } else if (st.floor === 'stones') {
    const q = S * 0.75;
    for (let r = 0; r * q < H; r++) {
      const off = r % 2 ? q / 2 : 0;
      for (let c = -1; c * q < W; c++) {
        const sx = x0 + c * q + off;
        const sy = y0 + r * q;
        g.fillStyle = noise(seed + r * 31, c + 1) < 0.5 ? st.a : st.b;
        g.beginPath();
        g.roundRect(sx + 2, sy + 2, q - 4, q - 4, q * 0.18);
        g.fill();
        g.stroke();
      }
    }
  } else if (st.floor === 'grass') {
    for (let i = 0; i < 26; i++) {
      const cx = x0 + noise(seed + 3, i) * W;
      const cy = y0 + noise(seed + 4, i) * H;
      const r = S * (0.5 + noise(seed + 5, i));
      const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      grd.addColorStop(0, st.b);
      grd.addColorStop(1, 'rgba(151,194,106,0)');
      g.fillStyle = grd;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    g.lineWidth = 1.3;
    g.beginPath();
    const tufts = ((W * H) / (S * S)) * 3;
    for (let i = 0; i < tufts; i++) {
      const tx = x0 + noise(seed + 7, i) * W;
      const ty = y0 + noise(seed + 8, i) * H;
      g.moveTo(tx - 2, ty + 3);
      g.lineTo(tx - 3, ty - 2);
      g.moveTo(tx + 1, ty + 3);
      g.lineTo(tx + 2, ty - 3);
    }
    g.stroke();
    for (let i = 0; i < 7; i++) {
      const fx = x0 + noise(seed + 9, i) * W;
      const fy = y0 + noise(seed + 10, i) * H;
      g.fillStyle = '#fffdf4';
      for (let p = 0; p < 5; p++) {
        g.beginPath();
        g.arc(fx + Math.cos((p * 2 * Math.PI) / 5) * 2.4, fy + Math.sin((p * 2 * Math.PI) / 5) * 2.4, 1.8, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = '#f2b43a';
      g.beginPath();
      g.arc(fx, fy, 1.5, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    // concrete: stains and slab joints
    for (let i = 0; i < 20; i++) {
      const cx = x0 + noise(seed + 11, i) * W;
      const cy = y0 + noise(seed + 12, i) * H;
      const r = S * (0.3 + noise(seed + 13, i) * 0.7);
      const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      grd.addColorStop(0, 'rgba(120,112,95,0.18)');
      grd.addColorStop(1, 'rgba(120,112,95,0)');
      g.fillStyle = grd;
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    g.beginPath();
    for (let x = x0; x <= x0 + W; x += S * 2) {
      g.moveTo(x, y0);
      g.lineTo(x, y0 + H);
    }
    for (let y = y0; y <= y0 + H; y += S * 2) {
      g.moveTo(x0, y);
      g.lineTo(x0 + W, y);
    }
    g.stroke();
  }
  g.restore();
}

function drawWalls(g: CanvasRenderingContext2D, level: Level, S: number, seed: number) {
  const st = STYLE[level.theme];
  const rows = level.rows;
  const wall = (x: number, y: number) => tileAt(rows, x, y) === '#' || tileAt(rows, x, y) === 'H';
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < level.w && y < level.h;
  // the shadow walls throw on the floor
  g.fillStyle = 'rgba(40,25,10,0.16)';
  for (let y = 0; y < level.h; y++)
    for (let x = 0; x < level.w; x++)
      if (wall(x, y) && inside(x, y + 1) && !wall(x, y + 1)) g.fillRect(x * S, (y + 1) * S, S, S * 0.22);
  for (let y = 0; y < level.h; y++)
    for (let x = 0; x < level.w; x++) {
      if (tileAt(rows, x, y) !== '#') continue;
      const px = x * S;
      const py = y * S;
      const front = inside(x, y + 1) && !wall(x, y + 1);
      const topH = front ? S * 0.66 : S;
      g.fillStyle = st.top;
      g.fillRect(px, py, S + 0.5, topH + 0.5);
      if (front) {
        g.fillStyle = st.face;
        g.fillRect(px, py + topH, S + 0.5, S - topH);
      }
      g.save();
      g.beginPath();
      g.rect(px, py, S, S);
      g.clip();
      g.strokeStyle = 'rgba(30,20,10,0.22)';
      g.fillStyle = 'rgba(255,255,255,0.16)';
      g.lineWidth = 1;
      if (st.wall === 'brick') {
        const bh = topH / 3;
        g.beginPath();
        for (let r = 0; r < 3; r++) {
          g.moveTo(px, py + r * bh);
          g.lineTo(px + S, py + r * bh);
          const off = (r + x + y) % 2 ? S / 2 : 0;
          g.moveTo(px + off, py + r * bh);
          g.lineTo(px + off, py + (r + 1) * bh);
        }
        g.stroke();
      } else if (st.wall === 'stone') {
        const sx = px + S * (0.3 + noise(seed + y, x) * 0.4);
        g.beginPath();
        g.moveTo(px, py + topH * 0.5);
        g.lineTo(px + S, py + topH * 0.5 + (noise(seed + x, y) - 0.5) * 4);
        g.moveTo(sx, py);
        g.lineTo(sx, py + topH * 0.5);
        g.stroke();
      } else if (st.wall === 'steel') {
        g.fillRect(px + 2, py + 2, S - 4, 2);
        g.fillStyle = 'rgba(30,20,10,0.25)';
        for (const [rx, ry] of [
          [0.18, 0.22],
          [0.82, 0.22],
          [0.18, 0.78],
          [0.82, 0.78],
        ] as const) {
          g.beginPath();
          g.arc(px + rx * S, py + ry * topH, 1.6, 0, Math.PI * 2);
          g.fill();
        }
      } else if (st.wall === 'tile') {
        g.beginPath();
        g.moveTo(px + S / 2, py);
        g.lineTo(px + S / 2, py + topH);
        g.moveTo(px, py + topH / 2);
        g.lineTo(px + S, py + topH / 2);
        g.stroke();
        g.fillRect(px + 2, py + 2, S / 2 - 4, 2);
      } else {
        for (let k = 0; k < 5; k++) {
          g.fillStyle = k % 2 ? 'rgba(255,255,255,0.14)' : 'rgba(20,60,10,0.2)';
          g.beginPath();
          g.arc(px + noise(seed + x * 3, y + k) * S, py + noise(seed + y * 3, x + k) * topH, S * 0.2, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.restore();
    }
  // ink outline, twice, so it still reads as a drawn plan
  g.lineCap = 'round';
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? 'rgba(59,42,30,0.35)' : 'rgba(59,42,30,0.85)';
    g.lineWidth = pass ? 1.1 : Math.max(1.6, S * 0.055);
    g.beginPath();
    for (let y = 0; y < level.h; y++)
      for (let x = 0; x < level.w; x++) {
        if (tileAt(rows, x, y) !== '#') continue;
        const sd = seed + (y * level.w + x) * 7 + pass * 3;
        const off = pass ? S * 0.05 : 0;
        const inner = (nx: number, ny: number) => tileAt(rows, nx, ny) !== '#' && inside(nx, ny);
        if (inner(x, y - 1)) sketchLine(g, x * S, y * S - off, x * S + S, y * S - off, sd, S * 0.06);
        if (inner(x, y + 1)) sketchLine(g, x * S, y * S + S + off, x * S + S, y * S + S + off, sd + 1, S * 0.06);
        if (inner(x - 1, y)) sketchLine(g, x * S - off, y * S, x * S - off, y * S + S, sd + 2, S * 0.06);
        if (inner(x + 1, y)) sketchLine(g, x * S + S + off, y * S, x * S + S + off, y * S + S, sd + 3, S * 0.06);
      }
    g.stroke();
  }
}

function drawHome(g: CanvasRenderingContext2D, level: Level, S: number) {
  const [hx, hy] = level.home;
  g.fillStyle = STYLE[level.theme].top;
  g.fillRect(hx * S, hy * S, S, S);
  const cx = hx * S + S / 2;
  const cy = hy * S + S * 0.95;
  g.fillStyle = '#1c130d';
  g.beginPath();
  g.moveTo(cx - S * 0.36, cy);
  g.lineTo(cx - S * 0.36, hy * S + S * 0.45);
  g.arc(cx, hy * S + S * 0.45, S * 0.36, Math.PI, 0);
  g.lineTo(cx + S * 0.36, cy);
  g.closePath();
  g.fill();
  g.strokeStyle = MARKER;
  g.lineWidth = 2.5;
  g.beginPath();
  g.ellipse(cx, hy * S + S * 0.5, S * 0.6, S * 0.5, -0.1, 0, Math.PI * 2);
  g.stroke();
}

function drawHole(g: CanvasRenderingContext2D, kind: HoleKind, cx: number, cy: number, S: number) {
  if (kind === 'drain') {
    g.fillStyle = '#9aa6ab';
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(cx, cy, S * 0.34, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#2a2622';
    g.beginPath();
    g.arc(cx, cy, S * 0.26, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#c4ccd0';
    g.lineWidth = 2;
    g.beginPath();
    const r = S * 0.26;
    for (let k = -2; k <= 2; k++) {
      const dx = k * S * 0.09;
      const dy = Math.sqrt(Math.max(0, r * r - dx * dx));
      g.moveTo(cx + dx, cy - dy);
      g.lineTo(cx + dx, cy + dy);
    }
    g.stroke();
    return;
  }
  if (kind === 'mole') {
    g.fillStyle = '#8b5e3c';
    g.beginPath();
    g.ellipse(cx, cy + S * 0.04, S * 0.42, S * 0.34, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#a7744d';
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.arc(cx + Math.cos(k) * S * 0.3, cy + Math.sin(k * 1.7) * S * 0.22, S * 0.07, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#2b1a10';
    g.beginPath();
    g.ellipse(cx, cy + S * 0.04, S * 0.2, S * 0.15, 0, 0, Math.PI * 2);
    g.fill();
    return;
  }
  g.fillStyle = '#1c130d';
  g.beginPath();
  g.ellipse(cx, cy + S * 0.08, S * 0.32, S * 0.24, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(cx, cy + S * 0.08, S * 0.38, Math.PI * 1.05, Math.PI * 1.95);
  g.stroke();
}

function drawProps(g: CanvasRenderingContext2D, level: Level, S: number, seed: number, props: Record<string, HTMLImageElement>) {
  const set = THEME_PROPS[level.theme];
  const counters = { sq: 0, long: 0, one: 0 };
  for (const r of furniturePieces(level.rows)) {
    const slot: keyof typeof counters = r.w === 2 && r.h === 2 ? 'sq' : r.w * r.h === 2 ? 'long' : 'one';
    const list = set[slot];
    const name = list[(seed + counters[slot]++) % list.length]!;
    const img = props[name];
    const x = r.x * S;
    const y = r.y * S;
    const w = r.w * S;
    const h = r.h * S;
    const tilt = (noise(seed + r.x * 5, r.y) - 0.5) * 0.08;
    if (!img) {
      g.fillStyle = '#d7b483';
      g.fillRect(x + S * 0.06, y + S * 0.06, w - S * 0.12, h - S * 0.12);
      g.strokeStyle = INK;
      g.lineWidth = Math.max(1.8, S * 0.05);
      sketchRect(g, x + S * 0.06, y + S * 0.06, w - S * 0.12, h - S * 0.12, seed + r.x * 13 + r.y, S * 0.06);
      continue;
    }
    const squarish = img.naturalWidth < img.naturalHeight * 1.4;
    if (slot === 'long' && squarish) {
      // two of a squarish thing side by side (shelves, crates, presents)
      const horiz = r.w === 2;
      sticker(g, img, x, y, horiz ? S : w, horiz ? h : S, tilt);
      sticker(g, img, horiz ? x + S : x, horiz ? y : y + S, horiz ? S : w, horiz ? h : S, -tilt);
    } else sticker(g, img, x, y, w, h, tilt);
  }
}

// ---------- dressing: rugs, odds and ends, things on the walls

const isFloor = (rows: string[], x: number, y: number) => tileAt(rows, x, y) === '.';

/** Up to two rugs on open floor (3x2 or 2x2 cells of nothing at all). */
function drawRugs(g: CanvasRenderingContext2D, level: Level, S: number, seed: number, props: Record<string, HTMLImageElement>) {
  const list = THEME_PROPS[level.theme].rugs;
  if (!list.length) return;
  const rows = level.rows;
  const taken = new Set<string>();
  const fits = (x: number, y: number, w: number, h: number) => {
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) if (!isFloor(rows, xx, yy) || taken.has(`${xx},${yy}`) || yy >= level.h - 2) return false;
    return true;
  };
  let n = 0;
  const order: [number, number][] = [];
  for (let y = 1; y < level.h - 1; y++) for (let x = 1; x < level.w - 1; x++) order.push([x, y]);
  order.sort((a, b) => noise(seed + 21, a[1] * 16 + a[0]) - noise(seed + 21, b[1] * 16 + b[0]));
  for (const [x, y] of order) {
    if (n >= 2) break;
    for (const [w, h] of [
      [3, 2],
      [2, 3],
      [2, 2],
    ] as const) {
      if (!fits(x, y, w, h)) continue;
      const img = props[list[(seed + n) % list.length]!];
      if (img) {
        g.globalAlpha = 0.92;
        sticker(g, img, x * S + S * 0.12, y * S + S * 0.12, w * S - S * 0.24, h * S - S * 0.24, (noise(seed, x + y) - 0.5) * 0.06, 1);
        g.globalAlpha = 1;
      }
      for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) taken.add(`${xx},${yy}`);
      n++;
      break;
    }
  }
}

/** Stains, spills, cobwebs and lines painted on the floor. */
function drawFloorDetail(g: CanvasRenderingContext2D, level: Level, S: number, seed: number) {
  const rows = level.rows;
  const th = level.theme;
  const wallAt = (x: number, y: number) => tileAt(rows, x, y) === '#';
  for (let y = 1; y < level.h - 1; y++)
    for (let x = 1; x < level.w - 1; x++) {
      if (!isFloor(rows, x, y)) continue;
      const r = noise(seed + 41, y * 16 + x);
      const cx = x * S + S / 2;
      const cy = y * S + S / 2;
      if (th === 'dungeon' && wallAt(x - 1, y) && wallAt(x, y - 1)) {
        // a cobweb in the corner
        g.strokeStyle = 'rgba(255,255,255,0.55)';
        g.lineWidth = 0.8;
        g.beginPath();
        for (let k = 0; k <= 4; k++) {
          const a = (k / 4) * (Math.PI / 2);
          g.moveTo(x * S, y * S);
          g.lineTo(x * S + Math.cos(a) * S * 0.6, y * S + Math.sin(a) * S * 0.6);
        }
        for (const rr of [0.2, 0.36, 0.52]) {
          g.moveTo(x * S + S * rr, y * S);
          for (let k = 1; k <= 4; k++) {
            const a = (k / 4) * (Math.PI / 2);
            g.lineTo(x * S + Math.cos(a) * S * rr, y * S + Math.sin(a) * S * rr);
          }
        }
        g.stroke();
      } else if ((th === 'factory' || th === 'diner') && r < 0.1) {
        // oil / grease
        g.fillStyle = th === 'factory' ? 'rgba(40,35,30,0.22)' : 'rgba(150,110,40,0.16)';
        g.beginPath();
        g.ellipse(cx + (r - 0.05) * S * 4, cy, S * 0.34, S * 0.22, r * 20, 0, Math.PI * 2);
        g.ellipse(cx + S * 0.2, cy + S * 0.15, S * 0.14, S * 0.1, 0, 0, Math.PI * 2);
        g.fill();
      } else if (th === 'bathroom' && r < 0.12) {
        // puddles
        g.fillStyle = 'rgba(120,190,220,0.35)';
        g.strokeStyle = 'rgba(255,255,255,0.7)';
        g.lineWidth = 1;
        g.beginPath();
        g.ellipse(cx, cy, S * 0.32, S * 0.2, r * 30, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.arc(cx - S * 0.1, cy - S * 0.05, S * 0.06, Math.PI, Math.PI * 1.6);
        g.stroke();
      } else if (th === 'bakery' && r < 0.14) {
        // spilt flour
        for (let k = 0; k < 14; k++) {
          g.fillStyle = `rgba(255,255,255,${0.35 + noise(seed + k, x * y) * 0.4})`;
          g.beginPath();
          g.arc(cx + (noise(seed + k, x) - 0.5) * S * 0.7, cy + (noise(seed + k, y) - 0.5) * S * 0.5, S * (0.03 + noise(k, x + y) * 0.06), 0, Math.PI * 2);
          g.fill();
        }
      } else if (th === 'christmas' && r < 0.08) {
        // pine needles off the tree
        g.strokeStyle = 'rgba(40,110,50,0.6)';
        g.lineWidth = 1.2;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const px = cx + (noise(seed + k, x) - 0.5) * S * 0.7;
          const py = cy + (noise(seed + k, y) - 0.5) * S * 0.7;
          const a = noise(k, x * 7 + y) * Math.PI;
          g.moveTo(px, py);
          g.lineTo(px + Math.cos(a) * 4, py + Math.sin(a) * 4);
        }
        g.stroke();
      }
    }
  if (th === 'market' || th === 'factory') {
    // painted walkway lines
    g.strokeStyle = th === 'market' ? 'rgba(230,180,40,0.55)' : 'rgba(230,180,40,0.6)';
    g.lineWidth = Math.max(2, S * 0.06);
    g.setLineDash(th === 'market' ? [S * 0.3, S * 0.2] : []);
    g.beginPath();
    for (let y = 1; y < level.h - 1; y++)
      for (let x = 1; x < level.w - 1; x++) {
        if (tileAt(rows, x, y) !== '#') continue;
        if (isFloor(rows, x, y + 1) || tileAt(rows, x, y + 1) === 'T') {
          g.moveTo(x * S, (y + 1) * S + S * 0.28);
          g.lineTo(x * S + S, (y + 1) * S + S * 0.28);
        }
      }
    g.stroke();
    g.setLineDash([]);
  }
}

/** Small odds and ends tucked against walls (never on a food spot). */
function drawClutter(g: CanvasRenderingContext2D, level: Level, S: number, seed: number, props: Record<string, HTMLImageElement>) {
  const list = THEME_PROPS[level.theme].clutter;
  if (!list.length) return;
  const rows = level.rows;
  const food = new Set(level.food.map((f) => `${f.x},${f.y}`));
  const spots: { x: number; y: number; d: Dir }[] = [];
  for (let y = 1; y < level.h - 2; y++)
    for (let x = 1; x < level.w - 1; x++) {
      if (!isFloor(rows, x, y) || food.has(`${x},${y}`)) continue;
      for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir)
        if (tileAt(rows, x + DX[d], y + DY[d]) === '#') {
          spots.push({ x, y, d });
          break;
        }
    }
  spots.sort((a, b) => noise(seed + 61, a.y * 16 + a.x) - noise(seed + 61, b.y * 16 + b.x));
  const n = Math.min(4, Math.floor(spots.length / 5));
  for (let i = 0; i < n; i++) {
    const s = spots[i]!;
    const img = props[list[(seed + i) % list.length]!];
    if (!img) continue;
    const k = S * 0.42;
    const cx = s.x * S + S / 2 + DX[s.d] * S * 0.26;
    const cy = s.y * S + S / 2 + DY[s.d] * S * 0.26;
    sticker(g, img, cx - k / 2, cy - k / 2, k, k, (noise(seed + i, s.x) - 0.5) * 1.6, 1);
  }
}

type WallSpot = { x: number; y: number };

/** Wall cells with a face towards the room: where windows, torches and lights hang. */
export function wallSpots(level: Level, every: number): WallSpot[] {
  const seed = hashString(level.day) % 997;
  const out: WallSpot[] = [];
  let last = -9;
  for (let y = 0; y < level.h - 1; y++)
    for (let x = 1; x < level.w - 1; x++) {
      if (tileAt(level.rows, x, y) !== '#' || tileAt(level.rows, x, y + 1) === '#' || tileAt(level.rows, x, y + 1) === 'H') continue;
      const id = y * level.w + x;
      if (id - last < every || noise(seed + 77, id) < 0.35) continue;
      out.push({ x, y });
      last = id;
    }
  return out;
}

function drawWallDecor(g: CanvasRenderingContext2D, level: Level, S: number, seed: number, props: Record<string, HTMLImageElement>) {
  const th = level.theme;
  const topH = S * 0.66;
  if (th === 'christmas') {
    // fairy lights along every wall face
    const colors = ['#e8463a', '#f2b43a', '#3fa15a', '#3b7fd1'];
    for (let y = 0; y < level.h - 1; y++)
      for (let x = 0; x < level.w; x++) {
        if (tileAt(level.rows, x, y) !== '#' || tileAt(level.rows, x, y + 1) === '#' || tileAt(level.rows, x, y + 1) === 'H') continue;
        const py = y * S + topH;
        g.strokeStyle = 'rgba(30,60,30,0.8)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x * S, py + 2);
        g.quadraticCurveTo(x * S + S / 2, py + S * 0.2, x * S + S, py + 2);
        g.stroke();
        for (let k = 0; k < 3; k++) {
          const t = (k + 0.5) / 3;
          const bx = x * S + t * S;
          const by = py + 2 + 4 * t * (1 - t) * (S * 0.2 - 2) * 0.5 + 2;
          g.fillStyle = colors[(x + y + k) % colors.length]!;
          g.beginPath();
          g.arc(bx, by, Math.max(1.6, S * 0.05), 0, Math.PI * 2);
          g.fill();
        }
      }
    const wreath = props['cl_bell'];
    if (wreath) for (const sp of wallSpots(level, 5).slice(0, 2)) sticker(g, wreath, sp.x * S + S * 0.1, sp.y * S + S * 0.02, S * 0.8, topH * 0.95, 0, 1);
    return;
  }
  for (const sp of wallSpots(level, 3)) {
    const px = sp.x * S;
    const py = sp.y * S;
    const r = noise(seed + 5, sp.y * 16 + sp.x);
    if (th === 'house' || th === 'bakery' || th === 'diner') {
      if (r < 0.7) {
        // a window
        g.fillStyle = '#f7f1e3';
        g.fillRect(px + S * 0.16, py + S * 0.08, S * 0.68, topH * 0.8);
        const sky = g.createLinearGradient(0, py, 0, py + topH);
        sky.addColorStop(0, '#9fd3ef');
        sky.addColorStop(1, '#d9f0f7');
        g.fillStyle = sky;
        g.fillRect(px + S * 0.22, py + S * 0.13, S * 0.56, topH * 0.8 - S * 0.1);
        g.strokeStyle = '#f7f1e3';
        g.lineWidth = Math.max(1.5, S * 0.04);
        g.beginPath();
        g.moveTo(px + S * 0.5, py + S * 0.13);
        g.lineTo(px + S * 0.5, py + S * 0.08 + topH * 0.8);
        g.moveTo(px + S * 0.22, py + S * 0.08 + topH * 0.4);
        g.lineTo(px + S * 0.78, py + S * 0.08 + topH * 0.4);
        g.stroke();
      } else {
        // a framed picture
        g.fillStyle = '#7a4b2a';
        g.fillRect(px + S * 0.24, py + S * 0.1, S * 0.52, topH * 0.7);
        g.fillStyle = th === 'bakery' ? '#f3c6d3' : '#cfe3b5';
        g.fillRect(px + S * 0.3, py + S * 0.16, S * 0.4, topH * 0.7 - S * 0.12);
        g.fillStyle = '#f2b43a';
        g.beginPath();
        g.arc(px + S * 0.5, py + S * 0.1 + topH * 0.38, S * 0.08, 0, Math.PI * 2);
        g.fill();
      }
    } else if (th === 'dungeon') {
      // a torch on the wall face (its glow flickers in drawBoard)
      g.fillStyle = '#5a3b22';
      g.fillRect(px + S * 0.45, py + topH - S * 0.05, S * 0.1, S * 0.3);
      g.fillStyle = '#3b3a3a';
      g.fillRect(px + S * 0.38, py + topH - S * 0.08, S * 0.24, S * 0.08);
    } else if (th === 'factory') {
      // hazard stripes on the face
      g.save();
      g.beginPath();
      g.rect(px, py + topH, S, S - topH);
      g.clip();
      g.fillStyle = '#f2b43a';
      g.fillRect(px, py + topH, S, S - topH);
      g.fillStyle = '#2b2b2b';
      for (let k = -2; k < 6; k++) {
        g.beginPath();
        g.moveTo(px + k * S * 0.25, py + S);
        g.lineTo(px + k * S * 0.25 + S * 0.12, py + S);
        g.lineTo(px + k * S * 0.25 + S * 0.12 + S * 0.34, py + topH);
        g.lineTo(px + k * S * 0.25 + S * 0.34, py + topH);
        g.closePath();
        g.fill();
      }
      g.restore();
    } else if (th === 'bathroom') {
      if (r < 0.6) {
        g.fillStyle = '#f4f8f9';
        g.beginPath();
        g.ellipse(px + S / 2, py + topH * 0.5, S * 0.3, topH * 0.42, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#bfe3ef';
        g.beginPath();
        g.ellipse(px + S / 2, py + topH * 0.5, S * 0.24, topH * 0.34, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.fillRect(px + S * 0.36, py + topH * 0.3, S * 0.05, topH * 0.3);
      } else {
        g.fillStyle = r < 0.8 ? '#f08fb0' : '#ffd25e';
        g.fillRect(px + S * 0.3, py + topH * 0.55, S * 0.4, S * 0.42);
      }
    } else if (th === 'market') {
      // shop signs
      g.fillStyle = r < 0.5 ? '#c63a2b' : '#f2b43a';
      g.beginPath();
      g.roundRect(px + S * 0.1, py + S * 0.12, S * 0.8, topH * 0.6, S * 0.06);
      g.fill();
      g.fillStyle = r < 0.5 ? '#fff7e8' : '#3b2a1e';
      g.font = `900 ${Math.round(S * 0.2)}px Nunito, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(r < 0.5 ? 'SALE' : '-50%', px + S / 2, py + S * 0.12 + topH * 0.3);
    } else if (th === 'picnic') {
      const colors = ['#f5d63d', '#f08fb0', '#ffffff', '#c78ff0'];
      for (let k = 0; k < 4; k++) {
        g.fillStyle = colors[(k + sp.x) % colors.length]!;
        g.beginPath();
        g.arc(px + noise(seed + k, sp.x) * S, py + noise(seed + k, sp.y) * topH, Math.max(1.8, S * 0.06), 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}

/** Torch light in the dungeon, flickering. */
function drawTorchGlow(ctx: CanvasRenderingContext2D, level: Level, S: number, now: number) {
  if (level.theme !== 'dungeon') return;
  for (const sp of wallSpots(level, 3)) {
    const cx = sp.x * S + S / 2;
    const cy = sp.y * S + S * 0.58;
    const f = 1 + Math.sin(now / 90 + sp.x * 3) * 0.08 + Math.sin(now / 37 + sp.y) * 0.05;
    const glow = ctx.createRadialGradient(cx, cy + S * 0.3, 0, cx, cy + S * 0.3, S * 1.3 * f);
    glow.addColorStop(0, 'rgba(255,190,90,0.32)');
    glow.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - S * 1.4, cy - S * 1.1, S * 2.8, S * 2.8);
    ctx.fillStyle = '#ff9a2e';
    ctx.beginPath();
    ctx.ellipse(cx, cy - S * 0.02, S * 0.1 * f, S * 0.16 * f, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.ellipse(cx, cy + S * 0.02, S * 0.05, S * 0.08 * f, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

let sceneCache: { key: string; canvas: HTMLCanvasElement } | null = null;

/** Everything that never moves: paper, floor, walls, burrow, furniture, holes, launchers. Cached per day and size. */
function sceneLayer(level: Level, S: number, dpr: number, props: Record<string, HTMLImageElement>): HTMLCanvasElement {
  const key = `${level.day}|${level.theme}|${S}|${dpr}|${Object.keys(props).length}`;
  if (sceneCache?.key === key) return sceneCache.canvas;
  const W = level.w * S;
  const H = level.h * S;
  const seed = hashString(level.day) % 997;
  const c = document.createElement('canvas');
  c.width = Math.ceil(W * dpr);
  c.height = Math.ceil(H * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  g.drawImage(paperTexture(W, H, dpr, seed), 0, 0, W, H);
  drawFloor(g, level, S, seed);
  drawFloorDetail(g, level, S, seed);
  drawRugs(g, level, S, seed, props);
  // a faint pencil grid so the tiles still count
  g.strokeStyle = 'rgba(44,79,143,0.10)';
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 1; x < level.w; x++) {
    g.moveTo(x * S, S);
    g.lineTo(x * S, H - S);
  }
  for (let y = 1; y < level.h; y++) {
    g.moveTo(S, y * S);
    g.lineTo(W - S, y * S);
  }
  g.stroke();
  drawWalls(g, level, S, seed);
  drawWallDecor(g, level, S, seed, props);
  drawHome(g, level, S);
  const st = STYLE[level.theme];
  const set = THEME_PROPS[level.theme];
  const holes: [number, number][] = [];
  for (let y = 0; y < level.h; y++)
    for (let x = 0; x < level.w; x++) {
      const t = tileAt(level.rows, x, y);
      if (t === 'O') {
        holes.push([x, y]);
        drawHole(g, st.hole, x * S + S / 2, y * S + S / 2, S);
      } else if (t === 'P') {
        const img = set.launch ? props[set.launch] : undefined;
        if (img) sticker(g, img, x * S, y * S, S, S, 0, 1.0);
        else {
          g.fillStyle = '#c7cacd';
          g.strokeStyle = INK;
          g.lineWidth = 2;
          g.beginPath();
          g.roundRect(x * S + S * 0.14, y * S + S * 0.2, S * 0.72, S * 0.6, S * 0.12);
          g.fill();
          g.stroke();
        }
      }
    }
  if (holes.length === 2) {
    g.strokeStyle = 'rgba(59,42,30,0.4)';
    g.setLineDash([3, 5]);
    g.lineWidth = 1.5;
    g.beginPath();
    const [a, b] = holes as [[number, number], [number, number]];
    const ax = a[0] * S + S / 2;
    const ay = a[1] * S + S / 2;
    const bx = b[0] * S + S / 2;
    const by = b[1] * S + S / 2;
    g.moveTo(ax, ay);
    g.quadraticCurveTo((ax + bx) / 2 + S, (ay + by) / 2 - S, bx, by);
    g.stroke();
    g.setLineDash([]);
  }
  drawProps(g, level, S, seed, props);
  drawClutter(g, level, S, seed, props);
  sceneCache = { key, canvas: c };
  return c;
}

// ---------- pieces

export function drawFood(ctx: CanvasRenderingContext2D, kind: FoodKind, x: number, y: number, s: number, sprites?: Sprites, now = 0) {
  if (kind === 'golden') {
    // the golden cheese: glowing, sparkling, worth six
    const pulse = 1 + Math.sin(now / 260) * 0.08;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, s * 0.85 * pulse);
    glow.addColorStop(0, 'rgba(255,220,90,0.75)');
    glow.addColorStop(1, 'rgba(255,200,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - s, y - s, s * 2, s * 2);
    const gi = sprites?.food.cheese;
    if (gi) {
      ctx.save();
      ctx.filter = 'sepia(1) saturate(4) hue-rotate(-8deg) brightness(1.2) contrast(1.1)';
      ctx.drawImage(gi, x - s / 2, y - s / 2, s, s);
      ctx.restore();
    } else drawFood(ctx, 'cheese', x, y, s);
    for (let k = 0; k < 3; k++) {
      const a = now / 700 + (k * Math.PI * 2) / 3;
      const r = s * 0.55;
      const sx = x + Math.cos(a) * r;
      const sy = y + Math.sin(a) * r * 0.7;
      const ss = s * (0.08 + 0.04 * Math.sin(now / 150 + k));
      ctx.fillStyle = '#fff6c0';
      ctx.beginPath();
      ctx.moveTo(sx, sy - ss * 2);
      ctx.lineTo(sx + ss * 0.5, sy);
      ctx.lineTo(sx, sy + ss * 2);
      ctx.lineTo(sx - ss * 0.5, sy);
      ctx.closePath();
      ctx.fill();
    }
    return;
  }
  const img = sprites?.food[kind];
  if (img) {
    ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  if (kind === 'cheese') {
    ctx.fillStyle = '#f2b43a';
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, s * 0.28);
    ctx.lineTo(s * 0.42, s * 0.28);
    ctx.lineTo(s * 0.42, -s * 0.05);
    ctx.lineTo(-s * 0.42, s * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8cf63';
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, s * 0.05);
    ctx.lineTo(s * 0.42, -s * 0.05);
    ctx.lineTo(s * 0.1, -s * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c98a1e';
    for (const [hx, hy, hr] of [
      [-0.15, 0.17, 0.07],
      [0.18, 0.13, 0.05],
      [0.02, -0.1, 0.045],
    ] as const) {
      ctx.beginPath();
      ctx.arc(hx * s, hy * s, hr * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'sausage') {
    ctx.rotate(-0.5);
    ctx.fillStyle = '#b4533a';
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 0.42, s * 0.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,190,0.6)';
    ctx.beginPath();
    ctx.moveTo(-s * 0.22, -s * 0.05);
    ctx.lineTo(s * 0.2, -s * 0.07);
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.moveTo(s * 0.42, 0);
    ctx.lineTo(s * 0.5, -s * 0.04);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#d9a764';
    for (const [cx, cy, r] of [
      [-0.14, 0.06, 0.15],
      [0.12, 0.1, 0.12],
      [0.03, -0.12, 0.11],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo((cx - r) * s, cy * s);
      ctx.lineTo(cx * s, (cy - r) * s);
      ctx.lineTo((cx + r) * s, (cy - r * 0.2) * s);
      ctx.lineTo((cx + r * 0.6) * s, (cy + r) * s);
      ctx.lineTo((cx - r * 0.5) * s, (cy + r * 0.9) * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function token(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  r: number,
  ring: string,
  alpha: number,
  dashed: boolean
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  // pin shadow
  ctx.fillStyle = 'rgba(40,25,10,0.28)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.12, y + r * 0.2, r, r * 0.95, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#fbf4e4';
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  if (img.complete && img.naturalWidth) ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
  ctx.restore();
  ctx.lineWidth = Math.max(2.5, r * 0.16);
  ctx.strokeStyle = ring;
  if (dashed) ctx.setLineDash([r * 0.35, r * 0.25]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

// ---------- main

export function drawBoard(ctx: CanvasRenderingContext2D, v: View, now: number) {
  const { level, state, size: S, dpr } = v;
  const W = level.w * S;
  const H = level.h * S;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  let shake = 0;
  if (v.caughtAt) {
    const k = (now - v.caughtAt) / 400;
    if (k < 1) shake = Math.sin(k * 40) * (1 - k) * S * 0.12;
  }
  ctx.translate(shake, 0);

  ctx.drawImage(sceneLayer(level, S, dpr, v.sprites.props), 0, 0, W, H);
  drawTorchGlow(ctx, level, S, now);
  const rows = state.rows;
  const knockImg = v.sprites.props[THEME_PROPS[level.theme].knock];

  // belts run, fragile things stand (or lie in pieces)
  for (let y = 0; y < level.h; y++)
    for (let x = 0; x < level.w; x++) {
      const t = tileAt(rows, x, y);
      const orig = tileAt(level.rows, x, y);
      const cx = x * S + S / 2;
      const cy = y * S + S / 2;
      if (isBelt(t)) {
        const d = beltDir(t);
        ctx.fillStyle = '#4a4744';
        ctx.fillRect(x * S + 1, y * S + 1, S - 2, S - 2);
        ctx.fillStyle = '#b9b3a8';
        const side = S * 0.1;
        if (d % 2 === 0) {
          ctx.fillRect(x * S + 1, y * S + 1, side, S - 2);
          ctx.fillRect(x * S + S - 1 - side, y * S + 1, side, S - 2);
        } else {
          ctx.fillRect(x * S + 1, y * S + 1, S - 2, side);
          ctx.fillRect(x * S + 1, y * S + S - 1 - side, S - 2, side);
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(x * S + 1, y * S + 1, S - 2, S - 2);
        ctx.clip();
        ctx.translate(cx, cy);
        ctx.rotate((d * Math.PI) / 2);
        const phase = ((now / 900) % 1) * (S / 2);
        ctx.strokeStyle = '#f2b43a';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let k = -2; k <= 2; k++) {
          const yy = k * (S / 2) - phase + S / 4;
          ctx.moveTo(-S * 0.2, yy + S * 0.12);
          ctx.lineTo(0, yy - S * 0.06);
          ctx.lineTo(S * 0.2, yy + S * 0.12);
        }
        ctx.stroke();
        ctx.restore();
      } else if (orig === '~') {
        drawPuddle(ctx, rows, level.theme, x, y, S, now);
      } else if (t === 'X' || (orig === 'X' && t === '.')) {
        drawTrap(ctx, cx, cy, S, t !== 'X', now);
      } else if (t === 'V') {
        if (knockImg) sticker(ctx, knockImg, x * S, y * S, S, S, Math.sin(now / 700 + x) * 0.03, 0.95);
        else {
          ctx.fillStyle = VASE;
          ctx.beginPath();
          ctx.arc(cx, cy, S * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (orig === 'V' && t === '.') {
        if (knockImg) {
          ctx.globalAlpha = 0.45;
          sticker(ctx, knockImg, x * S + S * 0.15, y * S + S * 0.2, S * 0.7, S * 0.7, 1.4, 0.9);
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = VASE;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        for (let k = 0; k < 5; k++) {
          const a = noise(x * 31 + y, k) * Math.PI * 2;
          const r = S * (0.12 + noise(y * 17 + x, k) * 0.25);
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          ctx.beginPath();
          ctx.moveTo(px, py - S * 0.06);
          ctx.lineTo(px + S * 0.07, py + S * 0.04);
          ctx.lineTo(px - S * 0.05, py + S * 0.05);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    }

  // food still lying around
  level.food.forEach((f, i) => {
    if (state.taken[i]) return;
    const bob = Math.sin(now / 500 + i) * S * 0.03;
    drawFood(ctx, f.kind, f.x * S + S / 2, f.y * S + S / 2 + bob, S * (f.kind === 'cheese' || f.kind === 'golden' ? 0.8 : 0.62), v.sprites, now);
  });

  // where things are mid-move
  const k = v.anim ? ease(Math.min(1, (now - v.anim.start) / v.anim.dur)) : 1;
  const lerp = (a: number, b: number) => a + (b - a) * k;

  // the cat's beat, in red marker
  level.cats.forEach((c) => {
    const cyc = patrolCycle(c.route);
    ctx.strokeStyle = 'rgba(198,58,43,0.30)';
    ctx.lineWidth = Math.max(2, S * 0.07);
    ctx.setLineDash([S * 0.18, S * 0.14]);
    ctx.beginPath();
    c.route.forEach(([x, y], i) => {
      const px = x * S + S / 2;
      const py = y * S + S / 2;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    if (cyc.length === c.route.length && c.route.length > 3) ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  });

  // what the cats see (only once they've settled)
  if (k >= 1 && !state.over) {
    state.cats.forEach((c) => {
      if (c.asleep) {
        // tiptoe zone: step next to a sleeping cat and it wakes
        ctx.strokeStyle = 'rgba(44,79,143,0.45)';
        ctx.setLineDash([3, 4]);
        ctx.lineWidth = 1.5;
        for (let d = 0; d < 4; d++) {
          const nx = c.x + DX[d as Dir];
          const ny = c.y + DY[d as Dir];
          if (tileAt(rows, nx, ny) === '#') continue;
          ctx.strokeRect(nx * S + 3, ny * S + 3, S - 6, S - 6);
        }
        ctx.setLineDash([]);
        return;
      }
      const cells = sightCells(rows, c.x, c.y, c.f, level.vision).slice(1);
      cells.forEach(([x, y], i) => {
        const a = 0.28 - i * 0.04;
        ctx.fillStyle = `rgba(198,58,43,${a})`;
        ctx.fillRect(x * S + 1, y * S + 1, S - 2, S - 2);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x * S + 1, y * S + 1, S - 2, S - 2);
        ctx.clip();
        ctx.strokeStyle = `rgba(198,58,43,${a + 0.1})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let q = -S; q < S * 2; q += S / 5) {
          ctx.moveTo(x * S + q, y * S);
          ctx.lineTo(x * S + q - S, y * S + S);
        }
        ctx.stroke();
        ctx.restore();
      });
    });
  }

  // noise the cat is going to check
  state.cats.forEach((c) => {
    if (!c.alert) return;
    const [nx, ny] = c.alert;
    ctx.strokeStyle = MARKER;
    ctx.lineWidth = 2.5;
    const cx = nx * S + S / 2;
    const cy = ny * S + S / 2;
    const pulse = 1 + Math.sin(now / 150) * 0.08;
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.38 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `700 ${Math.round(S * 0.5)}px Caveat, cursive`;
    ctx.fillStyle = MARKER;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?!', cx, cy);
  });

  // legal-move hints
  if (!state.over && k >= 1) {
    for (const hnt of v.hints) {
      const cx = hnt.x * S + S / 2;
      const cy = hnt.y * S + S / 2;
      ctx.strokeStyle = hnt.danger ? MARKER : BLUE;
      ctx.fillStyle = hnt.danger ? 'rgba(198,58,43,0.12)' : 'rgba(44,79,143,0.10)';
      ctx.lineWidth = 2;
      ctx.setLineDash(hnt.kind === 'dash' ? [4, 4] : []);
      ctx.beginPath();
      ctx.arc(cx, cy, S * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      if (hnt.danger) {
        ctx.beginPath();
        ctx.moveTo(cx - S * 0.1, cy - S * 0.1);
        ctx.lineTo(cx + S * 0.1, cy + S * 0.1);
        ctx.moveTo(cx + S * 0.1, cy - S * 0.1);
        ctx.lineTo(cx - S * 0.1, cy + S * 0.1);
        ctx.stroke();
      }
    }
    if (v.aim === 'toss')
      for (const [x, y] of v.tossCells) {
        ctx.strokeStyle = 'rgba(44,79,143,0.5)';
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(x * S + 4, y * S + 4, S - 8, S - 8);
        ctx.setLineDash([]);
      }
  }

  // where other thieves were caught today
  for (const [fx0, fy0, n] of v.fallen) {
    const cx = fx0 * S + S / 2;
    const cy = fy0 * S + S / 2;
    ctx.globalAlpha = Math.min(0.75, 0.3 + n * 0.08);
    ctx.strokeStyle = '#6b1d14';
    ctx.lineWidth = 2;
    const q = S * 0.16;
    ctx.beginPath();
    ctx.moveTo(cx - q, cy - q);
    ctx.lineTo(cx + q, cy + q);
    ctx.moveTo(cx + q, cy - q);
    ctx.lineTo(cx - q, cy + q);
    ctx.stroke();
    if (n > 1) {
      ctx.fillStyle = '#6b1d14';
      ctx.font = `900 ${Math.round(S * 0.24)}px Nunito, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(String(n), cx + q * 0.9, cy + q * 0.3);
    }
    ctx.globalAlpha = 1;
  }

  // the ghost of today's best thief
  if (v.ghost) {
    const g = v.ghost;
    const gx = (lerp(g.px, g.x)) * S + S / 2;
    const gy = (lerp(g.py, g.y)) * S + S / 2;
    ctx.save();
    ctx.globalAlpha = 0.42 + Math.sin(now / 300) * 0.06;
    ctx.filter = 'grayscale(0.6) brightness(1.3)';
    token(ctx, g.head, gx, gy, S * 0.36, '#7fb0ff', 1, true);
    ctx.filter = 'none';
    if (g.carry) drawFood(ctx, g.carry, gx + S * 0.28, gy - S * 0.26, S * 0.36, v.sprites, now);
    ctx.restore();
  }

  // cats
  state.cats.forEach((c, i) => {
    const from = v.anim?.from.cats[i];
    const x = (from ? lerp(from.x, c.x) : c.x) * S + S / 2;
    const y = (from ? lerp(from.y, c.y) : c.y) * S + S / 2;
    const r = S * 0.46;
    // nose: which way it looks
    ctx.fillStyle = MARKER;
    ctx.beginPath();
    const fx = DX[c.f];
    const fy = DY[c.f];
    ctx.moveTo(x + fx * r * 1.45, y + fy * r * 1.45);
    ctx.lineTo(x + fx * r * 0.9 - fy * r * 0.35, y + fy * r * 0.9 + fx * r * 0.35);
    ctx.lineTo(x + fx * r * 0.9 + fy * r * 0.35, y + fy * r * 0.9 - fx * r * 0.35);
    ctx.closePath();
    ctx.fill();
    token(ctx, v.sprites.cat, x, y, r, '#1d1714', c.asleep ? 0.8 : 1, false);
    if (c.asleep) zzz(ctx, x, y, S, now);
    else if (c.mode === 'chase') {
      // the "!" over a cat that heard something
      const bounce = Math.abs(Math.sin(now / 160)) * S * 0.08;
      ctx.fillStyle = '#fffdf4';
      ctx.strokeStyle = MARKER;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + r * 0.8, y - r * 1.15 - bounce, S * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = MARKER;
      ctx.font = `900 ${Math.round(S * 0.3)}px Nunito, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', x + r * 0.8, y - r * 1.15 - bounce + 1);
    }
  });

  // the thief
  {
    const from = v.anim?.from;
    const mx = (from ? lerp(from.mx, state.mx) : state.mx) * S + S / 2;
    const hop = v.anim && k < 1 ? Math.sin(k * Math.PI) * S * 0.12 : 0;
    const my = (from ? lerp(from.my, state.my) : state.my) * S + S / 2 - hop;
    const hidden = hides(tileAt(rows, state.mx, state.my)) && k >= 1;
    const r = S * 0.42;
    token(ctx, v.sprites.heads[v.cls], mx, my, r, '#f2b43a', hidden ? 0.6 : 1, hidden);
    if (state.carry >= 0) {
      const f = level.food[state.carry]!;
      drawFood(ctx, f.kind, mx + r * 0.75, my - r * 0.7, S * 0.5, v.sprites, now);
    }
    if (state.over === 'caught') {
      ctx.strokeStyle = MARKER;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(mx - r, my - r);
      ctx.lineTo(mx + r, my + r);
      ctx.moveTo(mx + r, my - r);
      ctx.lineTo(mx - r, my + r);
      ctx.stroke();
    }
  }

  // floating words: +4, CRASH!, POP!
  v.floats = v.floats.filter((f) => now - f.start < 1100);
  for (const f of v.floats) {
    const t = (now - f.start) / 1100;
    ctx.globalAlpha = 1 - t * t;
    ctx.fillStyle = f.color;
    ctx.font = `700 ${Math.round(S * 0.62)}px Caveat, cursive`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(f.text, f.x * S + S / 2, f.y * S + S / 2 - t * S * 0.9);
    ctx.globalAlpha = 1;
  }
}

/** A small still of the day's plan for the feed card. */
export function drawThumb(
  ctx: CanvasRenderingContext2D,
  level: Level,
  S: number,
  dpr: number,
  props: Record<string, HTMLImageElement>
) {
  const W = level.w * S;
  const H = level.h * S;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(sceneLayer(level, S, dpr, props), 0, 0, W, H);
  const img = props[THEME_PROPS[level.theme].knock];
  for (let y = 0; y < level.h; y++)
    for (let x = 0; x < level.w; x++) {
      const t = tileAt(level.rows, x, y);
      if (t === 'V' && img) sticker(ctx, img, x * S, y * S, S, S, 0, 0.95);
      else if (t === '~') drawPuddle(ctx, level.rows, level.theme, x, y, S, 0);
      else if (t === 'X') drawTrap(ctx, x * S + S / 2, y * S + S / 2, S, false, 0);
    }
  level.cats.forEach((c) => {
    ctx.strokeStyle = 'rgba(198,58,43,0.85)';
    ctx.lineWidth = Math.max(1.5, S * 0.12);
    ctx.setLineDash([S * 0.3, S * 0.2]);
    ctx.beginPath();
    c.route.forEach(([x, y], i) => (i ? ctx.lineTo(x * S + S / 2, y * S + S / 2) : ctx.moveTo(x * S + S / 2, y * S + S / 2)));
    ctx.stroke();
    ctx.setLineDash([]);
  });
  level.food.forEach((f) => drawFood(ctx, f.kind, f.x * S + S / 2, f.y * S + S / 2, S * 0.85));
}

/** One frame of the feed thumbnail: cats walk their beats, food bobs, a thief peeks out of the hole. */
export function drawThumbLive(
  ctx: CanvasRenderingContext2D,
  level: Level,
  S: number,
  dpr: number,
  sprites: Sprites,
  s: State,
  from: { x: number; y: number }[] | null,
  k: number,
  now: number
) {
  const W = level.w * S;
  const H = level.h * S;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(sceneLayer(level, S, dpr, sprites.props), 0, 0, W, H);
  const img = sprites.props[THEME_PROPS[level.theme].knock];
  for (let y = 0; y < level.h; y++)
    for (let x = 0; x < level.w; x++) {
      const t = tileAt(s.rows, x, y);
      if (t === 'V' && img) sticker(ctx, img, x * S, y * S, S, S, 0, 0.95);
      else if (t === '~') drawPuddle(ctx, s.rows, level.theme, x, y, S, now);
      else if (t === 'X') drawTrap(ctx, x * S + S / 2, y * S + S / 2, S, false, now);
    }
  const e = ease(Math.min(1, k));
  const pos = s.cats.map((c, i) => {
    const f = from?.[i];
    return { x: (f ? f.x + (c.x - f.x) * e : c.x) * S + S / 2, y: (f ? f.y + (c.y - f.y) * e : c.y) * S + S / 2 };
  });
  // where the cats are looking
  ctx.fillStyle = 'rgba(198,58,43,0.28)';
  s.cats.forEach((c) => {
    if (c.asleep) return;
    for (const [x, y] of sightCells(s.rows, c.x, c.y, c.f, level.vision).slice(1)) ctx.fillRect(x * S + 1, y * S + 1, S - 2, S - 2);
  });
  level.food.forEach((f, i) => {
    if (s.taken[i]) return;
    const bob = Math.sin(now / 380 + i * 1.7) * S * 0.07;
    drawFood(ctx, f.kind, f.x * S + S / 2, f.y * S + S / 2 + bob, S * 0.95, sprites, now);
  });
  // the thief peeks out of the hole, ducks when a cat is close
  const [hx, hy] = level.home;
  const near = s.cats.some((c) => Math.abs(c.x - hx) + Math.abs(c.y - hy) <= 3);
  const peek = near ? 0 : Math.max(0, Math.sin(now / 900)) ;
  if (peek > 0.05) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(hx * S - S, hy * S - S * 2, S * 3, S * 2 + S * 0.55);
    ctx.clip();
    token(ctx, sprites.heads.scout, hx * S + S / 2, hy * S + S * 0.55 - peek * S * 0.75, S * 0.55, '#f2b43a', 1, false);
    ctx.restore();
  }
  s.cats.forEach((c, i) => {
    const p = pos[i]!;
    token(ctx, sprites.cat, p.x, p.y, S * 0.62, '#3b2a1e', c.asleep ? 0.75 : 1, false);
    if (c.asleep) zzz(ctx, p.x + S * 0.4, p.y - S * 0.5, S, now);
  });
}
