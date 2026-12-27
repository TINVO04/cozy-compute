import { useState } from 'react';
import { DETAILS, SIZES, supports8k, type Details, type Capture, type Size } from '../art/portrait';

export function PortraitPanel({
  capture,
  paused,
  onPause,
}: {
  capture: { current: Capture | null };
  paused: boolean;
  onPause: (value: boolean) => void;
}) {
  const [size, setSize] = useState<Size>('standard');
  const [details, setDetails] = useState<Details>({
    face: true,
    hair: true,
    skin: true,
    cloth: true,
    hands: true,
    body: false,
    denoise: true,
    sharp: false,
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const large = supports8k();
  async function download() {
    setBusy(true);
    setNotice('Đang xuất ảnh…');
    try {
      if (!capture.current) throw new Error('Chưa tải xong nhân vật.');
      const png = await capture.current(size, details);
      const url = URL.createObjectURL(png);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Cozy-' + size + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setNotice('Đã tạo ảnh PNG nền trong suốt.');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Không thể xuất ảnh. Hãy giảm độ phân giải.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="portrait-panel" aria-label="Ảnh nhân vật">
      <h3>Ảnh nhân vật</h3>
      <p>
        Giữ nguyên góc nhìn và trang phục trong gương. Dừng chuyển động để chụp nhiều ảnh cùng một tư thế.
      </p>
      <div className="person-row" role="group" aria-label="Độ phân giải">
        {(Object.keys(SIZES) as Size[]).map((k) => (
          <button
            key={k}
            type="button"
            className="person-chip"
            aria-pressed={size === k}
            disabled={k === '8K' && !large}
            onClick={() => setSize(k)}
          >
            {k === 'standard' ? 'Tiêu chuẩn' : k}
          </button>
        ))}
      </div>
      <small>
        {size === 'standard' ? 'Theo độ phân giải của gương' : 'Cạnh dài ' + SIZES[size] + ' px'}
        {large ? '' : ' · 8K không khả dụng trên thiết bị này'}
      </small>
      <fieldset>
        <legend>Tăng chi tiết</legend>
        {(Object.keys(DETAILS) as (keyof Details)[]).map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={details[k]}
              onChange={() => setDetails((prev) => ({ ...prev, [k]: !prev[k] }))}
            />
            {DETAILS[k]}
          </label>
        ))}
      </fieldset>
      <div className="person-row">
        <button className="person-chip" type="button" aria-pressed={paused} onClick={() => onPause(!paused)}>
          {paused ? 'Tiếp tục chuyển động' : 'Giữ tư thế'}
        </button>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void download()}>
          Tải PNG
        </button>
      </div>
      <small role="status">{notice}</small>
    </section>
  );
}
