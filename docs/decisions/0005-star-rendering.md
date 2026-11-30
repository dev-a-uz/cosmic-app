# 0005. Stars as one `THREE.Points` with a custom shader; a moving world

Date: 2026-11-29 · Status: Accepted

## Context
The map draws ~120,000 stars and has to run smoothly on a phone. Stars must look right from
*anywhere*: flying to Betelgeuse should make it blaze and the Sun fade (review item B6). Distances
run from AU to kiloparsecs, more than GPUs' 32-bit floats can handle precisely all at once.

## Decision
- **One `THREE.Points` object for all stars**: one vertex per star, one draw call. Position, absolute
  magnitude, colour and flags are vertex attributes, read straight from `stars.bin` without copying.
- **A custom shader** (`frontend/src/map/starShader.ts`) computes each star's apparent magnitude
  from its distance to the camera, every frame: `m = M + 5·log10(d/10 pc)`. Point size and opacity
  are straight lines in m, and the "exposure" limit rises as you zoom out. The same formulas exist in
  TypeScript (`brightness.ts`), where they are unit-tested and used for picking and labels.
- **Colour** from B–V → temperature (Ballesteros 2012) → blackbody → CIE 1931 → sRGB, computed once
  per star on the CPU (`color.ts`), not per frame.
- **"Move the world, not the camera"**: the orbit controls always circle the scene origin; the star
  field is shifted by −focus. After a pan, the drift is folded back into `focus` ("rebasing"), so
  the camera never strays far from the origin, where floats are most precise.
- **Picking in screen space** (`picking.ts`): project stars to pixels and take the nearest within its
  drawn radius, because stars are drawn in pixels while the raycaster works in world units.
- **Labels and markers** are HTML (drei `<Html>`): crisp text in every language, and few of them.

## Alternatives considered
- **One mesh per star / instanced spheres**: 120,000 objects or far more triangles than needed, and
  a star is a point of light anyway.
- **Apparent magnitude baked into the file**: correct only from the Sun; it breaks "fly to a star"
  and "sky from another star".
- **Three.js' raycaster for clicks**: its tolerance is in world units, so tiny distant stars would
  be impossible to tap while nearby ones would grab clicks meant for others.
- **Text drawn in WebGL (SDF fonts)**: scales better, but Cyrillic and Uzbek ʻ need extra font
  atlases; for about 15 labels, HTML is simpler.

## Consequences
- The whole field is a single draw call; changing how stars look means editing one shader.
- The shader and `brightness.ts` must stay in sync: a comment in each points to the other.
- Frame rate couldn't be measured meaningfully in the development browser pane: it throttles all
  WebGL, so even an empty WebGL canvas showed 24 fps. The 60 fps (laptop) and 30 fps (phone)
  targets will be checked on real devices in the Stage 7 performance pass.
