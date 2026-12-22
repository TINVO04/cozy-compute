import {
  RARITY_LABELS,
  SWORDS,
  normalizeSwordId,
  type Appearance,
  type Rarity,
  type SwordConfig,
} from '@cozy/game-data';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Swords } from 'lucide-react';
import { useMemo, useState } from 'react';
import { itemIcon } from '../../art/items';
import { api, newIdempotencyKey, num, type Me, type ShopItem } from '../../lib/api';
import { qk, useRefreshEconomy } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { setLocalAppearance } from '../../game/scenes';
import { LiveAvatar } from '../../ui/LiveAvatar';
import { Button, CoinIcon, Panel, toastError } from '../../ui/primitives';

export function SwordShopPanel({ me, onClose }: { me: Me; onClose: () => void }) {
  const qc = useQueryClient();
  const refresh = useRefreshEconomy();
  const shop = useQuery({ queryKey: qk.shop, queryFn: () => api<ShopItem[]>('/shop') });

  const [previewDir, setPreviewDir] = useState<0 | 1 | 3>(3); // 3: Back (nhìn sau lưng vác chéo kiếm rõ nhất)
  const [selectedSwordId, setSelectedSwordId] = useState<string>(
    me.appearance.sword ? normalizeSwordId(me.appearance.sword) : 'sword_training',
  );

  const ownedItems = useMemo(() => {
    const map = new Map<string, ShopItem>();
    for (const it of shop.data ?? []) {
      if (it.type === 'sword') map.set(it.id, it);
    }
    return map;
  }, [shop.data]);

  const currentlyEquippedId = me.appearance.sword ? normalizeSwordId(me.appearance.sword) : null;
  const selectedSword = SWORDS[selectedSwordId] ?? SWORDS.sword_training!;

  // Preview appearance with selected sword slung across back
  const previewAppearance: Appearance = useMemo(
    () => ({
      ...me.appearance,
      sword: selectedSword.id,
      heldFish: null,
      isFishing: false,
    }),
    [me.appearance, selectedSword.id],
  );

  const isSelectedOwned =
    selectedSword.id === 'sword_training' || (ownedItems.get(selectedSword.id)?.owned ?? 0) > 0;
  const isSelectedEquipped = currentlyEquippedId === selectedSword.id;

  const buy = useMutation({
    mutationFn: (sword: SwordConfig) =>
      api<{ coin: number }>('/shop/buy', {
        body: { itemId: sword.id, quantity: 1 },
        idempotencyKey: newIdempotencyKey(),
      }),
    onSuccess: (_data, sword) => {
      play('coin');
      refresh();
      qc.invalidateQueries({ queryKey: qk.shop });
      useUi.getState().toast({
        kind: 'success',
        title: `Đã sở hữu ${sword.name}!`,
        body: 'Thanh kiếm đã vào túi đồ. Hãy bấm "Vác Kiếm" để đeo chéo sau lưng.',
      });
    },
    onError: (e) => {
      refresh();
      toastError(e, 'Không thể mua kiếm');
    },
  });

  const equip = useMutation({
    mutationFn: (itemId: string | null) =>
      api<{ appearance: Appearance }>('/inventory/equip', {
        body: { itemId, slot: 'sword' },
      }),
    onSuccess: (data, itemId) => {
      play('pop');
      if (data?.appearance) {
        setLocalAppearance(data.appearance);
      }
      qc.setQueryData(qk.me, (old: Me | undefined) =>
        old && data?.appearance ? { ...old, appearance: data.appearance } : old,
      );
      refresh();
      qc.invalidateQueries({ queryKey: qk.shop });
      useUi.getState().toast({
        kind: 'success',
        title: itemId ? 'Đã vác kiếm chéo lưng!' : 'Đã hạ kiếm xuống',
        body: itemId
          ? 'Kiếm đã được đeo chéo sau lưng theo phong cách hiệp khách.'
          : 'Đã cất kiếm vào túi đồ.',
      });
    },
    onError: (e) => toastError(e, 'Không thể thay đổi trang bị'),
  });

  return (
    <Panel
      icon={<Swords size={20} />}
      eyebrow="Binh Khí Phổ · Tiệm Rèn Hiệp Khách"
      title="Kho Binh Khí & Kiếm Thuật"
      actions={
        <span className="pill tabular" style={{ fontWeight: 700, color: 'var(--ink-warn)' }}>
          <CoinIcon size={15} /> {num(me.balances.coin)} Xu
        </span>
      }
      onClose={onClose}
    >
      <div className="sshop-split">
        {/* Left Column: Swords Grid Showcase */}
        <div className="stack" style={{ gap: 14, minWidth: 0 }}>
          <div className="row between wrap" style={{ alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Danh Sách Binh Khí Hiệp Khách</h3>
            <span className="muted" style={{ fontSize: 12.5 }}>
              Chọn thanh kiếm để xem thử các góc xoay & trang bị
            </span>
          </div>

          <div className="sshop-grid">
            {Object.values(SWORDS).map((sword) => {
              const isSelected = sword.id === selectedSwordId;
              const isOwned = sword.id === 'sword_training' || (ownedItems.get(sword.id)?.owned ?? 0) > 0;
              const isEquipped = currentlyEquippedId === sword.id;

              return (
                <article
                  key={sword.id}
                  className={`sshop-card ${isSelected ? 'sshop-card--selected' : ''}`}
                  style={{
                    position: 'relative',
                    borderColor: isSelected ? 'var(--primary)' : isEquipped ? '#16a34a' : undefined,
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedSwordId(sword.id);
                      play('click');
                    }}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      padding: 0,
                      border: 'none',
                      background: 'transparent',
                      textAlign: 'left',
                      color: 'inherit',
                      font: 'inherit',
                      cursor: 'pointer',
                      width: '100%',
                    }}
                  >
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        height: 104,
                        display: 'grid',
                        placeItems: 'center',
                        background: 'var(--surface-2)',
                        border: '1px solid var(--line)',
                        borderRadius: 10,
                        overflow: 'hidden',
                        padding: 8,
                      }}
                    >
                      {isEquipped ? (
                        <span
                          className="sshop-equipped-pill"
                          style={{ position: 'absolute', top: 6, right: 6, zIndex: 2 }}
                        >
                          ✓ Đang vác
                        </span>
                      ) : isOwned ? (
                        <span
                          className="pill"
                          style={{
                            position: 'absolute',
                            top: 6,
                            right: 6,
                            fontSize: 10.5,
                            padding: '2px 7px',
                            zIndex: 2,
                          }}
                        >
                          Đã sở hữu
                        </span>
                      ) : null}
                      <img
                        src={itemIcon(sword.sprite, 'sword', { w: 1, h: 1 }, 4)}
                        alt={sword.name}
                        style={{
                          maxHeight: '84%',
                          maxWidth: '84%',
                          objectFit: 'contain',
                          filter: 'drop-shadow(0 4px 8px rgba(40,33,54,0.22))',
                        }}
                      />
                    </div>

                    <div className="stack" style={{ gap: 3 }}>
                      <strong style={{ fontSize: 13.5, color: 'var(--ink)' }}>{sword.name}</strong>
                      <div className="row between tabular" style={{ fontSize: 12 }}>
                        <span style={{ color: 'var(--ink-danger)', fontWeight: 600 }}>
                          +{sword.damage} Sát thương
                        </span>
                        <span style={{ fontWeight: 700, color: 'var(--ink-warn)' }}>
                          {sword.coinPrice === 0 ? 'Miễn phí' : `${num(sword.coinPrice)} Xu`}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div style={{ marginTop: 'auto', paddingTop: 4 }}>
                    <Button
                      size="sm"
                      block
                      variant={isEquipped ? 'secondary' : isOwned ? 'reward' : 'primary'}
                      onClick={() => {
                        setSelectedSwordId(sword.id);
                        if (isOwned) {
                          equip.mutate(isEquipped ? null : sword.id);
                        } else {
                          buy.mutate(sword);
                        }
                      }}
                      disabled={!isOwned && me.balances.coin < sword.coinPrice}
                      loading={
                        (equip.isPending && equip.variables === sword.id) ||
                        (buy.isPending && buy.variables?.id === sword.id)
                      }
                    >
                      {isEquipped ? 'Hạ kiếm' : isOwned ? 'Vác kiếm' : `${num(sword.coinPrice)} Xu`}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Right Column: Live 3-Angle Character Preview with Slung Sword */}
        <aside className="sshop-preview-panel">
          <div className="sshop-stage">
            <LiveAvatar
              appearance={previewAppearance}
              dir={previewDir}
              width={236}
              height={236}
              label={`Xem trước ${selectedSword.name} đeo chéo lưng`}
            />
          </div>

          <div className="sshop-dir-row" role="group" aria-label="Góc xoay nhân vật">
            <Button
              size="sm"
              variant={previewDir === 3 ? 'primary' : 'secondary'}
              aria-pressed={previewDir === 3}
              onClick={() => setPreviewDir(3)}
              title="Nhìn từ sau lưng (thấy rõ kiếm vác chéo lưng nhất)"
            >
              Sau lưng
            </Button>
            <Button
              size="sm"
              variant={previewDir === 0 ? 'primary' : 'secondary'}
              aria-pressed={previewDir === 0}
              onClick={() => setPreviewDir(0)}
              title="Nhìn chính diện (thấy đai đeo chéo ngực & chuôi kiếm qua vai)"
            >
              Chính diện
            </Button>
            <Button
              size="sm"
              variant={previewDir === 1 ? 'primary' : 'secondary'}
              aria-pressed={previewDir === 1}
              onClick={() => setPreviewDir(1)}
              title="Nhìn nghiêng"
            >
              Nghiêng
            </Button>
          </div>

          <div
            style={{
              width: '100%',
              padding: 13,
              borderRadius: 12,
              background: 'var(--surface-2)',
              border: '1px solid var(--line)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div className="row between" style={{ alignItems: 'center', gap: 8 }}>
              <strong style={{ fontSize: 15, color: 'var(--ink)' }}>{selectedSword.name}</strong>
              <span className={`pill r-${selectedSword.rarity}`} style={{ fontSize: 11, fontWeight: 700 }}>
                {RARITY_LABELS[selectedSword.rarity as Rarity]}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.45 }}>
              {selectedSword.description}
            </p>
            <div className="row between tabular" style={{ marginTop: 4, fontSize: 12.5 }}>
              <span className="muted">Sát thương uy lực:</span>
              <strong style={{ color: 'var(--ink-danger)' }}>+{selectedSword.damage} Sát thương</strong>
            </div>
            <div className="row between" style={{ fontSize: 12.5 }}>
              <span className="muted">Phong cách đeo:</span>
              <span style={{ color: 'var(--ink-info)', fontWeight: 700 }}>Vác chéo lưng hiệp khách</span>
            </div>
          </div>

          {isSelectedOwned ? (
            <Button
              variant={isSelectedEquipped ? 'secondary' : 'reward'}
              block
              loading={equip.isPending}
              onClick={() => equip.mutate(isSelectedEquipped ? null : selectedSword.id)}
            >
              {isSelectedEquipped ? 'Hạ kiếm xuống' : 'Vác kiếm chéo lưng'}
            </Button>
          ) : (
            <Button
              variant="primary"
              block
              disabled={me.balances.coin < selectedSword.coinPrice}
              loading={buy.isPending}
              onClick={() => buy.mutate(selectedSword)}
            >
              {me.balances.coin < selectedSword.coinPrice
                ? `Thiếu Xu (${num(selectedSword.coinPrice)} Xu)`
                : `Mua với ${num(selectedSword.coinPrice)} Xu`}
            </Button>
          )}
        </aside>
      </div>
    </Panel>
  );
}
