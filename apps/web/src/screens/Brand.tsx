export function Brand({ light }: { light?: boolean }) {
  return (
    <div className={light ? 'brand brand--light' : 'brand'}>
      <div className="brand-mark-wrap">
        <svg className="brand-mark" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
          <rect width="16" height="16" rx="3" fill={light ? '#6a5fc0' : '#4b3f8f'} />
          <rect x="4" y="4" width="8" height="6" fill="#f7f3ec" />
          <rect x="3" y="5" width="1" height="4" fill="#f7f3ec" />
          <rect x="12" y="5" width="1" height="4" fill="#f7f3ec" />
          <rect x="6" y="6" width="1" height="2" fill="#4b3f8f" />
          <rect x="9" y="6" width="1" height="2" fill="#4b3f8f" />
          <rect x="5" y="11" width="6" height="2" fill="#e6b84a" />
        </svg>
        <span className="brand-live-dot" aria-hidden="true" />
      </div>
      <div className="brand-text">
        <span className="brand-name">Cozy Biên Hòa</span>
        <span className="brand-sub">Social Life MMO</span>
      </div>
    </div>
  );
}
