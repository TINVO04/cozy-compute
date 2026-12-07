import { Delete, KeyRound, Lock } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { net } from '../../game/net';
import { api, ApiError } from '../../lib/api';
import { formatCooldownVi } from '../../lib/cooldown';
import { play } from '../../lib/sound';
import { useUi } from '../../lib/store';
import { Button, Modal } from '../../ui/primitives';
import './farm.css';

export function FarmPasswordModal({ onClose }: { onClose: () => void }) {
  const farmOwnerId = useUi((s) => s.farmOwnerId);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  const handleSubmit = useCallback(async () => {
    if (cooldownSec > 0) return;
    if (!farmOwnerId) {
      setError('Thiếu mã trang trại của chủ nhà.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await api<{ ok: boolean; farmAuthToken: string }>('/api/farm/auth', {
        method: 'POST',
        body: { farmOwnerId, password: password.trim() || undefined },
      });
      play('farm_unlock');
      useUi.getState().toast({
        kind: 'success',
        title: 'Xác thực thành công!',
        body: 'Đang mở cổng vào trang trại…',
      });
      onClose();
      void net.goFarm(farmOwnerId, 'Trang Trại Bạn Bè', res.farmAuthToken);
    } catch (err) {
      play('error');
      if (err instanceof ApiError) {
        if (err.isRateLimited) {
          setCooldownSec(err.retryAfterSec ?? 15);
        }
        setError(err.message || 'Mật khẩu trang trại không chính xác.');
      } else {
        setError('Không thể kết nối đến máy chủ.');
      }
    } finally {
      setLoading(false);
    }
  }, [farmOwnerId, password, onClose, cooldownSec]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !loading) {
        e.preventDefault();
        void handleSubmit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSubmit, loading]);

  const pressNum = (num: string) => {
    play('click');
    if (password.length < 16) {
      setPassword((p) => p + num);
      setError(null);
    }
  };

  const pressBack = () => {
    play('click');
    setPassword((p) => p.slice(0, -1));
    setError(null);
  };

  const pressClear = () => {
    play('click');
    setPassword('');
    setError(null);
  };

  return (
    <Modal
      title="Trang Trại Riêng Tư"
      description="Nhập mã PIN hoặc mật khẩu từ chủ trang trại để ghé thăm và giúp tưới nước, vuốt ve vật nuôi."
      onClose={onClose}
      width={420}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Đóng (Esc)
          </Button>
          <Button
            variant="primary"
            loading={loading}
            disabled={cooldownSec > 0}
            onClick={() => void handleSubmit()}
          >
            <Lock size={15} />{' '}
            {cooldownSec > 0
              ? `Chờ ${formatCooldownVi(cooldownSec)}`
              : password.trim().length > 0
                ? 'Mở cổng vào trại'
                : 'Thử vào công khai'}
          </Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 12 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 10,
            border: '1.5px solid var(--line-2)',
            background: 'var(--surface-2)',
          }}
        >
          <KeyRound size={18} color="var(--gold)" aria-hidden />
          <input
            type="password"
            maxLength={16}
            autoComplete="off"
            aria-label="Mật khẩu trang trại"
            placeholder="Nhập mật khẩu hoặc để trống nếu công khai…"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value.slice(0, 16));
              setError(null);
            }}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              fontSize: 15,
              letterSpacing: password ? 3 : 0,
              outline: 'none',
            }}
          />
        </div>

        {error ? (
          <div className="farm-error-box" role="alert">
            {error}
          </div>
        ) : null}

        <div className="farm-keypad" role="group" aria-label="Bàn phím số nhập mã PIN">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
            <button key={n} type="button" onClick={() => pressNum(n)}>
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={pressClear}
            style={{ fontSize: 13, color: 'var(--danger)' }}
            aria-label="Xóa toàn bộ mật khẩu"
          >
            Xóa hết
          </button>
          <button type="button" onClick={() => pressNum('0')}>
            0
          </button>
          <button type="button" onClick={pressBack} aria-label="Xóa một ký tự">
            <Delete size={18} />
          </button>
        </div>
      </div>
    </Modal>
  );
}
