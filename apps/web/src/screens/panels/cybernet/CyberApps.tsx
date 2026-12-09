import {
  Activity,
  CheckCircle2,
  Cpu,
  Crosshair,
  Flame,
  Folder,
  Globe,
  HardDrive,
  Music,
  Pause,
  Play,
  RotateCcw,
  ShoppingBag,
  SkipBack,
  SkipForward,
  Sparkles,
  Sword,
  Trash2,
  Trophy,
  Utensils,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { play } from '../../../lib/sound';
import { useUi } from '../../../lib/store';
import { Button } from '../../../ui/primitives';
import { loadCyberPersonalBest, type CyberWindowApp } from './types';

export interface CyberOrderItem {
  id: string;
  name: string;
  category: 'food' | 'drink' | 'combo';
  price: number;
  desc: string;
  badge?: string;
  buffLabel: string;
}

export interface CyberPlacedOrder {
  id: string;
  name: string;
  time: string;
  total: number;
  stage: 'received' | 'cooking' | 'delivered';
}

export const CYBER_MENU_ITEMS: CyberOrderItem[] = [
  {
    id: 'f1',
    name: 'Mì Tôm Xào Bò 2 Trứng Ốp La',
    category: 'food',
    price: 35000,
    desc: 'Mì Indomie sốt đặc biệt, thịt bò mềm, 2 trứng ốp lòng đào béo ngậy.',
    badge: 'Best Seller',
    buffLabel: '🍜 No Bụng Leo Rank',
  },
  {
    id: 'f2',
    name: 'Cơm Chiên Dưa Bò Giòn Rụm',
    category: 'food',
    price: 45000,
    desc: 'Cơm rang hạt tơi giòn vàng, dưa chua xào bò thấm vị đậm đà.',
    badge: 'Đặc Sản Net',
    buffLabel: '🍚 Sức Bền Cả Đêm',
  },
  {
    id: 'f3',
    name: 'Mì Cay Xúc Xích Phô Mai Kéo Sợi',
    category: 'food',
    price: 40000,
    desc: 'Mì Hàn Quốc cấp độ 2, xúc xích nướng kèm phô mai mozzarella chảy tràn.',
    buffLabel: '🔥 Hừng Hực Khí Thế',
  },
  {
    id: 'f4',
    name: 'Bánh Mì Thịt Nguội Pate Cột Đèn',
    category: 'food',
    price: 25000,
    desc: 'Bánh mì nóng giòn rụm, pate béo ngậy đặc sản kèm dưa góp.',
    buffLabel: '🥖 Nạp Năng Lượng Nhanh',
  },
  {
    id: 'd1',
    name: 'Chai Sting Dâu Ướp Lạnh',
    category: 'drink',
    price: 15000,
    desc: 'Sting đỏ ướp lạnh buốt cổ, tiếp sức combat thâu đêm.',
    badge: 'Huyền Thoại Net',
    buffLabel: '⚡ Phản Xạ +100% (Sting)',
  },
  {
    id: 'd2',
    name: 'Lon Bò Húc Thái (Red Bull)',
    category: 'drink',
    price: 20000,
    desc: 'Bò húc Thái nắp vàng ngọt đậm, tỉnh táo 100% leo rank.',
    buffLabel: '🐂 Tập Trung Tuyệt Đối',
  },
  {
    id: 'd3',
    name: 'Lon Monster Energy Ultra White',
    category: 'drink',
    price: 35000,
    desc: 'Nước tăng lực thể thao điện tử không đường, mát lạnh sảng khoái.',
    buffLabel: '❄️ Tinh Thần Esports',
  },
  {
    id: 'd4',
    name: 'Cà Phê Sữa Đá Biên Hòa',
    category: 'drink',
    price: 20000,
    desc: 'Cà phê rang xay đậm đà phối sữa đặc béo ngậy pha phin truyền thống.',
    buffLabel: '☕ Tỉnh Táo Sáng Suốt',
  },
  {
    id: 'c1',
    name: 'Combo Cày Đêm VIP (Mì Bò + Sting)',
    category: 'combo',
    price: 48000,
    desc: '1 Mì xào bò 2 trứng + 1 Sting dâu lạnh + 1 khăn lạnh thơm mát.',
    badge: 'Tiết Kiệm 15%',
    buffLabel: '👑 Buff Cày Đêm VIP',
  },
  {
    id: 'c2',
    name: 'Combo Thần Rừng (Cơm Rang + Monster)',
    category: 'combo',
    price: 75000,
    desc: '1 Cơm rang dưa bò giòn + 1 lon Monster trắng mát lạnh.',
    buffLabel: '🏆 Buff Thần Rừng HNT',
  },
];

// -------------------------------------------------------------
// APP 1: THIS PC (MÁY TÍNH NÀY)
// -------------------------------------------------------------

export function ThisPcWindow({ onOpenApp }: { onOpenApp: (app: CyberWindowApp) => void }) {
  return (
    <div style={{ padding: 18, height: '100%', overflowY: 'auto', background: '#090d16', color: '#f8fafc' }}>
      <h3 style={{ margin: '0 0 12px', fontSize: 15, color: '#38bdf8' }}>
        Thiết Bị & Ổ Đĩa (Devices & Drives)
      </h3>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div style={{ background: '#0f172a', padding: 12, borderRadius: 10, border: '1px solid #1e293b' }}>
          <div className="row" style={{ gap: 10, marginBottom: 8 }}>
            <HardDrive size={30} color="#38bdf8" />
            <div>
              <div style={{ fontWeight: 800, fontSize: 13 }}>Local Disk (C:) · Windows 11 Pro</div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>168 GB trống trên 512 GB NVMe Gen4</div>
            </div>
          </div>
          <div
            style={{ width: '100%', height: 8, background: '#1e293b', borderRadius: 4, overflow: 'hidden' }}
          >
            <div
              style={{ width: '67%', height: '100%', background: 'linear-gradient(90deg, #0284c7, #38bdf8)' }}
            />
          </div>
        </div>

        <div style={{ background: '#0f172a', padding: 12, borderRadius: 10, border: '1px solid #1e293b' }}>
          <div className="row" style={{ gap: 10, marginBottom: 8 }}>
            <HardDrive size={30} color="#34d399" />
            <div>
              <div style={{ fontWeight: 800, fontSize: 13 }}>Games SSD (D:) · Cyber HNT</div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>1.12 TB trống trên 2.0 TB Game Server</div>
            </div>
          </div>
          <div
            style={{ width: '100%', height: 8, background: '#1e293b', borderRadius: 4, overflow: 'hidden' }}
          >
            <div
              style={{ width: '44%', height: '100%', background: 'linear-gradient(90deg, #059669, #34d399)' }}
            />
          </div>
        </div>
      </div>

      <h4 style={{ margin: '0 0 10px', fontSize: 13, color: '#facc15' }}>Kho Game & Tiện Ích Cài Sẵn:</h4>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        {[
          {
            app: 'lol' as const,
            label: 'Riot Games / LMHT Pro',
            color: '#60a5fa',
            icon: <Sword size={18} color="#60a5fa" />,
          },
          {
            app: 'valorant' as const,
            label: 'Valorant Site A 3D',
            color: '#f43f5e',
            icon: <Crosshair size={18} color="#f43f5e" />,
          },
          {
            app: 'aimlab' as const,
            label: 'Aim Lab 280Hz (Xu)',
            color: '#34d399',
            icon: <Zap size={18} color="#34d399" />,
          },
          {
            app: 'food' as const,
            label: 'Bếp Net HNT 24/7',
            color: '#fbbf24',
            icon: <Utensils size={18} color="#fbbf24" />,
          },
          {
            app: 'specs' as const,
            label: 'Cấu Hình ROG 280Hz',
            color: '#a855f7',
            icon: <Cpu size={18} color="#a855f7" />,
          },
          {
            app: 'music' as const,
            label: 'Zing MP3 Lofi Beat',
            color: '#ec4899',
            icon: <Folder size={18} color="#ec4899" />,
          },
        ].map((entry) => (
          <button
            key={entry.app}
            type="button"
            onClick={() => onOpenApp(entry.app)}
            style={{
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid #1e293b',
              borderRadius: 8,
              padding: '10px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              color: '#f8fafc',
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            {entry.icon}
            <span style={{ fontSize: 12, fontWeight: 700 }}>{entry.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// APP 2: GỌI MÓN BẾP NET HNT
// -------------------------------------------------------------

export function FoodOrderWindow({
  cart,
  setCart,
  note,
  setNote,
  orders,
  onPlaceOrder,
}: {
  cart: Record<string, number>;
  setCart: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  note: string;
  setNote: (s: string) => void;
  orders: CyberPlacedOrder[];
  onPlaceOrder: () => void;
}) {
  const [category, setCategory] = useState<'all' | 'food' | 'drink' | 'combo'>('all');
  const filtered = CYBER_MENU_ITEMS.filter((i) => (category === 'all' ? true : i.category === category));

  const total = Object.entries(cart).reduce((sum, [id, qty]) => {
    const item = CYBER_MENU_ITEMS.find((m) => m.id === id);
    return sum + (item ? item.price * qty : 0);
  }, 0);

  const updateQty = (id: string, delta: number) => {
    play('cyber_keyclick');
    setCart((prev) => {
      const cur = prev[id] || 0;
      const next = Math.max(0, cur + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  return (
    <div
      style={{ display: 'flex', height: '100%', background: '#090d16', color: '#f8fafc', flexWrap: 'wrap' }}
    >
      <div
        style={{
          flex: '1 1 360px',
          minWidth: 0,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          borderRight: '1px solid #1e293b',
        }}
      >
        <div
          className="row"
          style={{ padding: '9px 12px', gap: 6, borderBottom: '1px solid #1e293b', flexWrap: 'wrap' }}
        >
          {(['all', 'food', 'drink', 'combo'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              style={{
                background: category === cat ? '#0284c7' : 'rgba(30, 41, 59, 0.65)',
                border: '1px solid ' + (category === cat ? '#38bdf8' : '#1e293b'),
                borderRadius: 6,
                padding: '5px 10px',
                color: category === cat ? '#fff' : '#94a3b8',
                fontSize: 11,
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              {cat === 'all'
                ? 'Tất Cả Món'
                : cat === 'food'
                  ? 'Mì & Cơm Nóng'
                  : cat === 'drink'
                    ? 'Nước Ướp Lạnh'
                    : 'Combo Cày Đêm'}
            </button>
          ))}
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {filtered.map((item) => {
            const qty = cart[item.id] || 0;
            return (
              <div
                key={item.id}
                style={{
                  background: qty > 0 ? 'rgba(14, 165, 233, 0.1)' : 'rgba(15, 23, 42, 0.8)',
                  border: qty > 0 ? '1px solid rgba(56, 189, 248, 0.48)' : '1px solid #1e293b',
                  borderRadius: 9,
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 800, fontSize: 12.5 }}>{item.name}</span>
                    {item.badge ? (
                      <span
                        style={{
                          fontSize: 9,
                          fontWeight: 800,
                          background: 'linear-gradient(135deg, #ea580c, #f59e0b)',
                          color: '#fff',
                          padding: '1px 6px',
                          borderRadius: 99,
                        }}
                      >
                        {item.badge}
                      </span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{item.desc}</div>
                  <div className="row" style={{ gap: 10, marginTop: 5 }}>
                    <span style={{ fontSize: 12, fontWeight: 900, color: '#facc15' }}>
                      {item.price.toLocaleString('vi-VN')} đ
                    </span>
                    <span style={{ fontSize: 10, color: '#34d399', fontWeight: 700 }}>{item.buffLabel}</span>
                  </div>
                </div>

                <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                  {qty > 0 ? (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => updateQty(item.id, -1)}
                        style={{ width: 26, height: 26, padding: 0 }}
                      >
                        -
                      </Button>
                      <span style={{ fontWeight: 900, width: 18, textAlign: 'center', fontSize: 12 }}>
                        {qty}
                      </span>
                    </>
                  ) : null}
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => updateQty(item.id, 1)}
                    style={{ fontSize: 11 }}
                  >
                    + Thêm
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        style={{
          width: 268,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          padding: 12,
          background: '#070b14',
        }}
      >
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <h4 style={{ margin: 0, fontSize: 13, color: '#38bdf8' }}>Giỏ Hàng Bếp Net</h4>
          <span style={{ fontSize: 10, color: '#34d399', fontWeight: 700 }}>Giao tận bàn 24/7</span>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', marginBottom: 10 }}>
          {Object.keys(cart).length === 0 ? (
            <div
              style={{
                fontSize: 11.5,
                color: '#64748b',
                textAlign: 'center',
                marginTop: 24,
                lineHeight: 1.5,
              }}
            >
              Chưa chọn món nào. Hãy thêm Mì xào bò trứng hoặc Sting dâu ướp lạnh!
            </div>
          ) : (
            Object.entries(cart).map(([id, qty]) => {
              const item = CYBER_MENU_ITEMS.find((m) => m.id === id);
              if (!item) return null;
              return (
                <div
                  key={id}
                  className="row"
                  style={{
                    justifyContent: 'space-between',
                    padding: '6px 0',
                    borderBottom: '1px solid #1e293b',
                    fontSize: 11,
                    gap: 6,
                  }}
                >
                  <span>
                    {qty}x {item.name}
                  </span>
                  <span style={{ color: '#facc15', fontWeight: 800, whiteSpace: 'nowrap' }}>
                    {(qty * item.price).toLocaleString('vi-VN')} đ
                  </span>
                </div>
              );
            })
          )}
        </div>

        <div style={{ marginBottom: 10 }}>
          <input
            type="text"
            placeholder="Ghi chú (ít cay, trứng lòng đào…)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="input"
            style={{ width: '100%', fontSize: 11 }}
          />
        </div>

        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 12 }}>Tạm Tính:</span>
          <span style={{ fontWeight: 900, fontSize: 15, color: '#facc15' }}>
            {total.toLocaleString('vi-VN')} đ
          </span>
        </div>

        <Button variant="primary" onClick={onPlaceOrder} style={{ width: '100%', marginBottom: 12 }}>
          <ShoppingBag size={14} /> Gửi Đơn Tới Bếp
        </Button>

        {orders.length > 0 ? (
          <div style={{ borderTop: '1px solid #1e293b', paddingTop: 8 }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: '#94a3b8', marginBottom: 6 }}>
              TRẠNG THÁI ĐƠN BẾP
            </div>
            {orders.slice(0, 3).map((o) => (
              <div
                key={o.id}
                style={{
                  background: '#0f172a',
                  border:
                    o.stage === 'delivered'
                      ? '1px solid rgba(52, 211, 153, 0.45)'
                      : '1px solid rgba(56, 189, 248, 0.25)',
                  padding: '6px 8px',
                  borderRadius: 6,
                  fontSize: 10.5,
                  marginBottom: 6,
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 2 }}>
                  <span style={{ color: '#38bdf8', fontWeight: 800 }}>{o.id}</span>
                  <span
                    style={{
                      color:
                        o.stage === 'delivered' ? '#4ade80' : o.stage === 'cooking' ? '#fbbf24' : '#38bdf8',
                      fontWeight: 800,
                    }}
                  >
                    {o.stage === 'delivered'
                      ? 'Đã giao tận máy ✅'
                      : o.stage === 'cooking'
                        ? 'Đang xào bếp nóng 🍳'
                        : 'Bếp đã nhận đơn 🧾'}
                  </span>
                </div>
                <div style={{ color: '#cbd5e1' }}>{o.name}</div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// APP 3: CẤU HÌNH MÁY TRẠM ROG (LIVE TELEMETRY + TURBO MODE)
// -------------------------------------------------------------

export function SpecsWindow({
  station,
  turboMode,
  onToggleTurbo,
}: {
  station: string;
  turboMode: boolean;
  onToggleTurbo: () => void;
}) {
  const [tele, setTele] = useState({
    cpu: 24,
    gpuTemp: 47,
    fan: 1480,
    fps: 280,
    ping: 4,
    history: [22, 25, 21, 28, 24, 26, 23, 27, 24, 25],
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      setTele((prev) => {
        const baseCpu = turboMode ? 34 : 21;
        const cpu = Math.max(12, Math.min(72, baseCpu + Math.round((Math.random() - 0.45) * 10)));
        const gpuTemp = (turboMode ? 53 : 46) + Math.round((Math.random() - 0.5) * 4);
        const fan = (turboMode ? 1960 : 1420) + Math.round((Math.random() - 0.5) * 90);
        const fps = (turboMode ? 360 : 280) + Math.round((Math.random() - 0.5) * 8);
        const ping = 3 + Math.round(Math.random() * 2);
        return {
          cpu,
          gpuTemp,
          fan,
          fps,
          ping,
          history: [...prev.history.slice(1), cpu],
        };
      });
    }, 1100);
    return () => window.clearInterval(id);
  }, [turboMode]);

  return (
    <div style={{ padding: 18, height: '100%', overflowY: 'auto', background: '#090d16', color: '#f8fafc' }}>
      <div
        className="row"
        style={{ justifyContent: 'space-between', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}
      >
        <div className="row" style={{ gap: 10 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Cpu size={22} color="#38bdf8" />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: 15.5, color: '#38bdf8' }}>MÁY TRẠM ESPORTS · {station}</h3>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>
              Cyber Game HNT Trảng Dài · Windows 11 Pro 64-bit Bản Quyền
            </span>
          </div>
        </div>

        <Button
          variant={turboMode ? 'reward' : 'secondary'}
          size="sm"
          onClick={() => {
            play('cyber_dash');
            onToggleTurbo();
          }}
        >
          <Zap size={13} /> {turboMode ? 'ROG Turbo: ĐANG BẬT (360 FPS)' : 'Bật Ép Xung ROG Turbo'}
        </Button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <SpecCard label="BỘ VI XỬ LÝ (CPU)" value="Intel Core i7-14700K (20 Nhân 28 Luồng · 5.60 GHz)" />
        <SpecCard label="CARD ĐỒ HỌA (GPU)" value="NVIDIA GeForce RTX 4070 Ti SUPER 16GB GDDR6X" />
        <SpecCard label="BỘ NHỚ RAM" value="32GB Kingston Fury Beast DDR5 6000MHz RGB" />
        <SpecCard label="MÀN HÌNH THI ĐẤU" value='ASUS ROG Swift 27" Fast IPS 280Hz · 0.5ms G-Sync' />
      </div>

      <div style={{ background: '#0f172a', padding: 14, borderRadius: 10, border: '1px solid #1e293b' }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: '#38bdf8',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Activity size={13} /> CẢM BIẾN PHẦN CỨNG TRỰC TIẾP
          </span>
          <span style={{ fontSize: 11, fontWeight: 800, color: '#4ade80' }}>● {tele.fps} FPS Ổn Định</span>
        </div>

        <div
          className="tabular"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 10,
            textAlign: 'center',
            marginBottom: 12,
          }}
        >
          <div
            style={{
              background: '#090d16',
              borderRadius: 8,
              padding: '8px 6px',
              border: '1px solid #1e293b',
            }}
          >
            <div style={{ fontSize: 9.5, color: '#64748b' }}>TẢI CPU</div>
            <div style={{ fontSize: 17, fontWeight: 900, color: '#34d399' }}>{tele.cpu}%</div>
          </div>
          <div
            style={{
              background: '#090d16',
              borderRadius: 8,
              padding: '8px 6px',
              border: '1px solid #1e293b',
            }}
          >
            <div style={{ fontSize: 9.5, color: '#64748b' }}>NHIỆT GPU</div>
            <div style={{ fontSize: 17, fontWeight: 900, color: '#38bdf8' }}>{tele.gpuTemp}°C</div>
          </div>
          <div
            style={{
              background: '#090d16',
              borderRadius: 8,
              padding: '8px 6px',
              border: '1px solid #1e293b',
            }}
          >
            <div style={{ fontSize: 9.5, color: '#64748b' }}>QUẠT TẢN NHIỆT</div>
            <div style={{ fontSize: 17, fontWeight: 900, color: '#c084fc' }}>{tele.fan}</div>
          </div>
          <div
            style={{
              background: '#090d16',
              borderRadius: 8,
              padding: '8px 6px',
              border: '1px solid #1e293b',
            }}
          >
            <div style={{ fontSize: 9.5, color: '#64748b' }}>PING RIOT VN</div>
            <div style={{ fontSize: 17, fontWeight: 900, color: '#10b981' }}>{tele.ping} ms</div>
          </div>
        </div>

        {/* Mini Live CPU Telemetry Bars */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            gap: 6,
            height: 42,
            padding: '4px 6px',
            background: '#060a14',
            borderRadius: 6,
          }}
        >
          {tele.history.map((val, idx) => (
            <div
              key={idx}
              style={{
                flex: 1,
                height: `${Math.max(16, Math.min(100, val * 1.35))}%`,
                borderRadius: '3px 3px 0 0',
                background: turboMode
                  ? 'linear-gradient(180deg, #fbbf24, #f97316)'
                  : 'linear-gradient(180deg, #38bdf8, #0284c7)',
                transition: 'height 220ms ease',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function SpecCard({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{ background: '#0f172a', padding: '10px 12px', borderRadius: 8, border: '1px solid #1e293b' }}
    >
      <div
        style={{ fontSize: 9.5, fontWeight: 800, color: '#64748b', marginBottom: 3, letterSpacing: '0.05em' }}
      >
        {label}
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, color: '#f1f5f9' }}>{value}</div>
    </div>
  );
}

// -------------------------------------------------------------
// APP 4: GOOGLE CHROME — CỔNG ESPORTS & BẢNG XẾP HẠNG HNT
// -------------------------------------------------------------

export function BrowserWindow({ playerName }: { playerName: string }) {
  const [tab, setTab] = useState<'rank' | 'lol' | 'val' | 'news'>('rank');
  const pb = loadCyberPersonalBest();

  const board = [
    {
      rank: 1,
      name: 'Duy Gánh Team',
      game: 'LMHT · Yasuo 1v1',
      record: '3,420 điểm · 62 CS',
      badge: 'Thách Đấu',
    },
    {
      rank: 2,
      name: 'Linh Streamer',
      game: 'Aim Lab 280Hz',
      record: 'Hạng S · 192ms TB',
      badge: '280Hz Pro',
    },
    {
      rank: 3,
      name: 'Hùng Đội Trưởng',
      game: 'Valorant Site A',
      record: 'Round 4 · 74% HS',
      badge: 'Đội Trưởng',
    },
    {
      rank: 4,
      name: `${playerName} (Bạn)`,
      game: 'Thành Tích Cá Nhân',
      record: `LMHT ${pb.lolWins} thắng · Val ${pb.valBestScore}đ · Aim ${pb.aimBestRank ?? 'Chưa thi'}`,
      badge: 'Hội Viên VIP',
      isSelf: true,
    },
  ];

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: '#090d16',
        color: '#f8fafc',
      }}
    >
      <div
        className="row"
        style={{
          minHeight: 38,
          background: '#0a0f1d',
          borderBottom: '1px solid #1e293b',
          padding: '4px 10px',
          gap: 6,
          flexWrap: 'wrap',
        }}
      >
        {(
          [
            ['rank', '🏆 BXH HNT'],
            ['lol', '⚔️ Cẩm Nang LMHT'],
            ['val', '🎯 Mẹo Valorant'],
            ['news', '📰 Giải Đấu'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            style={{
              background: tab === id ? '#1e293b' : 'transparent',
              border: tab === id ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid transparent',
              borderRadius: 6,
              padding: '4px 9px',
              color: tab === id ? '#38bdf8' : '#94a3b8',
              fontSize: 11,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
        <div
          style={{
            flex: 1,
            minWidth: 160,
            background: '#050811',
            border: '1px solid #1e293b',
            borderRadius: 6,
            padding: '4px 9px',
            fontSize: 11,
            color: '#64748b',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Globe size={12} color="#10b981" />
          <span>https://cybergame-hnt.vn/{tab}</span>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
        {tab === 'rank' ? (
          <div>
            <div className="row" style={{ gap: 8, marginBottom: 12 }}>
              <Trophy size={18} color="#fbbf24" />
              <h3 style={{ margin: 0, fontSize: 15, color: '#fbbf24' }}>Bảng Vàng Cao Thủ Cyber Game HNT</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {board.map((row) => (
                <div
                  key={row.rank}
                  style={{
                    background: row.isSelf ? 'rgba(14, 165, 233, 0.14)' : '#0f172a',
                    border: row.isSelf ? '1px solid rgba(56, 189, 248, 0.5)' : '1px solid #1e293b',
                    borderRadius: 9,
                    padding: '10px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div className="row" style={{ gap: 10 }}>
                    <span
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background:
                          row.rank === 1
                            ? '#f59e0b'
                            : row.rank === 2
                              ? '#94a3b8'
                              : row.rank === 3
                                ? '#b45309'
                                : '#0284c7',
                        color: '#090d16',
                        fontWeight: 900,
                        fontSize: 12,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      #{row.rank}
                    </span>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>{row.name}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>{row.game}</div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 800, fontSize: 12, color: '#38bdf8' }}>{row.record}</div>
                    <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 700 }}>{row.badge}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'lol' ? (
          <div>
            <h3 style={{ margin: '0 0 10px', color: '#38bdf8' }}>Cẩm Nang Leo Rank Đường Giữa LMHT Pro</h3>
            <ul style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.85, paddingLeft: 18 }}>
              <li>
                <strong>Last-Hit Lính kiếm Vàng:</strong> Canh lính đỏ còn ít máu rồi bấm chuột hoặc phím{' '}
                <code>A</code> để ăn trọn <code>+21G / +60G</code>, mở Cửa Hàng <code>[B]</code> mua sớm{' '}
                <em>Kiếm Doran</em> và <em>Vô Cực Kiếm</em>.
              </li>
              <li>
                <strong>Khắc chế Zed bằng Tường Gió [W]:</strong> Khi thấy Zed giơ phi tiêu đỏ, bật{' '}
                <code>[W]</code> chắn sạch đường đạn rồi tích 2 cộng dồn <code>[Q]</code> bắn Lốc Xoáy hất
                tung + <code>[R]</code> Trăn Trối!
              </li>
              <li>
                <strong>Đẩy lính phá Trụ Đỏ:</strong> Đợi đợt lính xanh bước vào tầm trụ trước khi tấn công
                trụ để tránh bị tia laser trụ bắn thẳng vào người.
              </li>
            </ul>
          </div>
        ) : tab === 'val' ? (
          <div>
            <h3 style={{ margin: '0 0 10px', color: '#f43f5e' }}>Bí Quyết 1-Tap Headshot Site A Haven</h3>
            <ul style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.85, paddingLeft: 18 }}>
              <li>
                <strong>Counter-Strafe chuẩn Pro:</strong> Dừng bước hoặc giữ <code>[Shift]</code> trước khi
                bắn để tâm thu nhỏ tuyệt đối, giúp phát đầu Vandal/Sheriff ăn gọn Headshot 160 sát thương.
              </li>
              <li>
                <strong>
                  Chuyển vũ khí linh hoạt <code>[1][2][3]</code>:
                </strong>{' '}
                Bấm <code>[2]</code> rút súng tỉa <em>Operator</em> và <strong>Chuột Phải</strong> mở ống ngắm
                2.4× để kê góc dài Site A.
              </li>
              <li>
                <strong>
                  Phối hợp kỹ năng <code>[C]</code> & <code>[E]</code>:
                </strong>{' '}
                Ném Flashbang <code>[C]</code> làm mù bot rồi dùng <code>[E]</code> lướt né góc ngắm an toàn.
              </li>
            </ul>
          </div>
        ) : (
          <div>
            <h3 style={{ margin: '0 0 10px', color: '#fbbf24' }}>Giải Đấu Biên Hòa DNTU Open Cup 2026</h3>
            <p style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.7 }}>
              Cyber Game HNT Trảng Dài chính thức mở đăng ký giải 5v5 Liên Minh Huyền Thoại & Valorant với
              tổng giải thưởng <strong>25.000.000 VNĐ</strong> cùng 500 giờ chơi VIP miễn phí.
            </p>
            <div
              style={{
                background: '#0f172a',
                border: '1px solid #1e293b',
                borderRadius: 8,
                padding: 12,
                fontSize: 12,
                color: '#94a3b8',
              }}
            >
              <Flame
                size={14}
                color="#f97316"
                style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }}
              />
              Mẹo kiếm Xu nhanh: Vào ngay app <strong style={{ color: '#34d399' }}>Aim Lab 280Hz</strong> trên
              màn hình máy tính để luyện phản xạ nhận thưởng <strong>+40 đến +65 Xu & Danh tiếng thật</strong>{' '}
              mỗi ván!
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// APP 5: ZING MP3 GAMING — REAL WEBAUDIO SYNTH BEAT + LIVE VISUALIZER
// -------------------------------------------------------------

const PLAYLIST = [
  {
    title: 'Biên Hòa Về Đêm (Lofi Chill Gaming)',
    artist: 'Trảng Dài Beatmakers · 94 BPM',
    bpm: 94,
    notes: [261.6, 329.6, 392.0, 493.9, 293.7, 349.2, 440.0, 523.3],
    bass: [130.8, 130.8, 146.8, 110.0],
    accent: '#38bdf8',
  },
  {
    title: 'Legends Never Die (Cyber Synthwave)',
    artist: 'HNT Arena Synth Mix · 116 BPM',
    bpm: 116,
    notes: [220.0, 261.6, 329.6, 440.0, 196.0, 246.9, 293.7, 392.0],
    bass: [110.0, 110.0, 98.0, 87.3],
    accent: '#e879f9',
  },
  {
    title: 'Site A Retake (Esports Hyperbeat)',
    artist: '280Hz Clutch Radio · 128 BPM',
    bpm: 128,
    notes: [293.7, 349.2, 440.0, 587.3, 261.6, 329.6, 392.0, 523.3],
    bass: [146.8, 146.8, 130.8, 116.5],
    accent: '#f43f5e',
  },
];

export function MusicWindow({ soundEnabled }: { soundEnabled: boolean }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [trackIndex, setTrackIndex] = useState(0);
  const [volume, setVolume] = useState(0.35);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stepRef = useRef(0);
  const energyRef = useRef<number[]>(Array.from({ length: 22 }, () => 0.12));

  const current = PLAYLIST[trackIndex] ?? PLAYLIST[0]!;

  // Procedural WebAudio Lo-fi / Synthwave beat engine
  useEffect(() => {
    if (!isPlaying || !soundEnabled || useUi.getState().muted) return;
    const stepMs = Math.round((60 / current.bpm / 2) * 1000);
    const interval = window.setInterval(() => {
      if (document.hidden || useUi.getState().muted) return;
      try {
        audioCtxRef.current ??= new AudioContext();
        const ac = audioCtxRef.current;
        if (ac.state === 'suspended') void ac.resume();
        const now = ac.currentTime;
        const step = stepRef.current++;

        // Soft kick on steps 0, 4
        if (step % 4 === 0) {
          const kick = ac.createOscillator();
          const gain = ac.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(128, now);
          kick.frequency.exponentialRampToValueAtTime(42, now + 0.14);
          gain.gain.setValueAtTime(0.085 * volume, now);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
          kick.connect(gain);
          gain.connect(ac.destination);
          kick.start(now);
          kick.stop(now + 0.17);
        }

        // Warm melody arpeggio note
        const noteFreq = current.notes[step % current.notes.length] ?? 261.6;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = trackIndex === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(noteFreq, now);
        gain.gain.setValueAtTime(0.045 * volume, now);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now);
        osc.stop(now + 0.3);

        // Warm sub-bass on downbeat
        if (step % 2 === 0) {
          const bassFreq = current.bass[Math.floor(step / 4) % current.bass.length] ?? 110;
          const bOsc = ac.createOscillator();
          const bGain = ac.createGain();
          bOsc.type = 'triangle';
          bOsc.frequency.setValueAtTime(bassFreq, now);
          bGain.gain.setValueAtTime(0.038 * volume, now);
          bGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
          bOsc.connect(bGain);
          bGain.connect(ac.destination);
          bOsc.start(now);
          bOsc.stop(now + 0.35);
        }

        // Kick visualizer energy peaks
        energyRef.current = energyRef.current.map((_, idx) => {
          const wave = Math.sin(step * 0.65 + idx * 0.45) * 0.32 + 0.55;
          return Math.min(1, Math.max(0.18, wave + (step % 4 === 0 && idx < 6 ? 0.35 : 0)));
        });
      } catch {
        // Ignore restricted WebAudio autoplay environments
      }
    }, stepMs);

    return () => window.clearInterval(interval);
  }, [current.bass, current.bpm, current.notes, isPlaying, soundEnabled, trackIndex, volume]);

  // Smooth Canvas Spectrum Visualizer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = energyRef.current;
      const w = canvas.width / bars.length;
      for (let i = 0; i < bars.length; i++) {
        bars[i] = isPlaying
          ? Math.max(0.14, (bars[i] ?? 0.14) * 0.94)
          : Math.max(0.08, (bars[i] ?? 0.08) * 0.9);
        const h = Math.max(4, (bars[i] ?? 0.1) * (canvas.height - 8));
        const grad = ctx.createLinearGradient(0, canvas.height - h, 0, canvas.height);
        grad.addColorStop(0, current.accent);
        grad.addColorStop(1, '#312e81');
        ctx.fillStyle = grad;
        ctx.fillRect(i * w + 2, canvas.height - h, Math.max(4, w - 4), h);
      }
      raf = window.requestAnimationFrame(draw);
    };
    raf = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(raf);
  }, [current.accent, isPlaying]);

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'radial-gradient(circle at 50% 25%, #1e1b4b 0%, #090d16 78%)',
        color: '#f8fafc',
        padding: 18,
        gap: 10,
      }}
    >
      <div
        style={{
          width: 64,
          height: 64,
          borderRadius: '50%',
          background: `linear-gradient(135deg, ${current.accent}, #6366f1)`,
          display: 'grid',
          placeItems: 'center',
          boxShadow: isPlaying ? `0 0 28px ${current.accent}` : 'none',
        }}
      >
        <Music size={30} color="#ffffff" />
      </div>

      <div style={{ textAlign: 'center' }}>
        <h3 style={{ margin: '0 0 3px', fontSize: 15, fontWeight: 900 }}>{current.title}</h3>
        <div style={{ color: '#c084fc', fontSize: 11.5 }}>{current.artist}</div>
      </div>

      <canvas
        ref={canvasRef}
        width={340}
        height={64}
        style={{
          width: '100%',
          maxWidth: 340,
          height: 64,
          borderRadius: 8,
          background: 'rgba(2, 6, 23, 0.55)',
          border: '1px solid #1e293b',
        }}
      />

      <div className="row" style={{ gap: 10 }}>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            play('cyber_keyclick');
            setTrackIndex((prev) => (prev > 0 ? prev - 1 : PLAYLIST.length - 1));
          }}
        >
          <SkipBack size={14} /> Trước
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            if (soundEnabled) play('pop');
            setIsPlaying((prev) => !prev);
          }}
        >
          {isPlaying ? <Pause size={15} /> : <Play size={15} />} {isPlaying ? 'Tạm Dừng' : 'Phát Nhạc'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            play('cyber_keyclick');
            setTrackIndex((prev) => (prev < PLAYLIST.length - 1 ? prev + 1 : 0));
          }}
        >
          Sau <SkipForward size={14} />
        </Button>
      </div>

      <div className="row" style={{ gap: 8, fontSize: 11, color: '#94a3b8' }}>
        <span>Âm lượng</span>
        <input
          type="range"
          min={10}
          max={100}
          value={Math.round(volume * 100)}
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
          aria-label="Âm lượng nhạc Zing MP3"
        />
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// APP 6: THÙNG RÁC WINDOWS 11 (INTERACTIVE EMPTY & RESTORE)
// -------------------------------------------------------------

const INITIAL_TRASH = [
  { name: 'Bi_Kip_Yasuo_0_10_PowerSpike.docx', size: '4.2 MB', date: 'Hôm nay 02:14' },
  { name: 'Highlight_Ace_Site_A_280Hz.mp4', size: '41.8 GB', date: 'Hôm qua 23:45' },
  { name: 'Menu_Mi_Trung_Sting_3h_Sang.txt', size: '6.4 GB', date: 'Hôm qua 03:12' },
];

export function RecycleBinWindow() {
  const [items, setItems] = useState(INITIAL_TRASH);

  return (
    <div
      style={{
        padding: 18,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: '#090d16',
        color: '#f8fafc',
      }}
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="row" style={{ gap: 8 }}>
          <Trash2 size={20} color="#94a3b8" />
          <h3 style={{ margin: 0, fontSize: 14.5 }}>Thùng Rác Windows 11</h3>
        </div>
        {items.length > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              play('pop');
              setItems([]);
              useUi.getState().toast({
                kind: 'success',
                title: 'Đã Dọn Sạch Thùng Rác!',
                body: 'Giải phóng 48.2 GB bộ nhớ đệm trên ổ đĩa SSD NVMe.',
              });
            }}
          >
            <Sparkles size={13} /> Dọn Sạch Thùng Rác
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              play('cyber_keyclick');
              setItems(INITIAL_TRASH);
            }}
          >
            <RotateCcw size={13} /> Khôi Phục File
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#64748b',
            gap: 8,
          }}
        >
          <CheckCircle2 size={34} color="#34d399" />
          <div style={{ fontSize: 13, fontWeight: 700, color: '#cbd5e1' }}>
            Thùng rác đang trống hoàn toàn!
          </div>
          <div style={{ fontSize: 11.5 }}>Máy trạm RTX 4070 Ti SUPER sẵn sàng bung max hiệu năng 280Hz.</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {items.map((f) => (
            <div
              key={f.name}
              style={{
                background: '#0f172a',
                border: '1px solid #1e293b',
                borderRadius: 7,
                padding: '8px 12px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, color: '#e2e8f0' }}>{f.name}</div>
                <div style={{ fontSize: 10.5, color: '#64748b' }}>Đã xóa: {f.date}</div>
              </div>
              <span style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8' }}>{f.size}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
