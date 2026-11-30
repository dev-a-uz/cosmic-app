/**
 * The interactive 3D star map (spec 6.1). Loaded lazily (React.lazy in App), so three.js isn't part
 * of the first download.
 *
 * Coordinates: 1 scene unit = 1 parsec, heliocentric ICRS axes (same as the database).
 *
 * "Move the world, not the camera" (spec 6.1): the orbit controls always circle the scene origin,
 * and the whole star field is shifted by −focus instead (the `world` group). Flying to Betelgeuse
 * means sliding the world 153 pc, while the camera stays within a few parsecs of the origin. GPUs
 * compute in 32-bit floats (~7 digits); keeping the numbers near the camera small keeps them precise.
 */
import { Html, Line, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  type Group,
  Matrix4,
  type PerspectiveCamera,
  type Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';

import { useLanguage } from '../features/navigation';
import { formatSignificant } from '../i18n/format';
import { useNameAt, useNameOf } from '../lib/localNames';
import { useObject } from '../lib/queries';
import { usePrefersReducedMotion } from '../lib/usePrefersReducedMotion';
import { useAppStore } from '../state/store';
import { apparentMagnitude, magnitudeLimit } from './brightness';
import { pickStar } from './picking';
import { FLAG_SUN } from './starfile';
import {
  GALACTIC_CENTRE,
  NORTH_GALACTIC_POLE,
  skyFragmentShader,
  skyVertexShader,
} from './skyBackground';
import { starFragmentShader, starVertexShader } from './starShader';
import { type StarData, type StarIds, useStarData, useStarIds } from './useStarData';

const HOME_RADIUS_PC = 14;
/** Labels sit under the header, panels and mode bar (those use z-index 20–30). */
const LABEL_Z: [number, number] = [10, 0];
const FLY_SECONDS = 1.8;
/** "Sky from a star": the camera sits this far from the star's centre (~2 AU), i.e. on the star. */
const OBSERVER_RADIUS_PC = 1e-5;

function starPosition(data: StarData, index: number): Vector3 {
  const p = data.positions;
  return new Vector3(p[index * 3], p[index * 3 + 1], p[index * 3 + 2]);
}

/** How far from a star the camera should stop: close enough to see its neighbourhood. */
function viewingRadius(distanceFromSunPc: number): number {
  return Math.min(8, Math.max(0.8, distanceFromSunPc * 0.03));
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// --- the points -------------------------------------------------------------------------------

function StarPoints({
  data,
  limit,
  hideIndex,
}: {
  data: StarData;
  limit: React.MutableRefObject<number>;
  hideIndex: number | null;
}) {
  const showHosts = useAppStore((s) => s.layers.exoplanetHosts);
  const dpr = useThree((s) => s.viewport.dpr);
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(data.positions, 3));
    g.setAttribute('absMag', new BufferAttribute(data.absMagForGpu, 1));
    g.setAttribute('starColor', new BufferAttribute(data.colors, 3));
    g.setAttribute('flags', new BufferAttribute(Float32Array.from(data.flags), 1));
    return g;
  }, [data]);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: starVertexShader,
        fragmentShader: starFragmentShader,
        uniforms: {
          uLimit: { value: 6.5 },
          uPixelRatio: { value: 1 },
          uHighlightHosts: { value: 0 },
          uHideIndex: { value: -1 },
          uBoost: { value: 0 },
        },
        transparent: true,
        depthWrite: false, // stars are lights: they add up instead of hiding each other
        blending: AdditiveBlending,
      }),
    [],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    material.uniforms.uLimit!.value = limit.current;
    material.uniforms.uPixelRatio!.value = dpr;
    material.uniforms.uHighlightHosts!.value = showHosts ? 1 : 0;
    material.uniforms.uHideIndex!.value = hideIndex ?? -1;
    material.uniforms.uBoost!.value = useAppStore.getState().boost;
  });
  // frustumCulled=false: the field surrounds the camera, so there's nothing to cull.
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

// --- sky background: Milky Way band and celestial grid (see skyBackground.ts) --------------------

function SkyBackground() {
  const layers = useAppStore((s) => s.layers);
  const camera = useThree((s) => s.camera);
  const mesh = useRef<Mesh>(null);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: skyVertexShader,
        fragmentShader: skyFragmentShader,
        uniforms: {
          uPole: { value: new Vector3(...NORTH_GALACTIC_POLE) },
          uCentre: { value: new Vector3(...GALACTIC_CENTRE) },
          uMilkyWay: { value: 1 },
          uGrid: { value: 0 },
        },
        side: BackSide,
        depthWrite: false,
        depthTest: false,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  // Like the real sky, the sphere is "at infinity": it moves with the camera, so it never gets
  // closer or farther, only turns as you look around.
  useFrame(() => {
    mesh.current?.position.copy(camera.position);
    material.uniforms.uMilkyWay!.value = layers.milkyWay ? 1 : 0;
    material.uniforms.uGrid!.value = layers.grid ? 1 : 0;
  });
  if (!layers.milkyWay && !layers.grid) return null;
  return (
    <mesh ref={mesh} material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[1000, 64, 32]} />
    </mesh>
  );
}

// --- labels, marker, distance line --------------------------------------------------------------

interface Label {
  index: number;
  name: string;
  /** Set only for the Sun when it is below the brightness limit (seen from far away). */
  faintMag?: number;
}

function Labels({
  data,
  ids,
  world,
  limit,
  hover,
  hideIndex,
}: {
  data: StarData;
  ids: StarIds | undefined;
  world: React.RefObject<Group>;
  limit: React.MutableRefObject<number>;
  hover: number | null;
  hideIndex: number | null;
}) {
  const showNames = useAppStore((s) => s.layers.names);
  const { t } = useTranslation();
  const sunName = t('map.sun');
  const lang = useLanguage();
  const nameAt = useNameAt(); // star names in the interface language (Сириус, Sirius…)
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const [labels, setLabels] = useState<Label[]>([]);
  const elapsed = useRef(1);

  // Re-pick the brightest named stars (as seen from the camera now) a few times per second.
  useFrame((_, delta) => {
    elapsed.current += delta;
    if (elapsed.current < 0.3 || !world.current) return;
    elapsed.current = 0;
    const offset = world.current.position;
    const max = size.width < 640 ? 7 : 14;
    const candidates: { index: number; name: string; mag: number; faintMag?: number }[] = [];
    const p = new Vector3();
    for (const [index, official] of data.labels) {
      const name = nameAt(index, official);
      p.copy(starPosition(data, index)).add(offset);
      const mag = apparentMagnitude(data.absoluteMag[index]!, p.distanceTo(camera.position));
      if (index === hideIndex) continue; // the star we're standing on
      if (p.clone().project(camera).z > 1) continue; // behind the camera
      const tooFaint = Number.isNaN(mag) || mag > limit.current + useAppStore.getState().boost;
      // The Sun keeps its label even when too faint to draw: from Betelgeuse you should still be
      // able to find home, and learn that you couldn't see it. (sort key -99: label it first)
      if ((data.flags[index]! & FLAG_SUN) !== 0 && tooFaint && !Number.isNaN(mag)) {
        candidates.push({ index, name, mag: -99, faintMag: mag });
        continue;
      }
      if (tooFaint) continue;
      candidates.push({ index, name, mag });
    }
    candidates.sort((a, b) => a.mag - b.mag);
    // The Sun is always labelled (when in view): it is the reference point for every distance.
    const sun = candidates.findIndex((c) => (data.flags[c.index]! & FLAG_SUN) !== 0);
    if (sun > 0) candidates.unshift(...candidates.splice(sun, 1));
    // Declutter: walk the list brightest-first (Sun first) and drop any label whose box would
    // overlap one already placed. Boxes are estimated from the text length (~7 px per letter);
    // the faint-Sun note is longer, hence the extra width.
    const placed: { x: number; y: number; w: number }[] = [];
    const kept: typeof candidates = [];
    for (const c of candidates) {
      if (kept.length >= max) break;
      const q = p.copy(starPosition(data, c.index)).add(offset).project(camera);
      const x = ((q.x + 1) / 2) * size.width;
      const y = ((1 - q.y) / 2) * size.height;
      const w = c.name.length * 7 + 16 + (c.faintMag !== undefined ? 190 : 0);
      if (placed.some((b) => Math.abs(b.y - y) < 16 && x < b.x + b.w && b.x < x + w)) continue;
      placed.push({ x, y, w });
      kept.push(c);
    }
    const next = showNames
      ? kept.map(({ index, name, faintMag }) => ({
          index,
          name,
          // Rounded so the label doesn't re-render on tiny camera moves.
          faintMag: faintMag === undefined ? undefined : Math.round(faintMag * 10) / 10,
        }))
      : [];
    setLabels((prev) =>
      prev.length === next.length &&
      prev.every((l, i) => l.index === next[i]!.index && l.faintMag === next[i]!.faintMag)
        ? prev
        : next,
    );
  });

  return (
    <>
      {labels.map((l) => (
        <Html
          key={l.index}
          position={starPosition(data, l.index)}
          zIndexRange={LABEL_Z}
          style={{ pointerEvents: 'none' }}
        >
          <span className="star-label">
            {(data.flags[l.index]! & FLAG_SUN) === 0
              ? nameAt(l.index, data.labels.get(l.index) ?? l.name)
              : l.faintMag !== undefined
                ? t('map.sunTooFaint', { mag: formatSignificant(l.faintMag, lang, 3) })
                : sunName}
          </span>
        </Html>
      ))}
      {hover !== null && ids && <HoverLabel data={data} index={hover} id={ids.ids[hover]!} />}
    </>
  );
}

function HoverLabel({ data, index, id }: { data: StarData; index: number; id: string }) {
  const nameOf = useNameOf();
  const official = data.labels.get(index);
  const object = useObject(official ? null : id);
  const name = official ?? object.data?.name;
  return (
    <Html
      position={starPosition(data, index)}
      zIndexRange={LABEL_Z}
      style={{ pointerEvents: 'none' }}
    >
      <span className="star-label star-label--hover">{name ? nameOf(id, name) : '…'}</span>
    </Html>
  );
}

function Marker({
  data,
  index,
  variant,
}: {
  data: StarData;
  index: number;
  variant: 'selected' | 'a' | 'b';
}) {
  return (
    <Html
      position={starPosition(data, index)}
      center
      zIndexRange={LABEL_Z}
      style={{ pointerEvents: 'none' }}
    >
      <span className={`star-marker star-marker--${variant}`} aria-hidden="true" />
    </Html>
  );
}

// --- the scene --------------------------------------------------------------------------------

function Scene({ data, ids }: { data: StarData; ids: StarIds | undefined }) {
  const { camera, gl, size, get: getState } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);
  const world = useRef<Group>(null);
  const focus = useRef(new Vector3()); // the star-field point currently at the scene origin
  const limit = useRef(6.5);
  const reducedMotion = usePrefersReducedMotion();
  const fly = useAppStore((s) => s.fly);
  const interacted = useAppStore((s) => s.interacted);
  const selectedId = useAppStore((s) => s.selectedId);
  const distance = useAppStore((s) => s.distance);
  const observerId = useAppStore((s) => s.observerId);
  const [hover, setHover] = useState<number | null>(null);

  // Phones: while the bottom sheet covers the lower half, shift the view so the focused star
  // appears in the visible top part. setViewOffset moves the projection window, not the camera,
  // so orbiting and picking keep working unchanged (picking uses the same projection matrix).
  const panelOpen = selectedId !== null || distance.a !== null;
  useEffect(() => {
    const cam = camera as PerspectiveCamera;
    const shift = size.width < 768 && panelOpen ? Math.round(size.height * 0.27) : 0;
    if (shift) cam.setViewOffset(size.width, size.height, 0, shift, size.width, size.height);
    else cam.clearViewOffset();
  }, [camera, panelOpen, size.width, size.height]);

  const indexOf = (id: string | null) => (id && ids ? (ids.indexOf.get(id) ?? null) : null);
  const selectedIndex = indexOf(selectedId);
  const aIndex = indexOf(distance.a);
  const bIndex = indexOf(distance.b);
  const observerIndex = indexOf(observerId);
  const observerRef = useRef<number | null>(null);
  observerRef.current = observerIndex;

  // Fly animation: interpolate the focus point linearly, the camera radius logarithmically
  // (so going from 1 pc to 100 pc feels as smooth as from 1 to 2).
  // `dir0`/`dir1` (optional): also turn the camera, from one viewing direction to another.
  const anim = useRef<{
    from: Vector3;
    to: Vector3;
    r0: number;
    r1: number;
    t: number;
    dir0?: Vector3;
    dir1?: Vector3;
  } | null>(null);
  useEffect(() => {
    if (!fly) return;
    let to: Vector3;
    let r1: number;
    if (fly.kind === 'star') {
      to = starPosition(data, fly.index);
      r1 = viewingRadius(to.length());
    } else if (fly.kind === 'fit') {
      const a = starPosition(data, fly.indices[0]);
      const b = starPosition(data, fly.indices[1]);
      to = a.clone().add(b).multiplyScalar(0.5);
      // Narrow screens (phone portrait, sheet open) see far less: step back further.
      r1 = Math.max(1, a.distanceTo(b) * (getState().size.width < 768 ? 3.6 : 1.1));
    } else {
      to = new Vector3();
      r1 = HOME_RADIUS_PC;
    }
    anim.current = { from: focus.current.clone(), to, r0: camera.position.length(), r1, t: 0 };
  }, [fly, data, camera, getState]);

  // "Sky from a star": fly *into* the star (radius → ~2 AU). Leaving: back out to a normal view.
  // On arrival we also turn to face home. The camera looks at the orbit target (the star), i.e.
  // along -position; the Sun is at -starPosition from the star, so position must point along
  // +starPosition. Raising the camera a little tilts the view down, so the Sun sits in the upper
  // half of the screen, above the banner instead of behind it.
  const previousObserver = useRef<number | null>(null);
  useEffect(() => {
    const prev = previousObserver.current;
    previousObserver.current = observerIndex;
    if (observerIndex !== null) {
      const to = starPosition(data, observerIndex);
      anim.current = {
        from: focus.current.clone(),
        to,
        r0: camera.position.length(),
        r1: OBSERVER_RADIUS_PC,
        t: 0,
        dir0: camera.position.clone().normalize(),
        dir1: to
          .clone()
          .normalize()
          .add(new Vector3(0, 0.25, 0))
          .normalize(),
      };
    } else if (prev !== null) {
      const to = starPosition(data, prev);
      anim.current = {
        from: focus.current.clone(),
        to,
        r0: camera.position.length(),
        r1: viewingRadius(to.length()),
        t: 0,
      };
    }
  }, [observerIndex, data, camera]);

  useFrame((_, delta) => {
    const a = anim.current;
    if (a) {
      a.t = reducedMotion ? 1 : Math.min(1, a.t + delta / FLY_SECONDS);
      const k = easeInOutCubic(a.t);
      focus.current.lerpVectors(a.from, a.to, k);
      if (a.dir0 && a.dir1) {
        camera.position.lerpVectors(a.dir0, a.dir1, k);
        // Turning ~180° would pass through zero length; a bump sideways keeps it a direction.
        camera.position.y += 0.5 * Math.sin(Math.PI * k);
      }
      camera.position.setLength(Math.exp(Math.log(a.r0) + (Math.log(a.r1) - Math.log(a.r0)) * k));
      if (a.t >= 1) anim.current = null;
    }
    world.current?.position.copy(focus.current).negate();
    limit.current = magnitudeLimit(camera.position.length());
    controls.current?.update();
  });

  // Floating-origin "rebase": after panning, the orbit target has drifted off the origin. Move
  // that drift into `focus` (shifting the world) and put the target back at (0, 0, 0).
  const rebase = () => {
    const c = controls.current;
    if (!c || c.target.lengthSq() === 0) return;
    focus.current.add(c.target);
    camera.position.sub(c.target);
    c.target.set(0, 0, 0);
    c.update();
  };

  // Tap/click to select, hover to name. Our own handler (not three's raycaster): see picking.ts.
  useEffect(() => {
    const el = gl.domElement;
    let down: { x: number; y: number; t: number } | null = null;
    let lastMove = 0;
    const pickAt = (event: PointerEvent, slop: number) => {
      const rect = el.getBoundingClientRect();
      camera.updateMatrixWorld();
      const projView = new Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      return pickStar({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
        width: rect.width,
        height: rect.height,
        projView: projView.elements,
        camera: camera.position.toArray() as [number, number, number],
        offset: focus.current.toArray() as [number, number, number],
        positions: data.positions,
        absoluteMag: data.absoluteMag,
        limit: limit.current + useAppStore.getState().boost,
        slop,
      });
    };
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
      useAppStore.getState().markInteracted();
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 500;
      down = null;
      if (moved > 6 || !quick || !ids) return; // that was a drag, not a tap
      const index = pickAt(e, e.pointerType === 'touch' ? 14 : 5);
      if (index === null || index === observerRef.current) return;
      const id = ids.ids[index]!;
      const store = useAppStore.getState();
      if (store.distance.choosingB && store.distance.a !== id) store.setDistanceB(id);
      else store.select(id);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || down || performance.now() - lastMove < 80) return;
      lastMove = performance.now();
      setHover(pickAt(e, 3));
      el.style.cursor = 'grab';
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointermove', onMove);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointermove', onMove);
    };
  }, [gl, camera, data, ids]);

  const linePoints = useMemo(
    () =>
      aIndex !== null && bIndex !== null
        ? [starPosition(data, aIndex), starPosition(data, bIndex)]
        : null,
    [data, aIndex, bIndex],
  );

  return (
    <>
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        autoRotate={!interacted && !reducedMotion && observerIndex === null}
        autoRotateSpeed={0.25}
        // On a star you can only turn your head: no zooming or sliding away.
        enableZoom={observerIndex === null}
        enablePan={observerIndex === null}
        rotateSpeed={observerIndex === null ? 1 : 0.4}
        minDistance={observerIndex === null ? 0.02 : OBSERVER_RADIUS_PC / 10}
        maxDistance={3000}
        zoomSpeed={0.9}
        onStart={() => {
          anim.current = null; // the user takes over: stop any camera flight
          useAppStore.getState().markInteracted();
        }}
        onEnd={rebase}
      />
      <SkyBackground />
      <group ref={world}>
        <StarPoints data={data} limit={limit} hideIndex={observerIndex} />
        <Labels
          data={data}
          ids={ids}
          world={world}
          limit={limit}
          hover={hover}
          hideIndex={observerIndex}
        />
        {linePoints && (
          <Line points={linePoints} color="#fbbf24" lineWidth={2} transparent opacity={0.85} />
        )}
        {selectedIndex !== null && <Marker data={data} index={selectedIndex} variant="selected" />}
        {aIndex !== null && aIndex !== selectedIndex && (
          <Marker data={data} index={aIndex} variant="a" />
        )}
        {bIndex !== null && bIndex !== selectedIndex && (
          <Marker data={data} index={bIndex} variant="b" />
        )}
      </group>
    </>
  );
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function StarMap() {
  const { t } = useTranslation();
  const stars = useStarData();
  const ids = useStarIds(stars.isSuccess);
  const [supported] = useState(webglAvailable);

  if (!supported) return <MapMessage text={t('map.noWebgl')} />;
  if (stars.isError) return <MapMessage text={t('map.loadError')} />;
  return (
    <section className="absolute inset-0" aria-label={t('map.label')}>
      {stars.isPending && <MapMessage text={t('map.loading')} />}
      <Canvas
        camera={{ position: [0, 5, HOME_RADIUS_PC], fov: 60, near: 1e-4, far: 2e5 }}
        dpr={[1, 2]}
        gl={{ logarithmicDepthBuffer: true, antialias: false, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={['#05070f']} />
        {stars.data && <Scene data={stars.data} ids={ids.data} />}
      </Canvas>
    </section>
  );
}

function MapMessage({ text }: { text: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <p role="status" className="rounded-full bg-slate-900/80 px-4 py-2 text-sm text-slate-200">
        {text}
      </p>
    </div>
  );
}
