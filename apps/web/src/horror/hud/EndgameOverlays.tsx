import { useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Film,
  Flame,
  Home,
  Monitor,
  Sparkles,
} from 'lucide-react';
import { HORROR_DEMON_ORIGIN_STORY, type HorrorCompleteSummary } from '@cozy/game-data';
import type { HorrorCaughtEvent } from '../net-horror';

function formatTime(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function CaughtOverlay({ event }: { event: HorrorCaughtEvent }) {
  const isRestart = Boolean(event.restartFromStart);
  return (
    <div className="horror-caught" role="alert">
      <h2>{isRestart ? 'CHỌN SAI KẺ GIẢ MẠO!' : event.squadWipe ? 'CẢ ĐỘI ĐÃ BỊ BẮT' : 'BẠN ĐÃ BỊ BẮT'}</h2>
      <p style={{ margin: 0, fontSize: '0.96rem', color: '#fecaca', maxWidth: 440 }}>
        {isRestart
          ? 'Tiếng cười lạnh gáy vọng lên từ cả hai chiếc bàn máy tính — màn đêm nuốt trọn căn phòng...'
          : event.squadWipe
            ? 'Ánh đèn vụt tắt và cả hành lang VietProDev chìm vào im lặng đáng sợ...'
            : 'Đôi mắt đỏ rực áp sát ngay phía sau lưng trong tiếng rít lạnh người...'}
      </p>
      <div style={{ fontSize: '0.82rem', color: '#94a3b8', maxWidth: 460 }}>
        {isRestart
          ? 'Đang kéo bạn về Sảnh Tầng 1 chơi lại từ đầu (đặt lại toàn bộ chìa khóa, cửa khóa và manh mối)...'
          : event.squadWipe
            ? `Đang hồi sinh cả đội về Checkpoint Tầng ${event.checkpointFloor} (giữ nguyên vật phẩm & manh mối đã tìm)...`
            : `Đang đưa bạn về Checkpoint Tầng ${event.checkpointFloor} (vẫn giữ nguyên vật phẩm & manh mối đã tìm)...`}
      </div>
    </div>
  );
}

export function EscapeSummaryModal({
  summary,
  onReturnTown,
  onReplayMemoryVideo,
  onReplayPart2Epilogue,
}: {
  summary: HorrorCompleteSummary;
  onReturnTown: () => void;
  onReplayMemoryVideo?: () => void;
  onReplayPart2Epilogue?: () => void;
}) {
  const isSpiritFreed = summary.ending === 'spirit_freed';
  const isDemonSealed = summary.ending === 'demon_sealed';
  const isTrueEnding = isSpiritFreed || isDemonSealed;
  const [showStoryEpilogue, setShowStoryEpilogue] = useState(false);
  const [chapterIdx, setChapterIdx] = useState(0);

  if (isTrueEnding && showStoryEpilogue) {
    const chapter = HORROR_DEMON_ORIGIN_STORY[chapterIdx] ?? HORROR_DEMON_ORIGIN_STORY[0]!;
    const isLast = chapterIdx >= HORROR_DEMON_ORIGIN_STORY.length - 1;
    return (
      <div
        className="horror-backdrop"
        style={{
          background:
            'radial-gradient(circle at 50% 22%, rgba(217, 119, 6, 0.26) 0%, rgba(18, 6, 10, 0.96) 76%)',
        }}
        role="dialog"
        aria-modal="true"
        aria-label="Hồ sơ sự thật về oán linh và Bác Ba Thầy Bùa"
      >
        <div className="horror-card">
          <span
            className="horror-eyebrow"
            style={{
              color: '#fde68a',
              background: 'rgba(180, 83, 9, 0.28)',
              borderColor: 'rgba(251, 191, 36, 0.55)',
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            Hồ Sơ Sự Thật · Hé Lộ Kẻ Đứng Sau (Phần 2)
          </span>

          <h1 className="horror-title">Sự Thật Về Oán Linh &amp; Thầy Bùa Bác Ba</h1>
          <p className="horror-lead" style={{ marginBottom: 8 }}>
            Ký ức sau tấm gương nứt WC Tầng 2 đã phơi bày tội ác bị che giấu nhiều năm qua tại mảnh đất
            VietProDev — và kẻ đứng sau mọi chuyện không ai khác chính là Bác Ba...
          </p>

          <article className="horror-story-chapter">
            <div className="horror-story-eyebrow">
              {chapter.chapterLabel} · ({chapterIdx + 1}/{HORROR_DEMON_ORIGIN_STORY.length})
            </div>
            <h2 className="horror-story-title">{chapter.title}</h2>
            <p className="horror-story-text">{chapter.body}</p>
          </article>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
              marginTop: 14,
            }}
          >
            <div className="horror-story-dots" role="tablist" aria-label="Các chương câu chuyện">
              {HORROR_DEMON_ORIGIN_STORY.map((ch, idx) => (
                <button
                  key={ch.id}
                  type="button"
                  className={`horror-story-dot ${idx === chapterIdx ? 'horror-story-dot--active' : ''}`}
                  aria-label={ch.title}
                  onClick={() => setChapterIdx(idx)}
                />
              ))}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {chapterIdx > 0 ? (
                <button
                  type="button"
                  className="horror-btn"
                  onClick={() => setChapterIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft size={15} /> Chương trước
                </button>
              ) : (
                <button type="button" className="horror-btn" onClick={() => setShowStoryEpilogue(false)}>
                  Quay lại tổng kết
                </button>
              )}

              {!isLast ? (
                <button
                  type="button"
                  className="horror-btn horror-btn--cyan"
                  onClick={() => setChapterIdx((i) => Math.min(HORROR_DEMON_ORIGIN_STORY.length - 1, i + 1))}
                >
                  Chương tiếp theo <ChevronRight size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  className="horror-btn horror-btn--primary"
                  onClick={() => setShowStoryEpilogue(false)}
                >
                  <Sparkles size={15} /> Quay lại Tổng Kết
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="horror-backdrop"
      style={{
        background: isSpiritFreed
          ? 'radial-gradient(circle at 50% 25%, rgba(125, 211, 252, 0.28) 0%, rgba(7, 11, 20, 0.95) 76%)'
          : isDemonSealed
            ? 'radial-gradient(circle at 50% 25%, rgba(245, 158, 11, 0.32) 0%, rgba(7, 11, 20, 0.95) 76%)'
            : 'radial-gradient(circle at 50% 25%, rgba(56, 189, 248, 0.22) 0%, rgba(7, 11, 20, 0.94) 75%)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={
        isSpiritFreed
          ? 'Kết Thúc Thật — Giải Oan & Thả Linh Hồn'
          : isDemonSealed
            ? 'Kết Thúc Thật — Tiếp Tục Phong Ấn Theo Lời Bác Ba'
            : 'Nhảy sang nhà hàng xóm cầu cứu thành công'
      }
    >
      <div className="horror-card">
        <span
          className="horror-eyebrow"
          style={{
            color: isSpiritFreed ? '#e0f2fe' : '#fde68a',
            background: isSpiritFreed
              ? 'rgba(14, 116, 144, 0.34)'
              : isDemonSealed
                ? 'rgba(217, 119, 6, 0.28)'
                : 'rgba(14, 116, 144, 0.28)',
            borderColor: isSpiritFreed
              ? 'rgba(125, 211, 252, 0.6)'
              : isDemonSealed
                ? 'rgba(251, 191, 36, 0.55)'
                : 'rgba(56, 189, 248, 0.45)',
          }}
        >
          {isTrueEnding ? <Sparkles size={14} aria-hidden="true" /> : <Home size={14} aria-hidden="true" />}
          {isSpiritFreed
            ? 'Kết Thúc Sự Thật (Nhánh Giải Oan) · Xé Bùa Thả Linh Hồn'
            : isDemonSealed
              ? 'Kết Thúc Bóng Tối (Nhánh Phong Ấn) · Tin Thầy Bùa Bác Ba'
              : 'Kết Thúc Sinh Tồn · Nhà Hàng Xóm Ứng Cứu'}
        </span>

        <h1 className="horror-title">
          {isSpiritFreed
            ? 'Xé Bùa Giải Oan — Lật Tẩy Kẻ Thù Thật Sự Bác Ba!'
            : isDemonSealed
              ? 'Phong Ấn Gương WC Tầng 2 — Nhưng Bác Ba Mới Là Kẻ Xấu!'
              : 'Nhảy Qua Nhà Hàng Xóm — Được Cứu An Toàn!'}
        </h1>
        <p className="horror-lead">
          {isSpiritFreed
            ? 'Bạn đã tin vào ký ức thật sau tấm gương nứt, xé đôi lá bùa để cô gái được siêu thoát trong ánh trăng. Nhưng cuộc gọi cuối từ Bác Ba đã khơi mào mối đe dọa thực sự cho Phần 2: Bí Mật Thầy Bùa Bác Ba!'
            : isDemonSealed
              ? 'Bạn đã chọn tin lời Bác Ba và ép chặt Lá Bùa Hoàng Kim lên gương WC Tầng 2. Tiếng cười lạnh gáy ở đầu dây bên kia đã hé lộ sự thật rợn người: Bác Ba mới là kẻ tạo ra oán linh — hẹn gặp lại ở Phần 2!'
              : 'Bạn lấy đà nhảy qua lan can sân thượng sang mái nhà hàng xóm kế bên cầu cứu và được gia đình hàng xóm ứng cứu an toàn. Nhưng phía sau khung cửa kính WC Tầng 2 của VietProDev, một bí mật đau thương vẫn còn bị chôn vùi...'}
        </p>

        {!isTrueEnding ? (
          <div
            className="horror-section"
            style={{
              marginBottom: 14,
              borderColor: 'rgba(251, 191, 36, 0.4)',
              background: 'rgba(120, 53, 15, 0.2)',
              fontSize: '0.82rem',
              color: '#fef3c7',
            }}
          >
            <strong>🧧 Gợi ý Kết Thúc Thật (True Ending):</strong> Có một <strong>Lá Bùa Cổ</strong> bị giấu
            kín trong Kho mở sau Tầng 3. Hãy tìm nó, mang lên Sân Thượng nhận cuộc gọi của Bác Ba rồi quay
            ngược xuống WC Tầng 2 để mở khóa thước phim ký ức &amp; lựa chọn số phận thật sự (+250 Xu)!
          </div>
        ) : null}

        <div className="horror-reward-grid">
          <div className="horror-stat-box">
            <div className="horror-stat-label">Thời gian hoàn thành</div>
            <div className="horror-stat-val" style={{ color: '#38bdf8' }}>
              {formatTime(summary.clearMs)}
            </div>
          </div>
          <div className="horror-stat-box">
            <div className="horror-stat-label">Số lần bị bắt</div>
            <div className="horror-stat-val">{summary.caughtCount}</div>
          </div>
          <div className="horror-stat-box">
            <div className="horror-stat-label">Xu nhận được</div>
            <div className="horror-stat-val" style={{ color: '#fbbf24' }}>
              +{summary.coinAwarded} Xu
            </div>
          </div>
          <div className="horror-stat-box">
            <div className="horror-stat-label">Danh vọng</div>
            <div className="horror-stat-val" style={{ color: '#a78bfa' }}>
              +{summary.fameAwarded}
            </div>
          </div>
        </div>

        {(summary.speedBonusCoin > 0 ||
          summary.noCatchBonusCoin > 0 ||
          summary.coopBonusCoin > 0 ||
          (summary.sealBonusCoin ?? 0) > 0 ||
          summary.overDailyCap) && (
          <div className="horror-section" style={{ marginBottom: 14, fontSize: '0.84rem', color: '#cbd5e1' }}>
            {(summary.sealBonusCoin ?? 0) > 0 ? (
              <div style={{ color: '#fde047', fontWeight: 700 }}>
                🧧 Thưởng Kết Thúc Thật ({isSpiritFreed ? 'Giải oan linh hồn' : 'Phong ấn WC Tầng 2'}): +
                {summary.sealBonusCoin} Xu
              </div>
            ) : null}
            {summary.coopBonusCoin > 0 ? (
              <div style={{ color: '#93c5fd', fontWeight: 600 }}>
                🤝 Thưởng đồng đội Co-op ({summary.partySize} người): +{summary.coopBonusCoin} Xu
              </div>
            ) : null}
            {summary.speedBonusCoin > 0 ? (
              <div>⚡ Thưởng tốc độ hoàn thành: +{summary.speedBonusCoin} Xu</div>
            ) : null}
            {summary.noCatchBonusCoin > 0 ? (
              <div>🛡️ Thưởng không bị bắt lần nào: +{summary.noCatchBonusCoin} Xu</div>
            ) : null}
            {summary.overDailyCap ? (
              <div style={{ color: '#fbbf24' }}>
                ℹ️ Bạn đã vượt lượt thưởng đầy đủ trong ngày (áp dụng 25% Xu; kỷ lục thời gian vẫn được ghi
                nhận).
              </div>
            ) : null}
          </div>
        )}

        {summary.firstClearUnlocked || isTrueEnding ? (
          <div
            className="horror-section"
            style={{
              marginBottom: 14,
              borderColor: isSpiritFreed ? 'rgba(125, 211, 252, 0.45)' : 'rgba(251, 191, 36, 0.45)',
              background: isSpiritFreed ? 'rgba(12, 74, 110, 0.28)' : 'rgba(120, 53, 15, 0.25)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontWeight: 700,
                color: isSpiritFreed ? '#bae6fd' : '#fde68a',
              }}
            >
              <Sparkles size={16} />{' '}
              {isSpiritFreed
                ? 'Danh Hiệu Giải Oan Độc Quyền!'
                : isDemonSealed
                  ? 'Danh Hiệu Trừ Tà Độc Quyền!'
                  : 'Phần thưởng vượt ải lần đầu!'}
            </div>
            <div style={{ marginTop: 6, fontSize: '0.86rem', color: '#fef3c7' }}>
              • Danh hiệu:{' '}
              <strong>
                {summary.unlockedTitle ??
                  (isSpiritFreed
                    ? 'Người Giải Oan Ca Đêm'
                    : isDemonSealed
                      ? 'Thầy Trừ Tà Ca Đêm'
                      : 'Sống Sót Ca Đêm')}
              </strong>
              {summary.grantedItemName ? (
                <>
                  <br />• Vật phẩm thời trang độc quyền: <strong>{summary.grantedItemName}</strong>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {(summary.rankWeekly || summary.rankAllTime) && (
          <div style={{ display: 'flex', gap: 14, fontSize: '0.84rem', color: '#7dd3fc', marginBottom: 14 }}>
            {summary.rankWeekly ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Award size={15} /> Hạng tuần: #{summary.rankWeekly}
              </span>
            ) : null}
            {summary.rankAllTime ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Award size={15} /> Hạng mọi thời đại: #{summary.rankAllTime}
              </span>
            ) : null}
          </div>
        )}

        <div className="horror-btn-row" style={{ flexWrap: 'wrap' }}>
          {isTrueEnding && onReplayMemoryVideo ? (
            <button type="button" className="horror-btn" onClick={onReplayMemoryVideo}>
              <Film size={15} /> Xem lại Video Ký Ức
            </button>
          ) : null}
          {isTrueEnding && onReplayPart2Epilogue ? (
            <button type="button" className="horror-btn" onClick={onReplayPart2Epilogue}>
              <Flame size={15} /> Xem lại Hé Lộ Phần 2
            </button>
          ) : null}
          {isTrueEnding ? (
            <button
              type="button"
              className="horror-btn"
              onClick={() => {
                setChapterIdx(0);
                setShowStoryEpilogue(true);
              }}
            >
              <BookOpen size={15} /> Hồ Sơ 4 Hồi Sự Thật
            </button>
          ) : null}
          <button type="button" className="horror-btn horror-btn--cyan" onClick={onReturnTown}>
            Quay về Thị trấn Biên Hòa
          </button>
        </div>
      </div>
    </div>
  );
}

export function MobileUnsupportedOverlay({ onReturnTown }: { onReturnTown: () => void }) {
  return (
    <div
      className="horror-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Chế độ kinh dị chỉ hỗ trợ máy tính"
    >
      <div className="horror-card horror-card--compact" style={{ textAlign: 'center' }}>
        <Monitor size={36} color="#38bdf8" style={{ marginBottom: 10 }} />
        <h2 style={{ margin: '0 0 8px', fontSize: '1.25rem' }}>VietProDev Ca Đêm — Chỉ hỗ trợ máy tính</h2>
        <p className="horror-lead" style={{ marginBottom: 18 }}>
          Chế độ kinh dị 3D góc nhìn thứ nhất yêu cầu bàn phím (WASD) và chuột để xoay góc nhìn và sinh tồn.
          Hãy mở Cozy Compute trên máy tính để trải nghiệm trọn vẹn!
        </p>
        <button type="button" className="horror-btn horror-btn--cyan" onClick={onReturnTown}>
          Quay về Thị trấn
        </button>
      </div>
    </div>
  );
}
