import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { ApiError } from './lib/api';
import { computeJitteredBackoff } from './lib/cooldown';
import { initDeviceRuntime } from './lib/device';
import { initMobileAudioUnlock } from './lib/sound';
import './styles.css';
import './screens/panels/panels-polish.css';
import './styles/mobile.css';

initDeviceRuntime();
initMobileAudioUnlock();

const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => {
        if (err instanceof ApiError) {
          if (err.status >= 400 && err.status < 500) return false;
          if (err.isRateLimited || err.isBlocked) return false;
        }
        return count < 2;
      },
      retryDelay: (attemptIndex) => computeJitteredBackoff(attemptIndex, 1000, 12_000),
      staleTime: 15_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchIntervalInBackground: false,
    },
    mutations: {
      retry: false,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
