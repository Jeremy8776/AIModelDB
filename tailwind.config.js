/**
 * A colour from a theme variable that also works with an opacity ("bg-accent/10").
 * A plain 'var(--accent)' gives no CSS at all for such a class.
 */
const themed = name => `color-mix(in srgb, var(--${name}) calc(<alpha-value> * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
export default {
  // The dark styles follow the colours of the app, not the setting of Windows.
  darkMode: ['selector', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        accent: themed('accent'),
        'accent-hover': themed('accentHover'),
        'accent-dark': themed('accentDark'),
        bg: themed('bg'),
        'bg-card': themed('bgCard'),
        'bg-input': themed('bgInput'),
        'bg-elevated': themed('bgElevated'),
        border: themed('border'),
        'border-input': themed('borderInput'),
        text: themed('text'),
        'text-secondary': themed('textSecondary'),
        'text-subtle': themed('textSubtle'),
      },
      backgroundColor: {
        primary: themed('bg'),
        card: themed('bgCard'),
        input: themed('bgInput'),
      },
      borderColor: {
        DEFAULT: 'var(--border)',
        input: themed('borderInput'),
      },
      textColor: {
        DEFAULT: 'var(--text)',
        primary: themed('text'),
        secondary: themed('textSecondary'),
        subtle: themed('textSubtle'),
      },
    },
  },
  plugins: [],
};
