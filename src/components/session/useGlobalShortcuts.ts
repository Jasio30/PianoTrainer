import { useEffect } from 'react';

export interface UseGlobalShortcutsOptions {
  view: 'hub' | 'practice';
  hasOpenOverlay: boolean;
  onCloseOverlay: () => void;
  onToggleHint: () => void;
  onReplayAudio: () => void;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'SELECT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
}

export function useGlobalShortcuts({
  view,
  hasOpenOverlay,
  onCloseOverlay,
  onToggleHint,
  onReplayAudio,
}: UseGlobalShortcutsOptions) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && hasOpenOverlay) {
        e.preventDefault();
        onCloseOverlay();
        return;
      }

      if (hasOpenOverlay || isEditable(e.target) || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (view === 'practice') {
        if (e.key === 'Tab') {
          e.preventDefault();
          onToggleHint();
        } else if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          onReplayAudio();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, hasOpenOverlay, onCloseOverlay, onToggleHint, onReplayAudio]);
}
