import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { toast, useToasts } from '@/store/toast';

/** Registers the service worker and offers updates without forcing a reload mid-session. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(err) {
      console.error('Service worker registration failed', err);
    },
  });
  useEffect(() => {
    if (offlineReady) {
      toast('WindowEscape is ready to work offline.', 'success');
      setOfflineReady(false);
    }
  }, [offlineReady, setOfflineReady]);
  useEffect(() => {
    if (needRefresh) useToasts.getState().push({ text: 'A new version is available.', tone: 'info', action: { label: 'Update', run: () => void updateServiceWorker(true) } }, 0);
  }, [needRefresh, updateServiceWorker]);
  return null;
}
