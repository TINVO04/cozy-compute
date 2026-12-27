import {
  bagEmpty,
  CAVE_RESOURCES,
  gemDef,
  GEM_ELEMENTS,
  type CaveBag,
  type CaveGem,
  type GemElement,
} from '@cozy/game-data';
import { Droplet, Flame, Moon, Mountain, Snowflake, Zap, type LucideIcon } from 'lucide-react';
import type { CSSProperties } from 'react';

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

export const ELEMENT_ICONS: Record<GemElement, LucideIcon> = {
  fire: Flame,
  ice: Snowflake,
  thunder: Zap,
  blood: Droplet,
  shadow: Moon,
  earth: Mountain,
};

export function GemMark({ gem, size = 15 }: { gem: CaveGem; size?: number }) {
  const { element } = gemDef(gem.id);
  const Icon = ELEMENT_ICONS[element];
  return (
    <span className="cave-gem" style={{ '--gem': GEM_ELEMENTS[element].color } as CSSProperties}>
      <Icon size={size} aria-hidden="true" />
      <i aria-hidden="true">{'•'.repeat(gem.level)}</i>
    </span>
  );
}

export function BagLine({ bag, label }: { bag: CaveBag; label: string }) {
  if (bagEmpty(bag)) return null;
  return (
    <div className="cave-resource-grid" aria-label={label}>
      {CAVE_RESOURCES.filter((r) => bag.resources[r.id]).map((r) => (
        <span key={r.id} title={r.name}>
          <i className="cave-ore-dot" style={{ backgroundColor: css(r.color) }} aria-hidden="true" />
          {r.name} <b className="tabular">{bag.resources[r.id]}</b>
        </span>
      ))}
      {bag.essence ? (
        <span title="Tinh Túy Ngọc, dùng để tôi luyện vũ khí">
          <i className="cave-ore-dot" style={{ backgroundColor: '#c4b5fd' }} aria-hidden="true" />
          Tinh Túy <b className="tabular">{bag.essence}</b>
        </span>
      ) : null}
    </div>
  );
}
