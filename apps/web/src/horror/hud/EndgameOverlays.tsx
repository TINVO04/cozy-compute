import { useState } from 'react';
import { Award, BookOpen, ChevronLeft, ChevronRight, Home, Monitor, Sparkles } from 'lucide-react';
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
          ? '“Khà khà... ngươi chọn nhầm rồi! Quay lại Tầng 1 chơi lại từ đầu đi nhé...”'
          : event.squadWipe
            ? '“Không một ai thoát khỏi ca đêm nay đâu...”'
            : '“Chưa xong ca đêm... đừng đi đâu cả...”'}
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
}: {
  summary: HorrorCompleteSummary;
  onReturnTown: () => void;
}) {
  const isTrueEnding = summary.ending === 'demon_sealed';
  // True Ending ALWAYS opens first with the Demon Origin Story Epilogue so the player hears the full story!
  const [showStoryEpilogue, setShowStoryEpilogue] = useState(isTrueEnding);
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
        aria-label="Câu chuyện đã xảy ra về Quỷ Mắt Đỏ"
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
            Kết Thúc Thật · Phong Ấn Quỷ Mắt Đỏ Thành Công
          </span>

          <h1 className="horror-title">Câu Chuyện Đã Xảy Ra Về Quỷ Mắt Đỏ</h1>
          <p className="horror-lead" style={{ marginBottom: 8 }}>
            Lá bùa hoàng kim vừa khép chặt trên tấm gương vỡ WC Tầng 2. Trong tiếng thở phào từ đầu dây Chú Ba
            Thầy Bùa, toàn bộ sự thật bị chôn vùi tại tòa nhà VietProDev cuối cùng cũng được hé mở...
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
                  Xem tổng kết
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
                  <Sparkles size={15} /> Nhận Thưởng Kết Thúc Thật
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
        background: isTrueEnding
          ? 'radial-gradient(circle at 50% 25%, rgba(245, 158, 11, 0.32) 0%, rgba(7, 11, 20, 0.95) 76%)'
          : 'radial-gradient(circle at 50% 25%, rgba(56, 189, 248, 0.22) 0%, rgba(7, 11, 20, 0.94) 75%)',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={
        isTrueEnding ? 'Kết Thúc Thật — Đã Phong Ấn Quỷ Mắt Đỏ' : 'Nhảy sang nhà hàng xóm cầu cứu thành công'
      }
    >
      <div className="horror-card">
        <span
          className="horror-eyebrow"
          style={{
            color: '#fde68a',
            background: isTrueEnding ? 'rgba(217, 119, 6, 0.28)' : 'rgba(14, 116, 144, 0.28)',
            borderColor: isTrueEnding ? 'rgba(251, 191, 36, 0.55)' : 'rgba(56, 189, 248, 0.45)',
          }}
        >
          {isTrueEnding ? <Sparkles size={14} aria-hidden="true" /> : <Home size={14} aria-hidden="true" />}
          {isTrueEnding
            ? 'Kết Thúc Thật (True Ending) · Đã Phong Ấn Quỷ Mắt Đỏ'
            : 'Kết Thúc Sinh Tồn · Nhà Hàng Xóm Ứng Cứu'}
        </span>

        <h1 className="horror-title">
          {isTrueEnding
            ? 'Phong Ấn Quỷ Mắt Đỏ Tại WC Tầng 2 Thành Công!'
            : 'Nhảy Qua Nhà Hàng Xóm — Được Cứu An Toàn!'}
        </h1>
        <p className="horror-lead">
          {isTrueEnding
            ? 'Bạn đã dũng cảm vượt qua cuộc truy lùng cuồng nộ từ Sân Thượng quay ngược xuống WC Tầng 2 và dán Lá Bùa Cổ theo lời Chú Ba Thầy Bùa. Tòa nhà VietProDev đã vĩnh viễn chấm dứt lời nguyền năm 2019!'
            : 'Bạn lấy đà nhảy qua lan can sân thượng sang mái nhà hàng xóm kế bên cầu cứu và được gia đình hàng xóm ứng cứu an toàn. Nhưng phía sau khung cửa kính WC Tầng 2 của VietProDev, đôi mắt đỏ vẫn lặng lẽ dõi theo...'}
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
            <strong>🧧 Gợi ý Kết Thúc Thật (True Ending):</strong> Có một <strong>Lá Bùa Cổ Trấn Quỷ</strong>{' '}
            bị giấu kín trong Kho mở sau Tầng 3. Hãy tìm nó, mang lên Sân Thượng nhận cuộc gọi của Chú Ba Thầy
            Bùa rồi quay ngược xuống WC Tầng 2 để phong ấn Quỷ Mắt Đỏ &amp; nghe toàn bộ câu chuyện (+250 Xu)!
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
                🧧 Thưởng Kết Thúc Thật (Phong ấn Quỷ Mắt Đỏ): +{summary.sealBonusCoin} Xu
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
              borderColor: 'rgba(251, 191, 36, 0.45)',
              background: 'rgba(120, 53, 15, 0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#fde68a' }}>
              <Sparkles size={16} />{' '}
              {isTrueEnding ? 'Danh Hiệu Trừ Tà Độc Quyền!' : 'Phần thưởng vượt ải lần đầu!'}
            </div>
            <div style={{ marginTop: 6, fontSize: '0.86rem', color: '#fef3c7' }}>
              • Danh hiệu:{' '}
              <strong>
                {summary.unlockedTitle ?? (isTrueEnding ? 'Thầy Trừ Tà Ca Đêm' : 'Sống Sót Ca Đêm')}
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

        <div className="horror-btn-row">
          {isTrueEnding ? (
            <button
              type="button"
              className="horror-btn"
              onClick={() => {
                setChapterIdx(0);
                setShowStoryEpilogue(true);
              }}
            >
              <BookOpen size={15} /> Đọc lại Câu Chuyện Quỷ Mắt Đỏ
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
