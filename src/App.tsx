import { useEffect } from 'react';
import { AnalyticsDashboard } from './components/analytics/AnalyticsDashboard';
import { CustomSessionBuilder } from './components/builder/CustomSessionBuilder';
import { HomeHub } from './components/hub/HomeHub';
import { SessionRunner } from './components/session/SessionRunner';
import { useAppStore } from './store/useAppStore';

export function App() {
  const view = useAppStore((s) => s.view);
  const builderOpen = useAppStore((s) => s.builderOpen);
  const analyticsOpen = useAppStore((s) => s.analyticsOpen);
  const setBuilderOpen = useAppStore((s) => s.setBuilderOpen);
  const setAnalyticsOpen = useAppStore((s) => s.setAnalyticsOpen);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (builderOpen) setBuilderOpen(false);
        if (analyticsOpen) setAnalyticsOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [builderOpen, analyticsOpen, setBuilderOpen, setAnalyticsOpen]);

  return (
    <>
      {view === 'hub' ? <HomeHub /> : <SessionRunner />}
      <CustomSessionBuilder />
      <AnalyticsDashboard />
    </>
  );
}

export default App;
