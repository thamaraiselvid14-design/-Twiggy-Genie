import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';

export default function ThemeToggle({ variant = 'default', showLabel = false }) {
  const { isDark, toggleTheme } = useTheme();

  const label = isDark ? 'Light Mode' : 'Dark Mode';
  const ariaLabel = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';

  const variantClasses =
    variant === 'dark'
      ? 'border-white/15 bg-white/10 hover:bg-white/20 text-white'
      : 'border-theme-subtle bg-theme-surface hover:bg-theme-surface-muted text-theme-ink';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition shrink-0 ${variantClasses}`}
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-brand-amber" />
      ) : (
        <Moon className="h-4 w-4 text-brand-orange" />
      )}
      {showLabel && <span>{label}</span>}
    </button>
  );
}
