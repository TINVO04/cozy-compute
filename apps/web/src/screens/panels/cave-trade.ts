import type { ArtsChoice, CaveActionMessage, CaveWeapon, DishId } from '@cozy/game-data';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { net } from '../../game/net';
import { newIdempotencyKey } from '../../lib/api';
import { qk } from '../../lib/queries';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';

type Wish =
  | { action: 'buy'; item: CaveWeapon }
  | { action: 'buy_potion'; quantity: number }
  | { action: 'temper'; item: CaveWeapon }
  | { action: 'cook'; item: DishId }
  | { action: 'form'; item: string }
  | { action: 'study'; item: CaveWeapon }
  | { action: 'arts'; arts: Partial<ArtsChoice> }
  | { action: 'sell' };

/** Buying, selling, tempering and cooking at the camp: one thing at a time, and never the same one twice. */
export function useCaveTrade() {
  const connected = useUi((s) => s.connection === 'online');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: 'info' | 'ok' | 'err' } | null>(null);
  /** What has been asked for last, with the name it goes by, so that asking again is not asking twice. */
  const pending = useRef<{ wish: string; requestId: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const qc = useQueryClient();

  // What was sold from the bag meanwhile has to be seen here at once.
  useEffect(() => {
    if (connected) net.send('cave:action', { action: 'refresh' } satisfies CaveActionMessage);
  }, [connected]);

  useEffect(() => {
    const off = net.onRoomMessage<{ ok: boolean; message?: string; requestId?: string }>(
      'cave:trade',
      (result) => {
        // The answer to something given up on long ago is not the answer to what is asked now.
        if (result.requestId && pending.current && result.requestId !== pending.current.requestId) return;
        clearTimeout(timer.current);
        setBusy(false);
        pending.current = null;
        // A mere choice shows itself.
        if (result.ok && result.message === '') return setNote(null);
        const text = result.message ?? (result.ok ? 'Xong rồi!' : 'Chưa làm được.');
        setNote({ text, tone: result.ok ? 'ok' : 'err' });
        play(result.ok ? 'coin' : 'error');
        const ui = useUi.getState();
        if (result.ok) {
          ui.toast({ kind: 'reward', title: text });
          ui.reactNpcDialogue(`${text} Xuống hang nhớ giữ nhịp né đòn nhé!`, 'excited');
          // What is in hand has changed, and the wardrobe asks the shop about it.
          for (const queryKey of [['farm'], qk.me, qk.shop, ['backpack-ores']])
            void qc.invalidateQueries({ queryKey });
        } else {
          ui.toast({ kind: 'error', title: 'Chưa làm được', body: text });
          ui.reactNpcDialogue(`Hừm... ${text}`, 'thinking');
        }
      },
    );
    return () => {
      off();
      clearTimeout(timer.current);
    };
  }, [qc]);

  const run = useCallback(
    (wish: Wish) => {
      if (busy || !connected) return;
      const words = JSON.stringify(wish);
      const requestId = pending.current?.wish === words ? pending.current.requestId : newIdempotencyKey();
      pending.current = { wish: words, requestId };
      setBusy(true);
      setNote({ text: 'Đang xử lý…', tone: 'info' });
      net.send('cave:action', { ...wish, requestId } satisfies CaveActionMessage);
      timer.current = setTimeout(() => {
        setBusy(false);
        setNote({
          text: 'Chưa nghe máy chủ trả lời. Bấm lại để thử tiếp, không bị trừ hai lần.',
          tone: 'err',
        });
      }, 7000);
    },
    [busy, connected],
  );
  return { busy: busy || !connected, note, run };
}
