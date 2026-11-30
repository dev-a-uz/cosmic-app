/**
 * "Sky above you" (spec 6.2) and the sky from other planets.
 * - Earth: the dome over a place at a time (default Tashkent, 41.31° N, 69.28° E), with a
 *   24-hour slider; daylight, twilight and night; the Moon's phase; what's up right now.
 * - Another planet: the whole sky along the ecliptic, centred on the Sun, for a date.
 * The astronomy is in skyMath.ts (tested); this file only draws.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatSignificant } from '../../i18n/format';
import { useStarData } from '../../map/useStarData';
import { type CanvasLabel, drawLabels } from '../canvasLabels';
import { useLanguage } from '../navigation';
import {
  PLANETS,
  type Planet,
  type SkyBody,
  bodiesFromEarth,
  bodiesFromPlanet,
  brightStars,
  eclipticOf,
  horizonMatrix,
  projectDome,
  sunFrom,
  toHorizontal,
} from './skyMath';

const TASHKENT = { lat: 41.31, lon: 69.28 };

/** Display colours for the planets: an illustration, roughly their real hues. */
const BODY_COLOR: Record<string, string> = {
  Sun: '#fff3c4',
  Moon: '#e5e7eb',
  Mercury: '#b9b4ad',
  Venus: '#f5e7c6',
  Earth: '#7cc4ff',
  Mars: '#f08a5d',
  Jupiter: '#e9cfa6',
  Saturn: '#f1dc9a',
  Uranus: '#a6e3e9',
  Neptune: '#6f8cff',
  Pluto: '#c9b8a6',
};

function useCanvasSize(ref: React.RefObject<HTMLElement>, aspect: number) {
  const [size, setSize] = useState({ w: 600, h: 600 * aspect });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const w = Math.min(el.clientWidth, 900);
      setSize({ w, h: Math.round(w * aspect) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, aspect]);
  return size;
}

function rgb([r, g, b]: [number, number, number], a = 1) {
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
}

// --- Earth: the dome ---------------------------------------------------------------------------

function DomeCanvas({ time, lat, lon }: { time: Date; lat: number; lon: number }) {
  const { t } = useTranslation();
  const stars = useStarData();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w } = useCanvasSize(wrap, 1);
  const list = useMemo(() => (stars.data ? brightStars(stars.data, 5.5) : []), [stars.data]);
  const bodies = useMemo(() => bodiesFromEarth(time, lat, lon), [time, lat, lon]);
  const sunAlt = bodies.find((b) => b.body === 'Sun')!.alt;

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = w * dpr;
    c.height = w * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const R = w / 2 - 22;
    const cx = w / 2;
    const cy = w / 2;
    ctx.clearRect(0, 0, w, w);

    // Sky colour from the Sun's altitude: night below −18°, twilight to 0°, day above.
    const day = Math.min(1, Math.max(0, (sunAlt + 18) / 24));
    const top = `rgb(${Math.round(5 + 40 * day)},${Math.round(8 + 90 * day)},${Math.round(20 + 170 * day)})`;
    const edge = `rgb(${Math.round(12 + 120 * day)},${Math.round(16 + 140 * day)},${Math.round(36 + 190 * day)})`;
    const sky = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    sky.addColorStop(0, top);
    sky.addColorStop(1, edge);
    ctx.fillStyle = sky;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.clip();

    // Stars fade out as the sky brightens (fully gone once the Sun is up).
    const starVisibility = Math.min(1, Math.max(0, -sunAlt / 12));
    if (starVisibility > 0) {
      const m = horizonMatrix(time, lat, lon);
      for (const s of list) {
        const h = toHorizontal(m, s.dir);
        if (h.alt < 0) continue;
        const p = projectDome(h, R);
        const size = Math.max(0.6, 2.8 - 0.42 * s.mag);
        ctx.fillStyle = rgb(s.color, Math.min(1, (6 - s.mag) / 4) * starVisibility);
        ctx.beginPath();
        ctx.arc(cx + p.x, cy + p.y, size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Sun, Moon, planets.
    const labels: CanvasLabel[] = [];
    for (const b of bodies) {
      if (b.alt < -0.5) continue;
      const p = projectDome(b, R);
      const x = cx + p.x;
      const y = cy + p.y;
      if (b.body === 'Sun') {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, 28);
        glow.addColorStop(0, 'rgba(255,245,200,1)');
        glow.addColorStop(1, 'rgba(255,245,200,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, 28, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.body === 'Moon') {
        drawMoon(ctx, x, y, 9, b.phase!);
      } else {
        ctx.fillStyle = BODY_COLOR[b.body]!;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(2, 4.2 - 0.5 * (b.mag ?? 3)), 0, Math.PI * 2);
        ctx.fill();
      }
      labels.push({ x, y, text: t(`sky.bodies.${b.body}`), color: 'rgba(241,245,249,0.92)' });
    }
    drawLabels(ctx, labels);
    ctx.restore();

    // Horizon ring and compass points (north up, east on the LEFT: you're looking up).
    ctx.strokeStyle = 'rgba(148,163,184,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(226,232,240,0.9)';
    ctx.font = '700 13px -apple-system, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t('sky.dir.N'), cx, cy - R - 11);
    ctx.fillText(t('sky.dir.S'), cx, cy + R + 11);
    ctx.fillText(t('sky.dir.E'), cx - R - 11, cy);
    ctx.fillText(t('sky.dir.W'), cx + R + 11, cy);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }, [w, list, bodies, time, lat, lon, sunAlt, t]);

  return (
    <div ref={wrap} className="w-full">
      <canvas
        ref={canvas}
        role="img"
        aria-label={t('sky.domeLabel')}
        style={{ width: w, height: w }}
        className="mx-auto block"
      />
      <SkySummary bodies={bodies} sunAlt={sunAlt} />
    </div>
  );
}

function drawMoon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  phase: { fraction: number; waxing: boolean },
) {
  // Dark disc, then the lit part: a half disc on the sunlit side plus an ellipse whose width
  // (|1 − 2f|·r) makes it a crescent (f < ½) or a gibbous Moon (f > ½).
  ctx.fillStyle = '#2b2f3a';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  const side = phase.waxing ? 1 : -1; // northern hemisphere: waxing Moon lit on the right
  ctx.fillStyle = '#eef0f4';
  ctx.beginPath();
  ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, side < 0);
  const k = Math.abs(1 - 2 * phase.fraction) * r;
  ctx.ellipse(x, y, k, r, 0, Math.PI / 2, -Math.PI / 2, phase.fraction > 0.5 ? side < 0 : side > 0);
  ctx.fill();
}

function SkySummary({ bodies, sunAlt }: { bodies: SkyBody[]; sunAlt: number }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const up = bodies.filter((b) => b.alt > 0 && b.body !== 'Sun');
  const state = sunAlt > 0 ? 'day' : sunAlt > -18 ? 'twilight' : 'night';
  const moon = bodies.find((b) => b.body === 'Moon')!;
  return (
    <div className="mt-6 space-y-3 text-[15px]">
      <p className="lead">{t(`sky.state.${state}`)}</p>
      <p className="text-slate-300">
        {t('sky.moonPhase', { pct: formatSignificant(moon.phase!.fraction * 100, lang, 2) })}
      </p>
      <p className="text-slate-300">
        {up.length > 0
          ? t('sky.visibleNow', { list: up.map((b) => t(`sky.bodies.${b.body}`)).join(', ') })
          : t('sky.noneVisible')}
      </p>
    </div>
  );
}

// --- another planet: the ecliptic strip ----------------------------------------------------------

function PlanetCanvas({ observer, time }: { observer: Planet; time: Date }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const stars = useStarData();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w, h } = useCanvasSize(wrap, 0.42);
  const starsEcl = useMemo(
    () =>
      stars.data ? brightStars(stars.data, 5).map((s) => ({ ...s, ...eclipticOf(s.dir) })) : [],
    [stars.data],
  );
  const bodies = useMemo(() => bodiesFromPlanet(observer, time), [observer, time]);
  const sun = bodies.find((b) => b.body === 'Sun')!;
  const sunInfo = sunFrom(sun.distanceAu);
  const LAT_RANGE = 50; // degrees shown above and below the ecliptic

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = w * dpr;
    c.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, w, h);
    // x: ecliptic longitude relative to the Sun (Sun in the middle); y: ecliptic latitude.
    const X = (lon: number) => (((lon - sun.lon + 540) % 360) / 360) * w;
    const Y = (lat: number) => h / 2 - (lat / LAT_RANGE) * (h / 2);

    for (const s of starsEcl) {
      if (Math.abs(s.lat) > LAT_RANGE) continue;
      ctx.fillStyle = rgb(s.color, Math.min(1, (5.5 - s.mag) / 4));
      ctx.beginPath();
      ctx.arc(X(s.lon), Y(s.lat), Math.max(0.5, 2.2 - 0.35 * s.mag), 0, Math.PI * 2);
      ctx.fill();
    }
    // The ecliptic: where the planets (roughly) always are.
    ctx.strokeStyle = 'rgba(251,191,36,0.25)';
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // The Sun: drawn at a size proportional to its real apparent size from here (Earth = 14 px).
    const sunR = Math.max(1.5, 14 * sunInfo.sizeRelativeToEarth);
    const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, sunR * 3);
    glow.addColorStop(0, 'rgba(255,245,200,1)');
    glow.addColorStop(0.35, 'rgba(255,245,200,0.9)');
    glow.addColorStop(1, 'rgba(255,245,200,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, sunR * 3, 0, Math.PI * 2);
    ctx.fill();

    const labels: CanvasLabel[] = [];
    for (const b of bodies) {
      if (b.body === 'Sun' || b.body === 'Moon') continue;
      const x = X(b.lon);
      const y = Y(b.lat);
      ctx.fillStyle = BODY_COLOR[b.body]!;
      ctx.beginPath();
      ctx.arc(x, y, b.body === 'Earth' ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
      labels.push({
        x,
        y,
        text: t(`sky.bodies.${b.body}`),
        color: b.body === 'Earth' ? '#bfe3ff' : 'rgba(241,245,249,0.9)',
      });
    }
    drawLabels(ctx, labels);
  }, [w, h, starsEcl, bodies, sun.lon, sunInfo.sizeRelativeToEarth, t]);

  const earth = bodies.find((b) => b.body === 'Earth');
  const earthFromSun = earth ? Math.abs(((earth.lon - sun.lon + 540) % 360) - 180) : null;
  return (
    <div ref={wrap} className="w-full">
      <canvas
        ref={canvas}
        role="img"
        aria-label={t('sky.planetLabel', { planet: t(`sky.bodies.${observer}`) })}
        style={{ width: w, height: h }}
        className="block rounded-2xl border border-white/10"
      />
      <div className="mt-6 space-y-3 text-[15px]">
        <p className="lead">
          {/* "N× smaller" from the outer planets, "N× bigger" from Mercury and Venus. */}
          {t(sun.distanceAu < 1 ? 'sky.sunFromCloser' : 'sky.sunFrom', {
            planet: t(`sky.bodies.${observer}`),
            au: formatSignificant(sun.distanceAu, lang, 3),
            size: formatSignificant(
              sun.distanceAu < 1 ? sunInfo.sizeRelativeToEarth : 1 / sunInfo.sizeRelativeToEarth,
              lang,
              2,
            ),
            faint: formatSignificant(
              sun.distanceAu < 1
                ? sunInfo.brightnessRelativeToEarth
                : 1 / sunInfo.brightnessRelativeToEarth,
              lang,
              2,
            ),
          })}
        </p>
        {earthFromSun !== null && (
          <p className="text-slate-300">
            {t('sky.earthFrom', { deg: formatSignificant(earthFromSun, lang, 2) })}
          </p>
        )}
        <p className="text-xs text-slate-400">{t('sky.planetNote')}</p>
      </div>
    </div>
  );
}

// --- the page --------------------------------------------------------------------------------

export function SkyPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const [observer, setObserver] = useState<Planet>('Earth');
  const [base, setBase] = useState(() => new Date());
  const [offset, setOffset] = useState(0); // hours (Earth) or days (other planets)
  const [place, setPlace] = useState(TASHKENT);
  const [placeName, setPlaceName] = useState<'tashkent' | 'mine' | 'custom'>('tashkent');
  const [geoError, setGeoError] = useState(false);
  const onEarth = observer === 'Earth';
  const time = useMemo(
    () => new Date(base.getTime() + offset * (onEarth ? 3600e3 : 86400e3)),
    [base, offset, onEarth],
  );

  const locate = () => {
    setGeoError(false);
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        setPlace({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setPlaceName('mine');
      },
      () => setGeoError(true),
      { timeout: 10000 },
    );
  };

  const fmtTime = new Intl.DateTimeFormat(lang === 'uz' ? 'uz-Latn-UZ' : lang, {
    dateStyle: 'medium',
    timeStyle: onEarth ? 'short' : undefined,
  }).format(time);

  return (
    <div className="absolute inset-x-0 top-0 bottom-14 z-20 overflow-y-auto bg-space-950 pt-16">
      <div className="mx-auto max-w-4xl px-5 pt-10 pb-16">
        <p className="eyebrow text-sky-300">{t('sky.eyebrow')}</p>
        <h2 className="headline-xl mt-2 text-slate-50">
          {onEarth
            ? t('sky.titleEarth')
            : t('sky.titlePlanet', { planet: t(`sky.bodies.${observer}`) })}
        </h2>

        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label={t('sky.observer')}>
          {PLANETS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === observer}
              onClick={() => {
                setObserver(p);
                setOffset(0);
              }}
              className="rounded-full border border-white/15 px-3.5 py-1.5 text-[13px] text-slate-200 hover:bg-white/10 aria-pressed:border-sky-400 aria-pressed:bg-sky-400/15 aria-pressed:text-white"
            >
              {t(`sky.bodies.${p}`)}
            </button>
          ))}
        </div>

        <div className="mt-6 grid gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-[13px] text-slate-300">
            {onEarth ? t('sky.timeSlider') : t('sky.dateSlider')}
            <input
              type="range"
              min={onEarth ? 0 : -365}
              max={onEarth ? 24 : 365}
              step={onEarth ? 0.25 : 1}
              value={offset}
              onChange={(e) => setOffset(Number(e.target.value))}
              className="accent-sky-400"
            />
            <span className="text-[15px] font-medium text-slate-100">{fmtTime}</span>
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              onClick={() => {
                setBase(new Date());
                setOffset(0);
              }}
              className="rounded-full bg-sky-500 px-4 py-1.5 text-[13px] font-medium text-slate-950 hover:bg-sky-400"
            >
              {t('sky.now')}
            </button>
            {onEarth && (
              <>
                <button
                  type="button"
                  onClick={locate}
                  className="rounded-full border border-white/15 px-4 py-1.5 text-[13px] text-slate-200 hover:bg-white/10"
                >
                  ⌖ {t('sky.myLocation')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlace(TASHKENT);
                    setPlaceName('tashkent');
                  }}
                  className="rounded-full border border-white/15 px-4 py-1.5 text-[13px] text-slate-200 hover:bg-white/10"
                >
                  {t('sky.tashkent')}
                </button>
              </>
            )}
          </div>
          {onEarth && (
            <div className="flex flex-wrap items-center gap-3 text-[13px] text-slate-300 sm:col-span-2">
              <span>
                {placeName === 'tashkent'
                  ? t('sky.placeTashkent')
                  : placeName === 'mine'
                    ? t('sky.placeMine')
                    : t('sky.placeCustom')}
              </span>
              <label className="flex items-center gap-1">
                {t('sky.lat')}
                <input
                  type="number"
                  min={-90}
                  max={90}
                  step={0.01}
                  value={place.lat}
                  onChange={(e) => {
                    setPlace({
                      ...place,
                      lat: Math.max(-90, Math.min(90, Number(e.target.value))),
                    });
                    setPlaceName('custom');
                  }}
                  className="w-20 rounded-md border border-white/15 bg-transparent px-2 py-1"
                />
              </label>
              <label className="flex items-center gap-1">
                {t('sky.lon')}
                <input
                  type="number"
                  min={-180}
                  max={180}
                  step={0.01}
                  value={place.lon}
                  onChange={(e) => {
                    setPlace({
                      ...place,
                      lon: Math.max(-180, Math.min(180, Number(e.target.value))),
                    });
                    setPlaceName('custom');
                  }}
                  className="w-20 rounded-md border border-white/15 bg-transparent px-2 py-1"
                />
              </label>
              {geoError && <span className="text-amber-200">{t('sky.geoError')}</span>}
            </div>
          )}
        </div>

        <div className="mt-8">
          {onEarth ? (
            <DomeCanvas time={time} lat={place.lat} lon={place.lon} />
          ) : (
            <PlanetCanvas observer={observer} time={time} />
          )}
        </div>
        <p className="mt-8 text-xs text-slate-500">{t('sky.credit')}</p>
      </div>
    </div>
  );
}
