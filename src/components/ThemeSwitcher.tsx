import { Moon, Sun, SunMedium } from 'lucide-react';
import { THEME_OPTIONS, useTheme, type ThemeMode } from '../theme/ThemeContext';

function ThemeIcon({ mode, active }: { mode: ThemeMode; active: boolean }) {
  const iconClass = `h-3.5 w-3.5 shrink-0 ${active ? 'text-white' : 'text-[var(--ts-accent-soft)]'}`;
  if (mode === 'dark') return <Moon className={iconClass} aria-hidden="true" />;
  if (mode === 'light') return <Sun className={iconClass} aria-hidden="true" />;
  return <SunMedium className={iconClass} aria-hidden="true" />;
}

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();

  return (
    <div
      role="group"
      aria-label="Website color theme"
      className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--ts-border)] bg-[var(--ts-bg-surface)] p-0.5"
    >
      {THEME_OPTIONS.map((option) => {
        const isActive = theme === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => setTheme(option.id)}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ts-accent)] ${
              isActive
                ? 'bg-[var(--ts-accent)] text-white shadow-xs'
                : 'text-[var(--ts-text-secondary)] hover:bg-[var(--ts-bg-surface-hover)] hover:text-[var(--ts-text-heading)]'
            }`}
          >
            <ThemeIcon mode={option.id} active={isActive} />
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
