import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { net } from './game/net';
import { AuthScreen } from './screens/Auth';
import { GameScreen } from './screens/Game';
import { session, setUnauthorizedHandler } from './lib/api';
import { clearAllCooldowns } from './lib/cooldown';
import { useFarmUi } from './lib/farm-store';
import { useMe } from './lib/queries';
import { localStore, sessionStore, STORAGE_KEYS } from './lib/storage';
import { useUi } from './lib/store';
import { Spinner, Toasts } from './ui/primitives';
import { AppErrorBoundary } from './ui/ErrorBoundary';

const AdminScreen = lazy(() => import('./screens/admin/Admin'));
const CharacterLab = lazy(() => import('./screens/CharacterLab'));
const HeroLab = lazy(() => import('./screens/HeroLab'));
const EditorApp = lazy(() => import('./editor/EditorApp'));
const TourScreen = lazy(() => import('./tour/TourScreen'));
const HorrorScreen = lazy(() => import('./horror/HorrorScreen'));
const DntuHorrorScreen = lazy(() => import('./dntu-horror/DntuHorrorScreen'));

function clearAllClientSessionState(qc: QueryClient) {
  void net.disconnect();
  session.clear();
  sessionStore.remove(STORAGE_KEYS.RECONNECT);
  clearAllCooldowns();
  useUi.getState().resetSessionState();
  useFarmUi.getState().setSnapshot(null);
  useFarmUi.getState().resetFarmSession();
  qc.clear();
}

function FullLoader() {
  return (
    <div className="full-loader">
      <Spinner />
    </div>
  );
}

export function App() {
  const [authState, setAuthState] = useState<{
    mode?: 'login' | 'register' | 'reverify';
    email?: string;
    message?: string;
  } | null>(() => {
    const raw = sessionStore.get(STORAGE_KEYS.AUTH_STATE);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
        /* ignore */
      }
    }
    const lastEmail = localStore.get(STORAGE_KEYS.LAST_EMAIL);
    return lastEmail ? { mode: 'login', email: lastEmail } : null;
  });
  const [hasSession, setHasSession] = useState(() => Boolean(session.get()));
  const qc = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const isTourRoute = location.pathname === '/tour' || location.pathname.startsWith('/tour/');
  const isDntuHorrorRoute =
    location.pathname === '/horror/dntu' || location.pathname.startsWith('/horror/dntu/');
  const isHorrorPreviewRoute =
    !isDntuHorrorRoute && (location.pathname === '/horror' || location.pathname.startsWith('/horror/'));

  const handleSignOut = useCallback(
    (hint?: { mode?: 'login' | 'register' | 'reverify'; email?: string; message?: string }) => {
      clearAllClientSessionState(qc);
      setHasSession(false);
      if (hint) {
        setAuthState(hint);
        sessionStore.set(STORAGE_KEYS.AUTH_STATE, JSON.stringify(hint));
      } else {
        const lastEmail = localStore.get(STORAGE_KEYS.LAST_EMAIL) || '';
        setAuthState({ mode: 'login', email: lastEmail });
        sessionStore.remove(STORAGE_KEYS.AUTH_STATE);
      }
      navigate('/');
    },
    [qc, navigate],
  );

  useEffect(() => {
    setUnauthorizedHandler((hint) => {
      const lastEmail = localStore.get(STORAGE_KEYS.LAST_EMAIL) || '';
      handleSignOut(hint ?? { mode: 'login', email: lastEmail });
    });
  }, [handleSignOut]);

  // Cross-tab logout synchronization: if another tab removes cozy.session, tear down this tab immediately.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.SESSION && !e.newValue) {
        handleSignOut({
          mode: 'login',
          email: localStore.get(STORAGE_KEYS.LAST_EMAIL) || '',
          message: 'Bạn đã đăng xuất từ một thẻ trình duyệt khác.',
        });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [handleSignOut]);

  if (isTourRoute) {
    return (
      <Suspense fallback={<FullLoader />}>
        <TourScreen />
      </Suspense>
    );
  }

  if (isDntuHorrorRoute) {
    return (
      <Suspense fallback={<FullLoader />}>
        <DntuHorrorScreen />
      </Suspense>
    );
  }

  if (isHorrorPreviewRoute) {
    return (
      <Suspense fallback={<FullLoader />}>
        <HorrorScreen />
      </Suspense>
    );
  }

  return (
    <>
      {location.pathname === '/hero-lab' ? (
        <Suspense fallback={<FullLoader />}>
          <HeroLab />
        </Suspense>
      ) : location.pathname === '/character-lab' ? (
        <Suspense fallback={<FullLoader />}>
          <CharacterLab />
        </Suspense>
      ) : hasSession ? (
        // A render crash inside the game tree must show a message, never a blank page.
        <AppErrorBoundary onSignedOut={() => handleSignOut()}>
          <Authed onSignedOut={handleSignOut} />
        </AppErrorBoundary>
      ) : (
        <AuthScreen
          initialMode={authState?.mode}
          initialEmail={authState?.email}
          initialMessage={authState?.message}
          onSignedIn={() => {
            setHasSession(true);
            setAuthState(null);
            sessionStore.remove(STORAGE_KEYS.AUTH_STATE);
          }}
        />
      )}
      <Toasts />
    </>
  );
}

function Authed({
  onSignedOut,
}: {
  onSignedOut: (hint?: { mode: 'login' | 'register' | 'reverify'; email: string; message?: string }) => void;
}) {
  const me = useMe();

  useEffect(() => {
    if (me.data?.email) {
      localStore.set(STORAGE_KEYS.LAST_EMAIL, me.data.email);
    }
    if (me.data && !me.data.emailVerified) {
      onSignedOut({
        mode: 'reverify',
        email: me.data.email,
        message:
          'Tài khoản của bạn đã bị quản trị viên yêu cầu xác thực lại email. Mã OTP 6 chữ số đã được gửi tới email của bạn.',
      });
    }
  }, [me.data, onSignedOut]);

  if (me.isPending) return <FullLoader />;
  if (me.isError || !me.data) {
    return (
      <div className="state full-state">
        <h3>Không thể tải thông tin tài khoản</h3>
        <p>{me.error instanceof Error ? me.error.message : ''}</p>
        <div className="row">
          <button className="btn btn-primary" onClick={() => void me.refetch()}>
            Thử lại
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => {
              onSignedOut();
            }}
          >
            Đăng xuất
          </button>
        </div>
      </div>
    );
  }
  return (
    <Routes>
      <Route path="/" element={<GameScreen me={me.data} onSignedOut={onSignedOut} />} />
      <Route
        path="/editor"
        element={
          me.data.role === 'admin' ? (
            <Suspense fallback={<FullLoader />}>
              <EditorApp />
            </Suspense>
          ) : (
            <Navigate to="/" replace />
          )
        }
      />
      <Route
        path="/admin/*"
        element={
          me.data.role === 'admin' ? (
            <Suspense fallback={<FullLoader />}>
              <AdminScreen />
            </Suspense>
          ) : (
            <Navigate to="/" replace />
          )
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
