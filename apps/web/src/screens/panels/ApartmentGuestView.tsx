import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { game } from '../../game/GameCanvas';
import { api, type Apartment } from '../../lib/api';
import { measureHomeBar } from '../../lib/home-bar';
import { qk } from '../../lib/queries';
import { Button, ErrorState, LoadingState } from '../../ui/primitives';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Guestbook } from './Guestbook';

type PartyAction = 'toast' | 'cheer' | 'confetti';

interface PartyStateEvent {
  partyMode?: 'none' | 'chill' | 'disco' | 'rooftop';
  guestCount?: number;
  hearts?: number;
}

const PARTY_MODE_LABELS: Record<'none' | 'chill' | 'disco' | 'rooftop', string> = {
  none: '',
  chill: '🕯️ Chill',
  disco: '🪩 Disco',
  rooftop: '✨ Sân thượng',
};

/** Visitors see the same saved theme and objects as the owner, without editing rights. */
export function ApartmentGuestView({ ownerId }: { ownerId: string }) {
  const [guestbook, setGuestbook] = useState(false);
  const [partyState, setPartyState] = useState<{
    mode: 'none' | 'chill' | 'disco' | 'rooftop';
    hearts: number;
  }>({ mode: 'none', hearts: 0 });
  const apt = useQuery({
    queryKey: qk.apartment(ownerId),
    queryFn: () => api<Apartment>(`/apartments/${ownerId}`),
  });
  const { refetch } = apt;
  useEffect(() => {
    const refresh = () => void refetch();
    game?.events.on('apartment:layout-changed', refresh);
    return () => {
      game?.events.off('apartment:layout-changed', refresh);
    };
  }, [refetch]);
  useEffect(() => {
    const onPartyState = (ev: Event) => {
      const detail = (ev as CustomEvent<PartyStateEvent>).detail;
      if (!detail) return;
      setPartyState((prev) => ({
        mode: detail.partyMode ?? prev.mode,
        hearts: typeof detail.hearts === 'number' ? detail.hearts : prev.hearts,
      }));
    };
    window.addEventListener('cozy:apartment-party-state', onPartyState);
    return () => window.removeEventListener('cozy:apartment-party-state', onPartyState);
  }, []);

  const triggerPartyAction = (action: PartyAction) => {
    play(action === 'confetti' ? 'coin' : 'pop');
    window.dispatchEvent(new CustomEvent('cozy:apartment-party-action', { detail: { action } }));
  };
  useEffect(() => {
    if (!apt.data || !game) return;
    const render = () =>
      game?.events.emit('apartment:render', {
        themeId: apt.data!.themeId,
        objects: apt.data!.objects,
        editing: false,
      });
    render();
    game.events.on('apartment:ready', render);
    return () => {
      game?.events.off('apartment:ready', render);
    };
  }, [apt.data]);
  if (apt.isPending)
    return (
      <div className="hud-bottom">
        <LoadingState rows={1} />
      </div>
    );
  if (apt.isError)
    return (
      <div className="hud-bottom">
        <ErrorState error={apt.error} onRetry={() => void apt.refetch()} />
      </div>
    );
  return (
    <>
      <div className="hud-bottom home-bar" ref={measureHomeBar}>
        <div className="apt-guest-hud">
          <Button size="sm" onClick={() => useUi.getState().setPanel('aquarium')}>
            Bể cá & kỷ niệm
          </Button>
          <Button size="sm" onClick={() => setGuestbook(true)}>
            <BookOpen size={15} /> Lưu bút
          </Button>
          <Button size="sm" variant="ghost" onClick={() => triggerPartyAction('toast')}>
            🥂 Cụng ly
          </Button>
          <Button size="sm" variant="ghost" onClick={() => triggerPartyAction('cheer')}>
            ❤️ Thả tim{partyState.hearts > 0 ? ` (${partyState.hearts})` : ''}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => triggerPartyAction('confetti')}>
            🎉 Pháo giấy
          </Button>
          {partyState.mode !== 'none' ? (
            <span className="pill" style={{ background: 'var(--surface-2)', height: 34, padding: '0 10px' }}>
              {PARTY_MODE_LABELS[partyState.mode]}
            </span>
          ) : null}
          <span
            className="pill tabular"
            style={{ background: 'var(--surface-2)', height: 34, padding: '0 12px' }}
          >
            {apt.data.name} · {apt.data.objects.length} món trang trí
          </span>
        </div>
      </div>
      {guestbook ? <Guestbook apartment={apt.data} onClose={() => setGuestbook(false)} /> : null}
    </>
  );
}
