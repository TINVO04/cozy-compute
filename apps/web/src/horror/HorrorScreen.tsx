import { useNavigate } from 'react-router';
import HorrorCanvas from './HorrorCanvas';

/**
 * Standalone route (`/horror`) for direct preview / visual QA (`/horror?preview=1` or `/horror?preview=1&coop=1`).
 * Regular Cozy Compute gameplay enters VietProDev Ca Đêm directly inside `GameScreen` via `net.goHorror()`.
 */
export default function HorrorScreen() {
  const navigate = useNavigate();
  const coopPreview =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('coop') === '1';
  return (
    <HorrorCanvas
      displayName="Nhân Viên Trực Ca"
      isPreview
      coopPreview={coopPreview}
      onExitToTown={() => navigate('/')}
    />
  );
}
