import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          700: 'rgb(var(--forest-700-rgb) / <alpha-value>)',
          800: 'rgb(var(--forest-800-rgb) / <alpha-value>)',
          900: 'rgb(var(--forest-900-rgb) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent-text-rgb) / <alpha-value>)',
          soft: 'rgb(var(--accent-soft-rgb) / <alpha-value>)',
          border: 'rgb(var(--accent-border-rgb) / <alpha-value>)',
        },
        mint: {
          50: 'rgb(var(--mint-50-rgb) / <alpha-value>)',
          100: 'rgb(var(--mint-100-rgb) / <alpha-value>)',
          300: 'rgb(var(--mint-300-rgb) / <alpha-value>)',
          500: 'rgb(var(--mint-500-rgb) / <alpha-value>)',
        },
        canvas: 'rgb(var(--bg-canvas-rgb) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface-rgb) / <alpha-value>)',
        subtle: 'rgb(var(--bg-subtle-rgb) / <alpha-value>)',
        elevated: 'rgb(var(--bg-elevated-rgb) / <alpha-value>)',
        ink: {
          DEFAULT: 'rgb(var(--text-ink-rgb) / <alpha-value>)',
          muted: 'rgb(var(--text-muted-rgb) / <alpha-value>)',
          subtle: 'rgb(var(--text-subtle-rgb) / <alpha-value>)',
        },
        line: {
          DEFAULT: 'rgb(var(--border-line-rgb) / <alpha-value>)',
          strong: 'rgb(var(--border-strong-rgb) / <alpha-value>)',
        },
        track: 'rgb(var(--track-rgb) / <alpha-value>)',
        caution: {
          DEFAULT: 'rgb(var(--caution-rgb) / <alpha-value>)',
          ink: 'rgb(var(--caution-ink-rgb) / <alpha-value>)',
          bg: 'rgb(var(--caution-bg-rgb) / <alpha-value>)',
          border: 'rgb(var(--caution-border-rgb) / <alpha-value>)',
        },
        danger: {
          DEFAULT: 'rgb(var(--danger-rgb) / <alpha-value>)',
          ink: 'rgb(var(--danger-ink-rgb) / <alpha-value>)',
          bg: 'rgb(var(--danger-bg-rgb) / <alpha-value>)',
          border: 'rgb(var(--danger-border-rgb) / <alpha-value>)',
        },
      },
      fontFamily: {
        display: ['"Fraunces"', '"Noto Sans Devanagari"', '"Noto Sans Bengali"', 'Georgia', 'serif'],
        sans: ['"Inter"', '"Noto Sans Devanagari"', '"Noto Sans Bengali"', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '14px',
        tile: '16px',
      },
      boxShadow: {
        soft: 'var(--shadow-soft)',
        elevated: 'var(--shadow-elevated)',
      },
    },
  },
  plugins: [],
};

export default config;
