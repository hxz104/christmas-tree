import { Color } from 'three';

/**
 * Single source of truth for the AURORA CHRISTMAS palette.
 * 70% deep blues / ice blues · 20% silver-white · 10% champagne gold.
 */
export const HEX = {
  midnight: '#06152E',
  deepOcean: '#102B50',
  aurora: '#2678D8',
  glacial: '#65E8E1',
  ice: '#A9E8FF',
  pearl: '#F2FAFF',
  gold: '#F2D18C',
};

export const COLOR = Object.fromEntries(
  Object.entries(HEX).map(([key, value]) => [key, new Color(value)])
);

/** Clone a palette colour (safe to mutate / tween). */
export const c = (name) => COLOR[name].clone();

/** Palette colour as a normalised [r, g, b] triple, optionally scaled. */
export const rgb = (name, mul = 1) => [
  COLOR[name].r * mul,
  COLOR[name].g * mul,
  COLOR[name].b * mul,
];

/** Palette colour as a css string, optionally with alpha. */
export const css = (name, alpha = 1) =>
  `rgba(${Math.round(COLOR[name].r * 255)}, ${Math.round(COLOR[name].g * 255)}, ${Math.round(
    COLOR[name].b * 255
  )}, ${alpha})`;

/** Weighted particle colour picker — keeps the art direction on-model. */
export function particleTint(rand) {
  const r = rand();
  if (r < 0.5) return 'ice';
  if (r < 0.7) return 'glacial';
  if (r < 0.86) return 'pearl';
  if (r < 0.95) return 'aurora';
  return 'gold';
}
