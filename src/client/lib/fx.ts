// Full-screen effects over the whole game: confetti, cheese rain, flashes, claw swipes, danger vignette, shake.
// One fixed canvas on top of everything that never takes a click. Respects reduced motion.

type P = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  max: number;
  size: number;
  kind: 'paper' | 'img' | 'spark' | 'dust';
  color: string;
  img?: HTMLImageElement;
  g: number;
};

type Claw = { start: number; dur: number; angle: number };
type Flash = { start: number; dur: number; color: string; alpha: number };

const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const PAPER = ['#f2b43a', '#c63a2b', '#2c4f8f', '#f3e6c8', '#2f7a3a', '#f08fb0'];

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let parts: P[] = [];
let claws: Claw[] = [];
let flashes: Flash[] = [];
let danger = 0; // target 0..1
let dangerShown = 0;
let raf = 0;
let last = 0;
const cheeseImg = typeof Image === 'function' ? Object.assign(new Image(), { src: '/img/food_cheese.webp' }) : null;

function ensure() {
  if (canvas || typeof document === 'undefined') return;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
    zIndex: '60',
  });
  document.body.appendChild(canvas);
  ctx = canvas.getContext('2d');
  const fit = () => {
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.ceil(window.innerWidth * dpr);
    canvas.height = Math.ceil(window.innerHeight * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();
  window.addEventListener('resize', fit);
}

function kick() {
  ensure();
  if (!raf) {
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
}

function frame(now: number) {
  raf = 0;
  if (!ctx || !canvas) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const W = window.innerWidth;
  const H = window.innerHeight;
  ctx.clearRect(0, 0, W, H);

  // danger vignette: red closing in at the edges, pulsing like a heartbeat
  dangerShown += (danger - dangerShown) * Math.min(1, dt * 6);
  if (dangerShown > 0.02) {
    const beat = 0.75 + 0.25 * Math.pow(Math.max(0, Math.sin(now / (dangerShown > 0.7 ? 190 : 300))), 6);
    const a = dangerShown * 0.55 * beat;
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.72);
    g.addColorStop(0, 'rgba(160,20,10,0)');
    g.addColorStop(1, `rgba(160,20,10,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // flashes
  flashes = flashes.filter((f) => now - f.start < f.dur);
  for (const f of flashes) {
    const t = (now - f.start) / f.dur;
    ctx.globalAlpha = f.alpha * (1 - t) * (1 - t);
    ctx.fillStyle = f.color;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalAlpha = 1;

  // particles
  parts = parts.filter((p) => p.life < p.max && p.y < H + 80);
  for (const p of parts) {
    p.life += dt;
    p.vy += p.g * dt;
    p.vx *= p.kind === 'paper' ? 0.985 : 0.995;
    if (p.kind === 'paper') p.vx += Math.sin((p.life + p.rot) * 6) * 8 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    const fade = Math.min(1, (p.max - p.life) / 0.4);
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    if (p.kind === 'img' && p.img?.complete) {
      ctx.drawImage(p.img, -p.size / 2, -p.size / 2, p.size, p.size);
    } else if (p.kind === 'paper') {
      ctx.scale(1, Math.abs(Math.cos(p.life * 7 + p.rot)) * 0.9 + 0.1);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size * 0.3, p.size, p.size * 0.6);
    } else if (p.kind === 'spark') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        ctx.lineTo(Math.cos(a) * p.size, Math.sin(a) * p.size);
        ctx.lineTo(Math.cos(a + Math.PI / 4) * p.size * 0.3, Math.sin(a + Math.PI / 4) * p.size * 0.3);
      }
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // claw swipes: three torn red gashes across the screen
  claws = claws.filter((c) => now - c.start < c.dur);
  for (const c of claws) {
    const t = (now - c.start) / c.dur;
    const draw = Math.min(1, t / 0.18);
    const fade = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(c.angle);
    const len = Math.hypot(W, H) * 0.75;
    for (let k = -1; k <= 1; k++) {
      const off = k * Math.min(W, H) * 0.09;
      const x0 = -len / 2;
      const x1 = x0 + len * draw;
      ctx.globalAlpha = fade;
      // the tear: dark wound with a bright rim
      ctx.strokeStyle = 'rgba(90,0,0,0.85)';
      ctx.lineCap = 'round';
      ctx.lineWidth = 16 - Math.abs(k) * 3;
      ctx.beginPath();
      ctx.moveTo(x0, off + k * 10);
      ctx.quadraticCurveTo((x0 + x1) / 2, off - 26 + k * 6, x1, off - k * 12);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(230,50,35,0.95)';
      ctx.lineWidth = 6 - Math.abs(k);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,220,200,0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  if (parts.length || claws.length || flashes.length || dangerShown > 0.02 || danger > 0) raf = requestAnimationFrame(frame);
  else ctx.clearRect(0, 0, W, H);
}

function shakeRoot(power: number, ms: number) {
  if (reduced) return;
  const el = document.getElementById('root');
  if (!el || typeof el.animate !== 'function') return;
  const k: Keyframe[] = [];
  for (let i = 0; i <= 8; i++) {
    const f = 1 - i / 8;
    k.push({ transform: `translate(${(Math.random() - 0.5) * power * 2 * f}px, ${(Math.random() - 0.5) * power * 2 * f}px)` });
  }
  k.push({ transform: 'translate(0,0)' });
  el.animate(k, { duration: ms, easing: 'linear' });
}

function vibrate(p: number | number[]) {
  try {
    navigator.vibrate?.(p);
  } catch {
    /* not on this device */
  }
}

export const fx = {
  /** 0 = safe, 1 = one step from being seen. */
  setDanger(v: number) {
    danger = reduced ? Math.min(v, 0.4) : v;
    if (danger > 0) kick();
  },
  confetti(x: number, y: number, n = 60, spread = 1) {
    kick();
    const count = reduced ? Math.min(n, 12) : n;
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9 * spread;
      const sp = 260 + Math.random() * 420;
      parts.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 12,
        life: 0,
        max: 2.2 + Math.random() * 1.2,
        size: 7 + Math.random() * 7,
        kind: 'paper',
        color: PAPER[i % PAPER.length]!,
        g: 620,
      });
    }
  },
  sparkle(x: number, y: number, color = '#ffd34d', n = 16) {
    kick();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const sp = 90 + Math.random() * 160;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, rot: 0, vr: 3, life: 0, max: 0.7, size: 5 + Math.random() * 5, kind: 'spark', color, g: 120 });
    }
  },
  dust(x: number, y: number, dx: number, dy: number) {
    kick();
    for (let i = 0; i < 8; i++)
      parts.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: -dx * (40 + Math.random() * 80) + (Math.random() - 0.5) * 40,
        vy: -dy * (40 + Math.random() * 80) + (Math.random() - 0.5) * 40,
        rot: 0,
        vr: 0,
        life: 0,
        max: 0.45,
        size: 2 + Math.random() * 3,
        kind: 'dust',
        color: 'rgba(255,255,255,0.8)',
        g: 0,
      });
  },
  cheeseRain(n = 26) {
    kick();
    const W = window.innerWidth;
    const count = reduced ? 6 : n;
    for (let i = 0; i < count; i++)
      parts.push({
        x: Math.random() * W,
        y: -40 - Math.random() * 400,
        vx: (Math.random() - 0.5) * 60,
        vy: 120 + Math.random() * 160,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 5,
        life: 0,
        max: 4.5,
        size: 30 + Math.random() * 26,
        kind: 'img',
        color: '',
        ...(cheeseImg ? { img: cheeseImg } : {}),
        g: 260,
      });
  },
  flash(color: string, alpha = 0.35, ms = 260) {
    if (reduced) alpha *= 0.4;
    kick();
    flashes.push({ start: performance.now(), dur: ms, color, alpha });
  },
  /** The cat's paw tears across the screen. */
  claw() {
    kick();
    claws.push({ start: performance.now(), dur: 1300, angle: -0.5 + (Math.random() - 0.5) * 0.3 });
    fx.flash('#ffffff', 0.5, 160);
    shakeRoot(14, 420);
    vibrate([60, 40, 120]);
  },
  shake: shakeRoot,
  buzz: vibrate,
};
