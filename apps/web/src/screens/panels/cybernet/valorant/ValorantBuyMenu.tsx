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
import { Check, RotateCcw, Shield, Sparkles, X } from 'lucide-react';
import { useState } from 'react';

export interface ValorantBuyMenuProps {
  snapshot: ValMatchSnapshot;
  me: ValParticipantState;
  onBuy: (kind: ValBuyItemKind, itemId: string) => void;
  onSell: (kind: ValBuyItemKind, itemId: string) => void;
  onReadyBuy: () => void;
  onClose: () => void;
}

const SIDEARMS: readonly ValWeaponId[] = ['classic', 'ghost', 'sheriff'];
const PRIMARIES: readonly ValWeaponId[] = ['spectre', 'guardian', 'phantom', 'vandal', 'operator'];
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

  const lossStreak = me.team === 'attack' ? snapshot.lossStreakAttack : snapshot.lossStreakDefense;
  const nextLossReward =
    VAL_ECONOMY.lossStreakRewards[Math.min(2, Math.max(0, lossStreak))] ?? VAL_ECONOMY.lossStreakRewards[0];
  const minNextCreds = isRange
    ? VAL_ECONOMY.maxCreds
    : Math.min(VAL_ECONOMY.maxCreds, me.creds + nextLossReward);

  const remainSec = Math.max(0, Math.ceil((snapshot.phaseEndsAt - snapshot.now) / 1000));
  const statWeapon = VAL_WEAPONS[inspectWeapon];

  const isWeaponOwned = (id: ValWeaponId) => me.primary === id || me.secondary === id;

  return (
    <div
      className="val-buy-overlay"
      role="dialog"
      aria-label="Cửa hàng vũ khí VALORANT"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="val-buy-modal" onClick={(e) => e.stopPropagation()}>
        {/* Top Economy & Timer Bar */}
        <div className="val-buy-header">
          <div className="val-creds-display">
            <div>
              <div
                style={{
                  fontSize: 9.5,
                  fontWeight: 900,
                  letterSpacing: '0.14em',
                  color: '#9eb0ab',
                  textTransform: 'uppercase',
                }}
              >
                {isRange ? 'PHÒNG TẬP · VŨ KHÍ MIỄN PHÍ' : `GIAI ĐOẠN MUA ĐỒ · VÒNG ${snapshot.roundNumber}`}
              </div>
              <div className="val-creds-now val-mono">{formatCreds(me.creds)}</div>
            </div>
            <div className="val-creds-next val-mono">
              Tối thiểu vòng sau: <strong style={{ color: '#ece8e1' }}>{formatCreds(minNextCreds)}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {!isRange && snapshot.phase === 'buy' ? (
              <>
                <span
                  className="val-mono"
                  style={{
                    padding: '5px 10px',
                    background: '#162330',
                    border: '1px solid rgba(255,70,85,0.55)',
                    fontSize: 12,
                    fontWeight: 900,
                    color: '#ff8f98',
                  }}
                >
                  00:{remainSec.toString().padStart(2, '0')}
                </span>
                <button
                  type="button"
                  className={`val-btn ${me.buyReady ? 'is-teal' : 'is-crimson'}`}
                  onClick={onReadyBuy}
                  disabled={me.buyReady}
                >
                  <Check size={14} />
                  {me.buyReady ? 'Đã Sẵn Sàng' : 'Sẵn Sàng Chiến Đấu'}
                </button>
              </>
            ) : null}
            <button type="button" className="val-btn is-ghost is-sm" onClick={onClose}>
              <X size={14} /> Đóng [B]
            </button>
          </div>
        </div>

        {/* 4-Column Authentic VALORANT Armory */}
        <div className="val-buy-columns">
          {/* Column 1: Sidearms */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">Súng Lục (Sidearms)</div>
            {SIDEARMS.map((wId) => {
              const spec = VAL_WEAPONS[wId];
              const owned = isWeaponOwned(wId);
              const canAfford = isRange || me.creds >= spec.price;
              return (
                <button
                  key={wId}
                  type="button"
                  className={`val-buy-item ${owned ? 'is-owned' : ''} ${!owned && !canAfford ? 'is-cant-afford' : ''}`}
                  disabled={!canTrade || (!owned && !canAfford)}
                  onMouseEnter={() => setInspectWeapon(wId)}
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
                    if (owned && spec.price > 0) onSell('weapon', wId);
                  }}
                >
                  <div className="val-buy-item-row">
                    <span className="val-buy-item-name">{spec.name}</span>
                    <span className="val-buy-item-price val-mono">
                      {owned
                        ? spec.price > 0
                          ? 'ĐÃ MUA · HOÀN'
                          : 'TRANG BỊ'
                        : spec.price === 0
                          ? 'MIỄN PHÍ'
                          : formatCreds(spec.price)}
                    </span>
                  </div>
                  <div className="val-buy-item-sub">
                    {spec.skinName} · Đầu {spec.headNear} / Thân {spec.bodyNear}
                  </div>
                </button>
              );
            })}

            <div className="val-buy-item-sub" style={{ marginTop: 'auto', paddingTop: 6 }}>
              Mẹo: Nhấn lại hoặc Chuột phải vào món đã mua trong vòng này để <strong>Hoàn 100% Creds</strong>.
            </div>
          </div>

          {/* Column 2: Primary Rifles & Sniper */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">Súng Trường &amp; Bắn Tỉa</div>
            {PRIMARIES.map((wId) => {
              const spec = VAL_WEAPONS[wId];
              const owned = isWeaponOwned(wId);
              const canAfford = isRange || me.creds >= spec.price;
              return (
                <button
                  key={wId}
                  type="button"
                  className={`val-buy-item ${owned ? 'is-owned' : ''} ${!owned && !canAfford ? 'is-cant-afford' : ''}`}
                  disabled={!canTrade || (!owned && !canAfford)}
                  onMouseEnter={() => setInspectWeapon(wId)}
                  onClick={() => {
                    setInspectWeapon(wId);
                    if (owned) {
                      onSell('weapon', wId);
                    } else {
                      onBuy('weapon', wId);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (owned) onSell('weapon', wId);
                  }}
                >
                  <div className="val-buy-item-row">
                    <span className="val-buy-item-name">
                      {spec.name}
                      {spec.suppressed ? ' · ÊM' : ''}
                    </span>
                    <span className="val-buy-item-price val-mono">
                      {owned ? 'ĐÃ MUA · HOÀN' : formatCreds(spec.price)}
                    </span>
                  </div>
                  <div className="val-buy-item-sub">
                    {spec.skinName} · Đạn {spec.magSize}/{spec.reserveMax} · Đầu {spec.headNear}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Column 3: Shields + Weapon Stat Comparison */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">Giáp Bảo Vệ (Shields)</div>
            {SHIELDS.map((sId) => {
              const spec = VAL_SHIELDS[sId];
              const owned = me.maxShield >= spec.points && me.shield >= spec.points;
              const canAfford = isRange || me.creds >= spec.price;
              return (
                <button
                  key={sId}
                  type="button"
                  className={`val-buy-item ${owned ? 'is-owned' : ''} ${!owned && !canAfford ? 'is-cant-afford' : ''}`}
                  disabled={!canTrade || (!owned && !canAfford)}
                  onClick={() => {
                    if (owned) onSell('shield', sId);
                    else onBuy('shield', sId);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (owned) onSell('shield', sId);
                  }}
                >
                  <div className="val-buy-item-row">
                    <span
                      className="val-buy-item-name"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <Shield size={12} color="#00f5d4" />
                      {spec.name} (+{spec.points})
                    </span>
                    <span className="val-buy-item-price val-mono">
                      {owned ? 'ĐÃ MẶC' : formatCreds(spec.price)}
                    </span>
                  </div>
                  <div className="val-buy-item-sub">{spec.description}</div>
                </button>
              );
            })}

            {/* Live Weapon Comparison Stats */}
            <div className="val-weapon-stats-box">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 2,
                }}
              >
                <strong style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {statWeapon.name}
                </strong>
                <span style={{ fontSize: 9.5, color: '#00f5d4', fontWeight: 800 }}>
                  Xuyên: {getPenetrationLabel(statWeapon.penetration)}
                </span>
              </div>

              <div className="val-stat-bar-row">
                <span>Sát thương Đầu</span>
                <div className="val-stat-track">
                  <div
                    className="val-stat-fill"
                    style={{ width: `${Math.min(100, (statWeapon.headNear / 255) * 100)}%` }}
                  />
                </div>
                <strong className="val-mono" style={{ textAlign: 'right', color: '#ffffff' }}>
                  {statWeapon.headNear}
                </strong>
              </div>

              <div className="val-stat-bar-row">
                <span>Sát thương Thân</span>
                <div className="val-stat-track">
                  <div
                    className="val-stat-fill"
                    style={{
                      width: `${Math.min(100, (statWeapon.bodyNear / 150) * 100)}%`,
                      background: '#00f5d4',
                    }}
                  />
                </div>
                <strong className="val-mono" style={{ textAlign: 'right', color: '#ffffff' }}>
                  {statWeapon.bodyNear}
                </strong>
              </div>

              <div className="val-stat-bar-row">
                <span>Tốc độ bắn</span>
                <div className="val-stat-track">
                  <div
                    className="val-stat-fill"
                    style={{
                      width: `${Math.min(100, (statWeapon.fireRate / 14) * 100)}%`,
                      background: '#f5c542',
                    }}
                  />
                </div>
                <strong className="val-mono" style={{ textAlign: 'right', color: '#ffffff' }}>
                  {statWeapon.fireRate.toFixed(1)}/s
                </strong>
              </div>

              <div className="val-stat-bar-row">
                <span>Băng đạn</span>
                <div className="val-stat-track">
                  <div
                    className="val-stat-fill"
                    style={{
                      width: `${Math.min(100, (statWeapon.magSize / 30) * 100)}%`,
                      background: '#9eb0ab',
                    }}
                  />
                </div>
                <strong className="val-mono" style={{ textAlign: 'right', color: '#ffffff' }}>
                  {statWeapon.magSize}/{statWeapon.reserveMax}
                </strong>
              </div>
            </div>
          </div>

          {/* Column 4: Agent Abilities */}
          <div className="val-buy-col">
            <div className="val-buy-col-title">Kỹ Năng · {agentSpec.name}</div>
            {ABILITY_SLOTS.map((slot) => {
              const ab = agentSpec.abilities[slot];
              const charges = me.abilityCharges[slot];
              const isFull = charges >= ab.maxCharges;
              const isBuyable = ab.cost > 0;
              const canAfford = isRange || me.creds >= ab.cost;

              return (
                <div key={slot} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <button
                    type="button"
                    className={`val-buy-item ${isFull ? 'is-owned' : ''} ${isBuyable && !isFull && !canAfford ? 'is-cant-afford' : ''}`}
                    disabled={!canTrade || !isBuyable || isFull || !canAfford}
                    onClick={() => onBuy('ability', slot)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (isBuyable && charges > ab.freeChargesPerRound) onSell('ability', slot);
                    }}
                  >
                    <div className="val-buy-item-row">
                      <span
                        className="val-buy-item-name"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <span className="val-ability-key-tag">{slot}</span>
                        {ab.viName}
                      </span>
                      <span className="val-buy-item-price val-mono">
                        {!isBuyable ? 'MIỄN PHÍ' : isFull ? 'ĐẦY' : formatCreds(ab.cost)}
                      </span>
                    </div>
                    <div className="val-buy-item-sub">{ab.description}</div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginTop: 2,
                      }}
                    >
                      <div className="val-charge-pips">
                        {Array.from({ length: ab.maxCharges }).map((_, idx) => (
                          <span key={idx} className={`val-charge-pip ${idx < charges ? 'is-filled' : ''}`} />
                        ))}
                      </div>
                      <span className="val-mono" style={{ fontSize: 10, color: '#9eb0ab' }}>
                        {charges}/{ab.maxCharges}
                      </span>
                    </div>
                  </button>
                  {canTrade && isBuyable && charges > ab.freeChargesPerRound ? (
                    <button
                      type="button"
                      className="val-btn is-ghost is-sm"
                      onClick={() => onSell('ability', slot)}
                      style={{ alignSelf: 'flex-end' }}
                    >
                      <RotateCcw size={11} /> Hoàn 1 điểm {slot}
                    </button>
                  ) : null}
                </div>
              );
            })}

            {/* Ultimate Summary Badge */}
            <div className="val-weapon-stats-box" style={{ borderColor: 'rgba(245, 197, 66, 0.35)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 900 }}>
                <Sparkles size={13} color="#f5c542" />
                <span style={{ color: '#f5c542' }}>[X] {agentSpec.abilities.X.viName}</span>
              </div>
              <div className="val-buy-item-sub">{agentSpec.abilities.X.description}</div>
              <div className="val-mono" style={{ fontSize: 10, color: '#ece8e1' }}>
                Điểm Chiêu Cuối: {me.ultPoints} / {me.ultMax}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
