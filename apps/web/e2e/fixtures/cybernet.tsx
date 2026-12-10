import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Me } from '../../src/lib/api';
import { useUi } from '../../src/lib/store';
import { CyberNetPcPanel } from '../../src/screens/panels/CyberNetPcPanel';
import '../../src/styles.css';
import '../../src/styles/mobile.css';

useUi.setState({ muted: true, reducedMotion: false, cyberStation: 'VIP 01', cyberIntent: null });

const qc = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

const MOCK_ME = {
  id: 'u-cyber-1',
  displayName: 'Tín Esports',
  balances: { coin: 4850, fame: 240 },
} as unknown as Me;

function Fixture() {
  const [open, setOpen] = useState(true);
  return (
    <QueryClientProvider client={qc}>
      {open ? (
        <CyberNetPcPanel me={MOCK_ME} onClose={() => setOpen(false)} />
      ) : (
        <button type="button" onClick={() => setOpen(true)}>
          Mở lại máy VIP 01
        </button>
      )}
    </QueryClientProvider>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
