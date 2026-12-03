import animate from 'tailwindcss-animate';

// The combat tracker themes (fantasy/grimdark/cyberpunk/eldritch/parchment)
// recolor the UI by overriding "R G B" channel variables on a [data-theme]
// container. Wrapping the palette in rgb(var()/alpha) keeps every
// bg-slate-900/80 style utility working under Tailwind 3, while :root
// defaults (index.css) hold the stock Tailwind colors for the sound half
// of the app.
const slateChannels = (prefix) =>
  Object.fromEntries(
    [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step) => [
      step,
      `rgb(var(${prefix}-slate-${step}) / <alpha-value>)`,
    ])
  );

const amberChannels = (prefix) =>
  Object.fromEntries(
    [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step) => [
      step,
      `rgb(var(${prefix}-amber-${step}) / <alpha-value>)`,
    ])
  );

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        crimson: '#e11d48',
        slate: slateChannels('--c'),
        amber: amberChannels('--c'),
        rpg: {
          bg: '#0c0e14',
          panel: '#151922',
          surface: '#1c2230',
          border: '#2a3447',
          gold: '#eab308',
          goldHover: '#facc15',
          goldMuted: 'rgba(234, 179, 8, 0.15)',
          amber: '#f59e0b',
          crimson: '#e11d48',
          accent: '#38bdf8',
          emerald: '#10b981',
          purple: '#a855f7'
        }
      },
      boxShadow: {
        'glow-gold': '0 0 20px -3px rgba(234, 179, 8, 0.35)',
        'glow-crimson': '0 0 20px -3px rgba(225, 29, 72, 0.4)',
        'glow-blue': '0 0 20px -3px rgba(56, 189, 248, 0.35)',
      },
      keyframes: {
        'spin-slow': {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' },
        },
      },
      animation: {
        'spin-slow': 'spin-slow 4s linear infinite',
      }
    },
  },
  plugins: [animate],
}
