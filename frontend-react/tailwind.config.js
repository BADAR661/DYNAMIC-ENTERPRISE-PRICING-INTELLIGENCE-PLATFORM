/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        page: 'rgb(var(--bg-page) / <alpha-value>)',
        sidebar: 'rgb(var(--bg-sidebar) / <alpha-value>)',
        panel: 'rgb(var(--bg-panel) / <alpha-value>)',
        'panel-elevated': 'rgb(var(--bg-elevated) / <alpha-value>)',
        border: 'rgb(var(--border-hairline) / <alpha-value>)',
        'input-border': 'rgb(var(--border-input) / <alpha-value>)',
        gridline: 'rgb(var(--gridline) / <alpha-value>)',
        skeleton: 'rgb(var(--skeleton) / <alpha-value>)',
        'bar-muted': 'rgb(var(--bar-muted) / <alpha-value>)',
        ink: 'rgb(var(--text-ink) / <alpha-value>)',
        'ink-2': 'rgb(var(--text-ink-2) / <alpha-value>)',
        'ink-3': 'rgb(var(--text-ink-3) / <alpha-value>)',
        accent: 'rgb(var(--accent) / <alpha-value>)',
        'chart-blue': 'rgb(var(--chart-blue) / <alpha-value>)',
        'chart-green': 'rgb(var(--chart-green) / <alpha-value>)',
        positive: 'rgb(var(--positive) / <alpha-value>)',
        warning: 'rgb(var(--warning) / <alpha-value>)',
        danger: 'rgb(var(--danger) / <alpha-value>)',
      },
      fontFamily: {
        sans: [
          '"Plus Jakarta Sans"',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        mono: [
          '"JetBrains Mono"',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'monospace',
        ],
      },
      borderRadius: {
        DEFAULT: '8px',
        sm: '6px',
        md: '8px',
        lg: '12px',
        xl: '14px',
      },
      boxShadow: {
        card: '0 1px 3px rgba(16, 24, 40, 0.05), 0 1px 2px rgba(16, 24, 40, 0.03)',
        popover: '0 10px 25px -5px rgba(16, 24, 40, 0.14)',
      },
    },
  },
  plugins: [],
};
