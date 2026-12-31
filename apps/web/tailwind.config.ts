import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          700: 'rgb(var(--arogya-forest-700-rgb) / <alpha-value>)',
          800: 'rgb(var(--arogya-forest-800-rgb) / <alpha-value>)',
          900: 'rgb(var(--arogya-forest-900-rgb) / <alpha-value>)',
        },
        mint: {
          50: 'rgb(var(--arogya-mint-50-rgb) / <alpha-value>)',
          100: 'rgb(var(--arogya-mint-100-rgb) / <alpha-value>)',
          300: 'rgb(var(--arogya-mint-300-rgb) / <alpha-value>)',
          500: 'rgb(var(--arogya-mint-500-rgb) / <alpha-value>)',
        },
        canvas: 'rgb(var(--arogya-canvas-rgb) / <alpha-value>)',
        surface: 'rgb(var(--arogya-surface-rgb) / <alpha-value>)',
        ink: {
          DEFAULT: 'rgb(var(--arogya-ink-rgb) / <alpha-value>)',
          muted: 'rgb(var(--arogya-ink-muted-rgb) / <alpha-value>)',
          subtle: 'rgb(var(--arogya-ink-subtle-rgb) / <alpha-value>)',
        },
        line: 'rgb(var(--arogya-line-rgb) / <alpha-value>)',
        caution: {
          DEFAULT: 'rgb(var(--arogya-caution-rgb) / <alpha-value>)',
          ink: 'rgb(var(--arogya-caution-ink-rgb) / <alpha-value>)',
          bg: 'rgb(var(--arogya-caution-bg-rgb) / <alpha-value>)',
        },
        danger: {
          DEFAULT: 'rgb(var(--arogya-danger-rgb) / <alpha-value>)',
          ink: 'rgb(var(--arogya-danger-ink-rgb) / <alpha-value>)',
          bg: 'rgb(var(--arogya-danger-bg-rgb) / <alpha-value>)',
        },
      },
      fontFamily: {
        display: ['"Fraunces"', '"Noto Sans Devanagari"', '"Noto Sans Bengali"', 'Georgia', 'serif'],
        sans: ['"Inter"', '"Noto Sans Devanagari"', '"Noto Sans Bengali"', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '20px',
        tile: '24px',
      },
      boxShadow: {
        soft: '0 2px 12px rgba(18, 53, 36, 0.05)',
        elevated: '0 8px 28px rgba(18, 53, 36, 0.08)',
      },
    },
  },
  plugins: [],
};

export default config;
