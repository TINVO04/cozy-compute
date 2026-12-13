import {
  VAL_AGENTS,
  VAL_ECONOMY,
  VAL_SHIELDS,
  VAL_WEAPONS,
  type ValBuyItemKind,
  type ValBuyableAbilitySlot,
  type ValMatchSnapshot,
  type ValParticipantState,
  type ValShieldId,
  type ValWeaponId,
} from '@cozy/game-data';
import { Check, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { valAudio } from './audio';
import { AbilityIconSvg, AgentPortraitSvg, ShieldCrestSvg, WeaponSilhouetteSvg } from './icons';

export interface ValorantBuyMenuProps {
  snapshot: ValMatchSnapshot;
  me: ValParticipantState;
  onBuy: (kind: ValBuyItemKind, itemId: string) => void;
  onSell: (kind: ValBuyItemKind, itemId: string) => void;
  onReadyBuy: () => void;
  onClose: () => void;
}

const SIDEARMS: readonly ValWeaponId[] = ['classic', 'shorty', 'frenzy', 'ghost', 'sheriff'];
const SMGS: readonly ValWeaponId[] = ['stinger', 'spectre'];
const SHOTGUNS: readonly ValWeaponId[] = ['bucky', 'judge'];
const RIFLES: readonly ValWeaponId[] = ['bulldog', 'guardian', 'phantom', 'vandal'];
const SNIPERS: readonly ValWeaponId[] = ['marshal', 'operator'];
const HEAVIES: readonly ValWeaponId[] = ['ares', 'odin'];
const SHIELDS: readonly ValShieldId[] = ['light', 'heavy'];
const ABILITY_SLOTS: readonly ValBuyableAbilitySlot[] = ['C', 'Q', 'E'];

function formatCreds(amount: number): string {
  return `¤ ${amount.toLocaleString('en-US')}`;
}

function getPenetrationLabel(pen: 'low' | 'medium' | 'high'): string {
  if (pen === 'high') return 'Cao';
  if (pen === 'medium') return 'Trung bình';
  return 'Thấp';
}

export function ValorantBuyMenu({ snapshot, me, onBuy, onSell, onReadyBuy, onClose }: ValorantBuyMenuProps) {
  const [inspectWeapon, setInspectWeapon] = useState<ValWeaponId>(me.primary ?? me.secondary ?? 'vandal');

  const isRange = snapshot.mode === 'range';
  const canTrade = snapshot.phase === 'buy' || isRange;
  const agentSpec = VAL_AGENTS[me.agent ?? 'jett'];
  const teammates = snapshot.participants.filter((p) => p.team === me.team).slice(0, 5);

  const lossStreak = me.team === 'attack' ? snapshot.lossStreakAttack : snapshot.lossStreakDefense;
  const nextLossReward =
    VAL_ECONOMY.lossStreakRewards[Math.min(2, Math.max(0, lossStreak))] ?? VAL_ECONOMY.lossStreakRewards[0];
  const minNextCreds = isRange
    ? VAL_ECONOMY.maxCreds
    : Math.min(VAL_ECONOMY.maxCreds, me.creds + nextLossReward);

  const remainSec = Math.max(0, Math.ceil((snapshot.phaseEndsAt - snapshot.now) / 1000));
  const statWeapon = VAL_WEAPONS[inspectWeapon];
  const hasFalloff = statWeapon.falloffDist < 50;
  const nearRangeLabel = hasFalloff ? `0–${statWeapon.falloffDist}m` : '0–30m';
  const farRangeLabel = hasFalloff ? `${statWeapon.falloffDist}–50m` : '30–50m';

  const isWeaponOwned = (id: ValWeaponId) => me.primary === id || me.secondary === id;

  const handleHoverWeapon = (wId: ValWeaponId) => {
    if (inspectWeapon !== wId) {
      setInspectWeapon(wId);
      valAudio.playUi('hover');
    }
  };

  const renderWeaponCard = (wId: ValWeaponId, variant: 'sidearm' | 'standard' | 'rifle') => {
    const spec = VAL_WEAPONS[wId];
    const owned = isWeaponOwned(wId);
    const canAfford = isRange || me.creds >= spec.price;
    const isInspected = inspectWeapon === wId;
    const silWidth = variant === 'sidearm' ? 74 : variant === 'rifle' ? 114 : 96;
    const silHeight = variant === 'sidearm' ? 26 : variant === 'rifle' ? 36 : 30;

    return (
      <button
        key={wId}
        type="button"
        className={`val-buy-item val-armory-card is-${variant} ${owned ? 'is-owned' : ''} ${isInspected ? 'is-inspected' : ''} ${!owned && !canAfford ? 'is-cant-afford' : ''}`}
        disabled={!canTrade || (!owned && !canAfford)}
        onMouseEnter={() => handleHoverWeapon(wId)}
        onFocus={() => setInspectWeapon(wId)}
        onClick={() => {
          setInspectWeapon(wId);
          if (owned && spec.price > 0) {
            onSell('weapon', wId);
          } else if (!owned) {
            onBuy('weapon', wId);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (owned && spec.price > 0) {
            onSell('weapon', wId);
          }
        }}
      >
        <div className="val-armory-card-top">
          <span className="val-armory-price val-mono">
            {spec.price === 0 ? 'MIỄN PHÍ' : formatCreds(spec.price)}
          </span>
          {owned ? (
            <span className="val-armory-owned-tag">{spec.price > 0 ? 'ĐÃ CÓ · HOÀN' : 'ĐÃ CÓ'}</span>
          ) : spec.suppressed ? (
            <span className="val-armory-mini-tag">ÊM</span>
          ) : null}
        </div>

        <div className="val-armory-sil-wrap">
          <WeaponSilhouetteSvg
            weapon={wId}
            width={silWidth}
            height={silHeight}
            color={owned ? '#00f5d4' : isInspected ? '#ffffff' : '#d8d4cd'}
          />
        </div>

        <div className="val-armory-card-bot">
          <span className="val-buy-item-name">{spec.name}</span>
          {spec.pellets ? <span className="val-armory-subtag val-mono">×{spec.pellets}</span> : null}
        </div>
      </button>
    );
  };

  return (
    <div
      className="val-buy-overlay"
      role="dialog"
      aria-label="Cửa hàng vũ khí CyberNet FPS"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="val-buy-modal val-armory-modal" onClick={(e) => e.stopPropagation()}>
        {/* Top Armory Strip */}
        <div className="val-buy-header">
          <div className="val-creds-display">
            <div className="val-creds-now val-mono">{formatCreds(me.creds)}</div>
            <div className="val-creds-divider" />
            <div className="val-creds-next val-mono">
              <span>TỐI THIỂU VÒNG SAU</span>
              <strong>{formatCreds(minNextCreds)}</strong>
            </div>
          </div>

          <div className="val-buy-center-meta">
            <span className="val-buy-phase-label">
              {isRange ? 'PHÒNG TẬP · VŨ KHÍ MIỄN PHÍ' : `GIAI ĐOẠN MUA ĐỒ · VÒNG ${snapshot.roundNumber}`}
            </span>
            {!isRange && snapshot.phase === 'buy' ? (
              <span className="val-buy-countdown val-mono">00:{remainSec.toString().padStart(2, '0')}</span>
            ) : null}
          </div>

          <div className="val-buy-header-actions">
            {!isRange && snapshot.phase === 'buy' ? (
              <button
                type="button"
                className={`val-btn is-sm ${me.buyReady ? 'is-teal' : 'is-crimson'}`}
                onClick={onReadyBuy}
                disabled={me.buyReady}
              >
                <Check size={13} />
                {me.buyReady ? 'Đã Sẵn Sàng' : 'Sẵn Sàng Chiến Đấu'}
              </button>
            ) : null}
            <button type="button" className="val-btn is-ghost is-sm" onClick={onClose}>
              <X size={13} /> Đóng [B]
            </button>
          </div>
        </div>

        {/* Authentic CyberNet FPS Armory Grid: Far-Left Team Loadout + 5 Armory Columns */}
        <div className="val-armory-grid">
          {/* Far-Left Compact Column: Team Economy & Loadout */}
          <div className="val-buy-col val-team-loadout-col">
            <div className="val-buy-col-title">ĐỘI HÌNH ({teammates.length})</div>
            <div className="val-team-loadout-list">
              {teammates.map((ally) => {
                const allyWeapon = ally.primary ?? ally.secondary;
                const isSelf = ally.id === me.id;
                const shieldVal = Math.ceil(ally.shield);
                return (
                  <div key={ally.id} className={`val-ally-loadout-row ${isSelf ? 'is-me' : ''}`}>
                    <div className="val-ally-loadout-top">
                      <AgentPortraitSvg agent={ally.agent ?? 'jett'} size={24} />
                      <div className="val-ally-loadout-info">
                        <span className="val-ally-loadout-name" title={ally.name}>
                          {ally.name}
                        </span>
                        <span className="val-ally-loadout-creds val-mono">{formatCreds(ally.creds)}</span>
                      </div>
                    </div>
                    <div className="val-ally-loadout-gear">
                      <WeaponSilhouetteSvg
                        weapon={allyWeapon}
                        width={54}
                        height={18}
                        color={isSelf ? '#00f5d4' : '#cbd5e1'}
                      />
                      <span
                        className={`val-ally-shield-pill val-mono ${shieldVal >= 50 ? 'is-heavy' : shieldVal > 0 ? 'is-light' : ''}`}
                      >
                        {shieldVal}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="val-armory-refund-hint">
              Chuột phải hoặc nhấn lại món đã mua để <strong>Hoàn 100%</strong>.
            </div>
          </div>

          {/* Column 1: Sidearms */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">SÚNG LỤC</div>
            <div className="val-buy-stack is-sidearms">
              {SIDEARMS.map((wId) => renderWeaponCard(wId, 'sidearm'))}
            </div>
          </div>

          {/* Column 2: SMGs + Shotguns */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">TIỂU LIÊN</div>
            <div className="val-buy-stack">{SMGS.map((wId) => renderWeaponCard(wId, 'standard'))}</div>
            <div className="val-buy-col-title" style={{ marginTop: 4 }}>
              SHOTGUN
            </div>
            <div className="val-buy-stack">{SHOTGUNS.map((wId) => renderWeaponCard(wId, 'standard'))}</div>
          </div>

          {/* Column 3: Rifles (Center focal point — Bulldog, Guardian, Phantom, Vandal) */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">SÚNG TRƯỜNG</div>
            <div className="val-buy-stack is-rifles">
              {RIFLES.map((wId) => renderWeaponCard(wId, 'rifle'))}
            </div>
          </div>

          {/* Column 4: Snipers + Heavy */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">BẮN TỈA</div>
            <div className="val-buy-stack">{SNIPERS.map((wId) => renderWeaponCard(wId, 'standard'))}</div>
            <div className="val-buy-col-title" style={{ marginTop: 4 }}>
              HẠNG NẶNG
            </div>
            <div className="val-buy-stack">{HEAVIES.map((wId) => renderWeaponCard(wId, 'standard'))}</div>
          </div>

          {/* Column 5: Shields + Authentic Riot Damage Falloff Table */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">GIÁP</div>
            <div className="val-shield-stack">
              {SHIELDS.map((sId) => {
                const spec = VAL_SHIELDS[sId];
                const owned = me.maxShield >= spec.points && me.shield >= spec.points;
                const canAfford = isRange || me.creds >= spec.price;
                return (
                  <button
                    key={sId}
                    type="button"
                    className={`val-buy-item val-shield-card ${owned ? 'is-owned' : ''} ${!owned && !canAfford ? 'is-cant-afford' : ''}`}
                    disabled={!canTrade || (!owned && !canAfford)}
                    onMouseEnter={() => valAudio.playUi('hover')}
                    onClick={() => {
                      if (owned) onSell('shield', sId);
                      else onBuy('shield', sId);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (owned) onSell('shield', sId);
                    }}
                  >
                    <ShieldCrestSvg kind={sId} size={28} />
                    <div className="val-shield-card-info">
                      <div className="val-buy-item-row">
                        <span className="val-buy-item-name">
                          {spec.name} (+{spec.points})
                        </span>
                      </div>
                      <div className="val-buy-item-row">
                        <span className="val-armory-price val-mono">
                          {owned ? 'ĐÃ MẶC · HOÀN' : formatCreds(spec.price)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Authentic Riot Damage Table & Specs */}
            <div className="val-buy-col-title" style={{ marginTop: 4 }}>
              THÔNG SỐ SÚNG
            </div>
            <div className="val-damage-panel">
              <div className="val-damage-head">
                <div>
                  <div className="val-damage-gun-name">{statWeapon.name}</div>
                  <div className="val-damage-gun-skin">{statWeapon.skinName}</div>
                </div>
                <WeaponSilhouetteSvg weapon={statWeapon.id} width={66} height={24} color="#00f5d4" />
              </div>

              <div className="val-damage-desc">{statWeapon.shortDescVi}</div>

              <table className="val-damage-table">
                <thead>
                  <tr>
                    <th>Sát thương{statWeapon.pellets ? '/bi' : ''}</th>
                    <th className="val-mono">{nearRangeLabel}</th>
                    <th className="val-mono">{farRangeLabel}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="is-head-lbl">Đầu</td>
                    <td className="val-mono is-head-val">{statWeapon.headNear}</td>
                    <td className="val-mono is-head-val">{statWeapon.headFar}</td>
                  </tr>
                  <tr>
                    <td>Thân</td>
                    <td className="val-mono">{statWeapon.bodyNear}</td>
                    <td className="val-mono">{statWeapon.bodyFar}</td>
                  </tr>
                  <tr>
                    <td>Chân</td>
                    <td className="val-mono">{statWeapon.legNear}</td>
                    <td className="val-mono">{statWeapon.legFar}</td>
                  </tr>
                </tbody>
              </table>

              <div className="val-damage-meta-grid">
                <div className="val-damage-meta-cell">
                  <span>Xuyên tường</span>
                  <strong>{getPenetrationLabel(statWeapon.penetration)}</strong>
                </div>
                <div className="val-damage-meta-cell">
                  <span>Tốc bắn</span>
                  <strong className="val-mono">{statWeapon.fireRate.toFixed(1)}/s</strong>
                </div>
                <div className="val-damage-meta-cell">
                  <span>Băng đạn</span>
                  <strong className="val-mono">
                    {statWeapon.magSize}/{statWeapon.reserveMax}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Full-Width Abilities Row (EXACT CyberNet FPS layout) */}
        <div className="val-armory-abilities-bar">
          <div className="val-armory-abilities-label">
            <span>KỸ NĂNG ĐẶC VỤ · {agentSpec.name}</span>
            <span className="val-armory-abilities-tip">Chuột trái mua · Chuột phải hoàn</span>
          </div>

          <div className="val-armory-abilities-row">
            {ABILITY_SLOTS.map((slot) => {
              const ab = agentSpec.abilities[slot];
              const charges = me.abilityCharges[slot];
              const isFull = charges >= ab.maxCharges;
              const isBuyable = ab.cost > 0;
              const canRefund = canTrade && isBuyable && charges > ab.freeChargesPerRound;
              const canAfford = isRange || me.creds >= ab.cost;

              return (
                <div
                  key={slot}
                  className={`val-armory-ab-wrap ${isFull ? 'is-owned' : ''} ${isBuyable && !isFull && !canAfford ? 'is-cant-afford' : ''}`}
                >
                  <button
                    type="button"
                    className="val-armory-ab-btn"
                    disabled={
                      !canTrade ||
                      (!isBuyable && !canRefund) ||
                      (isFull && !canRefund) ||
                      (!isFull && !canAfford)
                    }
                    onMouseEnter={() => valAudio.playUi('hover')}
                    onClick={() => {
                      if (isFull && canRefund) {
                        onSell('ability', slot);
                      } else if (isBuyable && !isFull && canAfford) {
                        onBuy('ability', slot);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (canRefund) onSell('ability', slot);
                    }}
                    title={ab.description}
                  >
                    <div className="val-armory-ab-icon">
                      <AbilityIconSvg
                        agent={agentSpec.id}
                        slot={slot}
                        size={24}
                        color={charges > 0 ? '#00f5d4' : '#9eb0ab'}
                      />
                    </div>
                    <div className="val-armory-ab-body">
                      <div className="val-armory-ab-top">
                        <span className="val-armory-ab-key val-mono">{slot}</span>
                        <span className="val-armory-ab-name">{ab.viName}</span>
                        <span className="val-armory-price val-mono">
                          {!isBuyable ? 'MIỄN PHÍ' : isFull ? 'ĐẦY' : formatCreds(ab.cost)}
                        </span>
                      </div>
                      <div className="val-armory-ab-bottom">
                        <div className="val-diamond-pips" aria-label={`${charges}/${ab.maxCharges}`}>
                          {Array.from({ length: Math.max(1, ab.maxCharges) }).map((_, idx) => (
                            <span
                              key={idx}
                              className={`val-diamond-pip ${idx < charges ? 'is-filled' : ''}`}
                            />
                          ))}
                        </div>
                        <span className="val-mono val-armory-ab-count">
                          {charges}/{ab.maxCharges}
                        </span>
                      </div>
                    </div>
                  </button>
                  {canRefund ? (
                    <button
                      type="button"
                      className="val-armory-ab-refund"
                      onClick={() => onSell('ability', slot)}
                      title={`Hoàn 1 lượt [${slot}]`}
                    >
                      <RotateCcw size={11} />
                    </button>
                  ) : null}
                </div>
              );
            })}

            {/* 4th Card: Ultimate [X] */}
            <div
              className={`val-armory-ab-wrap is-ult ${me.ultPoints >= me.ultMax ? 'is-ult-ready' : ''}`}
              title={agentSpec.abilities.X.description}
            >
              <div className="val-armory-ab-btn is-static">
                <div className="val-armory-ab-icon is-ult">
                  <AbilityIconSvg
                    agent={agentSpec.id}
                    slot="X"
                    size={24}
                    color={me.ultPoints >= me.ultMax ? '#f5c542' : '#ece8e1'}
                  />
                </div>
                <div className="val-armory-ab-body">
                  <div className="val-armory-ab-top">
                    <span className="val-armory-ab-key is-ult val-mono">X</span>
                    <span className="val-armory-ab-name">{agentSpec.abilities.X.viName}</span>
                    <span className="val-armory-ult-pts val-mono">
                      {me.ultPoints}/{me.ultMax}
                    </span>
                  </div>
                  <div className="val-armory-ab-bottom">
                    <div className="val-diamond-pips">
                      {Array.from({ length: me.ultMax }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`val-diamond-pip is-ult ${idx < me.ultPoints || isRange ? 'is-filled' : ''}`}
                        />
                      ))}
                    </div>
                    <span className="val-mono val-armory-ab-count">CHIÊU CUỐI</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
