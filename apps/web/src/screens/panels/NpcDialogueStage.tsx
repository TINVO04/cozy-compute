import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, MapPin, Sparkles, Store, X } from 'lucide-react';
import { renderNpcCanvasPortrait } from '../../art/npc-portraits';
import { getNpcDefinition, type NpcMood, type NpcQuickAction } from '../../data/npc-registry';
import { useCave } from '../../game/cave-state';
import type { Me } from '../../lib/api';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { CaveShop } from './CaveHud';
import { FarmFloatingMarketPanel } from './FarmFloatingMarketPanel';
import { FarmShopPanel } from './FarmShopPanel';
import { FishingShopPanel } from './FishingShopPanel';
import { ShopPanel } from './ShopPanel';
import { VehicleShopPanel } from './VehicleShopPanel';
import './npc-dialogue.css';

const MOOD_META: Record<NpcMood, { label: string; badge: string }> = {
  neutral: { label: 'Thân thiện', badge: '💬' },
  happy: { label: 'Vui vẻ', badge: '😊' },
  excited: { label: 'Hào hứng', badge: '✨' },
  thinking: { label: 'Suy nghĩ', badge: '🤔' },
  sleepy: { label: 'Buồn ngủ', badge: '💤' },
};

export function NpcDialogueStage({ me }: { me: Me }) {
  const activeDialogue = useUi((s) => s.activeDialogue);
  const reducedMotion = useUi((s) => s.reducedMotion);
  const closeNpcDialogue = useUi((s) => s.closeNpcDialogue);
  const advanceNpcDialogue = useUi((s) => s.advanceNpcDialogue);
  const caveShopTab = useCave((s) => s.shopTab);

  const npc = useMemo(() => getNpcDefinition(activeDialogue?.npcId), [activeDialogue?.npcId]);

  const currentPageText = activeDialogue ? (activeDialogue.pages[activeDialogue.pageIndex] ?? '') : '';

  const [revealedCount, setRevealedCount] = useState(0);
  const [talkingFrame, setTalkingFrame] = useState(false);
  const [blinking, setBlinking] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const isOpen = Boolean(activeDialogue);
  const npcId = activeDialogue?.npcId ?? '';
  const pageIndex = activeDialogue?.pageIndex ?? 0;
  const reactionNonce = activeDialogue?.reactionNonce ?? 0;
  const mood = activeDialogue?.mood ?? 'neutral';

  const isTyping = !reducedMotion && revealedCount < currentPageText.length;
  const hasShop = Boolean(activeDialogue?.shopPanel);

  // Lock game movement & skills while dialogue stage is active
  useEffect(() => {
    if (!isOpen) return;
    useUi.getState().incModalCount();
    return () => {
      useUi.getState().decModalCount();
    };
  }, [isOpen]);

  // Reset image error state when NPC changes
  useEffect(() => {
    setImgFailed(false);
  }, [npcId]);

  // Typewriter reveal effect
  useEffect(() => {
    if (!isOpen) {
      setRevealedCount(0);
      setTalkingFrame(false);
      return;
    }
    if (reducedMotion) {
      setRevealedCount(currentPageText.length);
      setTalkingFrame(false);
      return;
    }
    setRevealedCount(0);
    let count = 0;
    const stepTimer = window.setInterval(() => {
      count = Math.min(currentPageText.length, count + 2);
      setRevealedCount(count);
      if (count >= currentPageText.length) {
        window.clearInterval(stepTimer);
        setTalkingFrame(false);
      }
    }, 22);
    return () => window.clearInterval(stepTimer);
  }, [isOpen, npcId, pageIndex, reactionNonce, currentPageText, reducedMotion]);

  // Animate mouth opening/closing while typing
  useEffect(() => {
    if (!isTyping) {
      setTalkingFrame(false);
      return;
    }
    setTalkingFrame(true);
    const mouthTimer = window.setInterval(() => {
      setTalkingFrame((prev) => !prev);
    }, 135);
    return () => window.clearInterval(mouthTimer);
  }, [isTyping]);

  // Natural idle blinking
  useEffect(() => {
    if (!isOpen || reducedMotion || mood === 'sleepy') {
      setBlinking(false);
      return;
    }
    let blinkTimeout: number | undefined;
    const blinkLoop = window.setInterval(() => {
      setBlinking(true);
      blinkTimeout = window.setTimeout(() => setBlinking(false), 140);
    }, 3400);
    return () => {
      window.clearInterval(blinkLoop);
      if (blinkTimeout !== undefined) window.clearTimeout(blinkTimeout);
    };
  }, [isOpen, npcId, mood, reducedMotion]);

  const handleQuickAction = useCallback(
    (qa: NpcQuickAction) => {
      play('pop');
      closeNpcDialogue();
      const target = qa.action;
      if (target.type === 'panel') {
        useUi.getState().setPanel(target.panel);
      } else if (target.type === 'venue-activity') {
        window.dispatchEvent(
          new CustomEvent('cozy:open-venue-activity', { detail: { venue: target.venue } }),
        );
      } else if (target.type === 'martial-menu') {
        window.dispatchEvent(new CustomEvent('cozy:open-martial-menu'));
      }
    },
    [closeNpcDialogue],
  );

  const handleAdvanceOrReveal = useCallback(() => {
    if (!activeDialogue) return;
    if (isTyping) {
      setRevealedCount(currentPageText.length);
      setTalkingFrame(false);
      return;
    }
    if (hasShop) return;
    play('click');
    advanceNpcDialogue();
  }, [activeDialogue, advanceNpcDialogue, currentPageText.length, hasShop, isTyping]);

  // Global keyboard handler (Capture phase so Esc closes dialogue before underlying scene traps it,
  // while respecting ConfirmDialog .backdrop modals on top!)
  useEffect(() => {
    if (!activeDialogue || !npc) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('.backdrop')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.matches('input, textarea, select') || target.isContentEditable)) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          play('click');
          closeNpcDialogue();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        play('click');
        closeNpcDialogue();
        return;
      }

      if (hasShop) return;

      if (['1', '2', '3', '4'].includes(e.key) && npc.quickActions?.length) {
        const idx = Number(e.key) - 1;
        const qa = npc.quickActions[idx];
        if (qa) {
          e.preventDefault();
          e.stopPropagation();
          handleQuickAction(qa);
          return;
        }
      }

      if (
        (e.code === 'Space' || e.key === 'Enter' || e.key.toLowerCase() === 'e') &&
        !(target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        e.stopPropagation();
        handleAdvanceOrReveal();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [activeDialogue, closeNpcDialogue, handleAdvanceOrReveal, handleQuickAction, hasShop, npc]);

  if (!activeDialogue || !npc) return null;

  const visibleText = reducedMotion ? currentPageText : currentPageText.slice(0, revealedCount);
  const totalPages = activeDialogue.pages.length;
  const isLastPage = activeDialogue.pageIndex + 1 >= totalPages;
  const moodInfo = MOOD_META[activeDialogue.mood] ?? MOOD_META.neutral;

  const canvasPortraitUrl = renderNpcCanvasPortrait(npc.canvasAppearance, activeDialogue.mood, {
    talking: talkingFrame,
    blinking,
  });
  const useCustomImg = Boolean(npc.portraitImage && !imgFailed);

  const renderEmbeddedShop = () => {
    switch (activeDialogue.shopPanel) {
      case 'shop-rods':
        return <FishingShopPanel me={me} embedded onClose={closeNpcDialogue} />;
      case 'shop-fashion':
        return <ShopPanel key="clothing" kind="clothing" me={me} />;
      case 'shop-mystic':
        return <ShopPanel key="mystic" kind="mystic" me={me} />;
      case 'shop-furniture':
        return <ShopPanel key="furniture" kind="furniture" me={me} />;
      case 'shop-vehicles':
        return <VehicleShopPanel me={me} embedded onClose={closeNpcDialogue} />;
      case 'farm-shop':
        return <FarmShopPanel me={me} embedded onClose={closeNpcDialogue} />;
      case 'farm-market':
        return <FarmFloatingMarketPanel me={me} embedded onClose={closeNpcDialogue} />;
      case 'cave-shop':
        return <CaveShop initialTab={caveShopTab} embedded onClose={closeNpcDialogue} />;
      default:
        return null;
    }
  };

  const portraitCard = (
    <aside
      key={`${npc.id}:${activeDialogue.mood}:${activeDialogue.reactionNonce}`}
      className={`sdv-portrait-card ${hasShop ? 'is-shop' : 'is-talk'} ${reducedMotion ? '' : 'is-animated'}`}
      aria-label={`Chân dung ${npc.name}`}
    >
      <span className="sdv-rivet sdv-rivet-tl" aria-hidden="true" />
      <span className="sdv-rivet sdv-rivet-tr" aria-hidden="true" />
      <span className="sdv-rivet sdv-rivet-bl" aria-hidden="true" />
      <span className="sdv-rivet sdv-rivet-br" aria-hidden="true" />

      <div className="sdv-portrait-window">
        <img
          src={useCustomImg ? npc.portraitImage : canvasPortraitUrl}
          alt={npc.name}
          className={`sdv-portrait-img ${useCustomImg ? '' : 'is-pixel'}`}
          onError={() => setImgFailed(true)}
        />
        <span className="sdv-mood-chip" title={`Biểu cảm: ${moodInfo.label}`}>
          <span aria-hidden="true">{moodInfo.badge}</span>
          <span>{moodInfo.label}</span>
        </span>
      </div>

      <div className="sdv-nameplate">
        <strong className="sdv-npc-name">{npc.name}</strong>
        <span className="sdv-npc-role">{npc.role}</span>
      </div>
    </aside>
  );

  const dialogueBox = (
    <section
      className={`sdv-dialogue-box ${hasShop ? 'is-shop' : 'is-talk'}`}
      onClick={() => {
        if (isTyping || !hasShop) handleAdvanceOrReveal();
      }}
    >
      <span className="sdv-rivet sdv-rivet-tl" aria-hidden="true" />
      <span className="sdv-rivet sdv-rivet-tr" aria-hidden="true" />
      <span className="sdv-rivet sdv-rivet-bl" aria-hidden="true" />
      <span className="sdv-rivet sdv-rivet-br" aria-hidden="true" />

      <div className="sdv-dialogue-top">
        <div className="sdv-speaker-meta">
          <span className="sdv-speaker-tag">
            {hasShop ? <Store size={13} aria-hidden="true" /> : <Sparkles size={13} aria-hidden="true" />}
            <strong>{npc.name}</strong>
          </span>
          <span className="sdv-location-pill">
            <MapPin size={11} aria-hidden="true" />
            <span>{npc.location}</span>
          </span>
        </div>

        <button
          type="button"
          className="sdv-close-btn"
          aria-label="Đóng hội thoại (Esc)"
          onClick={(e) => {
            e.stopPropagation();
            play('click');
            closeNpcDialogue();
          }}
        >
          <span>Đóng</span>
          <kbd>Esc</kbd>
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="sdv-dialogue-text" aria-live="polite">
        <p>
          {visibleText}
          {isTyping ? (
            <span className="sdv-cursor" aria-hidden="true">
              ▌
            </span>
          ) : null}
        </p>
      </div>

      {!hasShop ? (
        <div className="sdv-dialogue-foot" onClick={(e) => e.stopPropagation()}>
          {npc.quickActions?.length ? (
            <div className="sdv-quick-actions" role="group" aria-label="Hành động nhanh">
              {npc.quickActions.map((qa, idx) => (
                <button
                  key={qa.id}
                  type="button"
                  className={`sdv-quick-btn is-${qa.variant ?? 'primary'}`}
                  onClick={() => handleQuickAction(qa)}
                >
                  <kbd>{idx + 1}</kbd>
                  {qa.icon ? <span aria-hidden="true">{qa.icon}</span> : null}
                  <span>{qa.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <span className="sdv-shop-tip">Nhấp vào hộp thoại hoặc nhấn Space / E để tiếp tục</span>
          )}

          <div className="sdv-page-controls">
            {totalPages > 1 ? (
              <span className="sdv-page-count tabular">
                {activeDialogue.pageIndex + 1}/{totalPages}
              </span>
            ) : null}
            <button type="button" className="sdv-next-btn" onClick={handleAdvanceOrReveal}>
              <span>{isTyping ? 'Hiện hết' : isLastPage ? 'Xong' : 'Tiếp theo'}</span>
              <kbd>Space</kbd>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );

  return (
    <div
      ref={stageRef}
      className={`npc-stage ${hasShop ? 'npc-stage--shop' : 'npc-stage--talk'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Trò chuyện với ${npc.name}`}
      onMouseDown={(e) => {
        if (!hasShop && e.target === e.currentTarget) {
          play('click');
          closeNpcDialogue();
        }
      }}
    >
      {hasShop ? (
        <div className="sdv-shop-layout">
          <div className="sdv-shop-top">
            <div className="sdv-shop-dock">
              <span className="sdv-rivet sdv-rivet-tl" aria-hidden="true" />
              <span className="sdv-rivet sdv-rivet-tr" aria-hidden="true" />
              <span className="sdv-rivet sdv-rivet-bl" aria-hidden="true" />
              <span className="sdv-rivet sdv-rivet-br" aria-hidden="true" />
              <div className="sdv-shop-dock-inner">{renderEmbeddedShop()}</div>
            </div>
            <div className="sdv-portrait-col">{portraitCard}</div>
          </div>
          <div className="sdv-bottom-row">{dialogueBox}</div>
        </div>
      ) : (
        <div className="sdv-talk-layout">
          <div className="sdv-talk-dialogue-col">{dialogueBox}</div>
          <div className="sdv-talk-portrait-col">{portraitCard}</div>
        </div>
      )}
    </div>
  );
}
