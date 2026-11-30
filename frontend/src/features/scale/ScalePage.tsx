/**
 * Scale journey (spec 6.2): from Earth to the Milky Way in one slider (or scroll, or Play).
 *
 * Everything is drawn to true scale, seen from "above" the plane of the Solar System (ecliptic):
 * - Earth, Moon, Sun, planets: today's real positions (astronomy-engine); orbit sizes and body
 *   diameters from the NASA Planetary Fact Sheet (the same source as our database).
 * - Stars: our catalogue (stars.bin), rotated into the same ecliptic frame.
 * - The Milky Way: an ILLUSTRATION (spiral drawn by code), clearly labelled, because there's no
 *   data for the whole galaxy here (spec allows this). Its size and the Sun's place in it use the
 *   usual round figures: ~100 000 light-years across, Sun ~26 000 light-years from the centre.
 */
import * as Astronomy from 'astronomy-engine';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatSignificant } from '../../i18n/format';
import { useNameAt } from '../../lib/localNames';
import { usePrefersReducedMotion } from '../../lib/usePrefersReducedMotion';
import { GALACTIC_CENTRE } from '../../map/skyBackground';
import { useStarData } from '../../map/useStarData';
import { type CanvasLabel, drawLabels } from '../canvasLabels';
import { useLanguage } from '../navigation';
import {
  LOG_MAX,
  LOG_MIN,
  M_PER_AU,
  M_PER_LY,
  M_PER_PC,
  STOPS,
  niceScale,
  smoothstep,
  stopAt,
} from './scaleMath';

/** NASA Planetary Fact Sheet: mean distance from the Sun (10⁶ km) and diameter (km). */
const PLANETS = [
  { body: 'Mercury', orbitMkm: 57.9, diameterKm: 4879, color: '#b9b4ad' },
  { body: 'Venus', orbitMkm: 108.2, diameterKm: 12104, color: '#f5e7c6' },
  { body: 'Earth', orbitMkm: 149.6, diameterKm: 12756, color: '#7cc4ff' },
  { body: 'Mars', orbitMkm: 228.0, diameterKm: 6792, color: '#f08a5d' },
  { body: 'Jupiter', orbitMkm: 778.5, diameterKm: 142984, color: '#e9cfa6' },
  { body: 'Saturn', orbitMkm: 1432.0, diameterKm: 120536, color: '#f1dc9a' },
  { body: 'Uranus', orbitMkm: 2867.0, diameterKm: 51118, color: '#a6e3e9' },
  { body: 'Neptune', orbitMkm: 4515.0, diameterKm: 49528, color: '#6f8cff' },
] as const;
const SUN_RADIUS_M = 695_700e3; // IAU 2015 nominal
const MOON_RADIUS_M = 3475e3 / 2; // fact sheet diameter / 2
const GALAXY_RADIUS_M = 50_000 * M_PER_LY;
const SUN_TO_CENTRE_M = 26_000 * M_PER_LY;

type XY = [number, number];

/** Ecliptic x, y (metres) of everything in the Solar System, for today. */
function solarSystemNow() {
  const t = Astronomy.MakeTime(new Date());
  const ecl = Astronomy.Rotation_EQJ_ECL();
  const toEcl = (v: Astronomy.Vector): XY => {
    const r = Astronomy.RotateVector(ecl, v);
    return [r.x * M_PER_AU, r.y * M_PER_AU];
  };
  const planets = Object.fromEntries(
    PLANETS.map((p) => [p.body, toEcl(Astronomy.HelioVector(p.body as Astronomy.Body, t))]),
  ) as Record<string, XY>;
  const moon = toEcl(Astronomy.GeoMoon(t));
  const earth = planets.Earth!;
  return { planets, moon: [earth[0] + moon[0], earth[1] + moon[1]] as XY, ecl };
}

/** An illustrative two-armed spiral galaxy, drawn once into an offscreen canvas. */
function galaxyImage(size = 1024): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const mid = size / 2;
  const glow = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid);
  glow.addColorStop(0, 'rgba(255,236,200,0.9)');
  glow.addColorStop(0.12, 'rgba(255,220,180,0.45)');
  glow.addColorStop(0.5, 'rgba(160,170,230,0.10)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  // Logarithmic spiral arms r = a·e^(bθ): thousands of soft dots scattered around them.
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 2600; i++) {
      const theta = rand() * 4.2 * Math.PI;
      const r = mid * 0.06 * Math.exp(0.24 * theta);
      if (r > mid * 0.98) continue;
      const spread = r * 0.18 * (rand() - 0.5);
      const a = theta + arm * Math.PI;
      const x = mid + (r + spread) * Math.cos(a);
      const y = mid + (r + spread) * Math.sin(a);
      ctx.fillStyle = `rgba(${200 + rand() * 55},${200 + rand() * 40},255,${0.08 + rand() * 0.18})`;
      ctx.beginPath();
      ctx.arc(x, y, 1 + rand() * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return c;
}

export function ScalePage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const nameAt = useNameAt();
  const stars = useStarData();
  const reducedMotion = usePrefersReducedMotion();
  const [logW, setLogW] = useState(LOG_MIN + 0.2);
  const [playing, setPlaying] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });
  const system = useMemo(solarSystemNow, []);
  const galaxy = useMemo(() => galaxyImage(), []);

  // Stars in the same ecliptic frame, in metres (computed once).
  const starXY = useMemo(() => {
    if (!stars.data) return null;
    const m = system.ecl.rot;
    const n = stars.data.count;
    const xy = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = stars.data.positions[i * 3]!;
      const y = stars.data.positions[i * 3 + 1]!;
      const z = stars.data.positions[i * 3 + 2]!;
      // astronomy-engine stores rotation matrices as rot[column][row]
      xy[i * 2] = (m[0]![0]! * x + m[1]![0]! * y + m[2]![0]! * z) * M_PER_PC;
      xy[i * 2 + 1] = (m[0]![1]! * x + m[1]![1]! * y + m[2]![1]! * z) * M_PER_PC;
    }
    return xy;
  }, [stars.data, system]);

  // Direction of the galactic centre, projected onto the ecliptic plane (for the illustration).
  const centreDir = useMemo(() => {
    const v = Astronomy.RotateVector(
      system.ecl,
      new Astronomy.Vector(...GALACTIC_CENTRE, Astronomy.MakeTime(0)),
    );
    const r = Math.hypot(v.x, v.y);
    return [v.x / r, v.y / r] as XY;
  }, [system]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const update = () =>
      // Phones get a square canvas, so the Earth fits at the first stop.
      setSize({
        w: el.clientWidth,
        h: Math.round(Math.min(560, el.clientWidth * (el.clientWidth < 640 ? 1 : 0.62))),
      });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Play: glide through the whole journey in ~25 s.
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setLogW((v) => {
        const next = v + dt * 0.55;
        if (next >= LOG_MAX) {
          setPlaying(false);
          return LOG_MAX;
        }
        return next;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const { w, h } = size;
    const dpr = window.devicePixelRatio || 1;
    c.width = w * dpr;
    c.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#04060d';
    ctx.fillRect(0, 0, w, h);

    const widthM = 10 ** logW;
    const k = w / widthM; // pixels per metre
    // Centre on Earth when zoomed in, glide to the Sun as the planets come into view.
    const earth = system.planets.Earth!;
    const f = smoothstep(10.3, 11.6, logW);
    const cx = earth[0] * (1 - f);
    const cy = earth[1] * (1 - f);
    const X = (x: number) => w / 2 + (x - cx) * k;
    const Y = (y: number) => h / 2 - (y - cy) * k;
    // Labels are collected and drawn last, without overlaps (the Sun's goes first: it wins).
    const labels: CanvasLabel[] = [];
    const label = (text: string, x: number, y: number, color = 'rgba(241,245,249,0.92)') =>
      labels.push({ x, y, text, color, alpha: ctx.globalAlpha });

    // 1 square = the scale-bar length.
    const bar = niceScale(widthM / 5);
    const sq = bar.meters * k;
    if (sq > 14) {
      ctx.strokeStyle = 'rgba(148,163,184,0.08)';
      ctx.lineWidth = 1;
      const ox = (((w / 2 - cx * k) % sq) + sq) % sq;
      const oy = (((h / 2 + cy * k) % sq) + sq) % sq;
      for (let x = ox; x < w; x += sq) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = oy; y < h; y += sq) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }

    // The Milky Way (illustration), fading in at the end.
    const gAlpha = smoothstep(19.2, 20.2, logW);
    if (gAlpha > 0) {
      const gx = centreDir[0] * SUN_TO_CENTRE_M;
      const gy = centreDir[1] * SUN_TO_CENTRE_M;
      const r = GALAXY_RADIUS_M * k;
      ctx.globalAlpha = gAlpha;
      ctx.drawImage(galaxy, X(gx) - r, Y(gy) - r, 2 * r, 2 * r);
      ctx.globalAlpha = 1;
      label(t('scale.illustration'), X(gx) + r * 0.3, Y(gy) - r * 0.75, 'rgba(203,213,225,0.8)');
    }

    // Stars from the catalogue, fading in once the Solar System is small.
    const sAlpha = smoothstep(15.3, 16.3, logW) * (1 - 0.6 * gAlpha);
    if (sAlpha > 0 && starXY && stars.data) {
      const named: { x: number; y: number; name: string; m: number }[] = [];
      for (let i = 0; i < stars.data.count; i++) {
        const x = X(starXY[i * 2]!);
        const y = Y(starXY[i * 2 + 1]!);
        if (x < -2 || y < -2 || x > w + 2 || y > h + 2) continue;
        const M = stars.data.absoluteMag[i]!;
        const s = Number.isNaN(M) ? 0.6 : Math.max(0.5, 2.2 - 0.18 * M);
        ctx.fillStyle = `rgba(${Math.round(stars.data.colors[i * 3]! * 255)},${Math.round(stars.data.colors[i * 3 + 1]! * 255)},${Math.round(stars.data.colors[i * 3 + 2]! * 255)},${0.75 * sAlpha})`;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
        const official = stars.data.labels.get(i);
        const name = official && nameAt(i, official);
        if (name && i !== 0) {
          // Rank for labelling: among the nearest stars, nearness matters (Proxima is faint but
          // it's the one you want named); further out, brightness as seen from Earth.
          const d = Math.hypot(
            stars.data.positions[i * 3]!,
            stars.data.positions[i * 3 + 1]!,
            stars.data.positions[i * 3 + 2]!,
          );
          named.push({ x, y, name, m: logW < 18 ? d : stars.data.apparentMag[i]! });
        }
      }
      // Label the few highest-ranked named stars in view.
      named.sort((a, b) => a.m - b.m);
      for (const n of named.slice(0, 12))
        label(n.name, n.x, n.y, `rgba(203,213,225,${0.85 * sAlpha})`);
    }

    // Orbits and planets, fading out as the stars take over.
    const pAlpha = 1 - smoothstep(14.2, 15.4, logW);
    if (pAlpha > 0) {
      ctx.globalAlpha = pAlpha;
      for (const p of PLANETS) {
        const r = p.orbitMkm * 1e9 * k;
        if (r < 1.5) continue;
        ctx.strokeStyle = 'rgba(148,163,184,0.25)';
        ctx.beginPath();
        ctx.arc(X(0), Y(0), r, 0, Math.PI * 2);
        ctx.stroke();
        const [px, py] = system.planets[p.body]!;
        const pr = Math.max(2.2, (p.diameterKm * 1e3 * k) / 2);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(X(px), Y(py), pr, 0, Math.PI * 2);
        ctx.fill();
        if (pr > 12) {
          // Big enough to see as a ball: shade the night side. The lit side faces the Sun,
          // which is in direction -(px, py) from the planet (y flips on screen).
          const d = Math.hypot(px, py) || 1;
          const lx = X(px) - (px / d) * pr * 0.45;
          const ly = Y(py) + (py / d) * pr * 0.45;
          const shade = ctx.createRadialGradient(lx, ly, pr * 0.1, lx, ly, pr * 2); // covers the whole disc
          shade.addColorStop(0, 'rgba(255,255,255,0.18)');
          shade.addColorStop(0.55, 'rgba(4,6,13,0)');
          shade.addColorStop(1, 'rgba(4,6,13,0.85)');
          ctx.fillStyle = shade;
          ctx.beginPath();
          ctx.arc(X(px), Y(py), pr, 0, Math.PI * 2);
          ctx.fill();
        }
        if (r > 22 && pr < w) label(t(`sky.bodies.${p.body}`), X(px) + pr - 2, Y(py));
      }
      // Moon's orbit and the Moon.
      const moonOrbitPx = 384_400e3 * k;
      if (moonOrbitPx > 6) {
        ctx.strokeStyle = 'rgba(148,163,184,0.25)';
        ctx.beginPath();
        ctx.arc(X(earth[0]), Y(earth[1]), moonOrbitPx, 0, Math.PI * 2);
        ctx.stroke();
        const mr = Math.max(1.8, MOON_RADIUS_M * k);
        ctx.fillStyle = '#d7dbe2';
        ctx.beginPath();
        ctx.arc(X(system.moon[0]), Y(system.moon[1]), mr, 0, Math.PI * 2);
        ctx.fill();
        if (moonOrbitPx > 40)
          label(t('sky.bodies.Moon'), X(system.moon[0]) + mr, Y(system.moon[1]));
      }
      // The Sun, true size, with a glow.
      const sr = Math.max(3, SUN_RADIUS_M * k);
      const glow = ctx.createRadialGradient(X(0), Y(0), 0, X(0), Y(0), sr * 2.2);
      glow.addColorStop(0, 'rgba(255,246,214,1)');
      glow.addColorStop(0.45, 'rgba(255,214,140,0.9)');
      glow.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(X(0), Y(0), sr * 2.2, 0, Math.PI * 2);
      ctx.fill();
      if (sr < w)
        labels.unshift({
          x: X(0) + sr,
          y: Y(0),
          text: t('sky.bodies.Sun'),
          color: 'rgba(241,245,249,0.92)',
          alpha: ctx.globalAlpha,
        });
      ctx.globalAlpha = 1;
    } else {
      // Still mark where the Sun is, among the stars.
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath();
      ctx.arc(X(0), Y(0), 2.5, 0, Math.PI * 2);
      ctx.fill();
      labels.unshift({ x: X(0), y: Y(0), text: t('sky.bodies.Sun'), color: '#fde68a' });
    }
    drawLabels(ctx, labels);
  }, [logW, size, system, galaxy, starXY, stars.data, centreDir, t, nameAt]);

  const stop = stopAt(logW);
  const bar = niceScale(10 ** logW / 5);
  const barValue = formatSignificant(bar.value, lang, 3);

  return (
    <div className="absolute inset-x-0 top-0 bottom-14 z-20 overflow-y-auto bg-space-950 pt-16">
      <div className="mx-auto max-w-5xl px-5 pt-10 pb-16">
        <p className="eyebrow text-sky-300">{t('scale.eyebrow')}</p>
        <h2 className="headline-xl mt-2 text-slate-50">{t(`scale.stops.${stop}.title`)}</h2>
        <p className="lead mt-3 max-w-2xl" aria-live="polite">
          {t(`scale.stops.${stop}.text`)}
        </p>

        <div ref={wrap} className="mt-6">
          <canvas
            ref={canvas}
            role="img"
            aria-label={t(`scale.stops.${stop}.title`)}
            style={{ width: size.w, height: size.h }}
            className="block rounded-3xl border border-white/10"
            onWheel={(e) => {
              setPlaying(false);
              setLogW((v) => Math.min(LOG_MAX, Math.max(LOG_MIN, v + e.deltaY * 0.0025)));
            }}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-slate-300">
          <span>
            <span className="mr-2 inline-block h-0.5 w-10 bg-slate-300 align-middle" />
            {t('scale.square', { value: barValue, unit: t(`units.${bar.unit}`) })}
          </span>
          <span>{t('scale.width', { exp: formatSignificant(logW, lang, 3) })}</span>
        </div>

        <input
          type="range"
          min={LOG_MIN}
          max={LOG_MAX}
          step={0.01}
          value={logW}
          aria-label={t('scale.slider')}
          onChange={(e) => {
            setPlaying(false);
            setLogW(Number(e.target.value));
          }}
          className="mt-4 w-full accent-sky-400"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (logW >= LOG_MAX - 0.01) setLogW(LOG_MIN);
              setPlaying((p) => !p);
            }}
            className="rounded-full bg-sky-500 px-4 py-1.5 text-[13px] font-medium text-slate-950 hover:bg-sky-400"
          >
            {playing ? `❚❚ ${t('scale.pause')}` : `▶ ${t('scale.play')}`}
          </button>
          {STOPS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={s.key === stop}
              onClick={() => {
                setPlaying(false);
                setLogW(s.from + 0.35);
              }}
              className="rounded-full border border-white/15 px-3 py-1.5 text-[13px] text-slate-200 hover:bg-white/10 aria-pressed:border-sky-400 aria-pressed:bg-sky-400/15"
            >
              {t(`scale.stops.${s.key}.short`)}
            </button>
          ))}
        </div>
        {reducedMotion && <p className="mt-3 text-xs text-slate-500">{t('scale.reducedMotion')}</p>}
      </div>
    </div>
  );
}
