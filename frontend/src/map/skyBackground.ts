/**
 * The "sky background": a big sphere that always stays centred on the camera (like the real sky,
 * it's "at infinity"), drawn behind the stars. It shows two optional layers:
 *
 * 1. The Milky Way band. Our galaxy is a flat disc and we sit inside it, so from near the Sun its
 *    stars crowd into a band around the sky along the galactic plane. We draw a soft glow whose
 *    brightness falls off with galactic latitude b (the angle from that plane), brighter towards the
 *    galactic centre in Sagittarius. It's an ILLUSTRATION of where the band lies, not a map of its
 *    real brightness, and it's only accurate for viewpoints near the Sun.
 *
 * 2. A celestial grid: lines of right ascension (every 2 h = 30°) and declination (every 30°), with
 *    the celestial equator a little brighter. Same axes as the star coordinates (ICRS).
 *
 * The galactic plane's orientation uses the IAU-defined directions in ICRS (J2000):
 *   north galactic pole  RA 192.85948°, Dec +27.12825°
 *   galactic centre      RA 266.40499°, Dec −28.93617°
 */
import { spherical } from './vectors';

export const NORTH_GALACTIC_POLE = spherical(192.85948, 27.12825);
export const GALACTIC_CENTRE = spherical(266.40499, -28.93617);

export const skyVertexShader = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);      // the sphere is centred on the camera: position = direction
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const skyFragmentShader = /* glsl */ `
uniform vec3 uPole;        // north galactic pole (unit vector, ICRS)
uniform vec3 uCentre;      // galactic centre direction
uniform float uMilkyWay;   // 0 or 1
uniform float uGrid;       // 0 or 1
varying vec3 vDir;

const float PI = 3.141592653589793;

// Thin line wherever x (in degrees) is a multiple of step, about 'width' degrees wide.
float gridLine(float x, float step, float width) {
  float d = abs(mod(x + step * 0.5, step) - step * 0.5);
  return 1.0 - smoothstep(0.0, width, d);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 color = vec3(0.0);

  if (uMilkyWay > 0.5) {
    float sinB = dot(d, uPole);                    // sine of galactic latitude
    float b = degrees(asin(clamp(sinB, -1.0, 1.0)));
    float band = exp(-(b * b) / (2.0 * 7.0 * 7.0)); // ~7° wide soft band
    float toCentre = degrees(acos(clamp(dot(d, uCentre), -1.0, 1.0)));
    float bulge = exp(-(toCentre * toCentre) / (2.0 * 25.0 * 25.0));
    float glow = band * (0.35 + 0.65 * bulge);
    color += glow * vec3(0.16, 0.15, 0.20);
  }

  if (uGrid > 0.5) {
    float ra = degrees(atan(d.y, d.x));
    float dec = degrees(asin(clamp(d.z, -1.0, 1.0)));
    float w = 0.12;
    float lines = max(gridLine(ra, 30.0, w * 1.5 / max(cos(radians(dec)), 0.15)), gridLine(dec, 30.0, w));
    float equator = 1.0 - smoothstep(0.0, 0.25, abs(dec));
    color += lines * vec3(0.10, 0.16, 0.26) + equator * vec3(0.10, 0.20, 0.32);
  }

  gl_FragColor = vec4(color, 1.0);
}
`;
