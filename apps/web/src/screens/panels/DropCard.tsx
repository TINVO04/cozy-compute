import { ART_LEVELS, ART_SKILLS, artPower, SOULS, type CaveDrop } from '@cozy/game-data';
import { BookOpenText, Gem } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import { net } from '../../game/net';
import { play } from '../../lib/sound';
import { SKILL_ICONS, soulFace } from './ArtsBoard';
import './drop-card.css';

const SHOWN_MS = 5200;
const hue = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

function words(drop: CaveDrop): { title: string; text: string; color: string } {
  if (drop.kind === 'manual')
    return {
      title: 'Binh Pháp',
      text: 'Mang tới Lò Rèn, luyện vào vũ khí nào cũng được, để bí kíp hay đòn mạnh lúc đầy nội lực mạnh hơn.',
      color: '#f59e0b',
    };
  if (drop.kind === 'soul')
    return {
      title: `Tâm Hồn ${SOULS[drop.id].name}`,
      text: 'Trong hang, đầy nội lực thì bấm V để hóa thân. Xem ở Cổng Hang, thẻ Võ công.',
      color: hue(SOULS[drop.id].color),
    };
  const { name, color } = ART_SKILLS.find((s) => s.id === drop.id)!;
  const tint = hue(color);
  if (drop.kind === 'essence')
    return {
      title: `Ấn ${name}`,
      text: `Đã ở bậc cao nhất, tan thành ${drop.amount} Tinh Túy.`,
      color: tint,
    };
  return drop.level === 1
    ? { title: `Ấn ${name}`, text: 'Học được chiêu mới. Xem ở Cổng Hang, thẻ Võ công.', color: tint }
    : {
        title: `Ấn ${name}`,
        text: `Lên bậc ${drop.level}/${ART_LEVELS}, mạnh thêm ${Math.round((artPower(drop.level) - 1) * 100)}%.`,
        color: tint,
      };
}

/** Something rare has fallen from a guardian. One card after the other, so that none is missed. */
export function DropCard() {
  const [waiting, setWaiting] = useState<{ id: number; drop: CaveDrop }[]>([]);
  useEffect(() => {
    let n = 0;
    return net.onRoomMessage<CaveDrop>('cave:drop', (drop) =>
      setWaiting((all) => [...all, { id: ++n + Date.now(), drop }]),
    );
  }, []);
  const now = waiting[0];
  const id = now?.id;
  useEffect(() => {
    if (!id) return;
    play('cyber_gold');
    const timer = window.setTimeout(() => setWaiting((all) => all.slice(1)), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [id]);
  if (!now) return null;
  const { drop } = now;
  const { title, text, color } = words(drop);
  const Icon =
    drop.kind === 'manual'
      ? BookOpenText
      : drop.kind === 'essence'
        ? Gem
        : drop.kind === 'art'
          ? SKILL_ICONS[drop.id]
          : null;
  return (
    <button
      key={now.id}
      type="button"
      className="drop-card"
      style={{ '--drop': color } as CSSProperties}
      onClick={() => setWaiting((all) => all.slice(1))}
    >
      <span className="drop-card-icon" aria-hidden="true">
        {drop.kind === 'soul' ? <img src={soulFace(drop.id)} alt="" /> : Icon ? <Icon size={38} /> : null}
      </span>
      <span role="status">
        <small>Trùm rơi đồ hiếm</small>
        <strong>{title}</strong>
        <span>{text}</span>
      </span>
    </button>
  );
}
