import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  type RecordAttemptInput,
  buildWeakSpotSession,
  createEmptyAnalytics,
  recordAttempt as recordAnalyticsAttempt,
} from '../engine/analytics';
import {
  DEFAULT_SETTINGS,
  normalizePianoOctaveSpan,
  normalizeSynthVoice,
} from '../engine/moduleCatalog';
import type {
  AnalyticsStore,
  ModuleId,
  PracticeSettings,
} from '../engine/types';

export interface AppState {
  view: 'hub' | 'practice';
  activePlaylist: ModuleId[];
  weakSpotFocus: boolean;
  settings: PracticeSettings;
  moduleOverrides: Partial<Record<ModuleId, Partial<PracticeSettings>>>;
  analytics: AnalyticsStore;

  // UI overlays
  drawerOpen: boolean;
  builderOpen: boolean;
  analyticsOpen: boolean;

  // Actions
  startModule: (moduleId: ModuleId, openDrawerOnStart?: boolean) => void;
  startCustomSession: (
    playlist: ModuleId[],
    customSettings?: Partial<PracticeSettings>,
  ) => void;
  startWeakSpotSession: () => void;
  returnToHub: () => void;
  updateSettings: (patch: Partial<PracticeSettings>) => void;
  updateModuleOverride: (
    moduleId: ModuleId,
    patch: Partial<PracticeSettings>,
  ) => void;
  recordAttempt: (input: RecordAttemptInput) => void;
  resetAnalytics: () => void;
  setDrawerOpen: (open: boolean) => void;
  setBuilderOpen: (open: boolean) => void;
  setAnalyticsOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      view: 'hub',
      activePlaylist: ['staff-note'],
      weakSpotFocus: false,
      settings: DEFAULT_SETTINGS,
      moduleOverrides: {},
      analytics: createEmptyAnalytics(),
      drawerOpen: false,
      builderOpen: false,
      analyticsOpen: false,

      startModule: (moduleId, openDrawerOnStart = false) =>
        set({
          view: 'practice',
          activePlaylist: [moduleId],
          weakSpotFocus: false,
          drawerOpen: openDrawerOnStart,
          builderOpen: false,
          analyticsOpen: false,
        }),

      startCustomSession: (playlist, customSettings) =>
        set((state) => ({
          view: 'practice',
          activePlaylist: playlist.length > 0 ? playlist : ['staff-note'],
          weakSpotFocus: false,
          settings: customSettings
            ? { ...state.settings, ...customSettings }
            : state.settings,
          builderOpen: false,
          drawerOpen: false,
          analyticsOpen: false,
        })),

      startWeakSpotSession: () => {
        const plan = buildWeakSpotSession(get().analytics);
        set((state) => ({
          view: 'practice',
          activePlaylist: plan.playlist,
          weakSpotFocus: true,
          settings: { ...state.settings, ...plan.settingsOverrides },
          analyticsOpen: false,
          builderOpen: false,
          drawerOpen: false,
        }));
      },

      returnToHub: () =>
        set({
          view: 'hub',
          drawerOpen: false,
        }),

      updateSettings: (patch) =>
        set((state) => ({
          settings: { ...state.settings, ...patch },
        })),

      updateModuleOverride: (moduleId, patch) =>
        set((state) => ({
          moduleOverrides: {
            ...state.moduleOverrides,
            [moduleId]: {
              ...(state.moduleOverrides[moduleId] ?? {}),
              ...patch,
            },
          },
        })),

      recordAttempt: (input) =>
        set((state) => ({
          analytics: recordAnalyticsAttempt(state.analytics, input),
        })),

      resetAnalytics: () =>
        set({
          analytics: createEmptyAnalytics(),
        }),

      setDrawerOpen: (open) => set({ drawerOpen: open }),
      setBuilderOpen: (open) => set({ builderOpen: open }),
      setAnalyticsOpen: (open) => set({ analyticsOpen: open }),
    }),
    {
      name: 'pianotrainer-store-v2',
      version: 2,
      storage: createJSONStorage(() => localStorage),
      migrate: (persistedState: unknown, version: number) => {
        if (!persistedState || typeof persistedState !== 'object') {
          return persistedState;
        }
        const state = persistedState as {
          settings?: Partial<PracticeSettings> & { synthVoice?: unknown; pianoOctaveSpan?: unknown };
          [key: string]: unknown;
        };
        const rawSettings = state.settings ?? {};
        const nextSettings: PracticeSettings = {
          ...DEFAULT_SETTINGS,
          ...rawSettings,
          synthVoice: normalizeSynthVoice(rawSettings.synthVoice),
          pianoOctaveSpan:
            version < 2
              ? 'full'
              : normalizePianoOctaveSpan(rawSettings.pianoOctaveSpan),
        };
        return {
          ...state,
          settings: nextSettings,
        };
      },
      partialize: (state) => ({
        settings: state.settings,
        moduleOverrides: state.moduleOverrides,
        analytics: state.analytics,
        activePlaylist: state.activePlaylist,
      }),
    },
  ),
);
