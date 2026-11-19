/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        space: {
          bg: '#000000',
          surface: '#0b0d12',
          elevated: '#14171f',
        },
        nasa: {
          red: '#e4002b',
          redHover: '#c40025',
          blue: '#0b3d91',
          sky: '#1c64f2',
        },
        accent: {
          cyan: '#1c64f2',
          violet: '#e4002b',
          success: '#2e8540',
          warning: '#fdb81e',
          danger: '#e4002b',
        },
        ink: {
          primary: '#ffffff',
          muted: '#9aa0a6',
        },
      },
      fontFamily: {
        sans: ['Public Sans', 'Inter', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['DM Mono', 'JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      borderRadius: {
        xl: '0.375rem',
        '2xl': '0.5rem',
      },
      boxShadow: {
        glass: '0 8px 28px rgba(0, 0, 0, 0.65)',
        neon: '0 0 0 1px rgba(228, 0, 43, 0.45)',
      },
    },
  },
  plugins: [],
}
