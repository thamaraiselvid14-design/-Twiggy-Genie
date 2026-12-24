/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          orange: 'var(--brand-primary)',
          amber: 'var(--brand-secondary)',
          cream: 'var(--bg-app)',
          surface: 'var(--bg-surface)',
          ink: 'var(--text-primary)',
          muted: 'var(--text-muted)',
          dark: 'var(--bg-rail)',
          'dark-soft': 'var(--bg-surface-muted)',
        },
        ai: {
          purple: 'var(--ai-accent)',
          glow: 'var(--ai-accent-soft)',
          border: 'var(--ai-border)',
        },
        theme: {
          app: 'var(--bg-app)',
          rail: 'var(--bg-rail)',
          surface: 'var(--bg-surface)',
          'surface-muted': 'var(--bg-surface-muted)',
          elevated: 'var(--bg-elevated)',
          ink: 'var(--text-primary)',
          secondary: 'var(--text-secondary)',
          muted: 'var(--text-muted)',
          subtle: 'var(--border-subtle)',
          strong: 'var(--border-strong)',
          'accent-soft': 'var(--accent-soft)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        glow: '0 20px 50px -20px rgba(255, 107, 26, 0.42)',
        'ai-glow': '0 0 36px -10px rgba(139, 92, 246, 0.45)',
      },
    },
  },
  plugins: [],
};
