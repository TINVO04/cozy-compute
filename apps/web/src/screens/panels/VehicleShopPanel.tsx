import { vehicleById, type VehicleKind } from '@cozy/game-data';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Car } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { net } from '../../game/net';
import { setLocalAppearance } from '../../game/scenes';
import { rideOf, ridePicture } from '../../art/rides';
import { vehicleCanvas } from '../../art/vehicle';
import { api, newIdempotencyKey, num, type Me, type ShopItem } from '../../lib/api';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { useUi } from '../../lib/store';
import { Button, CoinIcon, ErrorState, LoadingState, Panel, toastError } from '../../ui/primitives';
import { SdvShopBtn, SdvShopFrame } from './SdvShopShell';
const BRAND_COLORS: Record<string, { bg: string; color: string; border: string }> = {
  Ducati: { bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' },
  Ferrari: { bg: '#fee2e2', color: '#b91c1c', border: '#fca5a5' },
  Lamborghini: { bg: '#fef3c7', color: '#92400e', border: '#fcd34d' },
  'Mercedes-Benz': { bg: '#e0f2fe', color: '#075985', border: '#7dd3fc' },
  Porsche: { bg: '#e0f2fe', color: '#0369a1', border: '#7dd3fc' },
  Kawasaki: { bg: '#dcfce7', color: '#166534', border: '#86efac' },
  Yamaha: { bg: '#dbeafe', color: '#1e40af', border: '#93c5fd' },
  BMW: { bg: '#fef3c7', color: '#854d0e', border: '#fde047' },
  Toyota: { bg: '#ffedd5', color: '#9a3412', border: '#fdba74' },
  Ford: { bg: '#dbeafe', color: '#1d4ed8', border: '#93c5fd' },
  Trek: { bg: '#e0f2fe', color: '#0369a1', border: '#7dd3fc' },
  Vespa: { bg: '#ffe4e6', color: '#9f1239', border: '#fda4af' },
  Honda: { bg: '#e0f2fe', color: '#0c4a6e', border: '#7dd3fc' },
  'Harley-Davidson': { bg: '#f3f4f6', color: '#374151', border: '#d1d5db' },
  'Rolls-Royce': { bg: '#eef2ff', color: '#3730a3', border: '#c7d2fe' },
  Tesla: { bg: '#f1f5f9', color: '#1e293b', border: '#cbd5e1' },
};

type VehicleCategoryFilter =
  'all' | 'inspect' | 'supercars' | 'luxury_muscle' | 'superbikes' | 'heritage_bicycle';

const VEHICLE_CATEGORIES: Record<string, 'supercars' | 'luxury_muscle' | 'superbikes' | 'heritage_bicycle'> =
  {
    car_ferrari_f40: 'supercars',
    car_lamborghini: 'supercars',
    car_porsche: 'supercars',
    car_toyota_supra_mk4: 'supercars',
    car_sunset: 'supercars',

    car_rolls_royce_phantom: 'luxury_muscle',
    car_mint: 'luxury_muscle',
    car_ford_mustang: 'luxury_muscle',
    car_tesla_model_s: 'luxury_muscle',
    car_mercedes: 'luxury_muscle',

    motorcycle_ducati: 'superbikes',
    motorcycle_kawasaki_ninja_h2: 'superbikes',
    motorcycle_yamaha_r1: 'superbikes',
    motorcycle_bmw_r1250_gs: 'superbikes',

    motorcycle_coral: 'heritage_bicycle',
    motorcycle_honda_super_cub: 'heritage_bicycle',
    motorcycle_harley_fat_boy: 'heritage_bicycle',
    bicycle_sky: 'heritage_bicycle',
  };

const KINDS: Record<VehicleKind, string> = {
  bicycle: 'Xe đạp',
  motorcycle: 'Mô tô / Xe máy',
  car: 'Ô tô',
  sleigh: 'Xe tuần lộc kéo',
};
const ROTATION_ORDER = [0, 2, 3, 1] as const;
const DIR_LABELS: Record<number, string> = {
  0: 'Mặt trước',
  1: 'Hông trái',
  2: 'Hông phải',
  3: 'Đuôi xe',
};

function VehiclePreview({ id, compact = false }: { id: string; compact?: boolean }) {
  const [dir, setDir] = useState<number>(2);
  const [, redraw] = useState(0);
  // The finer pictures come over the network, the older ones are there at once.
  const canvas = useMemo<HTMLCanvasElement>(
    () => (rideOf(id) ? ridePicture(id, dir, 0, false, () => redraw((n) => n + 1)) : vehicleCanvas(id, dir)),
    [id, dir],
  );
  const src = canvas.toDataURL();

  const rotate = (delta: 1 | -1) => {
    setDir((cur) => {
      const idx = ROTATION_ORDER.indexOf(cur as (typeof ROTATION_ORDER)[number]);
      const nextIdx = (idx + delta + ROTATION_ORDER.length) % ROTATION_ORDER.length;
      return ROTATION_ORDER[nextIdx]!;
    });
  };

  if (compact) {
    return (
      <div className="sdv-veh-preview">
        <div className="sdv-veh-stage">
          <img src={src} alt="" />
        </div>
        <div className="sdv-veh-turn">
          <button type="button" aria-label="Xoay xe ngược chiều kim đồng hồ" onClick={() => rotate(-1)}>
            ◀
          </button>
          <span>{DIR_LABELS[dir] ?? '360°'}</span>
          <button type="button" aria-label="Xoay xe theo chiều kim đồng hồ" onClick={() => rotate(1)}>
            ▶
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="vshop-preview-col">
      <div className="vshop-stage">
        <img
          src={src}
          alt=""
          width={144}
          height={108}
          style={{ imageRendering: 'pixelated', objectFit: 'contain', display: 'block' }}
        />
      </div>
      <div className="vshop-rotate-bar">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => rotate(-1)}
          aria-label="Xoay xe ngược chiều kim đồng hồ"
          title="Xoay ngược chiều kim đồng hồ"
          style={{ minWidth: 32, padding: '0 8px' }}
        >
          ◀
        </Button>
        <span className="vshop-rotate-label">{DIR_LABELS[dir] ?? 'Xoay 360°'}</span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => rotate(1)}
          aria-label="Xoay xe theo chiều kim đồng hồ"
          title="Xoay 360 độ"
          style={{ minWidth: 32, padding: '0 8px' }}
        >
          ▶
        </Button>
      </div>
    </div>
  );
}
export function VehicleShopPanel({
  me,
  onClose,
  embedded = false,
}: {
  me: Me;
  onClose: () => void;
  embedded?: boolean;
}) {
  const room = useUi((s) => s.room.kind);
  const displayId = useUi((s) => s.showroomVehicle);
  const [category, setCategory] = useState<VehicleCategoryFilter>(displayId ? 'inspect' : 'all');
  const shop = useQuery({ queryKey: qk.shop, queryFn: () => api<ShopItem[]>('/shop') });
  const refresh = useRefreshEconomy();
  const keys = useRef(new Map<string, string>());
  const buy = useMutation({
    mutationFn: (item: ShopItem) => {
      if (!keys.current.has(item.id)) keys.current.set(item.id, newIdempotencyKey());
      return api('/shop/buy', {
        body: { itemId: item.id, quantity: 1 },
        idempotencyKey: keys.current.get(item.id)!,
      });
    },
    onSuccess: (_data, item) => {
      keys.current.delete(item.id);
      refresh();
      useUi.getState().toast({
        kind: 'success',
        title: `Đã mua ${item.name}`,
        body: 'Chọn xe, ra lòng đường hoặc sân gara rồi nhấn V để lái.',
      });
      useUi
        .getState()
        .reactNpcDialogue(
          `Chúc mừng chủ nhân mới của "${item.name}"! Ra sân gara nhấn phím V để lăn bánh ngay thôi anh/chị ơi!`,
          'excited',
        );
    },
    onError: (e) => {
      refresh();
      toastError(e);
      useUi
        .getState()
        .reactNpcDialogue(
          'Hệ thống đăng kiểm vừa báo chưa đủ Xu hoặc lỗi nhẹ ạ. Anh/chị kiểm tra lại ví nhé!',
          'thinking',
        );
    },
  });
  const equip = useMutation({
    mutationFn: (itemId: string) =>
      api<{ appearance?: Me['appearance'] }>('/inventory/equip', { body: { itemId, slot: 'vehicle' } }),
    onSuccess: (data) => {
      if (data?.appearance) setLocalAppearance(data.appearance);
      refresh();
      useUi.getState().toast({
        kind: 'success',
        title: 'Đã trang bị xe',
        body: 'Ra sân gara, nhấn V hoặc bấm Lên xe để bắt đầu lái.',
      });
      useUi
        .getState()
        .reactNpcDialogue(
          'Em đã chuẩn bị sẵn chìa khóa chiếc xe anh/chị chọn rồi! Chạy xe nhớ nhìn đèn đỏ kẻo bị phạt 80 Xu nhé!',
          'happy',
        );
    },
    onError: (e) => toastError(e),
  });
  const allVehicles = useMemo(() => (shop.data ?? []).filter((i) => i.type === 'vehicle'), [shop.data]);
  const counts = useMemo(() => {
    const c = { all: allVehicles.length, supercars: 0, luxury_muscle: 0, superbikes: 0, heritage_bicycle: 0 };
    for (const v of allVehicles) {
      const cat = VEHICLE_CATEGORIES[v.id];
      if (cat) c[cat] += 1;
    }
    return c;
  }, [allVehicles]);
  const visibleVehicles = useMemo(
    () =>
      allVehicles.filter((i) => {
        if (category === 'inspect') return i.id === displayId;
        if (category === 'all') return true;
        return VEHICLE_CATEGORIES[i.id] === category;
      }),
    [allVehicles, category, displayId],
  );

  if (embedded) {
    return (
      <SdvShopFrame
        icon={<Car size={16} />}
        title="Showroom Gara Bạc Hà"
        wallets={
          <>
            <span className="sdv-meta-pill">🚦 Đèn đỏ -80 · Lề -40 Xu · V lên xe</span>
            <span className="sdv-wallet-pill tabular">
              <CoinIcon size={13} /> {num(me.balances.coin)} Xu
            </span>
          </>
        }
        subBar={
          <div className="sdv-chips" role="tablist" aria-label="Phân loại xe">
            {room === 'showroom' && displayId ? (
              <button
                type="button"
                role="tab"
                className="sdv-chip"
                aria-selected={category === 'inspect'}
                onClick={() => setCategory('inspect')}
              >
                Xe trên bục
              </button>
            ) : null}
            <button
              type="button"
              role="tab"
              className="sdv-chip"
              aria-selected={category === 'all'}
              onClick={() => setCategory('all')}
            >
              Tất cả ({counts.all})
            </button>
            <button
              type="button"
              role="tab"
              className="sdv-chip"
              aria-selected={category === 'supercars'}
              onClick={() => setCategory('supercars')}
            >
              Siêu xe ({counts.supercars})
            </button>
            <button
              type="button"
              role="tab"
              className="sdv-chip"
              aria-selected={category === 'luxury_muscle'}
              onClick={() => setCategory('luxury_muscle')}
            >
              Xe sang ({counts.luxury_muscle})
            </button>
            <button
              type="button"
              role="tab"
              className="sdv-chip"
              aria-selected={category === 'superbikes'}
              onClick={() => setCategory('superbikes')}
            >
              Mô tô PKL ({counts.superbikes})
            </button>
            <button
              type="button"
              role="tab"
              className="sdv-chip"
              aria-selected={category === 'heritage_bicycle'}
              onClick={() => setCategory('heritage_bicycle')}
            >
              Xe phố & Đạp ({counts.heritage_bicycle})
            </button>
          </div>
        }
        footer={
          room === 'showroom' && me.appearance.vehicle ? (
            <div style={{ marginLeft: 'auto' }}>
              <SdvShopBtn
                variant="reward"
                onClick={() => {
                  onClose();
                  void net.goTown('showroom');
                }}
              >
                Ra sân gara · Nhấn V để lên xe
              </SdvShopBtn>
            </div>
          ) : undefined
        }
      >
        {shop.isPending ? (
          <LoadingState />
        ) : shop.isError ? (
          <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
        ) : visibleVehicles.length === 0 ? (
          <div className="sdv-empty">
            <strong>Không có mẫu xe nào trong mục này</strong>
          </div>
        ) : (
          visibleVehicles.map((item) => {
            const config = vehicleById(item.id);
            const brandStyle = config?.brand ? BRAND_COLORS[config.brand] : null;
            return (
              <article
                key={item.id}
                className={`sdv-row ${item.equipped ? 'is-equipped' : item.owned ? 'is-owned' : ''}`}
              >
                <VehiclePreview id={item.id} compact />
                <div className="sdv-row-main">
                  <div className="sdv-row-title">
                    <span>{item.name}</span>
                    {config?.brand && brandStyle ? (
                      <span
                        className="sdv-tag"
                        style={{
                          background: brandStyle.bg,
                          color: brandStyle.color,
                          borderColor: brandStyle.border,
                        }}
                      >
                        {config.brand}
                      </span>
                    ) : null}
                    {config?.showroomTheme?.badge ? (
                      <span className="sdv-tag is-roi">{config.showroomTheme.badge}</span>
                    ) : null}
                  </div>
                  <p className="sdv-row-desc">
                    {item.owned ? 'Đã sở hữu · có thể chọn lái bất cứ lúc nào.' : item.description}
                  </p>
                  <div className="sdv-tags">
                    <span className="sdv-tag is-neutral">{KINDS[config?.kind ?? 'car']}</span>
                    <span className="sdv-tag is-sky">
                      Tốc độ {config?.speed} px/s (×{((config?.speed ?? 150) / 150).toFixed(1)})
                    </span>
                  </div>
                </div>
                <div className="sdv-row-act">
                  <span className="sdv-price tabular">
                    <CoinIcon size={13} /> {num(item.price)} Xu
                  </span>
                  {item.owned ? (
                    <SdvShopBtn
                      variant={item.equipped ? 'ghost' : 'equip'}
                      disabled={item.equipped || equip.isPending}
                      onClick={() => equip.mutate(item.id)}
                    >
                      {item.equipped ? 'Đang chọn' : 'Chọn xe'}
                    </SdvShopBtn>
                  ) : (
                    <SdvShopBtn
                      variant={
                        room === 'showroom' && item.enabled && me.balances.coin >= item.price
                          ? 'buy'
                          : 'ghost'
                      }
                      disabled={
                        room !== 'showroom' || !item.enabled || buy.isPending || me.balances.coin < item.price
                      }
                      loading={buy.isPending && buy.variables?.id === item.id}
                      onClick={() => buy.mutate(item)}
                    >
                      {me.balances.coin < item.price ? 'Chưa đủ Xu' : 'Mua xe'}
                    </SdvShopBtn>
                  )}
                </div>
              </article>
            );
          })
        )}
      </SdvShopFrame>
    );
  }

  return (
    <Panel
      embedded={embedded}
      icon={<Car size={18} />}
      eyebrow="Gara Bạc Hà · Phòng trưng bày"
      title="Cửa hàng xe & gara"
      actions={
        <span className="pill tabular" style={{ fontWeight: 700, color: 'var(--ink-warn)' }}>
          Ví: {num(me.balances.coin)} Xu
        </span>
      }
      onClose={onClose}
    >
      <div className="stack" style={{ gap: 14 }}>
        <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
          Bấm nút xoay để xem xe từ mọi góc. Mua và chọn mẫu xe bạn thích, rồi ra sân gara nhấn{' '}
          <kbd className="kbd">V</kbd> để lên xe. Lái bằng WASD hoặc phím mũi tên; đèn xe tự bật khi trời tối.
        </p>
        <div
          role="note"
          style={{
            padding: '12px 14px',
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#78350f',
            borderRadius: 12,
            fontSize: 12.5,
            lineHeight: 1.5,
          }}
        >
          <strong>Luật giao thông Biên Hòa:</strong> Đèn đỏ dừng trước vạch trắng, đèn vàng chuẩn bị dừng, đèn
          xanh được đi. Vượt đèn đỏ phạt <strong className="tabular">80 Xu</strong>; chạy ngoài lòng đường hơn
          1 giây phạt <strong className="tabular">40 Xu</strong>.
        </div>
        <div className="tabs" role="tablist" aria-label="Phân loại xe" style={{ alignSelf: 'flex-start' }}>
          {room === 'showroom' && displayId ? (
            <button
              type="button"
              role="tab"
              className="tab"
              aria-selected={category === 'inspect'}
              onClick={() => setCategory('inspect')}
            >
              Xe trên bục
            </button>
          ) : null}
          <button
            type="button"
            role="tab"
            className="tab"
            aria-selected={category === 'all'}
            onClick={() => setCategory('all')}
          >
            Tất cả ({counts.all})
          </button>
          <button
            type="button"
            role="tab"
            className="tab"
            aria-selected={category === 'supercars'}
            onClick={() => setCategory('supercars')}
          >
            Siêu xe ({counts.supercars})
          </button>
          <button
            type="button"
            role="tab"
            className="tab"
            aria-selected={category === 'luxury_muscle'}
            onClick={() => setCategory('luxury_muscle')}
          >
            Xe sang & Cơ bắp ({counts.luxury_muscle})
          </button>
          <button
            type="button"
            role="tab"
            className="tab"
            aria-selected={category === 'superbikes'}
            onClick={() => setCategory('superbikes')}
          >
            Mô tô PKL ({counts.superbikes})
          </button>
          <button
            type="button"
            role="tab"
            className="tab"
            aria-selected={category === 'heritage_bicycle'}
            onClick={() => setCategory('heritage_bicycle')}
          >
            Xe phố & Xe đạp ({counts.heritage_bicycle})
          </button>
        </div>
        {shop.isPending ? (
          <LoadingState />
        ) : shop.isError ? (
          <ErrorState error={shop.error} onRetry={() => void shop.refetch()} />
        ) : (
          <div className="vshop-list">
            {visibleVehicles.map((item) => {
              const config = vehicleById(item.id);
              const brandStyle = config?.brand
                ? (BRAND_COLORS[config.brand] ?? { bg: '#f1f5f9', color: '#334155', border: '#cbd5e1' })
                : null;
              return (
                <article
                  key={item.id}
                  className={`vshop-card ${item.equipped ? 'vshop-card--equipped' : item.owned ? 'vshop-card--owned' : ''}`}
                >
                  <VehiclePreview id={item.id} />
                  <div className="vshop-info-col">
                    <div className="stack" style={{ gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: 15, color: 'var(--ink)' }}>{item.name}</h3>
                        {config?.brand && brandStyle ? (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: brandStyle.bg,
                              color: brandStyle.color,
                              border: `1px solid ${brandStyle.border}`,
                            }}
                          >
                            {config.brand}
                          </span>
                        ) : null}
                        {config?.showroomTheme?.badge ? (
                          <span
                            style={{
                              padding: '2px 7px',
                              fontSize: 10.5,
                              fontWeight: 700,
                              borderRadius: 999,
                              background: '#dcfce7',
                              color: '#166534',
                              border: '1px solid #86efac',
                            }}
                          >
                            {config.showroomTheme.badge}
                          </span>
                        ) : null}
                      </div>

                      <div className="vshop-specs">
                        <span className="pill" style={{ fontSize: 11 }}>
                          {KINDS[config?.kind ?? 'car']}
                        </span>
                        <span className="pill pill-info" style={{ fontSize: 11 }}>
                          Tốc độ {config?.speed} px/s (×{((config?.speed ?? 150) / 150).toFixed(1)})
                        </span>
                      </div>

                      <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
                        {item.owned ? 'Đã sở hữu · có thể chọn lái bất cứ lúc nào.' : item.description}
                      </p>
                    </div>

                    <div
                      className="row between wrap"
                      style={{ gap: 10, paddingTop: 8, borderTop: '1px dashed var(--line)' }}
                    >
                      <strong className="tabular" style={{ fontSize: 15, color: 'var(--ink-warn)' }}>
                        {num(item.price)} Xu
                      </strong>
                      {item.owned ? (
                        <Button
                          size="sm"
                          variant={item.equipped ? 'secondary' : 'primary'}
                          disabled={item.equipped || equip.isPending}
                          onClick={() => equip.mutate(item.id)}
                        >
                          {item.equipped ? 'Đang chọn' : 'Chọn xe'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={
                            room !== 'showroom' ||
                            !item.enabled ||
                            buy.isPending ||
                            me.balances.coin < item.price
                          }
                          onClick={() => buy.mutate(item)}
                        >
                          {buy.isPending && buy.variables?.id === item.id
                            ? 'Đang mua…'
                            : me.balances.coin < item.price
                              ? 'Chưa đủ Xu'
                              : `Mua · ${num(item.price)} Xu`}
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {room === 'showroom' && me.appearance.vehicle ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button
              variant="reward"
              onClick={() => {
                onClose();
                void net.goTown('showroom');
              }}
            >
              Ra sân gara · Nhấn V để lên xe
            </Button>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
