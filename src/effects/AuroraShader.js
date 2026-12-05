/**
 * All GLSL used by AURORA CHRISTMAS lives here so the art direction
 * (colour, falloff, flow speed) can be tuned in one place.
 *
 * Every shader is GLSL ES 1.0 compatible (three.js injects the WebGL2
 * compatibility layer), and every effect is additive or premultiplied additive
 * so the deep navy background stays deep.
 */

/* ------------------------------------------------------------------ *
 * Shared helpers
 * ------------------------------------------------------------------ */
export const GLSL_COMMON = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.11, 0.27, 0.43));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z
    );
  }

  float noise2(vec2 x) {
    return noise3(vec3(x, 0.37));
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  vec2 rot2(vec2 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  }
`;

/* ------------------------------------------------------------------ *
 * 1. Aurora ribbon / wireframe line  (merged mesh, one draw call)
 * ------------------------------------------------------------------ */
export const RIBBON_VERT = /* glsl */ `
  attribute float aU;       // 0 = base, 1 = apex
  attribute float aV;       // -1 .. 1 across the band
  attribute float aSpeed;
  attribute float aSeed;
  attribute float aBright;
  attribute vec3 aColorA;
  attribute vec3 aColorB;

  varying float vU;
  varying float vV;
  varying float vSpeed;
  varying float vSeed;
  varying float vBright;
  varying vec3 vColorA;
  varying vec3 vColorB;

  void main() {
    vU = aU;
    vV = aV;
    vSpeed = aSpeed;
    vSeed = aSeed;
    vBright = aBright;
    vColorA = aColorA;
    vColorB = aColorB;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const RIBBON_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  uniform float uWave;
  uniform float uOpacity;
  uniform float uWaveStrength;

  varying float vU;
  varying float vV;
  varying float vSpeed;
  varying float vSeed;
  varying float vBright;
  varying vec3 vColorA;
  varying vec3 vColorB;

  void main() {
    float edgeDist = abs(vV);
    float fill = 1.0 - edgeDist;
    float edge = smoothstep(0.58, 1.0, edgeDist);
    float core = pow(fill, 11.0);

    // Progressive reveal travelling from the apex (aU = 1) down to the base.
    float front = 1.0 - uProgress;
    float reveal = smoothstep(front - 0.05, front + 0.012, vU);
    float drawing = step(0.0005, uProgress) * (1.0 - step(0.9995, uProgress));
    float tip = exp(-pow((vU - front) * 18.0, 2.0)) * drawing;
    // soften both ends of every band so nothing reads as cut tape
    float ends = smoothstep(0.0, 0.07, vU) * (1.0 - smoothstep(0.93, 1.0, vU));

    // Flowing comet pulses — each band has its own speed & phase.
    float flow = fract(vU * 1.7 - uTime * vSpeed * 0.05 + vSeed);
    float pulse = pow(flow, 18.0);
    float flow2 = fract(vU * 4.3 + uTime * vSpeed * 0.031 + vSeed * 2.71);
    pulse += pow(flow2, 30.0) * 0.55;
    float shimmer = 0.5 + 0.5 * sin(vU * 120.0 - uTime * 1.15 + vSeed * 6.2831);

    // Ice-blue light wave sweeping down the ribbon.
    float wave = exp(-pow((vU - (1.0 - uWave)) * 9.0, 2.0)) * uWaveStrength;

    float glow = fill * 0.21 + edge * 0.6 + core * 0.26 + pulse * 0.95 + tip * 1.2 + wave * 0.8;
    glow *= 0.92 + 0.08 * sin(uTime * 0.45);

    vec3 col = mix(vColorA * 0.55, vColorB, clamp(fill * 0.34 + pulse * 0.5, 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.968, 0.92), clamp(pulse * 0.18 + edge * 0.05, 0.0, 1.0));

    float alpha = reveal * ends * glow * uOpacity * vBright;
    gl_FragColor = vec4(col * (0.85 + 0.4 * shimmer), clamp(alpha, 0.0, 1.0));
  }
`;

/* ------------------------------------------------------------------ *
 * 2. Stardust — the main GPU particle system
 * ------------------------------------------------------------------ */
export const DUST_VERT = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aBurst;
  attribute vec3 aTarget;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  attribute vec3 aFlowDir;
  attribute float aSize;
  attribute float aPhase;
  attribute float aSeed;
  attribute float aType;
  attribute float aSpeed;
  attribute float aTwinkle;

  uniform float uTime;
  uniform float uBurst;
  uniform float uForm;
  uniform float uOpacity;
  uniform float uProjScale;
  uniform float uSizeScale;
  uniform float uWaveY;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  ${GLSL_COMMON}

  void main() {
    vec3 rest = aTarget;
    float t = uTime;

    // --- idle motion, one behaviour per particle family ---
    if (aType < 0.5) {
      // anchored to the wireframe
      rest += vec3(sin(t * 0.55 + aPhase * 6.283) * 0.016,
                   sin(t * 0.47 + aPhase * 11.0) * 0.022,
                   cos(t * 0.52 + aPhase * 6.283) * 0.016);
    } else if (aType < 1.5) {
      // slow free float
      rest += vec3(sin(t * 0.29 + aPhase * 6.283) * 0.055,
                   sin(t * 0.42 + aPhase * 4.1) * 0.075,
                   cos(t * 0.31 + aPhase * 5.3) * 0.055);
      rest.xz = rot2(rest.xz, sin(t * 0.06 + aPhase * 6.283) * 0.045);
    } else if (aType < 2.5) {
      // travelling along a ribbon
      float s = sin(t * 0.5 * aSpeed + aPhase * 6.283);
      rest += aFlowDir * s * 0.34;
      rest.y += sin(t * 0.5 * aSpeed + aPhase * 6.283) * 0.05;
    } else if (aType < 3.5) {
      // rising from the base, converging toward the axis
      float ph = fract(t * 0.045 * aSpeed + aPhase);
      rest.y += ph * 1.65;
      rest.xz *= 1.0 - ph * 0.34;
      rest.xz = rot2(rest.xz, ph * 0.55);
    } else {
      // halo orbiting just outside the silhouette
      rest.xz = rot2(rest.xz * 1.1, t * 0.035 * aSpeed + aPhase * 6.283);
      rest.y += sin(t * 0.3 + aPhase * 9.0) * 0.12;
    }

    // --- gift-box burst -> tree formation ---
    vec3 burstPos = aStart + aBurst * uBurst;
    float swirl = sin(3.14159 * clamp(uForm, 0.0, 1.0)) * 0.6;
    burstPos.xz = rot2(burstPos.xz, swirl * (0.6 + aSpeed * 0.5));

    vec3 pos = mix(burstPos, rest, smoothstep(0.0, 1.0, uForm));

    // --- twinkle + star wave highlight ---
    float twinkle = 0.68 + 0.32 * sin(t * 2.1 + aPhase * 18.85);
    float sparkle = pow(max(0.0, sin(t * 0.9 + aPhase * 33.0)), 26.0) * aTwinkle;
    float wave = exp(-pow((rest.y - uWaveY) * 1.7, 2.0));

    vColor = mix(aColorA, aColorB, clamp(0.5 + 0.5 * sin(t * 0.6 + aSeed * 6.283), 0.0, 1.0));
    vColor += vec3(0.25, 0.16, 0.05) * sparkle;
    vAlpha = uOpacity * (0.55 + 0.45 * twinkle + sparkle * 1.2) * (1.0 + 2.6 * wave);
    vFlare = twinkle + sparkle * 2.0 + wave * 1.5;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uSizeScale * uProjScale / max(0.4, -mv.z), 1.0, 18.0);
  }
`;

export const DUST_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vFlare;

  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    if (d > 1.0) discard;
    float core = smoothstep(1.0, 0.0, d);
    float glow = pow(core, 2.4);
    float halo = pow(core, 0.7) * 0.45;
    float a = (glow + halo) * vAlpha;
    gl_FragColor = vec4(vColor * (0.9 + vFlare * 0.7), a);
  }
`;

/* ------------------------------------------------------------------ *
 * 3. Crystal (gift box body, lid, star blades)
 * ------------------------------------------------------------------ */
export const CRYSTAL_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying vec3 vLocal;

  void main() {
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const CRYSTAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uEnergy;
  uniform float uOpacity;
  uniform float uCrystal;
  uniform vec3 uDeep;
  uniform vec3 uAurora;
  uniform vec3 uIce;
  uniform vec3 uPearl;
  uniform vec3 uGold;

  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying vec3 vLocal;

  ${GLSL_COMMON}

  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 N = normalize(vNormalW);
    float facing = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fres = pow(1.0 - facing, 3.0);

    vec3 flowP = vWorld * 1.55 + vec3(0.0, -uTime * 0.22, uTime * 0.06);
    float n = noise3(flowP) * 0.62 + noise3(flowP * 2.35 + 11.0) * 0.38;
    float bands = smoothstep(0.40, 0.92, n);
    float veins = smoothstep(0.66, 1.0, sin(vWorld.y * 15.0 + n * 5.5 + uTime * 0.85) * 0.5 + 0.5);
    float facet = pow(0.5 + 0.5 * sin(vLocal.y * 26.0 + vLocal.x * 17.0 + uTime * 0.4), 3.0);

    vec3 col = mix(uDeep * 0.5, uAurora * 1.05, 0.34 + 0.5 * n);
    col += uIce * fres * 1.5;
    col += uPearl * smoothstep(0.4, 1.0, fres) * 1.15;
    col += uAurora * bands * (0.12 + uEnergy * 0.28);
    col += uIce * veins * uEnergy * 0.3;
    col += uPearl * facet * uCrystal * 0.28;
    col += uGold * pow(veins, 2.0) * uEnergy * 0.12;

    float alpha = (0.3 + fres * 0.55 + smoothstep(0.4, 1.0, fres) * 0.3 + bands * 0.08 * uEnergy) * uOpacity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

/* ------------------------------------------------------------------ *
 * 3b. Satin metal — the silver ribbon and champagne gold accents.
 * Three.js PBR metals go black without a studio environment, so this
 * lightweight fresnel metal keeps the brand palette under full control.
 * ------------------------------------------------------------------ */
export const METAL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform vec3 uHighlight;

  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying vec3 vLocal;

  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 N = normalize(vNormalW);
    float facing = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fres = pow(1.0 - facing, 2.2);
    float band = 0.5 + 0.5 * sin(vLocal.y * 26.0 + vLocal.x * 8.0 + uTime * 0.25);

    vec3 col = uColor * (0.72 + 0.28 * band);
    col += uHighlight * fres * 1.5;
    col += uHighlight * pow(facing, 7.0) * 0.3;

    float alpha = (0.82 + fres * 0.18) * uOpacity;
    gl_FragColor = vec4(col, alpha);
  }
`;

/* ------------------------------------------------------------------ *
 * 4. Energy column bursting out of the gift box
 * ------------------------------------------------------------------ */
export const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const BEAM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uInner;
  uniform vec3 uOuter;

  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  ${GLSL_COMMON}

  void main() {
    float v = vUv.y;
    vec3 V = normalize(cameraPosition - vWorld);
    float rim = pow(1.0 - clamp(abs(dot(normalize(vNormalW), V)), 0.0, 1.0), 1.6);

    float fade = smoothstep(0.0, 0.22, v) * (1.0 - smoothstep(0.45, 1.0, v));
    float flow = 0.72 + 0.28 * sin(v * 26.0 - uTime * 7.0 + vUv.x * 18.0);
    float streak = 0.55 + 0.45 * pow(noise3(vec3(vUv.x * 6.0, v * 9.0 - uTime * 1.6, uTime * 0.2)), 1.5);

    vec3 col = mix(uInner, uOuter, smoothstep(0.0, 0.8, v));
    float a = fade * (0.25 + rim * 1.15) * flow * streak * uOpacity;
    gl_FragColor = vec4(col * 1.9, a);
  }
`;

/* ------------------------------------------------------------------ *
 * 5. Crystal star flare (camera facing)
 * ------------------------------------------------------------------ */
export const FLARE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const FLARE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uLit;
  uniform vec3 uInner;
  uniform vec3 uOuter;

  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);

    float breathe = 0.92 + 0.08 * sin(uTime * 1.4);
    float spikes8 = pow(abs(cos(ang * 4.0)), 42.0);
    float spikes4 = pow(abs(cos(ang)), 96.0);
    float core = exp(-r * r * 42.0);
    float halo = pow(max(0.0, 1.0 - r), 6.5) * 0.5;
    float rays = (spikes8 * 0.62 + spikes4 * 1.35) * pow(max(0.0, 1.0 - r), 2.1);

    float a = (core * 4.2 + halo * 0.8 + rays * 2.3) * uLit * breathe;
    vec3 col = mix(uOuter, uInner, clamp(core * 1.6 + rays * 0.6, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.35, clamp(a, 0.0, 1.0));
  }
`;

/* ------------------------------------------------------------------ *
 * 5b. Crystal star body — additive so every facet reads as light.
 * ------------------------------------------------------------------ */
export const STAR_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uLit;
  uniform vec3 uIce;
  uniform vec3 uPearl;
  uniform vec3 uGold;

  varying vec3 vNormalW;
  varying vec3 vWorld;
  varying vec3 vLocal;

  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 N = normalize(vNormalW);
    float facing = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fres = pow(1.0 - facing, 1.8);
    float facet = 0.5 + 0.5 * sin(vLocal.x * 44.0 + vLocal.y * 27.0 + uTime * 0.3);

    vec3 col = mix(uIce * 0.45, uPearl, 0.3 + fres * 0.7);
    col += uIce * fres * 1.3;
    col += uPearl * pow(fres, 3.0) * 1.0;
    col += uGold * facet * 0.12;

    float alpha = (0.28 + fres * 0.85 + facet * 0.14) * uLit;
    gl_FragColor = vec4(col * 1.15, clamp(alpha, 0.0, 1.0));
  }
`;

/* ------------------------------------------------------------------ *
 * 6. Sky dome — midnight gradient + soft central halo + faint aurora
 * ------------------------------------------------------------------ */
export const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uBottom;
  uniform vec3 uHalo;
  uniform float uHaloStrength;
  uniform float uTime;

  varying vec3 vDir;

  ${GLSL_COMMON}

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 col = mix(uBottom, uTop, pow(h, 0.85));

    // soft radial halo behind the artwork (screen centre, slightly low)
    float halo = pow(max(0.0, dot(d, normalize(vec3(0.0, -0.06, 1.0)))), 5.0);
    col += uHalo * halo * uHaloStrength;

    // barely-there aurora veil
    float aur = fbm2(vec2(d.x * 2.2 + uTime * 0.012, d.y * 3.4 - uTime * 0.008));
    aur *= smoothstep(0.16, 0.6, d.y) * 0.5;
    col += mix(vec3(0.03, 0.14, 0.32), vec3(0.05, 0.30, 0.30), aur) * aur * 0.55;

    // subtle blue vignette toward the horizon
    col *= 1.0 - 0.35 * pow(1.0 - h, 2.5);

    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ------------------------------------------------------------------ *
 * 7. Aurora curtain plane (kept extremely subtle)
 * ------------------------------------------------------------------ */
export const CURTAIN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const CURTAIN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColA;
  uniform vec3 uColB;
  varying vec2 vUv;

  ${GLSL_COMMON}

  void main() {
    vec2 uv = vUv;
    float n = fbm2(vec2(uv.x * 2.6 + uTime * 0.018, uv.y * 1.1 - uTime * 0.006));
    float band = sin(uv.x * 3.1 + n * 3.0 + uTime * 0.1) * 0.5 + 0.5;
    float vert = smoothstep(0.0, 0.42, uv.y) * (1.0 - smoothstep(0.4, 1.0, uv.y));
    float curtain = pow(band, 2.4) * vert;
    vec3 col = mix(uColA, uColB, band * 0.8);
    gl_FragColor = vec4(col, curtain * uOpacity);
  }
`;

/* ------------------------------------------------------------------ *
 * 8. Background star field
 * ------------------------------------------------------------------ */
export const STARFIELD_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uOpacity;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float tw = 0.45 + 0.55 * sin(uTime * 0.7 + aPhase * 6.283);
    tw = tw * tw;
    vAlpha = (0.25 + 0.75 * tw) * uOpacity;
    vColor = aColor;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

export const STARFIELD_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q) * 2.0;
    if (d > 1.0) discard;
    float core = smoothstep(1.0, 0.05, d);
    float a = pow(core, 2.0) * vAlpha;
    gl_FragColor = vec4(vColor, a);
  }
`;
