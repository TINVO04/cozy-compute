import { Link } from 'react-router';

/** Same self-contained, attributed LPC demo served by Vite and the local art server. */
export default function CharacterLab() {
  return (
    <main style={{ height: '100dvh', display: 'flex', flexDirection: 'column', background: '#101923' }}>
      <nav aria-label="Điều hướng bản thử" style={{ padding: '12px 24px' }}>
        <Link to="/" style={{ color: '#b6f4d3' }}>
          ← Về game
        </Link>
      </nav>
      <iframe
        title="Phòng Thử Trang Phục — xem thân nền và trang phục"
        src="/lpc/index.html"
        style={{ width: '100%', flex: 1, minHeight: 0, border: 0 }}
      />
    </main>
  );
}
