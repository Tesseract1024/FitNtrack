export type ThemePreference = 'light' | 'dark' | 'system';

export interface UserSettings {
  theme: ThemePreference;
  compactMode: boolean;
  notifyCheckins: boolean;
  notifyWorkouts: boolean;
  notifyMessages: boolean;
  notifyHealthAlerts: boolean;
  notifyWeeklyDigest: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  timezone: string;
  units: 'metric' | 'imperial';
  defaultCheckinFrequency: 'WEEKLY' | 'MONTHLY';
  defaultRestSeconds: number;
  autoSaveDrafts: boolean;
}

const UI_PREFS_KEY = 'fitntrack:ui-prefs';

export function resolveTheme(theme: ThemePreference): 'light' | 'dark' {
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function applyThemePreferences(prefs: { theme: ThemePreference; compactMode?: boolean }) {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(prefs.theme);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.compact = prefs.compactMode ? 'true' : 'false';
  try {
    window.localStorage.setItem(
      UI_PREFS_KEY,
      JSON.stringify({ theme: prefs.theme, compactMode: Boolean(prefs.compactMode) }),
    );
  } catch {
    // Ignore storage errors in private mode.
  }
}

export function readCachedThemePreferences(): { theme: ThemePreference; compactMode: boolean } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { theme?: string; compactMode?: boolean };
    const theme: ThemePreference =
      parsed.theme === 'dark' || parsed.theme === 'system' ? parsed.theme : 'light';
    return { theme, compactMode: Boolean(parsed.compactMode) };
  } catch {
    return null;
  }
}
