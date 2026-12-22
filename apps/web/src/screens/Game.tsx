import { VehicleControls } from './panels/VehicleControls';
import { ShowroomHud } from './panels/ShowroomHud';
import { ResidentPanel } from './panels/ResidentPanel';
import { SwordShopPanel } from './panels/SwordShopPanel';
import {
  FISH,
  FISHING_RODS,
  OCEAN_ZONES,
  ZONES,
  mainHandItemId,
  stanceGripFor,
  weaponProfileFor,
  type ZoneId,
} from '@cozy/game-data';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Anchor,
  BookOpen,
  CalendarDays,
  ChevronDown,
  CloudSun,
  Compass,
  Fish,
  Flame,
  Gauge,
  Keyboard,
  LayoutGrid,
  LogOut,
  Map as MapIcon,
  MessageCircle,
  Package,
  Receipt,
  ScrollText,
  Shield,
  Smartphone,
  Smile,
  Sparkles,
  Star,
  Sword,
  Volume2,
  VolumeX,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { MartialHud } from './panels/MartialHud';
import { GameCanvas } from '../game/GameCanvas';
import { useCave } from '../game/cave-state';
import { net } from '../game/net';
import {
  activeWorldScene,
  cleanNearbyPoop,
  setLocalAppearance,
  setLocalHeldFish,
  townFishingController,
} from '../game/scenes';
import { computeStashHeldItem } from '../game/stash-held-item';
import { api, num, session, type Appearance, type EventHub, type Me } from '../lib/api';
import { formatCooldownVi, jitteredPollInterval, useCooldownRemaining } from '../lib/cooldown';
import { useDevice, type TouchControlsMode } from '../lib/device';
import { qk } from '../lib/queries';
import { isKeyBoundToActiveSkill } from '../lib/skill-keybinds';
import { play } from '../lib/sound';
import { isFarmRoomKind, useUi, type Panel } from '../lib/store';
import { BlankAvatar } from '../ui/AvatarPortrait';
import { CafeActivity, DeliveryHud, FishingActivity, startDelivery } from './activities';
import { DailyQuestsPanel, type DailyHubResponse } from './panels/DailyQuestsPanel';
import { InteriorVenueHud } from './InteriorActivities';
import { ApartmentEditor } from './panels/ApartmentEditor';
import { ApartmentGuestView } from './panels/ApartmentGuestView';
import { ApartmentsPanel } from './panels/ApartmentsPanel';
import { EventsPanel } from './panels/EventsPanel';
import { LedgerPanel } from './panels/LedgerPanel';
import { PlayerCardModal } from './panels/PlayerCard';
import { NpcDialogueStage } from './panels/NpcDialogueStage';
import { BackpackPanel } from './panels/BackpackPanel';
import { FishCompendium } from './panels/FishCompendium';
import { BidaArenaPanel } from './panels/BidaArenaPanel';
import { CyberNetPcPanel } from './panels/CyberNetPcPanel';
import { FarmPasswordModal } from './panels/FarmPasswordModal';
import { FarmPlotModal } from './panels/FarmPlotModal';
import { FarmSiloPanel } from './panels/FarmSiloPanel';
import { FarmHud } from './panels/FarmHud';
import { FarmBarnPanel } from './panels/FarmBarnPanel';
import { FarmArtisanPanel } from './panels/FarmArtisanPanel';
import { FarmOrderBoardPanel } from './panels/FarmOrderBoardPanel';
import { FarmUpgradesPanel } from './panels/FarmUpgradesPanel';
import { FarmTractorPanel } from './panels/FarmTractorPanel';
import { FarmHelpersPanel } from './panels/FarmHelpersPanel';
import { AdminWeatherModal } from './admin/AdminWeatherModal';
import { Sidebar } from './Sidebar';
import { Brand } from './Brand';
import { CaveHud } from './panels/CaveHud';
import { PoopMeter } from './hud/PoopMeter';
import { DNTU_HORROR_ROUTE, DNTU_TOUR_ROUTE, VIETPRODEV_TOUR_ROUTE } from '../tour/tour-bridge';
import { LandscapeGuard } from '../components/mobile/LandscapeGuard';
import { MobileQuickMenu } from '../components/mobile/MobileQuickMenu';
import { Button, CoinIcon, ConfirmDialog, Spinner, toastError } from '../ui/primitives';

const HorrorCanvas = lazy(() => import('../horror/HorrorCanvas'));
const MobileWorldControls = lazy(() => import('../components/mobile/MobileWorldControls'));

const EMOTES = [
  ['wave', '👋', 'Vẫy tay'],
  ['laugh', '😂', 'Cười lớn'],
  ['heart', '❤️', 'Yêu thích'],
  ['shock', '😱', 'Bất ngờ'],
  ['dance', '💃', 'Nhảy múa'],
  ['sleep', '💤', 'Ngủ say'],
  ['angry', '💢', 'Tức giận'],
  ['thumbs', '👍', 'Tuyệt vời'],
] as const;

export function GameScreen({ me, onSignedOut }: { me: Me; onSignedOut: () => void }) {
  const qc = useQueryClient();
  const panel = useUi((s) => s.panel);
  const setPanel = useUi((s) => s.setPanel);
  const activity = useUi((s) => s.activity);
  const activeDialogue = useUi((s) => s.activeDialogue);
  const room = useUi((s) => s.room);
  const touchControlsActive = useDevice((s) => s.touchControlsActive);
  const [weatherModalOpen, setWeatherModalOpen] = useState(false);
  const [mobileSocialOpen, setMobileSocialOpen] = useState(false);
  const [mobileQuickMenuOpen, setMobileQuickMenuOpen] = useState(false);
  const closePanel = useCallback(() => setPanel(null), [setPanel]);

  useEffect(() => {
    useUi.getState().setMyUserId(me.id);
    void net.goTownFresh();
    return () => {
      townFishingController?.cleanup();
      const ui = useUi.getState();
      ui.setPanel(null);
      ui.setActivity(null);
      ui.setZone(null);
      ui.setShowroomVehicle(null);
      ui.setRoom({ kind: 'town', label: 'Thị trấn' });
      void net.disconnect();
    };
  }, [me.id]);

  const stashHeldItem = useCallback(async () => {
    const currentMe = qc.getQueryData<Me>(qk.me) ?? me;
    const plan = computeStashHeldItem(currentMe.appearance);

    if (plan.action === 'unhold_fish') {
      play('click');
      setLocalHeldFish(null);
      const prevAppearance = currentMe.appearance;
      const nextAppearance = plan.nextAppearance;
      setLocalAppearance(nextAppearance);
      qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: nextAppearance } : old));

      try {
        const res = await api<{ ok: boolean; appearance: Appearance }>('/backpack/fish/unhold', {
          method: 'POST',
        });
        qc.invalidateQueries({ queryKey: ['backpack-fish'] });
        if (res.appearance) {
          qc.setQueryData(qk.me, (old: Me | undefined) =>
            old ? { ...old, appearance: res.appearance } : old,
          );
          setLocalAppearance(res.appearance);
        }
        const fishName = FISH.find((f) => f.id === plan.speciesId)?.name ?? 'Cá';
        useUi.getState().toast({
          kind: 'info',
          title: 'Đã cất vào balo (Phím F)',
          body: `Đã cất ${fishName} trên tay vào balo.`,
        });
      } catch (err) {
        setLocalAppearance(prevAppearance);
        qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: prevAppearance } : old));
        toastError(err, 'Không thể cất cá vào balo');
      }
      return;
    }

    if (plan.action === 'unequip_rod') {
      play('click');
      const prevAppearance = currentMe.appearance;
      const nextAppearance = plan.nextAppearance;
      setLocalAppearance(nextAppearance);
      qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: nextAppearance } : old));

      try {
        const res = await api<{ appearance: Appearance }>('/inventory/equip', {
          body: { itemId: null, slot: 'rod' },
        });
        qc.invalidateQueries({ queryKey: qk.shop });
        if (res.appearance) {
          qc.setQueryData(qk.me, (old: Me | undefined) =>
            old ? { ...old, appearance: res.appearance } : old,
          );
          setLocalAppearance(res.appearance);
        }
        const rodName = (FISHING_RODS as Record<string, { name: string }>)[plan.rodId!]?.name ?? 'Cần câu';
        useUi.getState().toast({
          kind: 'info',
          title: 'Đã cất vào balo (Phím F)',
          body: `Đã cất ${rodName} vào túi đồ.`,
        });
      } catch (err) {
        setLocalAppearance(prevAppearance);
        qc.setQueryData(qk.me, (old: Me | undefined) => (old ? { ...old, appearance: prevAppearance } : old));
        toastError(err, 'Không thể cất cần câu vào balo');
      }
      return;
    }

    play('pop');
    useUi.getState().toast({
      kind: 'info',
      title: 'Balo (Phím F)',
      body: 'Hiện không có cá hoặc cần câu nào đang cầm trên tay để cất.',
    });
  }, [me, qc]);

  // Keyboard shortcuts for non-game UI.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (room.kind === 'horror') return;
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (document.querySelector('.backdrop') || useUi.getState().activeDialogue) return;
      if (e.key === 'Enter' && !panel && !activity) {
        e.preventDefault();
        document.getElementById('chat-input')?.focus();
      }
      if (e.code === 'KeyF' || e.key === 'f' || e.key === 'F') {
        if (room.kind === 'cave' || room.kind === 'martial' || activity === 'fishing') return;
        e.preventDefault();
        void stashHeldItem();
        return;
      }
      if (e.code === 'KeyB' || e.key === 'b' || e.key === 'B') {
        e.preventDefault();
        if (activity) {
          townFishingController?.cleanup();
          useUi.getState().setActivity(null);
        }
        setPanel(panel === 'backpack' ? null : 'backpack');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panel, activity, setPanel, room.kind, stashHeldItem]);

  const isHorror = room.kind === 'horror';

  return (
    <div className="shell">
      {!isHorror && !me.emailVerified ? (
        <div className="verify-banner" role="status">
          <span className="verify-banner-msg">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>Tài khoản của bạn chưa được xác thực email (hoặc cần xác thực lại).</span>
          </span>
          <button type="button" className="verify-banner-btn" onClick={() => setPanel('wardrobe')}>
            Xác thực ngay trong Hồ sơ
          </button>
        </div>
      ) : null}
      {!isHorror ? (
        <TopBar
          me={me}
          onSignedOut={onSignedOut}
          onOpenWeatherModal={() => setWeatherModalOpen(true)}
          mobileSocialOpen={mobileSocialOpen}
          onToggleMobileSocial={() => setMobileSocialOpen((v) => !v)}
          onOpenMobileQuickMenu={() => setMobileQuickMenuOpen(true)}
        />
      ) : null}
      <div className="stage">
        <main className="world" aria-label={room.label}>
          <GameCanvas />
          {!isHorror ? <PoopMeter /> : null}
          {isHorror ? (
            <Suspense
              fallback={
                <div className="full-loader">
                  <Spinner />
                </div>
              }
            >
              <HorrorCanvas displayName={me.displayName} onExitToTown={() => void net.goTown('horror')} />
            </Suspense>
          ) : null}
          {!isHorror && room.kind === 'martial' ? <MartialHud /> : null}
          {!isHorror && room.kind === 'cave' ? <CaveHud /> : null}
          {!isHorror && isFarmRoomKind(room.kind) ? <FarmHud me={me} /> : null}
          {!isHorror ? (
            <WorldHud
              me={me}
              onOpenWeatherModal={() => setWeatherModalOpen(true)}
              onStashHeldItem={() => void stashHeldItem()}
            />
          ) : null}
          {!isHorror ? <InteriorVenueHud /> : null}
          {!isHorror && room.kind === 'showroom' ? <ShowroomHud /> : null}
          {!isHorror && activity === 'fishing' ? <FishingActivity /> : null}
          {!isHorror && activity === 'cafe' ? <CafeActivity /> : null}
          <ConnectionOverlay />
          {!isHorror && room.kind === 'apartment' && room.ownerId === me.id ? <ApartmentEditor /> : null}
          {!isHorror && room.kind === 'apartment' && room.ownerId && room.ownerId !== me.id ? (
            <ApartmentGuestView key={room.ownerId} ownerId={room.ownerId} />
          ) : null}
          {!isHorror && panel === 'shop-swords' ? <SwordShopPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'backpack' ? (
            <BackpackPanel me={me} initialTab="backpack" onClose={closePanel} />
          ) : null}
          {!isHorror && panel === 'tackle' ? (
            <BackpackPanel me={me} initialTab="tackle" onClose={closePanel} />
          ) : null}
          {!isHorror && panel === 'wardrobe' ? (
            <BackpackPanel me={me} initialTab="wardrobe" onClose={closePanel} />
          ) : null}
          {!isHorror && panel === 'profile' ? (
            <BackpackPanel me={me} initialTab="profile" onClose={closePanel} />
          ) : null}
          {!isHorror &&
          (['resident', 'farm-care', 'kitchen', 'aquarium'] as const).some((p) => p === panel) ? (
            <ResidentPanel
              key={panel}
              me={me}
              initialTab={
                panel === 'farm-care'
                  ? 'farm'
                  : panel === 'kitchen'
                    ? 'kitchen'
                    : panel === 'aquarium'
                      ? 'aquarium'
                      : 'quests'
              }
              onClose={closePanel}
            />
          ) : null}
          {!isHorror && panel === 'events' ? <EventsPanel onClose={closePanel} /> : null}
          {!isHorror && panel === 'daily' ? <DailyQuestsPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'apartments' ? <ApartmentsPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'ledger' ? <LedgerPanel onClose={closePanel} /> : null}
          {!isHorror && panel === 'fishdex' ? <FishCompendium onClose={closePanel} /> : null}
          {!isHorror && panel === 'bida' ? <BidaArenaPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'cybernet' ? <CyberNetPcPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-password' ? <FarmPasswordModal onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-plot' ? <FarmPlotModal me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-silo' ? <FarmSiloPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-barn' ? <FarmBarnPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-artisan' ? <FarmArtisanPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-orders' ? <FarmOrderBoardPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-upgrades' ? <FarmUpgradesPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-tractor' ? <FarmTractorPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && panel === 'farm-helpers' ? <FarmHelpersPanel me={me} onClose={closePanel} /> : null}
          {!isHorror && activeDialogue ? <NpcDialogueStage me={me} /> : null}
          {!isHorror && touchControlsActive ? (
            <Suspense fallback={null}>
              <MobileWorldControls me={me} />
            </Suspense>
          ) : null}
        </main>
        {!isHorror ? (
          <Sidebar me={me} mobileOpen={mobileSocialOpen} onCloseMobile={() => setMobileSocialOpen(false)} />
        ) : null}
      </div>
      {!isHorror ? <PlayerCardModal /> : null}
      {!isHorror && weatherModalOpen ? (
        <AdminWeatherModal onClose={() => setWeatherModalOpen(false)} />
      ) : null}
      <MobileQuickMenu open={mobileQuickMenuOpen} onClose={() => setMobileQuickMenuOpen(false)} />
      <LandscapeGuard />
    </div>
  );
}

function TopBar({
  me,
  onSignedOut,
  onOpenWeatherModal,
  mobileSocialOpen,
  onToggleMobileSocial,
  onOpenMobileQuickMenu,
}: {
  me: Me;
  onSignedOut: () => void;
  onOpenWeatherModal: () => void;
  mobileSocialOpen: boolean;
  onToggleMobileSocial: () => void;
  onOpenMobileQuickMenu: () => void;
}) {
  const panel = useUi((s) => s.panel);
  const touchMode = useDevice((s) => s.touchMode);
  const setTouchMode = useDevice((s) => s.setTouchMode);
  const setPanel = useUi((s) => s.setPanel);
  const room = useUi((s) => s.room);
  const muted = useUi((s) => s.muted);
  const setMuted = useUi((s) => s.setMuted);
  const graphicsQuality = useUi((s) => s.graphicsQuality);
  const setGraphicsQuality = useUi((s) => s.setGraphicsQuality);
  const showFps = useUi((s) => s.showFps);
  const setShowFps = useUi((s) => s.setShowFps);
  const [menu, setMenu] = useState(false);
  const [confirmLeaveCave, setConfirmLeaveCave] = useState(false);
  const caveFloor = useCave((s) => s.snapshot?.floor ?? 0);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const menuRef = useRef<HTMLDivElement>(null);

  const prevCoin = useRef(me.balances.coin);
  const [bump, setBump] = useState(false);
  useEffect(() => {
    if (me.balances.coin > prevCoin.current) {
      setBump(true);
      play('coin');
      const t = setTimeout(() => setBump(false), 450);
      prevCoin.current = me.balances.coin;
      return () => clearTimeout(t);
    }
    prevCoin.current = me.balances.coin;
  }, [me.balances.coin]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [menu]);

  const dailyHub = useQuery({
    queryKey: ['daily-hub'],
    queryFn: () => api<DailyHubResponse>('/daily'),
    refetchInterval: jitteredPollInterval(30_000),
  });
  const claimableDaily =
    (dailyHub.data?.quests.filter((q) => q.completed && !q.claimed).length ?? 0) +
    (dailyHub.data?.chests.filter((c) => c.unlocked && !c.claimed).length ?? 0) +
    (dailyHub.data?.streakMilestones.filter((m) => m.unlocked && !m.claimed).length ?? 0);

  const nav: {
    id: Panel | 'town' | 'admin' | 'weather';
    label: string;
    title: string;
    icon: React.ReactNode;
    onClick: () => void;
    current: boolean;
    badge?: number;
  }[] = [
    {
      id: 'daily',
      label: 'Nhiệm vụ',
      title: 'Nhiệm vụ ngày',
      icon: <Flame size={16} color="#ea580c" />,
      onClick: () => setPanel(panel === 'daily' ? null : 'daily'),
      current: panel === 'daily',
      badge: claimableDaily,
    },
    {
      id: 'resident',
      label: 'Cư dân',
      title: 'Sổ cư dân',
      icon: <ScrollText size={16} />,
      onClick: () => setPanel('resident'),
      current: panel === 'resident',
    },
    {
      id: 'town',
      label: 'Thị trấn',
      title: 'Thị trấn',
      icon: <MapIcon size={16} />,
      onClick: () => {
        if (room.kind === 'cave') {
          setConfirmLeaveCave(true);
          return;
        }
        setPanel(null);
        if (room.kind !== 'town') void net.goTown();
      },
      current: !panel && room.kind === 'town',
    },
    {
      id: 'backpack',
      label: 'Balo',
      title: 'Balo (B)',
      icon: <Package size={16} />,
      onClick: () => setPanel(panel === 'backpack' ? null : 'backpack'),
      current: panel === 'backpack' || panel === 'tackle' || panel === 'wardrobe',
    },
    {
      id: 'events',
      label: 'Sự kiện',
      title: 'Bảng tin sự kiện',
      icon: <CalendarDays size={16} />,
      onClick: () => setPanel('events'),
      current: panel === 'events',
    },
    ...(me.role === 'admin'
      ? [
          {
            id: 'weather' as const,
            label: 'Thời tiết',
            title: 'Thời tiết (Test)',
            icon: <CloudSun size={16} color="#0284c7" />,
            onClick: onOpenWeatherModal,
            current: false,
          },
          {
            id: 'admin' as const,
            label: 'Quản trị',
            title: 'Bảng điều khiển quản trị',
            icon: <Shield size={16} color="var(--reward)" />,
            onClick: () => navigate('/admin'),
            current: false,
          },
        ]
      : []),
  ];

  async function signOut() {
    await api('/auth/logout', { body: {} }).catch(() => undefined);
    await net.disconnect();
    session.clear();
    qc.clear();
    onSignedOut();
  }

  return (
    <header className="topbar">
      <Brand />
      <nav className="nav" aria-label="Menu chính">
        {nav.map((n) => (
          <button
            key={n.id}
            type="button"
            className="nav-btn"
            aria-current={n.current ? 'page' : undefined}
            aria-label={n.title}
            onClick={n.onClick}
            title={n.title}
          >
            {n.icon}
            <span className="nav-label">{n.label}</span>
            {n.badge && n.badge > 0 ? <span className="nav-badge tabular">{n.badge}</span> : null}
          </button>
        ))}
      </nav>
      <div className="balances">
        <button
          type="button"
          className={`balance balance-coin ${bump ? 'bump' : ''}`}
          onClick={() => setPanel('ledger')}
          title="Xu — chi tiêu mua sắm cần câu, siêu xe, thuyền và nội thất"
        >
          <span className="balance-icon">
            <CoinIcon />
          </span>
          <span>
            <div className="balance-value tabular">{num(me.balances.coin)}</div>
            <div className="balance-label">Xu</div>
          </span>
        </button>
        <button
          type="button"
          className="balance balance-fame"
          onClick={() => setPanel('ledger')}
          title="Danh tiếng — kiếm từ hoạt động và sự kiện"
        >
          <span className="balance-icon">
            <Star size={14} />
          </span>
          <span>
            <div className="balance-value tabular">{num(me.balances.fame)}</div>
            <div className="balance-label">Danh tiếng</div>
          </span>
        </button>
      </div>
      <FpsBadge />
      <button
        type="button"
        className="icon-btn mobile-quickmenu-btn"
        aria-label="Mở Menu nhanh và Cài đặt di động"
        onClick={onOpenMobileQuickMenu}
      >
        <LayoutGrid size={18} />
      </button>
      <button
        type="button"
        className="icon-btn mobile-social-btn"
        aria-label="Mở bảng Trò chuyện và Bạn bè"
        aria-expanded={mobileSocialOpen}
        onClick={onToggleMobileSocial}
      >
        <MessageCircle size={18} />
      </button>
      <div className="topbar-menu-wrap" ref={menuRef}>
        <button
          type="button"
          className="avatar-btn"
          aria-label="Menu tài khoản"
          aria-haspopup="menu"
          aria-expanded={menu}
          onClick={() => setMenu((v) => !v)}
        >
          <span className="avatar-chip">
            <BlankAvatar />
          </span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        {menu ? (
          <div className="menu" role="menu">
            <div className="menu-profile">
              <div className="menu-profile-row">
                <strong>{me.displayName}</strong>
                <span className={me.emailVerified ? 'pill pill-primary' : 'pill pill-warn'}>
                  {me.emailVerified ? 'Đã xác thực' : 'Chưa xác thực'}
                </span>
              </div>
              <div className="muted menu-profile-title">{me.title}</div>
            </div>
            <div className="menu-sep" />
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenu(false);
                setPanel('backpack');
              }}
            >
              <Package size={16} /> Balo cá nhân (Tủ đồ & Hồ sơ)
            </button>
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenu(false);
                setPanel('daily');
              }}
            >
              <Flame size={16} /> Nhiệm vụ ngày & Rương báu
            </button>
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenu(false);
                setPanel('fishdex');
              }}
            >
              <BookOpen size={16} /> Từ điển cá ({FISH.length} loài)
            </button>
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenu(false);
                setPanel('ledger');
              }}
            >
              <Receipt size={16} /> Lịch sử giao dịch
            </button>
            <button role="menuitem" className="menu-item" onClick={() => setMuted(!muted)}>
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />} Âm thanh: {muted ? 'Tắt' : 'Bật'}
            </button>
            <button
              role="menuitem"
              className="menu-item"
              onClick={() =>
                setGraphicsQuality(
                  graphicsQuality === 'auto'
                    ? 'performance'
                    : graphicsQuality === 'performance'
                      ? 'high'
                      : 'auto',
                )
              }
              title="Tự động tối ưu hiệu ứng khi đông người chơi, hoặc chọn Siêu mượt cho máy cấu hình thấp"
            >
              <Gauge size={16} /> Đồ họa:{' '}
              {graphicsQuality === 'auto'
                ? 'Tự động'
                : graphicsQuality === 'performance'
                  ? 'Siêu mượt'
                  : 'Cao'}
            </button>
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => setShowFps(!showFps)}
              title="Hiển thị bộ đếm FPS và thời gian khung hình trực tiếp trên thanh trên cùng"
            >
              <Activity size={16} /> Hiện FPS: {showFps ? 'Bật' : 'Tắt'}
            </button>
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                const order: TouchControlsMode[] = ['auto', 'on', 'off'];
                setTouchMode(order[(order.indexOf(touchMode) + 1) % order.length]!);
              }}
              title="Chế độ nút cảm ứng cho điện thoại/máy tính bảng (Tự động tắt trên máy tính)"
            >
              <Smartphone size={16} /> Cảm ứng:{' '}
              {touchMode === 'auto' ? 'Tự động' : touchMode === 'on' ? 'Luôn bật' : 'Tắt'}
            </button>
            {me.role === 'admin' ? (
              <button role="menuitem" className="menu-item" onClick={() => navigate('/admin')}>
                <Shield size={16} /> Bảng điều khiển quản trị
              </button>
            ) : null}
            <div className="menu-sep" />
            <button role="menuitem" className="menu-item" onClick={() => void signOut()}>
              <LogOut size={16} /> Đăng xuất
            </button>
          </div>
        ) : null}
      </div>
      {confirmLeaveCave ? (
        <ConfirmDialog
          title="Rời Hang Ngọc về Thị trấn?"
          body={
            caveFloor > 0
              ? `Bạn đang ở Tầng ${caveFloor}. Rời hang lúc này sẽ hủy Cổ Ngữ Chúc Phúc và tiến độ giao tranh của tầng hiện tại. Khoáng sản và Xu đã nhặt vẫn được giữ nguyên an toàn.`
              : 'Bạn có chắc muốn rời Cửa Hang Ngọc quay về Thị trấn Biên Hòa không?'
          }
          confirmLabel="Về Thị trấn"
          danger={caveFloor > 0}
          guardDelayMs={350}
          onClose={() => setConfirmLeaveCave(false)}
          onConfirm={() => {
            setConfirmLeaveCave(false);
            setPanel(null);
            if (net.isConnected()) {
              net.send('cave:action', { action: 'exit_town' });
            } else {
              void net.goTown('cave');
            }
          }}
        />
      ) : null}
    </header>
  );
}

/** Isolated 1Hz FPS & frame-time readout so enabling it NEVER re-renders TopBar or GameScreen. */
const FpsBadge = memo(function FpsBadge() {
  const showFps = useUi((s) => s.showFps);
  const perfStats = useUi((s) => (s.showFps ? s.perfStats : null));
  if (!showFps) return null;

  const fps = Math.max(0, Math.round(perfStats?.fps ?? 0));
  const frameMs = Math.max(0, Math.round(perfStats?.frameMs ?? 0));
  const tone = fps >= 55 ? 'good' : fps >= 35 ? 'warn' : 'low';

  return (
    <span
      className={`fps-badge fps-badge--${tone} tabular`}
      role="status"
      aria-live="off"
      title={`Hiệu năng khung hình: ${fps} FPS (${frameMs}ms / khung)`}
    >
      {fps} FPS · {frameMs}ms
    </span>
  );
});

const ZONE_ACTIONS: Partial<Record<ZoneId, { cta: string; hint: string }>> = {
  martial: { cta: 'Vào Đại hội Võ thuật', hint: 'Học chiêu, luyện kiếm và tỷ thí cùng người chơi' },
  pier: {
    cta: 'Lên thuyền / Thả cần',
    hint: 'Bến nhỏ có cá thường · Đi thuyền ra sông để câu cá hiếm, giá trị hơn',
  },
  vehicle_shop: {
    cta: 'Vào phòng trưng bày',
    hint: 'Vào gara xem xe đạp, xe máy và ô tô · Mua ngay tại bục xe',
  },
  fishing_shop: { cta: 'Mua cần câu & Ngư cụ', hint: 'Sắm cần câu xịn, tăng cơ hội săn cá khổng lồ' },
  delivery: { cta: 'Nhận đơn hàng', hint: 'Giao kiện hàng quanh thị trấn' },
  cafe: { cta: 'Bắt đầu ca làm', hint: 'Pha chế đồ uống cho khách hàng kỳ lạ' },
  fashion: { cta: 'Xem trang phục', hint: 'Mũ nón, áo quần và phụ kiện cá tính' },
  furniture: { cta: 'Xem nội thất', hint: 'Vật phẩm trang trí căn hộ của bạn' },
  apartments: { cta: 'Về nhà', hint: 'Bước vào căn hộ của bạn' },
  events: { cta: 'Mở bảng sự kiện', hint: 'Tham gia sự kiện tiếp theo' },
  ai_kiosk: {
    cta: 'Mở Trạm Sôi Nổi',
    hint: 'Nhận thưởng Nhiệm vụ ngày, Mở 4 Rương Năng Động & Giữ lửa chuyên cần',
  },
  vietprodev: {
    cta: 'Vào Ca Đêm (3D Kinh Dị)',
    hint: 'Công Ty VietProDev · Sự cố SEV-1 lúc 02:14 SA · Sinh tồn Solo hoặc Co-op tối đa 4 người',
  },
  dntu: {
    cta: 'Vào Trường DNTU (3D)',
    hint: 'Đại học Công nghệ Đồng Nai · Tham quan toàn cảnh khuôn viên 3D chuẩn bố cục thực tế',
  },
  comga: { cta: 'Vào quán Cơm Gà', hint: 'Cơm Gà Xối Mỡ 68 Biên Hòa · Phụ bếp xối mỡ da giòn' },
  bida: { cta: 'Vào quán Bida', hint: 'CLB Bida H2S Trảng Dài Biên Hòa (Giao lưu 1v1)' },
  cybernet: { cta: 'Vào Cyber Game', hint: 'Cyber Game HNT Trảng Dài · Đấu trường phản xạ Esports 280Hz' },
  farm_gate: { cta: 'Vào Trang Trại', hint: 'Trang trại nông thôn Nam Bộ' },
  coral_reef: {
    cta: 'Thả cần thượng nguồn',
    hint: 'Cá nước ngọt hiếm: cá lóc, cá koi, cá hồi · Có cơ hội gặp cá sử thi',
  },
  open_sea: {
    cta: 'Thả cần sông Đồng Nai',
    hint: 'Giữa dòng: cá hiếm và sử thi · Cơ hội cá quý cao hơn thượng nguồn',
  },
  abyssal_trench: {
    cta: 'Săn Thủy Quái Sông Sâu',
    hint: 'Hạ lưu sâu: cá quý và thần ngư · Cần Tàu Viễn Dương Hoàng Kim',
  },
  return_channel: {
    cta: 'Về bến Biên Hòa',
    hint: 'Phao luồng dẫn ngược dòng về cầu tàu thị trấn Biên Hòa',
  },
  angler_dock: { cta: 'Câu cá chân cầu', hint: 'Cá sông hiếm dưới chân Cầu Hóa An' },
};

function WorldHud({
  me,
  onOpenWeatherModal,
  onStashHeldItem,
}: {
  me: Me;
  onOpenWeatherModal: () => void;
  onStashHeldItem: () => void;
}) {
  const navigate = useNavigate();
  const currentHeldInfo = useMemo(() => {
    if (me.appearance?.heldFish) {
      const fish = FISH.find((f) => f.id === me.appearance.heldFish?.speciesId);
      return {
        name: fish?.name ?? 'Cá',
        icon: '🐟',
      };
    }
    if (me.appearance?.rod) {
      const rod = (FISHING_RODS as Record<string, { name: string }>)[me.appearance.rod];
      return {
        name: rod?.name ?? 'Cần câu',
        icon: '🎣',
      };
    }
    return null;
  }, [me.appearance?.heldFish, me.appearance?.rod]);

  const zone = useUi((s) => s.zone);
  const room = useUi((s) => s.room);
  const panel = useUi((s) => s.panel);
  const activity = useUi((s) => s.activity);
  const activeDialogue = useUi((s) => s.activeDialogue);
  const delivery = useUi((s) => s.delivery);
  const zoom = useUi((s) => s.zoom);
  const weather = useUi((s) => s.weather);
  const poopNearby = useUi((s) => s.poopNearby);
  // Task 61 — true only while standing on the boat-berth half of the pier (y >= 26 * TILE).
  const pierBerth = useUi((s) => s.pierBerth);
  const setPanel = useUi((s) => s.setPanel);
  const setActivity = useUi((s) => s.setActivity);
  const combat = useUi((s) => s.combat);
  const setCombat = useUi((s) => s.setCombat);
  // Task 49: combat stance no longer requires gear — bare hands fight with fist combos. The button
  // is still hidden for the legacy chibi renderer, which ships no combat atlas (LPC only).
  // Task 63 — the main hand resolves through one helper (tool → weapon → mapped shop sword), so
  // the HUD button never desyncs from what combat code will actually swing.
  const canFight = Boolean(mainHandItemId(me.appearance?.lpc, me.appearance?.sword ?? null));
  // Task 45: the drawn guard is one- or two-handed depending on the equipped family.
  const stanceGrip = stanceGripFor(
    weaponProfileFor(mainHandItemId(me.appearance?.lpc, me.appearance?.sword ?? null)),
  );
  const [emotes, setEmotes] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const emotesRef = useRef<HTMLDivElement>(null);
  const helpRef = useRef<HTMLDivElement>(null);
  const lastEmoteAt = useRef(0);

  useEffect(() => {
    if (!emotes) return;
    const onDown = (e: MouseEvent) => !emotesRef.current?.contains(e.target as Node) && setEmotes(false);
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && setEmotes(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [emotes]);

  useEffect(() => {
    if (!helpOpen) return;
    const onDown = (e: MouseEvent) => !helpRef.current?.contains(e.target as Node) && setHelpOpen(false);
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && setHelpOpen(false);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onEsc);
    };
  }, [helpOpen]);
  const events = useQuery({
    queryKey: qk.events,
    queryFn: () => api<EventHub>('/events'),
    refetchInterval: jitteredPollInterval(15_000),
  });

  const action = (room.kind === 'town' || room.kind === 'ocean') && zone ? ZONE_ACTIONS[zone] : undefined;
  const zoneLabel = zone
    ? (ZONES.find((z) => z.id === zone)?.label ?? OCEAN_ZONES.find((z) => z.id === zone)?.label)
    : null;
  const deliveringHere = delivery && zone === delivery.destination;

  function runAction() {
    if (!zone) return;
    play('click');
    switch (zone) {
      case 'martial':
        return void net.goMartial();
      case 'pier':
        // Task 61 — the berth is the southern pier tip (see `pierBerth` in the store, fed by the
        // town scene's onSelfMove). On the fishing stretch E always casts, boat or no boat.
        if (useUi.getState().pierBerth && me.appearance.boat) {
          return void net.goOcean();
        }
        return setActivity('fishing');
      case 'coral_reef':
      case 'angler_dock':
      case 'open_sea':
      case 'abyssal_trench':
        return setActivity('fishing');
      case 'return_channel':
        return void net.goTown();
      case 'vehicle_shop':
        return net.send('showroom:enter', {});
      case 'fishing_shop':
        return setPanel('shop-rods');
      case 'cafe':
        return setActivity('cafe');
      case 'delivery':
        return void startDelivery();
      case 'fashion':
        return setPanel('shop-fashion');
      case 'furniture':
        return setPanel('shop-furniture');
      case 'apartments':
        return void net.goApartment(me.id, 'Căn hộ của bạn');
      case 'events':
        return setPanel('events');
      case 'ai_kiosk':
        return setPanel('daily');
      case 'vietprodev': {
        return void net.goHorror({ mode: 'solo', label: 'VietProDev — Ca Đêm (3D)' });
      }
      case 'dntu':
        return void navigate(DNTU_TOUR_ROUTE);
      case 'comga':
        return void net.goComGa('Cơm Gà Xối Mỡ 68 Biên Hòa');
      case 'bida':
        return void net.goBida('CLB Bida H2S Trảng Dài (Biên Hòa)');
      case 'cybernet':
        return void net.goCyberNet();
      case 'farm_gate':
        return void net.goFarm(me.id, 'Trang Trại Cá Nhân');
    }
  }

  const worldKeyStateRef = useRef({ panel, activity, action, delivery, runAction, roomKind: room.kind });
  worldKeyStateRef.current = { panel, activity, action, delivery, runAction, roomKind: room.kind };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      const s = worldKeyStateRef.current;
      const uiState = useUi.getState();
      if (s.panel || s.activity || uiState.activeDialogue || document.querySelector('.backdrop')) return;
      const activeRoom = activeWorldScene?.scene.key ?? s.roomKind;
      const caveFloor = useCave.getState().snapshot?.floor ?? 0;
      if (isKeyBoundToActiveSkill(e.key, uiState.skillKeybinds, activeRoom, caveFloor, e.code)) return;
      if (e.key === 'e' || e.key === 'E') {
        // A pile underfoot takes priority over the zone action: E cleans it instead.
        if (cleanNearbyPoop()) return;
        if (s.action && !s.delivery) s.runAction();
      }
      if (e.key === 'q' || e.key === 'Q') setEmotes((v) => !v);
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        useUi.getState().setZoom((z) => z + 0.15);
      }
      if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        useUi.getState().setZoom((z) => z - 0.15);
      }
      if (e.key === '0') {
        e.preventDefault();
        useUi.getState().setZoom(1.0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /**
   * Task 57 — what the `E` key does right now, stated in one word: fishing gear casts at the
   * riverbank, a boat rider sails from the pier, a pile underfoot cleans up, anything else reads
   * as a plain interaction. The E handlers below already run the matching action.
   * Task 61 — the pier is split by feet, not gear: the bridge stretch over water (y < 26 * TILE)
   * always reads "thả cần" even for boat owners; only the southern berth tip (y >= 26 * TILE,
   * next to OCEAN_RETURN_SPAWN) offers "lái thuyền".
   */
  const eActionLabel = (() => {
    if (poopNearby) return 'dọn dẹp';
    if (activity || panel || (delivery && !deliveringHere)) return 'tương tác';
    if (zone === 'pier' && room.kind === 'town')
      return pierBerth && me.appearance.boat ? 'lái thuyền' : 'thả cần';
    if (room.kind === 'ocean' && action) return zone === 'return_channel' ? 'về thị trấn' : 'thả cần';
    return 'tương tác';
  })();

  const ev = events.data?.current;

  const tempText = Number.isFinite(weather.temperatureC) ? `${Math.round(weather.temperatureC)}°C` : '30°C';
  const timeText = weather.timeString && !weather.timeString.includes('NaN') ? weather.timeString : '--:--';
  const weatherLabel = weather.conditionLabelVi || 'Nắng ấm';
  const windText = Number.isFinite(weather.windSpeedKmh) ? `${Math.round(weather.windSpeedKmh)} km/h` : '--';

  return (
    <>
      <div className="hud-top">
        <div className="hud-top-left">
          <div className="location-chip">
            <span className="dot" aria-hidden="true" />
            <Compass size={14} className="location-chip-icon" aria-hidden="true" />
            <span>{room.kind === 'town' ? (zoneLabel ?? 'Thị trấn') : room.label}</span>
          </div>
          <button
            type="button"
            className={`weather-chip ${weather.isOverridden ? 'weather-chip--override' : ''} ${me.role === 'admin' ? 'weather-chip--interactive' : ''}`}
            onClick={() => me.role === 'admin' && onOpenWeatherModal()}
            disabled={me.role !== 'admin'}
            title={`Thời tiết Biên Hòa: ${weatherLabel} · Nhiệt độ ${tempText} · Gió ${windText}${me.role === 'admin' ? ' (Nhấn để mở Bảng Thời tiết & Concept Noel)' : ''}`}
          >
            <span className="dot" aria-hidden="true" />
            <CloudSun size={14} className="weather-chip-icon" aria-hidden="true" />
            <span className="tabular">
              Biên Hòa {tempText} · {timeText}
            </span>
          </button>
          {room.kind === 'town' && (weather.townConcept ?? 'christmas') === 'christmas' ? (
            <button
              type="button"
              className={`weather-chip ${me.role === 'admin' ? 'weather-chip--interactive' : ''}`}
              onClick={() => me.role === 'admin' && onOpenWeatherModal()}
              disabled={me.role !== 'admin'}
              title={
                me.role === 'admin'
                  ? 'Concept Giáng Sinh (Noel) đang BẬT — Nhấn để bật/tắt hoặc gọi Ông Già Noel bay!'
                  : 'Lễ Hội Giáng Sinh Biên Hòa đang diễn ra · Bấm Cây Thông Quảng Trường hoặc Ông Già Noel trên trời!'
              }
              style={{
                background: 'linear-gradient(135deg, rgba(153, 27, 27, 0.92), rgba(21, 128, 61, 0.9))',
                borderColor: 'rgba(254, 240, 138, 0.65)',
                color: '#fef9c3',
              }}
            >
              <span aria-hidden="true">🎄</span>
              <span>Noel</span>
            </button>
          ) : null}
          {room.kind === 'apartment' ||
          room.kind === 'company' ||
          room.kind === 'university' ||
          room.kind === 'comga' ||
          room.kind === 'bida' ||
          room.kind === 'cybernet' ||
          isFarmRoomKind(room.kind) ? (
            <Button
              size="sm"
              onClick={() => void net.goTown(isFarmRoomKind(room.kind) ? room.kind : undefined)}
            >
              <MapIcon size={15} /> Về thị trấn
            </Button>
          ) : null}
          {room.kind === 'bida' ? (
            <Button size="sm" variant="reward" onClick={() => setPanel('bida')}>
              Bida Arena (Tạo phòng &amp; Ghép đấu)
            </Button>
          ) : null}
        </div>
        {ev && events.data ? (
          <EventCountdownChip
            ev={ev}
            serverTime={events.data.serverTime}
            dataUpdatedAt={events.dataUpdatedAt}
            onOpenEvents={() => setPanel('events')}
          />
        ) : null}
      </div>

      <div className="hud-bottom">
        {delivery ? <DeliveryHud /> : null}
        {action && !activity && !panel && !activeDialogue && !(delivery && !deliveringHere) ? (
          <div className="prompt" role="status">
            <div className="prompt-main">
              <div className="prompt-icon" aria-hidden="true">
                <Sparkles size={17} />
              </div>
              <div className="prompt-text">
                <strong>
                  {zone === 'pier' && room.kind === 'town' ? 'Cầu Hóa An & Bến Thuyền' : zoneLabel}
                </strong>
                <span>
                  {zone === 'pier' && room.kind === 'town'
                    ? me.appearance.boat
                      ? 'Thả cần ngay bến nhỏ, hoặc lái thuyền ra Sông Đồng Nai săn cá hiếm.'
                      : 'Bến nhỏ có cá thường. Ghé Tiệm Bác Ba sắm thuyền để ra sông săn cá quý.'
                    : action.hint}
                </span>
              </div>
            </div>
            {zone === 'pier' && room.kind === 'town' ? (
              <div className="prompt-actions">
                {me.appearance.boat ? (
                  // The tip of the pier is the berth; everywhere else on it, E casts.
                  <>
                    <Button variant={pierBerth ? 'reward' : 'secondary'} onClick={() => void net.goOcean()}>
                      {pierBerth ? <span className="kbd">E</span> : null}
                      <Anchor size={15} aria-hidden="true" />
                      <span>Ra Sông Đồng Nai</span>
                    </Button>
                    <Button
                      variant={pierBerth ? 'secondary' : 'primary'}
                      onClick={() => setActivity('fishing')}
                    >
                      {pierBerth ? null : <span className="kbd">E</span>}
                      <Fish size={15} aria-hidden="true" />
                      <span>Thả cần câu</span>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="primary" onClick={() => setActivity('fishing')}>
                      <span className="kbd">E</span>
                      <Fish size={15} aria-hidden="true" />
                      <span>Thả cần câu</span>
                    </Button>
                    <Button variant="secondary" onClick={() => setPanel('shop-rods')}>
                      <Anchor size={15} aria-hidden="true" />
                      <span>Tiệm Bác Ba</span>
                    </Button>
                  </>
                )}
              </div>
            ) : zone === 'vietprodev' && room.kind === 'town' ? (
              <div className="prompt-actions">
                <Button variant="primary" onClick={runAction}>
                  <span className="kbd">E</span>
                  <span>{action.cta}</span>
                </Button>
                <Button
                  variant="reward"
                  onClick={() => {
                    play('click');
                    void net.goHorror({ mode: 'coop' });
                  }}
                >
                  <span>Co-op (1–4 người)</span>
                </Button>
                <Button variant="secondary" onClick={() => navigate(VIETPRODEV_TOUR_ROUTE)}>
                  <span>Tham quan ban ngày 3D</span>
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    play('click');
                    void net.goCompany('Văn Phòng VietProDev');
                  }}
                >
                  <span>Văn phòng 2D</span>
                </Button>
              </div>
            ) : zone === 'dntu' && room.kind === 'town' ? (
              <div className="prompt-actions">
                <Button variant="primary" onClick={runAction}>
                  <span className="kbd">E</span>
                  <span>{action.cta}</span>
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    play('click');
                    navigate(DNTU_HORROR_ROUTE);
                  }}
                >
                  <span>🌙 Học Kỳ Thứ 13 (Kinh Dị 3D)</span>
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    play('click');
                    void net.goUniversity('Đại Học Công Nghệ Đồng Nai (DNTU)');
                  }}
                >
                  <span>Khuôn viên 2D (Học bổng)</span>
                </Button>
              </div>
            ) : (
              <div className="prompt-actions">
                <Button variant="primary" onClick={runAction}>
                  <span className="kbd">E</span>
                  <span>{action.cta}</span>
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div className="hud-tools">
        <VehicleControls me={me} />
        {canFight ? (
          <button
            className="hud-tool"
            aria-pressed={combat}
            aria-label={combat ? 'Cất vũ khí vào bao (X)' : 'Rút vũ khí ra (X)'}
            title={
              (combat ? 'Cất vũ khí vào bao' : 'Rút vũ khí ra') +
              ` (X) · Tư thế ${stanceGrip === 'two-hand' ? 'hai tay' : 'một tay'}` +
              ' · Chuột trái hoặc J chém · K tung chiêu'
            }
            style={combat ? { borderColor: '#f59e0b', background: 'rgba(245, 158, 11, 0.22)' } : undefined}
            onClick={() => setCombat(!combat)}
          >
            <Sword size={20} />
          </button>
        ) : null}
        <div className="hud-tool-popover-wrap" ref={emotesRef}>
          <button
            type="button"
            className="hud-tool"
            aria-pressed={emotes}
            aria-label="Cảm xúc (Q)"
            title="Biểu cảm (Q)"
            onClick={() => setEmotes((v) => !v)}
          >
            <Smile size={20} />
          </button>
          {emotes ? (
            <div className="emote-wheel" role="menu" aria-label="Biểu cảm">
              {EMOTES.map(([id, icon, label]) => (
                <button
                  key={id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const now = Date.now();
                    if (now - lastEmoteAt.current < 1200) return;
                    lastEmoteAt.current = now;
                    net.send('emote', { emote: id });
                    setEmotes(false);
                  }}
                >
                  {icon}
                  <span>{label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {currentHeldInfo ? (
          <button
            type="button"
            className="hud-tool hud-tool--held"
            aria-label={`Cất ${currentHeldInfo.name} vào balo (F)`}
            title={`Cất ${currentHeldInfo.name} vào balo (Nhấn F)`}
            onClick={onStashHeldItem}
          >
            <span className="hud-tool-emoji" aria-hidden="true">
              {currentHeldInfo.icon}
            </span>
          </button>
        ) : null}
        <button
          type="button"
          className="hud-tool"
          aria-label="Balo cá nhân (B)"
          title="Balo cá nhân (B)"
          onClick={() => setPanel(panel === 'backpack' ? null : 'backpack')}
        >
          <Package size={20} />
        </button>
      </div>

      <div
        className={`hud-right-controls ${isFarmRoomKind(room.kind) || room.kind === 'cave' ? 'hud-right-controls--farm' : ''}`}
      >
        <div className="zoom-card" role="group" aria-label="Tầm nhìn bản đồ">
          <button
            type="button"
            className="zoom-btn"
            title="Phóng to bản đồ (+ hoặc cuộn chuột lên)"
            aria-label="Phóng to bản đồ"
            onClick={() => useUi.getState().setZoom((z) => z + 0.15)}
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            className="zoom-level tabular"
            title="Nhấp để đặt lại 100% (Phím 0)"
            aria-label={`Mức phóng to ${Math.round(zoom * 100)}%, nhấp để đặt lại 100%`}
            onClick={() => useUi.getState().setZoom(1.0)}
          >
            <span>{Math.round(zoom * 100)}%</span>
          </button>
          <button
            type="button"
            className="zoom-btn"
            title="Thu nhỏ bản đồ (- hoặc cuộn chuột xuống)"
            aria-label="Thu nhỏ bản đồ"
            onClick={() => useUi.getState().setZoom((z) => z - 0.15)}
          >
            <ZoomOut size={15} />
          </button>
        </div>

        {room.kind !== 'cave' ? (
          <div className="help-toggle-wrap" ref={helpRef}>
            <button
              type="button"
              className="zoom-card help-toggle-btn"
              aria-expanded={helpOpen}
              aria-label="Hướng dẫn phím tắt"
              title="Phím tắt điều khiển"
              onClick={() => setHelpOpen((v) => !v)}
            >
              <Keyboard size={16} aria-hidden="true" />
              <span className="help-toggle-label">Phím tắt</span>
            </button>
            {helpOpen ? (
              <div className="help-popover" role="region" aria-label="Danh sách phím tắt">
                {isFarmRoomKind(room.kind) ? (
                  <>
                    <div className="help-popover-row">
                      <span className="help-group">
                        <span className="kbd">W</span>
                        <span className="kbd">A</span>
                        <span className="kbd">S</span>
                        <span className="kbd">D</span>
                      </span>
                      <span>Di chuyển (hoặc bấm chuột trái vào ruộng để tự đi tới)</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">1–4</span>
                      <span>Xem · Cuốc · Bình tưới · Liềm</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">5–8</span>
                      <span>Hạt giống (nhấp lại/chuột phải để đổi)</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">9</span>
                      <span>Phân bón (nhấn lại đổi loại)</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">E</span>
                      <span>Tương tác ô đất / thú / công trình / múc nước giếng</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">T</span>
                      <span>Lên / Xuống Máy Cày (Space để quét hàng/luống)</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">M</span>
                      <span>Mở Bản đồ thu nhỏ Nông Trại &amp; Thung Lũng</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="help-popover-row">
                      <span className="help-group">
                        <span className="kbd">W</span>
                        <span className="kbd">A</span>
                        <span className="kbd">S</span>
                        <span className="kbd">D</span>
                      </span>
                      <span>Di chuyển</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">Chuột phải</span>
                      <span>Nhấp để đi / giữ để lái hướng</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">E</span>
                      <span>Tương tác điểm đến</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">F</span>
                      <span>Cất đồ đang cầm</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">B</span>
                      <span>Mở Balo cá nhân</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">Q</span>
                      <span>Biểu cảm nhanh</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">Enter</span>
                      <span>Gửi tin trò chuyện</span>
                    </div>
                    <div className="help-popover-row">
                      <span className="kbd">Cuộn</span>
                      <span>Phóng to / thu nhỏ map</span>
                    </div>
                  </>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {!isFarmRoomKind(room.kind) && room.kind !== 'cave' ? (
        <div className="help-card" aria-hidden="true">
          <div className="help-group">
            <span className="kbd">W</span>
            <span className="kbd">A</span>
            <span className="kbd">S</span>
            <span className="kbd">D</span>
            <span className="kbd">Chuột phải</span>
            <span>di chuyển</span>
          </div>
          <div className="help-sep" />
          <div className="help-group">
            <span className="kbd">E</span>
            <span>{eActionLabel}</span>
          </div>
          <div className="help-sep" />
          <div className="help-group">
            <span className="kbd">F</span>
            <span>cất đồ</span>
          </div>
          <div className="help-sep" />
          <div className="help-group">
            <span className="kbd">B</span>
            <span>balo</span>
          </div>
          <div className="help-sep" />
          <div className="help-group">
            <span className="kbd">Enter</span>
            <span>trò chuyện</span>
          </div>
          <div className="help-sep" />
          <div className="help-group">
            <span className="kbd">Cuộn</span>
            <span>zoom</span>
          </div>
        </div>
      ) : null}
    </>
  );
}

function EventCountdownChip({
  ev,
  serverTime,
  dataUpdatedAt,
  onOpenEvents,
}: {
  ev: NonNullable<EventHub['current']>;
  serverTime: string;
  dataUpdatedAt: number;
  onOpenEvents: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const serverSkew = Date.parse(serverTime) - (dataUpdatedAt || now);
  const remaining = Math.max(
    0,
    Date.parse(ev.status === 'running' ? ev.endsAt : ev.startsAt) - (now + serverSkew),
  );
  const mmss = `${Math.floor(remaining / 60000)}:${String(Math.floor(remaining / 1000) % 60).padStart(2, '0')}`;
  return (
    <div className="event-chip">
      <span>
        {ev.title === 'Find the Duck' ? 'Truy tìm Vịt vàng' : ev.title}{' '}
        {ev.status === 'running' ? 'kết thúc sau' : 'bắt đầu sau'} <strong className="tabular">{mmss}</strong>
      </span>
      <Button size="sm" variant={ev.joined ? 'secondary' : 'reward'} onClick={onOpenEvents}>
        {ev.joined ? (ev.status === 'running' ? `Điểm ${ev.myScore}` : 'Đã tham gia') : 'Tham gia'}
      </Button>
    </div>
  );
}

function ConnectionOverlay() {
  const connection = useUi((s) => s.connection);
  const connectionNote = useUi((s) => s.connectionNote);
  const connectionBlocked = useUi((s) => s.connectionBlocked);
  const wsCooldown = useCooldownRemaining('ws:reconnect');
  const [slowConnect, setSlowConnect] = useState(false);

  useEffect(() => {
    if (connection !== 'connecting') {
      setSlowConnect(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowConnect(true), 6000);
    return () => window.clearTimeout(timer);
  }, [connection]);

  if (connection === 'online') return null;
  const offline = connection === 'offline';
  const coolingDown = wsCooldown.remainingSec > 0;
  const showRetry = (connection !== 'connecting' || slowConnect) && !connectionBlocked;
  return (
    <div className="conn-banner" role="alert">
      <div className="conn-card">
        {offline ? <WifiOff size={28} /> : <Spinner />}
        <h3>
          {connection === 'connecting'
            ? 'Đang vào thị trấn…'
            : connectionBlocked
              ? 'Kết nối bị hạn chế'
              : coolingDown
                ? 'Tạm giới hạn tốc độ kết nối'
                : offline
                  ? 'Bạn đã bị ngắt kết nối'
                  : 'Đang kết nối lại…'}
        </h3>
        <p className="muted">
          {connectionNote ||
            (connection === 'connecting'
              ? slowConnect
                ? 'Kết nối đang mất nhiều thời gian hơn bình thường. Bạn có thể bấm thử lại ngay.'
                : 'Đang tải khu phố…'
              : offline
                ? 'Phiên đăng nhập đã đóng. Có thể bạn đã mở game ở một thiết bị hoặc tab khác.'
                : 'Mất kết nối tới máy chủ thị trấn. Dữ liệu của bạn được lưu an toàn trên máy chủ.')}
        </p>
        {showRetry ? (
          <Button variant="primary" disabled={coolingDown} onClick={() => net.retryNow()}>
            {coolingDown ? `Thử lại sau ${formatCooldownVi(wsCooldown.remainingSec)}` : 'Kết nối lại ngay'}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
