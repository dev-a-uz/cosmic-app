/**
 * GPU shader for the star points. One vertex = one star; the GPU runs `main()` for all 120,000 in
 * parallel every frame, which is why brightness can follow the camera in real time.
 *
 * Vertex shader: where the star is, how bright it looks from the camera, how big to draw it.
 * Fragment shader: the round, soft-edged shape of each point (and a ring for exoplanet hosts).
 * The brightness rules are the same as brightness.ts (which is unit-tested); keep them in sync.
 *
 * `logdepthbuf` chunks: the renderer uses a logarithmic depth buffer so that objects from AU to
 * kiloparsec distances sort correctly; any custom shader has to take part in it (spec 6.1).
 */

import { FADE_MAGS, MAX_SIZE_PX, MIN_DISTANCE_PC, MIN_SIZE_PX, SIZE_PER_MAG } from './brightness';

const f = (x: number) => x.toFixed(6); // GLSL needs float literals like 1.000000

export const UNKNOWN_MAG = 99.0; // sentinel written for stars with no magnitude (NaN in the file)

export const starVertexShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>

attribute float absMag;     // absolute V magnitude (or ${f(UNKNOWN_MAG)} = unknown)
attribute vec3 starColor;   // sRGB colour from B–V (color.ts)
attribute float flags;      // bit 0 = exoplanet host (see starfile.ts)

uniform float uLimit;           // magnitude limit ("exposure"), set from the zoom level
uniform float uPixelRatio;      // device pixels per CSS pixel
uniform float uHighlightHosts;  // 1.0 = draw rings around exoplanet host stars
uniform int uHideIndex;         // star the camera is standing inside ("sky from a star"); -1 = none
uniform float uBoost;           // extra magnitudes of "exposure" from the brightness slider

varying vec3 vColor;
varying float vAlpha;
varying float vRing;

void main() {
  // Standing inside a star: don't draw it (it would fill the whole screen).
  if (gl_VertexID == uHideIndex) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // outside the clip volume: discarded
    gl_PointSize = 0.0;
    return;
  }
  vec4 world = modelMatrix * vec4(position, 1.0);
  float d = max(distance(world.xyz, cameraPosition), ${f(MIN_DISTANCE_PC)});

  float size;
  if (absMag > 90.0) {
    // Unknown brightness: we know where the star is, not how bright it is. Draw a faint dot.
    size = ${f(MIN_SIZE_PX)};
    vAlpha = 0.15;
  } else {
    // Distance modulus, m = M + 5 log10(d / 10 pc). GLSL has no log10: log10(x) = log(x) / ln 10.
    float m = absMag + 5.0 * (log(d / 10.0) / 2.302585093);
    size = clamp(${f(MIN_SIZE_PX)} + (uLimit + uBoost - m) * ${f(SIZE_PER_MAG)}, ${f(MIN_SIZE_PX)}, ${f(MAX_SIZE_PX)});
    vAlpha = clamp((uLimit + uBoost + ${f(FADE_MAGS)} - m) / ${f(FADE_MAGS)}, 0.0, 1.0);
  }

  // Bit test without integers: floor(flags) mod 2 is bit 0.
  vRing = uHighlightHosts * mod(floor(flags + 0.5), 2.0);
  if (vRing > 0.5) {
    size = max(size, 9.0);
    vAlpha = max(vAlpha, 0.6);
  }

  vColor = starColor;
  gl_PointSize = size * uPixelRatio;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`;

export const starFragmentShader = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>

varying vec3 vColor;
varying float vAlpha;
varying float vRing;

void main() {
  #include <logdepthbuf_fragment>
  // gl_PointCoord runs 0..1 across the point; c runs -1..1, r is the distance from the centre.
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;

  // A bright core with a soft glow, like a star seen through a telescope.
  float glow = exp(-r * r * 5.0);
  vec3 color = vColor;
  float alpha = vAlpha * glow;

  if (vRing > 0.5) {
    float ring = smoothstep(0.62, 0.72, r) * (1.0 - smoothstep(0.82, 0.94, r));
    color = mix(color, vec3(0.45, 0.85, 1.0), ring);
    alpha = max(alpha, ring * 0.9);
  }
  // Additive blending (set on the material): overlapping stars add up their light.
  gl_FragColor = vec4(color * alpha, alpha);
}
`;
