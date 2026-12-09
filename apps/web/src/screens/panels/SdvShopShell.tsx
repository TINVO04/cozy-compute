import type { ReactNode } from 'react';
import './sdv-shop.css';

export function SdvShopFrame({
  icon,
  title,
  headTabs,
  wallets,
  subBar,
  footer,
  ariaLabel,
  children,
}: {
  icon?: ReactNode;
  title: string;
  headTabs?: ReactNode;
  wallets?: ReactNode;
  subBar?: ReactNode;
  footer?: ReactNode;
  ariaLabel?: string;
  children: ReactNode;
}) {
  return (
    <section className="sdv-shop" aria-label={ariaLabel ?? title}>
      <header className="sdv-shop-head">
        <div className="sdv-shop-head-left">
          <div className="sdv-shop-brand">
            {icon ? (
              <span className="sdv-shop-crest" aria-hidden="true">
                {icon}
              </span>
            ) : null}
            <h2 className="sdv-shop-title">{title}</h2>
          </div>
          {headTabs}
        </div>
        {wallets ? <div className="sdv-wallets">{wallets}</div> : null}
      </header>

      {subBar ? <div className="sdv-shop-bar">{subBar}</div> : null}

      <div className="sdv-ledger-scroll">{children}</div>

      {footer ? <footer className="sdv-shop-foot">{footer}</footer> : null}
    </section>
  );
}

export function SdvQtyStepper({
  value,
  max,
  presets,
  disabled = false,
  ariaLabel,
  onChange,
}: {
  value: number;
  max: number;
  presets?: ReadonlyArray<{ label: string; value: number }>;
  disabled?: boolean;
  ariaLabel: string;
  onChange: (next: number) => void;
}) {
  const clamp = (n: number) => Math.max(1, Math.min(Math.max(1, max), n));
  return (
    <div className="sdv-qty" role="group" aria-label={ariaLabel}>
      <button
        type="button"
        className="sdv-qty-btn"
        disabled={disabled || value <= 1}
        aria-label={`Giảm ${ariaLabel}`}
        onClick={() => onChange(clamp(value - 1))}
      >
        −
      </button>
      <span className="sdv-qty-val tabular">{disabled ? 0 : value}</span>
      <button
        type="button"
        className="sdv-qty-btn"
        disabled={disabled || value >= max}
        aria-label={`Tăng ${ariaLabel}`}
        onClick={() => onChange(clamp(value + 1))}
      >
        +
      </button>
      {presets?.map((p) => (
        <button
          key={p.label}
          type="button"
          className="sdv-qty-btn"
          disabled={disabled}
          onClick={() => onChange(clamp(p.value))}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

export function SdvShopBtn({
  variant = 'buy',
  size = 'sm',
  block = false,
  loading = false,
  disabled = false,
  title,
  onClick,
  children,
}: {
  variant?: 'buy' | 'equip' | 'reward' | 'secondary' | 'ghost';
  size?: 'sm' | 'xs';
  block?: boolean;
  loading?: boolean;
  disabled?: boolean;
  title?: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`sdv-btn is-${variant} ${size === 'xs' ? 'is-xs' : ''} ${block ? 'is-block' : ''}`}
      disabled={disabled || loading}
      title={title}
      onClick={onClick}
    >
      {loading ? 'Đang xử lý…' : children}
    </button>
  );
}
