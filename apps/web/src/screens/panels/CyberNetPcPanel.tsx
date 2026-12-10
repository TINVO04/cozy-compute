import {
  ChevronRight,
  Cpu,
  Crosshair,
  Globe,
  HardDrive,
  Maximize2,
  Minimize2,
  Minus,
  Music,
  Power,
  Search,
  Sparkles,
  Square,
  Sword,
  Trash2,
  Utensils,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Me } from '../../lib/api';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button } from '../../ui/primitives';
import { AimLabReflexGame } from './cybernet/AimLabReflexGame';
import {
  BrowserWindow,
  CYBER_MENU_ITEMS,
  FoodOrderWindow,
  MusicWindow,
  RecycleBinWindow,
  SpecsWindow,
  ThisPcWindow,
  type CyberPlacedOrder,
} from './cybernet/CyberApps';
import { LolMobaGame } from './cybernet/LolMobaGame';
import { type CyberWindowApp } from './cybernet/types';
import './cybernet/cybernet.css';

const ValorantFpsGame = lazy(() =>
  import('./cybernet/ValorantFpsGame').then((m) => ({ default: m.ValorantFpsGame })),
);

interface WindowState {
  app: CyberWindowApp;
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
  minimized: boolean;
  zIndex: number;
}

interface CyberNetPcPanelProps {
  me: Me;
  onClose: () => void;
}

interface AppRegistryEntry {
  app: CyberWindowApp;
  label: string;
  shortLabel: string;
  title: string;
  badge?: string;
  badgeClass?: 'is-hot' | 'is-pro' | 'is-xu';
  keywords: string;
  defaultMaximized?: boolean;
  icon: (size: number) => React.ReactNode;
}

const APP_REGISTRY: AppRegistryEntry[] = [
  {
    app: 'lol',
    label: 'Liên Minh Pro',
    shortLabel: 'LMHT 1v1',
    title: "⚔️ Liên Minh Huyền Thoại Pro — Đường Giữa Summoner's Rift 1v1",
    badge: '1v1',
    badgeClass: 'is-pro',
    keywords: 'lol lien minh lmht yasuo ahri ezreal moba',
    defaultMaximized: true,
    icon: (size) => <Sword size={size} color="#60a5fa" />,
  },
  {
    app: 'valorant',
    label: 'VALORANT 3D',
    shortLabel: 'Valorant',
    title: '🎯 VALORANT Protocol 3D — 8 Đặc Vụ · Khói Kín/Tele/Flash · 18 Súng · 1v1 & Co-op',
    badge: '3D FPS',
    badgeClass: 'is-hot',
    keywords:
      'valorant fps vandal phantom operator sheriff spike jett omen phoenix sova sage reyna brimstone chamber ban sung 1v1 coop',
    defaultMaximized: true,
    icon: (size) => <Crosshair size={size} color="#ff4655" />,
  },
  {
    app: 'aimlab',
    label: 'Aim Lab 280Hz',
    shortLabel: 'Aim Lab',
    title: '⚡ Aim Lab 280Hz HNT — Luyện Phản Xạ Esports (Thưởng Xu Thật)',
    badge: '+XU',
    badgeClass: 'is-xu',
    keywords: 'aim lab aimlab phan xa esports xu',
    defaultMaximized: true,
    icon: (size) => <Zap size={size} color="#34d399" />,
  },
  {
    app: 'food',
    label: 'Bếp Net HNT',
    shortLabel: 'Gọi Món',
    title: '🍜 Bếp Net Cyber HNT — Gọi Mì Trứng & Sting Tận Máy 24/7',
    keywords: 'goi mon bep net mi xao sting nuoc com',
    icon: (size) => <Utensils size={size} color="#fbbf24" />,
  },
  {
    app: 'browser',
    label: 'Chrome HNT',
    shortLabel: 'Chrome',
    title: '🌐 Google Chrome — Bảng Xếp Hạng & Cẩm Nang Esports HNT',
    keywords: 'chrome trinh duyet bxh xep hang tin tuc',
    icon: (size) => <Globe size={size} color="#34d399" />,
  },
  {
    app: 'specs',
    label: 'Cấu Hình ROG',
    shortLabel: 'Cấu Hình',
    title: '⚙️ Cấu Hình Máy Trạm VIP — RTX 4070 Ti SUPER · 280Hz',
    keywords: 'cau hinh specs cpu gpu rtx 4070 turbo',
    icon: (size) => <Cpu size={size} color="#a855f7" />,
  },
  {
    app: 'music',
    label: 'Zing MP3',
    shortLabel: 'Zing MP3',
    title: '🎵 Zing MP3 Gaming — Nhạc Lofi & Synthwave Thực Chiến',
    keywords: 'zing mp3 nhac music lofi synthwave',
    icon: (size) => <Music size={size} color="#ec4899" />,
  },
  {
    app: 'thispc',
    label: 'This PC',
    shortLabel: 'This PC',
    title: '💻 This PC — Quản Lý Ổ Đĩa & Thư Mục Trò Chơi',
    keywords: 'this pc o dia may tinh thu muc',
    icon: (size) => <HardDrive size={size} color="#38bdf8" />,
  },
  {
    app: 'recycle',
    label: 'Thùng Rác',
    shortLabel: 'Thùng Rác',
    title: '🗑️ Thùng Rác Windows 11',
    keywords: 'recycle bin thung rac don rac',
    icon: (size) => <Trash2 size={size} color="#94a3b8" />,
  },
];

const APP_MAP = Object.fromEntries(APP_REGISTRY.map((e) => [e.app, e])) as Record<
  CyberWindowApp,
  AppRegistryEntry
>;

function createInitialWindows(): Record<CyberWindowApp, WindowState> {
  return {
    thispc: {
      app: 'thispc',
      x: 96,
      y: 40,
      width: 650,
      height: 420,
      maximized: false,
      minimized: false,
      zIndex: 1,
    },
    lol: { app: 'lol', x: 64, y: 20, width: 920, height: 580, maximized: true, minimized: false, zIndex: 1 },
    valorant: {
      app: 'valorant',
      x: 64,
      y: 20,
      width: 920,
      height: 580,
      maximized: true,
      minimized: false,
      zIndex: 1,
    },
    aimlab: {
      app: 'aimlab',
      x: 84,
      y: 24,
      width: 840,
      height: 540,
      maximized: true,
      minimized: false,
      zIndex: 1,
    },
    food: {
      app: 'food',
      x: 92,
      y: 36,
      width: 740,
      height: 480,
      maximized: false,
      minimized: false,
      zIndex: 1,
    },
    specs: {
      app: 'specs',
      x: 112,
      y: 48,
      width: 660,
      height: 450,
      maximized: false,
      minimized: false,
      zIndex: 1,
    },
    browser: {
      app: 'browser',
      x: 80,
      y: 34,
      width: 740,
      height: 480,
      maximized: false,
      minimized: false,
      zIndex: 1,
    },
    music: {
      app: 'music',
      x: 170,
      y: 54,
      width: 520,
      height: 410,
      maximized: false,
      minimized: false,
      zIndex: 1,
    },
    recycle: {
      app: 'recycle',
      x: 150,
      y: 66,
      width: 520,
      height: 360,
      maximized: false,
      minimized: false,
      zIndex: 1,
    },
  };
}

export function CyberNetPcPanel({ me, onClose }: CyberNetPcPanelProps) {
  const cyberStation = useUi((s) => s.cyberStation) ?? 'VIP 01';
  const cyberIntent = useUi((s) => s.cyberIntent);
  const setCyberIntent = useUi((s) => s.setCyberIntent);

  const [windows, setWindows] = useState<Record<CyberWindowApp, WindowState>>(createInitialWindows);
  const [openApps, setOpenApps] = useState<CyberWindowApp[]>([]);
  const [activeApp, setActiveApp] = useState<CyberWindowApp | null>(null);
  const topZRef = useRef(10);
  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [timeRemaining, setTimeRemaining] = useState(3 * 3600 + 45 * 60 + 20);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [turboMode, setTurboMode] = useState(false);
  const [activeBuff, setActiveBuff] = useState<string | null>(null);
  const [orders, setOrders] = useState<CyberPlacedOrder[]>([]);
  const [orderCart, setOrderCart] = useState<Record<string, number>>({});
  const [orderNote, setOrderNote] = useState('');
  const [csmMinimized, setCsmMinimized] = useState(false);
  const [monitorFullscreen, setMonitorFullscreen] = useState(false);

  const orderTimersRef = useRef<number[]>([]);

  const [currentTime, setCurrentTime] = useState(() => new Date().toLocaleTimeString('vi-VN'));
  const [currentDate, setCurrentDate] = useState(() => new Date().toLocaleDateString('vi-VN'));

  useEffect(() => {
    useUi.getState().incModalCount();
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      const now = new Date();
      setCurrentTime(now.toLocaleTimeString('vi-VN'));
      setCurrentDate(now.toLocaleDateString('vi-VN'));
      setTimeRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => {
      useUi.getState().decModalCount();
      window.clearInterval(timer);
      orderTimersRef.current.forEach((id) => window.clearTimeout(id));
      orderTimersRef.current = [];
    };
  }, []);

  // Suspend background Phaser render loop AND disable Phaser DOM input while CyberNet PC is open
  // so 3D games get 100% GPU/CPU budget and clicks/keys never leak to the CyberNet room canvas behind!
  useEffect(() => {
    let cancelled = false;
    let sleptGame: {
      loop?: { sleep: () => void; wake: () => void };
      input?: { enabled: boolean };
    } | null = null;
    void import('../../game/GameCanvas').then((mod) => {
      if (cancelled) return;
      if (mod.game) {
        sleptGame = mod.game;
        if (mod.game.input) mod.game.input.enabled = false;
        mod.game.loop?.sleep();
      }
    });
    return () => {
      cancelled = true;
      if (sleptGame?.input) sleptGame.input.enabled = true;
      sleptGame?.loop?.wake();
      void import('../../game/GameCanvas').then((mod) => {
        if (mod.game?.input) mod.game.input.enabled = true;
        mod.game?.loop?.wake();
      });
    };
  }, []);

  const formatCountdown = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const openApp = useCallback((app: CyberWindowApp) => {
    play('cyber_keyclick');
    const nextZ = ++topZRef.current;
    setWindows((prev) => ({
      ...prev,
      [app]: {
        ...prev[app],
        minimized: false,
        maximized: APP_MAP[app].defaultMaximized ? true : prev[app].maximized,
        zIndex: nextZ,
      },
    }));
    setOpenApps((prev) => (prev.includes(app) ? prev : [...prev, app]));
    setActiveApp(app);
    setStartMenuOpen(false);
    setSearchQuery('');
  }, []);

  // Auto-open app routed from CyberNet room props (e.g. Quầy Mì -> 'food', Quầy CSM -> 'specs')
  useEffect(() => {
    if (!cyberIntent?.app) return;
    const targetApp = cyberIntent.app;
    setCyberIntent(null);
    openApp(targetApp);
  }, [cyberIntent, openApp, setCyberIntent]);

  const focusWindow = useCallback((app: CyberWindowApp) => {
    const nextZ = ++topZRef.current;
    setWindows((prev) => ({
      ...prev,
      [app]: { ...prev[app], zIndex: nextZ },
    }));
    setActiveApp(app);
  }, []);

  const minimizeWindow = useCallback(
    (app: CyberWindowApp) => {
      play('click');
      setWindows((prev) => ({
        ...prev,
        [app]: { ...prev[app], minimized: true },
      }));
      if (activeApp === app) {
        const remaining = openApps.filter((a) => a !== app && !windows[a].minimized);
        setActiveApp(remaining[remaining.length - 1] ?? null);
      }
    },
    [activeApp, openApps, windows],
  );

  const toggleMaximize = useCallback((app: CyberWindowApp) => {
    play('click');
    setWindows((prev) => ({
      ...prev,
      [app]: { ...prev[app], maximized: !prev[app].maximized },
    }));
  }, []);

  const closeWindow = useCallback(
    (app: CyberWindowApp) => {
      play('click');
      if (document.pointerLockElement) {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore exitPointerLock restrictions
        }
      }
      setOpenApps((prev) => prev.filter((a) => a !== app));
      if (activeApp === app) {
        const remaining = openApps.filter((a) => a !== app && !windows[a].minimized);
        setActiveApp(remaining[remaining.length - 1] ?? null);
      }
    },
    [activeApp, openApps, windows],
  );

  // Esc hotkey (respects pointer-lock exit in Valorant 3D FPS!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.pointerLockElement) return;
      if (startMenuOpen) {
        setStartMenuOpen(false);
        return;
      }
      if (activeApp) {
        closeWindow(activeApp);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeApp, closeWindow, onClose, startMenuOpen]);

  const handlePlaceOrder = () => {
    const items = Object.entries(orderCart).filter(([, qty]) => qty > 0);
    if (items.length === 0) {
      useUi.getState().toast({
        kind: 'error',
        title: 'Chưa chọn món',
        body: 'Vui lòng chọn ít nhất một món ăn hoặc thức uống để gọi phục vụ!',
      });
      play('error');
      return;
    }

    let firstBuff = '⚡ Năng Lượng Cày Rank';
    const total = items.reduce((sum, [id, qty]) => {
      const item = CYBER_MENU_ITEMS.find((m) => m.id === id);
      if (item) firstBuff = item.buffLabel;
      return sum + (item ? item.price * qty : 0);
    }, 0);

    play('cyber_order');
    const orderTitle = items
      .map(([id, qty]) => {
        const item = CYBER_MENU_ITEMS.find((m) => m.id === id);
        return `${qty}x ${item?.name ?? id}`;
      })
      .join(', ');

    const orderId = 'ORD-' + Math.floor(1000 + Math.random() * 9000);
    const newOrder: CyberPlacedOrder = {
      id: orderId,
      name: orderNote.trim() ? `${orderTitle} (${orderNote.trim()})` : orderTitle,
      time: new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
      total,
      stage: 'received',
    };

    setOrders((prev) => [newOrder, ...prev]);
    setOrderCart({});
    setOrderNote('');

    useUi.getState().toast({
      kind: 'reward',
      title: '🍜 Bếp HNT Đã Nhận Đơn!',
      body: `Đơn ${orderId} (${total.toLocaleString('vi-VN')} đ) đang được nấu cho máy ${cyberStation}.`,
    });

    const t1 = window.setTimeout(() => {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, stage: 'cooking' } : o)));
    }, 2200);

    const t2 = window.setTimeout(() => {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, stage: 'delivered' } : o)));
      setActiveBuff(firstBuff);
      play('coin');
      useUi.getState().toast({
        kind: 'success',
        title: `🛎️ Bảo Staff Đã Giao Tới ${cyberStation}!`,
        body: `Đã nhận ${orderTitle} · Kích hoạt ${firstBuff}!`,
      });
    }, 5200);

    orderTimersRef.current.push(t1, t2);
  };

  const filteredStartApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return APP_REGISTRY;
    return APP_REGISTRY.filter(
      (entry) =>
        entry.label.toLowerCase().includes(q) ||
        entry.shortLabel.toLowerCase().includes(q) ||
        entry.keywords.includes(q),
    );
  }, [searchQuery]);

  const content = (
    <div
      className={`backdrop cn-backdrop ${monitorFullscreen ? 'is-fullscreen' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Màn Hình Máy Tính Windows 11 Cyber HNT"
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className={`cn-monitor-shell ${monitorFullscreen ? 'is-fullscreen' : ''}`}>
        {/* Top Monitor Hardware Bezel */}
        <div className="cn-monitor-bezel">
          <div className="cn-bezel-left">
            <span className="cn-led-dot" />
            <span className="cn-bezel-title">
              ASUS ROG SWIFT 280Hz · RTX 4070 Ti SUPER · CYBER GAME HNT TRẢNG DÀI
            </span>
          </div>
          <div className="cn-bezel-right">
            <span className="cn-bezel-ping">
              {turboMode ? 'ROG TURBO 360Hz · ' : ''}FPT FIBER 1Gbps · PING 4ms
            </span>
            <button
              type="button"
              className="cn-bezel-fs-btn"
              onClick={() => {
                play('click');
                setMonitorFullscreen((v) => !v);
              }}
              title={monitorFullscreen ? 'Thu gọn khung màn hình' : 'Phóng to màn hình toàn bộ'}
              aria-label={monitorFullscreen ? 'Thu gọn khung màn hình' : 'Phóng to màn hình toàn bộ'}
            >
              {monitorFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              <span>{monitorFullscreen ? 'Thu gọn' : 'Toàn màn hình'}</span>
            </button>
            <button
              type="button"
              className="cn-power-exit"
              onClick={onClose}
              title="Rời máy tính về phòng net (Esc)"
            >
              <Power size={12} /> Rời máy (Esc)
            </button>
          </div>
        </div>

        {/* Windows 11 Pro Esports Desktop */}
        <div
          className="cn-desktop"
          onClick={() => {
            if (startMenuOpen) setStartMenuOpen(false);
          }}
        >
          <div className="cn-desktop-grid-overlay" aria-hidden="true" />

          {/* 2-Column Desktop Shortcuts (Always fits cleanly on 720p & mobile!) */}
          <div className="cn-desktop-icons">
            {APP_REGISTRY.map((entry) => (
              <button
                key={entry.app}
                type="button"
                className="cn-desk-icon"
                onClick={(e) => {
                  e.stopPropagation();
                  openApp(entry.app);
                }}
              >
                {entry.badge ? (
                  <span className={`cn-desk-badge ${entry.badgeClass ?? ''}`}>{entry.badge}</span>
                ) : null}
                <span className="cn-desk-icon-box">{entry.icon(24)}</span>
                <span className="cn-desk-icon-label">{entry.label}</span>
              </button>
            ))}
          </div>

          {/* Center GCafe / Cyber HNT Quick-Launch Esports Hub */}
          <div className="cn-launcher-hub">
            <div className="cn-launcher-hero">
              <div className="cn-launcher-kicker">
                CYBER GAME HNT · MÁY {cyberStation} · WINDOWS 11 ESPORTS EDITION
              </div>
              <h3 className="cn-launcher-title">Kho Game Thi Đấu Chuyên Nghiệp 280Hz</h3>
              <p className="cn-launcher-sub">
                Chọn nhanh 1 trong 3 đấu trường bên dưới để vào trận toàn màn hình — hỗ trợ phím tắt chuẩn
                Esports.
              </p>
            </div>

            <div className="cn-game-cards">
              <button type="button" className="cn-game-card is-lol" onClick={() => openApp('lol')}>
                <div className="cn-game-card-top">
                  <span className="cn-game-card-icon">
                    <Sword size={20} color="#60a5fa" />
                  </span>
                  <span className="cn-game-tag">MOBA 1v1</span>
                </div>
                <h4>Liên Minh Huyền Thoại</h4>
                <p>
                  3 tướng Yasuo · Ahri · Ezreal, ăn lính kiếm vàng mua đồ, chắn phi tiêu Zed & phá Trụ Đỏ.
                </p>
                <div className="cn-game-card-cta">
                  <span>Vào Đường Giữa</span>
                  <ChevronRight size={14} />
                </div>
              </button>

              <button type="button" className="cn-game-card is-val" onClick={() => openApp('valorant')}>
                <div className="cn-game-card-top">
                  <span className="cn-game-card-icon">
                    <Crosshair size={20} color="#ff4655" />
                  </span>
                  <span className="cn-game-tag">3D FPS · 1v1/CO-OP</span>
                </div>
                <h4>VALORANT Protocol 3D</h4>
                <p>
                  8 Đặc Vụ · 32 Kỹ Năng · Khói Kín / Tele Omen / Flash · 18 Vũ Khí &amp; Đặt Spike 3D · 1v1
                  &amp; Co-op CyberNet.
                </p>
                <div className="cn-game-card-cta">
                  <span>Vào Sảnh VALORANT 3D</span>
                  <ChevronRight size={14} />
                </div>
              </button>

              <button type="button" className="cn-game-card is-aim" onClick={() => openApp('aimlab')}>
                <div className="cn-game-card-top">
                  <span className="cn-game-card-icon">
                    <Zap size={20} color="#34d399" />
                  </span>
                  <span className="cn-game-tag">+40–65 XU</span>
                </div>
                <h4>Aim Lab 280Hz HNT</h4>
                <p>
                  Luyện phản xạ vẩy tâm 10 bia trên máy chủ HNT — tính hạng S/A/B, nhận Xu & Danh tiếng thật.
                </p>
                <div className="cn-game-card-cta">
                  <span>Thi Phản Xạ Ngay</span>
                  <ChevronRight size={14} />
                </div>
              </button>
            </div>
          </div>

          {/* Floating CSM Billing Widget (Top-Right) */}
          <div className={`cn-csm-widget ${csmMinimized ? 'is-min' : ''}`}>
            <div className="cn-csm-head">
              <div className="row" style={{ gap: 6 }}>
                <span className="cn-led-dot" />
                <span style={{ fontSize: 11, fontWeight: 900, color: '#38bdf8' }}>CSM CYBER HNT</span>
              </div>
              <div className="row" style={{ gap: 5 }}>
                <span className="cn-csm-station-pill">{cyberStation}</span>
                <button
                  type="button"
                  onClick={() => setCsmMinimized((prev) => !prev)}
                  aria-label={csmMinimized ? 'Mở rộng thanh CSM' : 'Thu gọn thanh CSM'}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    padding: 2,
                  }}
                >
                  {csmMinimized ? <Square size={10} /> : <Minus size={10} />}
                </button>
              </div>
            </div>

            {!csmMinimized ? (
              <>
                <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
                  Hội viên: <strong style={{ color: '#facc15' }}>{me.displayName}</strong>
                </div>
                <div className="cn-csm-metrics tabular">
                  <div>
                    <div style={{ fontSize: 9, color: '#64748b' }}>GIỜ CHƠI CÒN LẠI</div>
                    <div
                      style={{ fontSize: 14.5, fontWeight: 900, color: '#34d399', fontFamily: 'monospace' }}
                    >
                      {formatCountdown(timeRemaining)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 9, color: '#64748b' }}>TÀI KHOẢN XU</div>
                    <div style={{ fontSize: 13.5, fontWeight: 900, color: '#fbbf24' }}>
                      {me.balances.coin.toLocaleString('vi-VN')}
                    </div>
                  </div>
                </div>
                {activeBuff ? <div className="cn-csm-buff">{activeBuff}</div> : null}
                <div className="row" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="cn-csm-action-btn"
                    onClick={() => {
                      play('cyber_order');
                      openApp('food');
                    }}
                  >
                    🍜 Bếp Net
                  </button>
                  <button
                    type="button"
                    className="cn-csm-action-btn"
                    onClick={() => {
                      play('coin');
                      setTimeRemaining((prev) => prev + 3600);
                      useUi.getState().toast({
                        kind: 'info',
                        title: '⚡ Gia Hạn Phiên Chơi',
                        body: `Đã mở rộng thêm +01:00:00 trải nghiệm tại máy ${cyberStation}.`,
                      });
                    }}
                  >
                    +1h Phiên
                  </button>
                </div>
              </>
            ) : null}
          </div>

          {/* Open Draggable Application Windows */}
          {openApps.map((app) => {
            const w = windows[app];
            if (w.minimized) return null;
            const meta = APP_MAP[app];
            const isActive = activeApp === app;

            return (
              <DraggableWindow
                key={app}
                title={meta.title}
                x={w.x}
                y={w.y}
                width={w.width}
                height={w.height}
                maximized={w.maximized}
                zIndex={w.zIndex}
                active={isActive}
                onFocus={() => focusWindow(app)}
                onMinimize={() => minimizeWindow(app)}
                onToggleMaximize={() => toggleMaximize(app)}
                onClose={() => closeWindow(app)}
                onMove={(nx, ny) => {
                  setWindows((prev) => ({
                    ...prev,
                    [app]: { ...prev[app], x: nx, y: ny },
                  }));
                }}
              >
                {app === 'thispc' ? <ThisPcWindow onOpenApp={openApp} /> : null}
                {app === 'lol' ? (
                  <LolMobaGame soundEnabled={soundEnabled} playerName={me.displayName} />
                ) : null}
                {app === 'valorant' ? (
                  <Suspense
                    fallback={
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'grid',
                          placeItems: 'center',
                          background: '#0f1923',
                          color: '#ece8e1',
                          fontWeight: 900,
                          letterSpacing: '0.12em',
                          textTransform: 'uppercase',
                          fontSize: 13,
                        }}
                      >
                        Đang khởi động động cơ 3D VALORANT Protocol…
                      </div>
                    }
                  >
                    <ValorantFpsGame
                      soundEnabled={soundEnabled}
                      playerName={me.displayName}
                      playerId={me.id}
                    />
                  </Suspense>
                ) : null}
                {app === 'aimlab' ? (
                  <AimLabReflexGame soundEnabled={soundEnabled} allowOfflinePractice />
                ) : null}
                {app === 'food' ? (
                  <FoodOrderWindow
                    cart={orderCart}
                    setCart={setOrderCart}
                    note={orderNote}
                    setNote={setOrderNote}
                    orders={orders}
                    onPlaceOrder={handlePlaceOrder}
                  />
                ) : null}
                {app === 'specs' ? (
                  <SpecsWindow
                    station={cyberStation}
                    turboMode={turboMode}
                    onToggleTurbo={() => setTurboMode((v) => !v)}
                  />
                ) : null}
                {app === 'browser' ? <BrowserWindow playerName={me.displayName} /> : null}
                {app === 'music' ? <MusicWindow soundEnabled={soundEnabled} /> : null}
                {app === 'recycle' ? <RecycleBinWindow /> : null}
              </DraggableWindow>
            );
          })}
        </div>

        {/* Windows 11 Start Menu Popup (With Live Search!) */}
        {startMenuOpen ? (
          <div className="cn-start-menu" onClick={(e) => e.stopPropagation()}>
            <div
              className="row"
              style={{
                background: 'rgba(30, 41, 59, 0.78)',
                borderRadius: 999,
                padding: '7px 14px',
                gap: 8,
                marginBottom: 14,
                border: '1px solid #334155',
              }}
            >
              <Search size={15} color="#94a3b8" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredStartApps[0]) {
                    openApp(filteredStartApps[0].app);
                  }
                }}
                placeholder="Tìm nhanh game hoặc ứng dụng (LMHT, Valorant, Aim Lab, Mì…)"
                aria-label="Tìm kiếm ứng dụng trong Start Menu"
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#fff',
                  fontSize: 12,
                  width: '100%',
                  outline: 'none',
                }}
              />
            </div>

            <div
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                color: '#94a3b8',
                marginBottom: 10,
                letterSpacing: '0.06em',
              }}
            >
              ỨNG DỤNG & TRÒ CHƠI ({filteredStartApps.length})
            </div>

            <div className="cn-start-grid">
              {filteredStartApps.map((entry) => (
                <button
                  key={entry.app}
                  type="button"
                  className="cn-start-item"
                  onClick={() => openApp(entry.app)}
                >
                  {entry.icon(22)}
                  <span>{entry.shortLabel}</span>
                </button>
              ))}
            </div>

            <div
              className="row"
              style={{
                justifyContent: 'space-between',
                borderTop: '1px solid #1e293b',
                paddingTop: 12,
              }}
            >
              <div className="row" style={{ gap: 10 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #0284c7, #6366f1)',
                    display: 'grid',
                    placeItems: 'center',
                    fontWeight: 900,
                    fontSize: 13,
                  }}
                >
                  {me.displayName.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 13, color: '#facc15' }}>{me.displayName}</div>
                  <div style={{ fontSize: 10.5, color: '#94a3b8' }}>Máy: {cyberStation} · Hội viên VIP</div>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  play('click');
                  onClose();
                }}
                style={{ color: '#f87171', gap: 6 }}
              >
                <Power size={14} /> Rời Máy (Esc)
              </Button>
            </div>
          </div>
        ) : null}

        {/* Windows 11 Taskbar */}
        <div className="cn-taskbar">
          <div className="cn-taskbar-left">
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 800,
                color: '#38bdf8',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Sparkles size={13} /> {cyberStation}
            </span>
          </div>

          <div className="cn-taskbar-center">
            {/* Start Button */}
            <button
              type="button"
              className={`cn-task-btn ${startMenuOpen ? 'is-active' : ''}`}
              onClick={() => {
                play('cyber_keyclick');
                setStartMenuOpen((prev) => !prev);
              }}
              title="Start Menu Windows 11"
              aria-label="Mở Start Menu"
              style={{ padding: '7px 11px' }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 6px)', gap: 2 }}>
                <span style={{ width: 6, height: 6, background: '#38bdf8', borderRadius: 1 }} />
                <span style={{ width: 6, height: 6, background: '#38bdf8', borderRadius: 1 }} />
                <span style={{ width: 6, height: 6, background: '#38bdf8', borderRadius: 1 }} />
                <span style={{ width: 6, height: 6, background: '#38bdf8', borderRadius: 1 }} />
              </div>
            </button>

            {/* Quick-pinned 3 Games + Opened Apps */}
            {Array.from(new Set<CyberWindowApp>(['lol', 'valorant', 'aimlab', ...openApps])).map((app) => {
              const isOpened = openApps.includes(app);
              const isActive = isOpened && activeApp === app && !windows[app].minimized;
              const entry = APP_MAP[app];
              return (
                <button
                  key={app}
                  type="button"
                  className={`cn-task-btn ${isActive ? 'is-active' : ''}`}
                  title={entry.label}
                  onClick={() => {
                    if (!isOpened) {
                      openApp(app);
                    } else if (windows[app].minimized) {
                      play('cyber_keyclick');
                      setWindows((prev) => ({
                        ...prev,
                        [app]: { ...prev[app], minimized: false },
                      }));
                      focusWindow(app);
                    } else if (isActive) {
                      minimizeWindow(app);
                    } else {
                      focusWindow(app);
                    }
                  }}
                >
                  {entry.icon(17)}
                  <span className="cn-task-pill" style={{ opacity: isOpened ? 1 : 0.2 }} />
                </button>
              );
            })}
          </div>

          <div className="row tabular" style={{ gap: 11, color: '#94a3b8', fontSize: 11 }}>
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              style={{
                background: 'none',
                border: 'none',
                color: soundEnabled ? '#38bdf8' : '#64748b',
                cursor: 'pointer',
                padding: 2,
              }}
              title="Bật/Tắt âm thanh máy tính"
              aria-label="Bật hoặc tắt âm thanh máy tính"
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
            <div className="row" style={{ gap: 4 }} title="Mạng FPT LAN 1.0 Gbps · Ping 4ms">
              <Wifi size={14} color="#10b981" />
              <span style={{ fontSize: 10, color: '#10b981', fontWeight: 800 }}>4ms</span>
            </div>
            <div
              style={{
                background: '#1e293b',
                padding: '1px 5px',
                borderRadius: 4,
                fontSize: 10,
                fontWeight: 800,
                color: '#38bdf8',
                border: '1px solid #334155',
              }}
              title="Bộ gõ tiếng Việt UniKey"
            >
              VIE
            </div>
            <div style={{ textAlign: 'right', lineHeight: 1.1 }}>
              <div style={{ fontWeight: 800, color: '#f8fafc', fontSize: 11 }}>{currentTime}</div>
              <div style={{ fontSize: 9, color: '#64748b' }}>{currentDate}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                play('click');
                setWindows((prev) => {
                  const copy = { ...prev };
                  (Object.keys(copy) as CyberWindowApp[]).forEach((k) => {
                    copy[k] = { ...copy[k], minimized: true };
                  });
                  return copy;
                });
                setActiveApp(null);
              }}
              title="Hiện màn hình Desktop"
              aria-label="Hiện màn hình Desktop"
              style={{
                width: 6,
                height: 26,
                background: 'transparent',
                border: 'none',
                borderLeft: '1px solid #334155',
                cursor: 'pointer',
                padding: 0,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

function DraggableWindow({
  title,
  x,
  y,
  width,
  height,
  maximized,
  zIndex,
  active,
  children,
  onFocus,
  onMinimize,
  onToggleMaximize,
  onClose,
  onMove,
}: {
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
  zIndex: number;
  active: boolean;
  children: React.ReactNode;
  onFocus: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  onMove: (nx: number, ny: number) => void;
}) {
  const isDragging = useRef(false);
  const dragStart = useRef({ mouseX: 0, mouseY: 0, startX: 0, startY: 0 });

  const handleMouseDown = (e: React.MouseEvent) => {
    onFocus();
    if (maximized) return;
    isDragging.current = true;
    dragStart.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      startX: x,
      startY: y,
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDragging.current) return;
      const dx = moveEvent.clientX - dragStart.current.mouseX;
      const dy = moveEvent.clientY - dragStart.current.mouseY;
      onMove(Math.max(8, dragStart.current.startX + dx), Math.max(8, dragStart.current.startY + dy));
    };

    const handleMouseUp = () => {
      isDragging.current = false;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <div
      onClick={onFocus}
      className={`cn-win ${active ? 'is-active' : ''} ${maximized ? 'is-max' : ''}`}
      style={{
        left: maximized ? 0 : x,
        top: maximized ? 0 : y,
        width: maximized ? '100%' : width,
        height: maximized ? '100%' : height,
        maxWidth: maximized ? '100%' : 'calc(100% - 16px)',
        maxHeight: maximized ? '100%' : 'calc(100% - 16px)',
        zIndex,
      }}
    >
      <div
        className="cn-win-titlebar"
        onMouseDown={handleMouseDown}
        onDoubleClick={onToggleMaximize}
        style={{ cursor: maximized ? 'default' : 'move' }}
      >
        <span className="cn-win-title">{title}</span>
        <div className="cn-win-controls">
          <button
            type="button"
            className="cn-win-ctrl-btn"
            onClick={(e) => {
              e.stopPropagation();
              onMinimize();
            }}
            title="Thu nhỏ xuống taskbar"
            aria-label="Thu nhỏ cửa sổ"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            className="cn-win-ctrl-btn"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMaximize();
            }}
            title="Phóng to / Thu nhỏ cửa sổ"
            aria-label="Phóng to hoặc thu nhỏ cửa sổ"
          >
            <Square size={11} />
          </button>
          <button
            type="button"
            className="cn-win-ctrl-btn is-close"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            title="Đóng cửa sổ"
            aria-label="Đóng cửa sổ"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="cn-win-body">{children}</div>
    </div>
  );
}
