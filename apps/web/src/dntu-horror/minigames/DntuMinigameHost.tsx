import React, { useCallback, useEffect, useRef } from 'react';
import type { DntuMinigameId } from '@cozy/game-data';
import {
  Mg01RadioTuner,
  Mg02UvChalkboard,
  Mg03OpacDewey,
  Mg04AiGateBypass,
  Mg05GymMirrorTreadmill,
  Mg06ItCodeRecovery,
} from './DntuMinigamesPart1';
import {
  Mg07SmcPlcPower,
  Mg08PrinterKey,
  Mg09VrMemoryTrial,
  Mg10BarSuitePuzzle,
  Mg11KtxHeartbeatQte,
  Mg12TvBroadcastMixer,
} from './DntuMinigamesPart2';

const TITLES: Record<DntuMinigameId, { title: string; room: string }> = {
  mg01_radio_tuner: { title: 'Dò Tần Số Bộ Đàm Bảo Vệ', room: 'Cổng Chính DNTU' },
  mg02_uv_chalkboard: { title: 'Quét Đèn UV Bảng Phấn Xanh', room: 'Khu A · Giảng Đường Lý Thuyết' },
  mg03_opac_dewey: { title: 'Giải Mã Thư Viện Số OPAC', room: 'Thư Viện C · Khu Tra Cứu OPAC' },
  mg04_ai_gate_bypass: { title: 'Hiệu Chuẩn Cổng Nhận Diện AI', room: 'Khu G T1 · Sảnh Một Cửa' },
  mg05_gym_mirror_treadmill: {
    title: 'Ngắt 6 Máy Chạy Bộ Phản Chiếu',
    room: 'Khu G T1 · Phòng GYM & Fitness',
  },
  mg06_it_code_recovery: {
    title: 'Khôi Phục Nhật Ký Máy Chủ AI',
    room: 'Khu G T2 · Phòng Tin Học - Kế Toán',
  },
  mg07_smc_plc_power: { title: 'Đấu Mạch Tủ PLC & Khí Nén 24V', room: 'Nhà F · Phòng Điện - Điện Tử SMC' },
  mg08_3d_printer_key: { title: 'In 3D Chìa Khóa Vạn Năng', room: 'Nhà F · Khu Công Nghệ In 3D SRC' },
  mg09_vr_memory_trial: { title: 'Phiên Thử Ký Ức VR 2019', room: 'Nhà F · Phòng Thực Tế Ảo VR / AR' },
  mg10_bar_suite_puzzle: {
    title: 'Nghi Thức Quầy Bar & Két Suite 5 Sao',
    room: 'Khối B · Nhà Hàng & Buồng Phòng',
  },
  mg11_ktx_heartbeat_qte: { title: 'Nín Thở Giờ Giới Nghiêm 00h00', room: 'KTX Khối D T2 · Phòng 204' },
  mg12_tv_broadcast_mixer: { title: 'Bàn Trộn Phát Sóng Trực Tiếp', room: 'Khu A · Trường Quay DNTU News' },
};

interface HostProps {
  minigameId: DntuMinigameId;
  onSolve: (id: DntuMinigameId) => void;
  onClose: () => void;
  onPlaySfx: (id: string) => void;
}

export const DntuMinigameHost: React.FC<HostProps> = ({ minigameId, onSolve, onClose, onPlaySfx }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const meta = TITLES[minigameId];
  const onSolveRef = useRef(onSolve);
  onSolveRef.current = onSolve;
  const handleSolve = useCallback(() => {
    onSolveRef.current(minigameId);
  }, [minigameId]);

  const renderInner = () => {
    switch (minigameId) {
      case 'mg01_radio_tuner':
        return <Mg01RadioTuner onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg02_uv_chalkboard':
        return <Mg02UvChalkboard onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg03_opac_dewey':
        return <Mg03OpacDewey onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg04_ai_gate_bypass':
        return <Mg04AiGateBypass onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg05_gym_mirror_treadmill':
        return <Mg05GymMirrorTreadmill onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg06_it_code_recovery':
        return <Mg06ItCodeRecovery onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg07_smc_plc_power':
        return <Mg07SmcPlcPower onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg08_3d_printer_key':
        return <Mg08PrinterKey onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg09_vr_memory_trial':
        return <Mg09VrMemoryTrial onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg10_bar_suite_puzzle':
        return <Mg10BarSuitePuzzle onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg11_ktx_heartbeat_qte':
        return <Mg11KtxHeartbeatQte onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
      case 'mg12_tv_broadcast_mixer':
        return <Mg12TvBroadcastMixer onSolve={handleSolve} onPlaySfx={onPlaySfx} />;
    }
  };

  return (
    <div className="dntu-modal-backdrop" role="dialog" aria-modal="true" aria-label={meta.title}>
      <div className="dntu-mg-modal">
        <div className="dntu-mg-header">
          <div>
            <div className="dntu-mg-kicker">{meta.room}</div>
            <h2>{meta.title}</h2>
          </div>
          <button type="button" className="dntu-icon-close" onClick={onClose} aria-label="Đóng [Esc]">
            ✕ Esc
          </button>
        </div>
        {renderInner()}
      </div>
    </div>
  );
};
