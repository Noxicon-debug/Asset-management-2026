"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useTheme } from 'next-themes';
import {
  AppSettings,
  AppSettingsUpdateInput,
  DEFAULT_APP_SETTINGS,
  darkenHex,
  normalizeAppSettings,
} from '@/lib/app-settings';

type UploadTarget = 'logo' | 'background' | 'favicon' | 'generic';

type AppSettingsContextType = {
  settings: AppSettings;
  isLoading: boolean;
  isSaving: boolean;
  refreshSettings: () => Promise<void>;
  saveSettings: (payload: AppSettingsUpdateInput) => Promise<{ ok: boolean; error?: string }>;
  uploadAsset: (
    file: File,
    target: UploadTarget
  ) => Promise<{ ok: boolean; url?: string; error?: string }>;
};

const AppSettingsContext = createContext<AppSettingsContextType | null>(null);

const radiusMap = {
  sm: '0.45rem',
  md: '0.625rem',
  lg: '0.9rem',
} as const;

const getBearerAuthHeader = (): Record<string, string> => {
  if (typeof window === 'undefined') return {};
  const token = window.localStorage.getItem('bearer_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const hasBearerToken = () => {
  if (typeof window === 'undefined') return false;
  return !!window.localStorage.getItem('bearer_token');
};

const applySettingsToRoot = (settings: AppSettings) => {
  const root = document.documentElement;
  const gradientFrom = settings.backgroundGradientFrom || DEFAULT_APP_SETTINGS.backgroundGradientFrom;
  const gradientTo =
    settings.backgroundMode === 'solid'
      ? gradientFrom
      : settings.backgroundGradientTo || DEFAULT_APP_SETTINGS.backgroundGradientTo;
  const hasImageBackground =
    settings.backgroundMode === 'image' && !!settings.backgroundImageUrl;
  const overlayOpacity = hasImageBackground
    ? Math.min(1, Math.max(0, settings.backgroundOverlayOpacity / 100))
    : 0;

  root.style.setProperty('--ms5-green', settings.accentColor);
  root.style.setProperty('--ms5-green-dark', darkenHex(settings.accentColor));
  root.style.setProperty('--app-accent-color', settings.accentColor);
  root.style.setProperty('--app-bg-gradient-from', gradientFrom);
  root.style.setProperty('--app-bg-gradient-to', gradientTo);
  root.style.setProperty(
    '--app-bg-image',
    hasImageBackground ? `url("${settings.backgroundImageUrl}")` : 'none'
  );
  root.style.setProperty('--app-bg-overlay-opacity', `${overlayOpacity}`);
  root.style.setProperty('--radius', radiusMap[settings.radius] ?? radiusMap.md);
  root.setAttribute('data-density', settings.density);
  root.lang = settings.locale || 'en';

  if (settings.faviconUrl) {
    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = settings.faviconUrl;
  }
};

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const { setTheme } = useTheme();

  const refreshSettings = useCallback(async () => {
    setIsLoading(true);
    try {
      const adminResponse = await fetch('/api/settings/admin', {
        headers: hasBearerToken() ? getBearerAuthHeader() : undefined,
      });

      if (adminResponse.ok) {
        const payload = await adminResponse.json();
        setSettings(normalizeAppSettings(payload));
        return;
      }

      const publicResponse = await fetch('/api/settings');
      if (!publicResponse.ok) throw new Error('Failed to fetch settings');
      const payload = await publicResponse.json();
      setSettings(normalizeAppSettings(payload));
    } catch (error) {
      console.error('refreshSettings error:', error);
      setSettings(DEFAULT_APP_SETTINGS);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const saveSettings = useCallback(async (payload: AppSettingsUpdateInput) => {
    setIsSaving(true);
    try {
      const response = await fetch('/api/settings/admin', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...getBearerAuthHeader(),
        },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) {
        return {
          ok: false,
          error:
            body?.error ||
            (Array.isArray(body?.details) ? body.details.join(', ') : 'Failed to save settings'),
        };
      }
      setSettings(normalizeAppSettings(body));
      return { ok: true };
    } catch (error) {
      console.error('saveSettings error:', error);
      return { ok: false, error: 'Failed to save settings' };
    } finally {
      setIsSaving(false);
    }
  }, []);

  const uploadAsset = useCallback(async (file: File, target: UploadTarget) => {
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('target', target);
      const response = await fetch('/api/settings/upload', {
        method: 'POST',
        headers: getBearerAuthHeader(),
        body: formData,
      });
      const body = await response.json();
      if (!response.ok || typeof body?.url !== 'string') {
        return { ok: false, error: body?.error || 'Upload failed' };
      }
      return { ok: true, url: body.url };
    } catch (error) {
      console.error('uploadAsset error:', error);
      return { ok: false, error: 'Upload failed' };
    }
  }, []);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    applySettingsToRoot(settings);
    setTheme(settings.themeMode);
  }, [settings, setTheme]);

  const value = useMemo<AppSettingsContextType>(
    () => ({
      settings,
      isLoading,
      isSaving,
      refreshSettings,
      saveSettings,
      uploadAsset,
    }),
    [settings, isLoading, isSaving, refreshSettings, saveSettings, uploadAsset]
  );

  return <AppSettingsContext.Provider value={value}>{children}</AppSettingsContext.Provider>;
}

export function useAppSettings() {
  const context = useContext(AppSettingsContext);
  if (!context) {
    throw new Error('useAppSettings must be used within AppSettingsProvider');
  }
  return context;
}
