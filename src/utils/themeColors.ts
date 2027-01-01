/** Colour sums for the theme: light or dark, lighter and darker shades, readable text on a colour. */

export type ThemeType = 'dark' | 'light';

/** "#abc" and "#aabbcc" -> [r, g, b]. Null for anything else, such as a colour that is being typed. */
function parseHex(color: string): [number, number, number] | null {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
  return [0, 2, 4].map(start => parseInt(full.slice(start, start + 2), 16)) as [number, number, number];
}

/** Relative luminance (WCAG): 0 is black, 1 is white. */
function luminance(color: string): number | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  const [r, g, b] = rgb.map(value => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The mode that suits a background. At this luminance black and white text have the same contrast. */
export function modeOf(background: string): ThemeType | null {
  const value = luminance(background);
  return value === null ? null : value > 0.179 ? 'light' : 'dark';
}

/** Text on a filled button. White stays while it is readable (3:1), because the accent colours are made for it. */
export function textOn(color: string): string {
  const value = luminance(color);
  return value !== null && 1.05 / (value + 0.05) < 3 ? '#000000' : '#ffffff';
}

export function shade(color: string, amount: number): string {
  const rgb = parseHex(color) ?? [0, 0, 0];
  return `#${rgb.map(value => Math.min(Math.max(value + amount, 0), 255).toString(16).padStart(2, '0')).join('')}`;
}

export const withAlpha = (color: string, alpha: number): string => `rgba(${(parseHex(color) ?? [0, 0, 0]).join(', ')}, ${alpha})`;
