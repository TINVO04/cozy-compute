import { BookOpen, Compass, Flashlight, KeyRound, Sparkles, X } from 'lucide-react';
import type { HorrorNotebookEntry, HorrorSnapshot } from '@cozy/game-data';

const CAT_LABELS: Record<HorrorNotebookEntry['category'], string> = {
  email: 'Email nội bộ',
  clue: 'Manh mối mật mã',
  badge: 'Thẻ nhân viên',
  note: 'Ghi chú',
};

export function NotebookModal({
  entries,
  snapshot,
  onClose,
}: {
  entries: HorrorNotebookEntry[];
  snapshot: HorrorSnapshot | null;
  onClose: () => void;
}) {
  return (
    <div className="horror-backdrop" role="dialog" aria-modal="true" aria-label="Sổ tay manh mối Ca Đêm">
      <div className="horror-card">
        <div
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BookOpen size={20} color="#38bdf8" />
            <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Sổ Tay Ca Đêm &amp; Vật Phẩm</h2>
          </div>
          <button type="button" className="horror-btn" onClick={onClose}>
            <X size={15} /> Đóng [Tab / Esc]
          </button>
        </div>

        <div className="horror-section" style={{ marginBottom: 14 }}>
          <h3>Vật phẩm đang mang</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: '0.84rem' }}>
            <span className="horror-floor-pill">
              <Flashlight size={14} color={snapshot?.player.hasFlashlight ? '#38bdf8' : '#475569'} />
              {snapshot?.player.hasFlashlight
                ? `Đèn pin (${Math.round((snapshot.player.batteryRatio ?? 0) * 100)}%) · ${snapshot.player.spareBatteries} pin dự phòng`
                : 'Chưa có đèn pin'}
            </span>
            <span className="horror-floor-pill">
              <KeyRound size={14} color={snapshot?.player.hasStairKey ? '#fbbf24' : '#475569'} />
              {snapshot?.player.hasStairKey ? 'Chìa khóa cầu thang Tầng 1' : 'Chưa tìm thấy chìa cầu thang'}
            </span>
            <span className="horror-floor-pill">
              <Compass size={14} color={snapshot?.player.hasCompass ? '#fcd34d' : '#475569'} />
              {snapshot?.player.hasCompass ? 'La bàn đồng định vị Quỷ' : 'Chưa nhặt La bàn đồng'}
            </span>
            <span className="horror-floor-pill">
              <Sparkles size={14} color={snapshot?.player.hasTalisman ? '#fde047' : '#475569'} />
              {snapshot?.player.hasTalisman ? 'Lá Bùa Cổ Trấn Quỷ (Bí mật)' : 'Chưa tìm thấy Lá Bùa Cổ'}
            </span>
          </div>
        </div>

        <div className="horror-section">
          <h3>Manh mối &amp; Tài liệu đã thu thập ({entries.length})</h3>
          {entries.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.84rem', color: '#94a3b8' }}>
              Chưa có tài liệu nào. Hãy đọc màn hình máy tính, kiểm tra đồng hồ, lịch bàn, điện thoại và nhật
              ký máy chủ trong tòa nhà.
            </p>
          ) : (
            <div className="horror-notebook-list">
              {entries.map((entry) => (
                <article key={entry.id} className="horror-note-item">
                  <div className="horror-note-cat">{CAT_LABELS[entry.category]}</div>
                  <div className="horror-note-title">{entry.title}</div>
                  <div className="horror-note-body">{entry.body}</div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Close-up document reader modal when inspecting an email/note/server log.
 * Per Section 5.3: Reading a clue does NOT pause the world!
 */
export function ReaderModal({ entry, onClose }: { entry: HorrorNotebookEntry; onClose: () => void }) {
  return (
    <div
      className="horror-backdrop"
      style={{ background: 'rgba(2, 4, 9, 0.56)' }}
      role="dialog"
      aria-modal="true"
      aria-label={entry.title}
    >
      <div className="horror-card horror-card--compact">
        <div className="horror-note-cat">{CAT_LABELS[entry.category]} · Thế giới vẫn đang chuyển động</div>
        <h2 style={{ margin: '6px 0 12px', fontSize: '1.15rem', color: '#f8fafc' }}>{entry.title}</h2>
        <div
          className="horror-note-body"
          style={{
            background: 'rgba(2, 6, 23, 0.72)',
            padding: 14,
            borderRadius: 8,
            border: '1px solid rgba(56, 189, 248, 0.25)',
          }}
        >
          {entry.body}
        </div>
        <div className="horror-btn-row">
          <button type="button" className="horror-btn horror-btn--cyan" onClick={onClose}>
            Lưu vào Điện thoại [E / Esc]
          </button>
        </div>
      </div>
    </div>
  );
}
