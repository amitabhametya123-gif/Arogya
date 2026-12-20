import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          700: '#1F5D3A',
          800: '#184A2E',
          900: '#123524',
        },
        mint: {
          50: '#EAF7F0',
          100: '#D4EFE0',
          300: '#A8E0C0',
          500: '#4DAA7A',
        },
        canvas: '#FAF8F3',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#25282A',
          muted: '#576065',
          subtle: '#6E777C',
        },
        line: '#E4E2D9',
        caution: {
          DEFAULT: '#F2C94C',
          ink: '#5E4300',
          bg: '#FDF6DC',
        },
        danger: {
          DEFAULT: '#D64545',
          ink: '#8C1F1F',
          bg: '#FDECEC',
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
