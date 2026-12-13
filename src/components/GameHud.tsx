import React, { useEffect, useRef } from 'react';
import { ELEMENT_ORDER, ELEMENTS, ITEMS, REGIONS } from '../game/data';
import type { ElementType, HudSnapshot, RegionId, SkillSlot } from '../game/types';
import type { BuiltWorldData } from '../game/world/worldBuilder';

interface GameHudProps {
  hud: HudSnapshot;
  unlockedRegions: RegionId[];
  minimapStructures: BuiltWorldData['minimapStructures'];
  testWorldMinimapStructures?: BuiltWorldData['testWorldMinimapStructures'];
  elementWheelOpen: boolean;
  onToggleQuests: () => void;
  onToggleMenu: () => void;
  onToggleBackpack: () => void;
  onToggleMap: () => void;
  onToggleDesigner?: () => void;
  onTogglePreventDeath?: () => void;
  onToggleElementWheel: () => void;
  onSelectElement: (el: ElementType) => void;
  onSkillClick: (slot: SkillSlot) => void;
  onAttackDown: () => void;
  onAttackUp: () => void;
  onCycleHotbar: () => void;
  onInteractClick: () => void;
}

function formatShichen(hour: number): string {
  const names = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  const idx = Math.floor(((hour + 1) % 24) / 2);
  const hh = String(Math.floor(hour)).padStart(2, '0');
  const mm = String(Math.floor((hour % 1) * 60)).padStart(2, '0');
  return `${names[idx]}時 ${hh}:${mm}`;
}

function hpBarColor(ratio: number): string {
  // Smoothly interpolates from emerald green (full) -> warm amber (mid) -> crimson red (low)
  if (ratio > 0.5) {
    const t = (ratio - 0.5) * 2;
    const r = Math.round(234 + (34 - 234) * t);
    const g = Math.round(179 + (197 - 179) * t);
    const b = Math.round(8 + (94 - 8) * t);
    return `rgb(${r},${g},${b})`;
  }
  const t = Math.max(0, ratio * 2);
  const r = Math.round(220 + (234 - 220) * t);
  const g = Math.round(38 + (179 - 38) * t);
  const b = Math.round(38 + (8 - 38) * t);
  return `rgb(${r},${g},${b})`;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  unlockedRegions,
  minimapStructures,
  testWorldMinimapStructures = [],
  elementWheelOpen,
  onToggleQuests,
  onToggleMenu,
  onToggleBackpack,
  onToggleMap,
  onToggleDesigner,
  onTogglePreventDeath,
  onToggleElementWheel,
  onSelectElement,
  onSkillClick,
  onAttackDown,
  onAttackUp,
  onCycleHotbar,
  onInteractClick,
}) => {
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ghostHpRef = useRef<number>(hud.hp);

  // Delayed trailing damage ghost bar
  if (hud.hp > ghostHpRef.current) {
    ghostHpRef.current = hud.hp;
  } else {
    ghostHpRef.current += (hud.hp - ghostHpRef.current) * 0.2;
  }

  // Draw live top-right minimap with dark Fog-of-War on unvisited counties!
  useEffect(() => {
    const canvas = miniCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const scale = 1.15; // 1m = 1.15px around player
    const [px, , pz] = hud.playerPos;

    ctx.fillStyle = '#0e0c0a';
    ctx.fillRect(0, 0, size, size);

    if (hud.sceneZone === 'test_world') {
      ctx.fillStyle = '#3b4a33';
      ctx.fillRect(0, 0, size, size);
      for (const s of testWorldMinimapStructures) {
        const sx = half + (s.x - px) * scale;
        const sy = half + (s.z - pz) * scale;
        ctx.fillStyle = s.color;
        ctx.fillRect(sx - (s.w * scale) / 2, sy - (s.d * scale) / 2, s.w * scale, s.d * scale);
      }
    } else if (hud.sceneZone !== 'overworld') {
      // Interior hall minimap
      ctx.fillStyle = '#47211a';
      ctx.fillRect(half - 34, half - 44, 68, 88);
      ctx.strokeStyle = '#d9a74a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(half - 34, half - 44, 68, 88);
    } else {
      // Draw each county's brightness according to unlock state
      for (const r of REGIONS) {
        const unlocked = unlockedRegions.includes(r.id);
        const x1 = half + (r.bounds.minX - px) * scale;
        const y1 = half + (r.bounds.minZ - pz) * scale;
        const w = (r.bounds.maxX - r.bounds.minX) * scale;
        const h = (r.bounds.maxZ - r.bounds.minZ) * scale;
        ctx.fillStyle = unlocked ? '#3b4a33' : '#141210';
        ctx.fillRect(x1, y1, w, h);
        ctx.strokeStyle = unlocked ? 'rgba(217,167,74,0.35)' : 'rgba(255,255,255,0.06)';
        ctx.strokeRect(x1, y1, w, h);
      }

      // Rivers (only visible in unlocked regions or immediate proximity)
      ctx.fillStyle = '#255c70';
      ctx.fillRect(0, half + (-54 - pz) * scale, size, 12 * scale);

      // Roads & buildings in unlocked regions
      for (const s of minimapStructures) {
        const reg = REGIONS.find(
          (r) =>
            s.x >= r.bounds.minX &&
            s.x <= r.bounds.maxX &&
            s.z >= r.bounds.minZ &&
            s.z <= r.bounds.maxZ,
        );
        if (reg && !unlockedRegions.includes(reg.id)) continue;
        const sx = half + (s.x - px) * scale;
        const sy = half + (s.z - pz) * scale;
        ctx.fillStyle = s.color;
        ctx.fillRect(sx - (s.w * scale) / 2, sy - (s.d * scale) / 2, s.w * scale, s.d * scale);
      }

      // Yamen markers (always faint pin so player knows where to go unlock!)
      for (const r of REGIONS) {
        const unlocked = unlockedRegions.includes(r.id);
        const yx = half + (r.yamenPos[0] - px) * scale;
        const yz = half + (r.yamenPos[1] - pz) * scale;
        ctx.beginPath();
        ctx.arc(yx, yz, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = unlocked ? '#facc15' : '#78716c';
        ctx.fill();
      }
    }

    // Yellow quest navigation target dot on minimap
    if (hud.navTarget) {
      const nx = half + (hud.navTarget.worldX - px) * scale;
      const nz = half + (hud.navTarget.worldZ - pz) * scale;
      const clampedX = Math.max(8, Math.min(size - 8, nx));
      const clampedZ = Math.max(8, Math.min(size - 8, nz));
      ctx.beginPath();
      ctx.arc(clampedX, clampedZ, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Player directional triangle at center
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-hud.playerYaw + Math.PI);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }, [hud.playerPos, hud.playerYaw, hud.sceneZone, hud.navTarget, unlockedRegions, minimapStructures, testWorldMinimapStructures]);

  const hpRatio = Math.max(0, Math.min(1, hud.hp / hud.maxHp));
  const ghostRatio = Math.max(hpRatio, Math.min(1, ghostHpRef.current / hud.maxHp));
  const elem = ELEMENTS[hud.activeElement];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Subtle critical-low HP crimson peripheral vignette */}
      {hpRatio < 0.25 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 110px rgba(185, 28, 28, 0.55)',
          }}
        />
      )}

      {/* 3D-Projected Floating Enemy Health Bars (green -> red above heads) */}
      {hud.enemyBars.map((eb) => {
        const r = Math.max(0, Math.min(1, eb.hp / eb.maxHp));
        return (
          <div
            key={eb.id}
            style={{
              position: 'fixed',
              left: `${eb.screenX}px`,
              top: `${eb.screenY}px`,
              transform: 'translate(-50%, -100%)',
            }}
            className="flex flex-col items-center pointer-events-none"
          >
            <div className="text-[11px] font-bold text-[#fef3c7] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] whitespace-nowrap">
              {eb.name}
              {eb.statuses.length > 0 && (
                <span className="ml-1 text-[#fde047]">[{eb.statuses.join('·')}]</span>
              )}
            </div>
            <div className="w-20 h-2 bg-black/75 border border-white/25 rounded-xs overflow-hidden mt-0.5">
              <div
                className="h-full transition-all duration-100"
                style={{ width: `${r * 100}%`, backgroundColor: hpBarColor(r) }}
              />
            </div>
          </div>
        );
      })}

      {/* Yellow Quest Navigation Marker (projected in 3D screen space, no route line per spec) */}
      {hud.navTarget && hud.navTarget.visible && (
        <div
          style={{
            position: 'fixed',
            left: `${Math.max(40, Math.min(window.innerWidth - 40, hud.navTarget.screenX))}px`,
            top: `${Math.max(48, Math.min(window.innerHeight - 60, hud.navTarget.screenY))}px`,
            transform: 'translate(-50%, -100%)',
          }}
          className="flex flex-col items-center pointer-events-none"
        >
          <div className="px-2 py-0.5 bg-[rgba(20,16,10,0.85)] border border-[#facc15] text-[#facc15] text-[11px] font-bold rounded-xs tabular-nums whitespace-nowrap">
            目標 {hud.navTarget.distance}m
          </div>
          <svg viewBox="0 0 20 20" className="w-5 h-5 mt-0.5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
            <polygon points="10,19 2,4 18,4" fill="#facc15" stroke="#1c1917" strokeWidth="1.5" />
          </svg>
        </div>
      )}

      {/* Center Translucent White Crosshair (準心) */}
      <div
        style={{ position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }}
        className="pointer-events-none flex items-center justify-center"
      >
        <svg viewBox="0 0 32 32" className="w-7 h-7">
          <circle
            cx="16"
            cy="16"
            r={hud.isDrawingBow ? 11 - hud.bowCharge * 5 : 8}
            fill="none"
            stroke="rgba(255,255,255,0.68)"
            strokeWidth="1.5"
          />
          <line x1="16" y1="3" x2="16" y2="9" stroke="rgba(255,255,255,0.72)" strokeWidth="1.5" />
          <line x1="16" y1="23" x2="16" y2="29" stroke="rgba(255,255,255,0.72)" strokeWidth="1.5" />
          <line x1="3" y1="16" x2="9" y2="16" stroke="rgba(255,255,255,0.72)" strokeWidth="1.5" />
          <line x1="23" y1="16" x2="29" y2="16" stroke="rgba(255,255,255,0.72)" strokeWidth="1.5" />
          <circle cx="16" cy="16" r="1.8" fill="rgba(255,255,255,0.85)" />
        </svg>
      </div>

      {/* TOP-LEFT: Three Translucent Pale-White Icons (任務 / 常用功能 / 背包) that glow on hover! */}
      <div className="fixed top-4 left-4 flex items-center gap-2.5 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleQuests();
          }}
          aria-label="任務介面 (L)"
          title="任務介面 (L)"
          className="group w-11 h-11 rounded flex flex-col items-center justify-center bg-[rgba(255,255,255,0.22)] hover:bg-[rgba(255,255,255,0.42)] hover:shadow-[0_0_16px_rgba(255,248,220,0.85)] border border-white/60 text-white shadow-[inset_0_0_14px_rgba(16,12,8,0.45),0_2px_8px_rgba(0,0,0,0.4)] transition-all cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 4h14v16H5z" />
            <path d="M9 8h6M9 12h6M9 16h4" />
          </svg>
          <span className="text-[9px] leading-none mt-0.5 font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">L</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMenu();
          }}
          aria-label="常用功能 (K)"
          title="常用功能 (K)"
          className="group w-11 h-11 rounded flex flex-col items-center justify-center bg-[rgba(255,255,255,0.22)] hover:bg-[rgba(255,255,255,0.42)] hover:shadow-[0_0_16px_rgba(255,248,220,0.85)] border border-white/60 text-white shadow-[inset_0_0_14px_rgba(16,12,8,0.45),0_2px_8px_rgba(0,0,0,0.4)] transition-all cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
          </svg>
          <span className="text-[9px] leading-none mt-0.5 font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">K</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleBackpack();
          }}
          aria-label="背包 (B)"
          title="背包 (B)"
          className="group w-11 h-11 rounded flex flex-col items-center justify-center bg-[rgba(255,255,255,0.22)] hover:bg-[rgba(255,255,255,0.42)] hover:shadow-[0_0_16px_rgba(255,248,220,0.85)] border border-white/60 text-white shadow-[inset_0_0_14px_rgba(16,12,8,0.45),0_2px_8px_rgba(0,0,0,0.4)] transition-all cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 9h14l-1 11H6L5 9z" />
            <path d="M9 9V6a3 3 0 0 1 6 0v3" />
          </svg>
          <span className="text-[9px] leading-none mt-0.5 font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">B</span>
        </button>

        {hud.isTestWorld && onToggleDesigner && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDesigner();
            }}
            aria-label="設計者控制台 (T)"
            title="設計者控制台 (T)"
            className="group w-11 h-11 rounded flex flex-col items-center justify-center bg-[rgba(217,167,74,0.34)] hover:bg-[rgba(217,167,74,0.55)] hover:shadow-[0_0_16px_rgba(250,204,21,0.85)] border border-[#facc15]/80 text-[#fef3c7] shadow-[inset_0_0_14px_rgba(16,12,8,0.45),0_2px_8px_rgba(0,0,0,0.4)] transition-all cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
            </svg>
            <span className="text-[9px] leading-none mt-0.5 font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">T</span>
          </button>
        )}

        {hud.isTestWorld && onTogglePreventDeath && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePreventDeath();
            }}
            aria-label="切換免死保護"
            title={
              hud.testPreventDeath
                ? '免死保護已開啟：不會死亡，生命值歸零立即回滿（點擊切換）'
                : '免死保護已關閉：生命值歸零正常死亡（點擊切換）'
            }
            className={`px-2.5 h-11 rounded flex flex-col items-center justify-center border text-[10px] font-bold leading-tight shadow-[0_2px_8px_rgba(0,0,0,0.4)] transition-all cursor-pointer ${
              hud.testPreventDeath
                ? 'bg-[rgba(20,83,45,0.82)] hover:bg-[rgba(22,101,52,0.92)] border-[#4ade80]/80 text-[#dcfce7]'
                : 'bg-[rgba(127,29,29,0.78)] hover:bg-[rgba(153,27,27,0.9)] border-[#fca5a5]/70 text-[#fee2e2]'
            }`}
          >
            <span>免死</span>
            <span>{hud.testPreventDeath ? '開啟' : '關閉'}</span>
          </button>
        )}

        {/* Quiet inline player name & coin metadata (no pills!) */}
        <div className="ml-2 text-xs text-[#f5efe2] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] flex items-center gap-2">
          <span className="font-han-serif font-bold text-sm">{hud.playerName}</span>
          <span className="text-white/50">·</span>
          <span className="text-[#facc15] font-bold tabular-nums">{hud.coins} 錢</span>
          {hud.isTestWorld && (
            <>
              <span className="text-white/50">·</span>
              <span className="text-[#fde68a]">
                {hud.isFlying ? '飛行中（空白升 / Shift·C 降 / 雙擊空白降落）' : '測試世界（雙擊空白鍵飛行）'}
              </span>
            </>
          )}
          {hud.coopPlayers > 1 && (
            <>
              <span className="text-white/50">·</span>
              <span className="text-[#93c5fd]">聯機 {hud.coopPlayers}/4</span>
            </>
          )}
        </div>
      </div>

      {/* TOP-CENTER: Chapter Completion Banner & Action Toasts */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-xl w-full px-4 pointer-events-none">
        {hud.chapterBanner && (
          <div className="px-6 py-3 bg-[rgba(20,14,10,0.92)] border-y-2 border-[#d9a74a] text-center shadow-xl">
            <div className="font-han-serif text-base font-bold text-[#fde68a] tracking-wide">
              {hud.chapterBanner}
            </div>
          </div>
        )}
        {hud.toastMessage && (
          <div className="px-4 py-1.5 bg-[rgba(18,14,10,0.88)] border border-[#c49a5c]/50 text-[#f5efe2] text-xs font-medium rounded">
            {hud.toastMessage}
          </div>
        )}
      </div>

      {/* TOP-RIGHT: Live Minimap with Fog-of-War + Region / Shichen Info */}
      <div className="fixed top-4 right-4 flex flex-col items-end pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMap();
          }}
          aria-label="開啟大地圖 (M)"
          className="relative rounded-md overflow-hidden border-2 border-[#c49a5c]/75 shadow-lg bg-[#0e0c0a] cursor-pointer group"
        >
          <canvas ref={miniCanvasRef} width={156} height={156} className="block w-[156px] h-[156px]" />
          <span className="absolute bottom-1 right-1.5 text-[10px] font-bold text-white/85 bg-black/60 px-1 rounded">
            M 地圖
          </span>
        </button>
        <div className="mt-1.5 text-xs text-[#f5efe2] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] flex items-center gap-2 tabular-nums">
          <span className="font-han-serif font-bold text-[#fde68a]">{hud.regionName}</span>
          <span className="text-white/40">·</span>
          <span>{formatShichen(hud.timeOfDay)}</span>
          {hud.isRaining && <span className="text-[#93c5fd]">雨</span>}
        </div>
      </div>

      {/* LEFT-SIDE VERTICAL V-KEY ELEMENT SELECTOR WHEEL (Fixed center pointer + 7 colored spheres!) */}
      {elementWheelOpen && (
        <div
          aria-label="五行陰陽屬性選單"
          className="fixed left-5 top-1/2 -translate-y-1/2 z-20 pointer-events-auto flex items-center gap-2 bg-[rgba(16,12,9,0.9)] border border-[#c49a5c]/60 rounded-lg px-3 py-4 shadow-2xl"
        >
          {/* Fixed center pointer triangle */}
          <div className="flex items-center">
            <svg viewBox="0 0 18 18" className="w-4 h-4">
              <polygon points="16,9 2,2 2,16" fill="#facc15" />
            </svg>
          </div>
          <div className="flex flex-col gap-2">
            {ELEMENT_ORDER.map((elKey) => {
              const meta = ELEMENTS[elKey];
              const isSelected = elKey === hud.activeElement;
              return (
                <button
                  key={elKey}
                  type="button"
                  onClick={() => onSelectElement(elKey)}
                  aria-label={`選擇${meta.name}屬性`}
                  className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[rgba(217,167,74,0.28)] border border-[#facc15] scale-105'
                      : 'hover:bg-white/10 border border-transparent opacity-80'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full border-2 shadow-inner shrink-0"
                    style={{
                      backgroundColor: meta.color,
                      borderColor: elKey === 'yin' ? '#a1a1aa' : '#1c1917',
                    }}
                  />
                  <div className="text-left">
                    <div className="text-xs font-bold text-[#f5efe2] leading-tight">
                      {meta.name}行
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="ml-2 max-w-[175px] border-l border-white/15 pl-3 text-[11px] text-[#e7dcc8] space-y-1.5">
            <div className="font-han-serif text-sm font-bold text-[#fde68a]">
              當前：{elem.name}屬性
            </div>
            <div>
              <span className="text-[#c49a5c]">普通[1]：</span>
              {elem.skills.normal.name}
            </div>
            <div>
              <span className="text-[#c49a5c]">強度[2]：</span>
              {elem.skills.power.name}
            </div>
            <div>
              <span className="text-[#c49a5c]">特殊[3]：</span>
              {elem.skills.special.name}
            </div>
            <div className="text-[10px] text-[#a89b87] pt-1">
              滾動滑鼠滾輪切換，再按 V 確定
            </div>
          </div>
        </div>
      )}

      {/* Interact Prompt Pill-Free Floating Action Cue */}
      {hud.interactPrompt && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onInteractClick();
            }}
            className="px-4 py-2 bg-[rgba(18,14,10,0.9)] hover:bg-[rgba(35,26,18,0.95)] border border-[#d9a74a] text-[#fef3c7] text-xs font-bold tracking-wide rounded shadow-lg cursor-pointer"
          >
            {hud.interactPrompt}
          </button>
        </div>
      )}

      {/* BOTTOM-LEFT: 3-Slot Hotbar (快捷欄, Z cycles 1->2->3->1) */}
      <div className="fixed bottom-5 left-5 flex flex-col gap-1.5 pointer-events-auto">
        <div className="flex items-center gap-2">
          {hud.hotbarItems.map((slot, idx) => {
            const active = idx === hud.hotbarIndex;
            const def = slot ? ITEMS[slot.itemId] : null;
            return (
              <button
                key={idx}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleHotbar();
                }}
                aria-label={`快捷欄 ${idx + 1}${def ? `: ${def.name}` : '（空）'}`}
                className={`relative w-16 h-16 rounded border-2 flex flex-col items-center justify-center p-1 transition-all cursor-pointer ${
                  active
                    ? 'bg-[rgba(217,167,74,0.28)] border-[#facc15] shadow-[0_0_10px_rgba(250,204,21,0.45)]'
                    : 'bg-[rgba(18,14,10,0.78)] border-white/25 hover:border-white/50'
                }`}
              >
                <span className="absolute top-0.5 left-1 text-[9px] text-white/60 tabular-nums">
                  {idx + 1}
                </span>
                {def && slot ? (
                  <>
                    <span
                      className="w-5 h-5 rounded-sm mb-1 border border-black/40"
                      style={{ backgroundColor: def.color }}
                    />
                    <span className="text-[10px] text-[#f5efe2] leading-tight truncate max-w-full font-medium">
                      {def.name}
                    </span>
                    <span className="absolute bottom-0.5 right-1 text-[10px] font-bold text-[#fde68a] tabular-nums">
                      {slot.count}
                    </span>
                  </>
                ) : (
                  <span className="text-[10px] text-white/35">空</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="text-[11px] text-[#e7dcc8]/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
          {(() => {
            const activeSlot = hud.hotbarItems[hud.hotbarIndex];
            const activeDef = activeSlot ? ITEMS[activeSlot.itemId] : null;
            if (hud.isTestWorld && activeDef?.buildStructureId) {
              return `Z 切換快捷欄 · 右鍵一鍵建造「${activeDef.name}」`;
            }
            return 'Z 切換快捷欄 · 右鍵進食/使用';
          })()}
        </div>
      </div>

      {/* BOTTOM-CENTER: Player Health Bar (1000/1000, green -> red + ghost trail) */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 w-[320px] max-w-[44vw] flex flex-col items-center pointer-events-none">
        {/* Active status buffs/debuffs text line */}
        {hud.activeBuffLabels.length > 0 && (
          <div className="mb-1.5 flex flex-wrap justify-center gap-x-2.5 gap-y-0.5 text-[11px] font-bold drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            {hud.activeBuffLabels.map((b, i) => (
              <span key={i} style={{ color: b.color }}>
                {b.label}
                {b.remaining !== undefined ? ` ${b.remaining}s` : ''}
              </span>
            ))}
          </div>
        )}

        <div className="w-full h-6 bg-[rgba(14,11,8,0.86)] border-2 border-[#c49a5c]/75 rounded-sm overflow-hidden relative shadow-lg">
          {/* Delayed damage ghost trail */}
          <div
            className="absolute inset-y-0 left-0 bg-white/40 transition-all duration-200"
            style={{ width: `${ghostRatio * 100}%` }}
          />
          {/* Live HP fill transitioning green -> red */}
          <div
            className="absolute inset-y-0 left-0 transition-all duration-100"
            style={{
              width: `${hpRatio * 100}%`,
              backgroundColor: hpBarColor(hpRatio),
            }}
          />
          <div className="relative z-10 h-full flex items-center justify-center text-xs font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] tabular-nums">
            {hud.hp}/{hud.maxHp}
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: 3 Small Translucent White Skill Buttons + 1 Large Attack Button */}
      <div className="fixed bottom-5 right-5 flex items-end gap-3 pointer-events-auto">
        {/* Active element indicator button (opens V wheel) */}
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleElementWheel();
          }}
          aria-label={`目前屬性：${elem.name}（按 V 切換）`}
          className="w-11 h-11 rounded-full border-2 flex flex-col items-center justify-center bg-[rgba(20,16,12,0.82)] hover:scale-105 transition-transform cursor-pointer"
          style={{ borderColor: elem.color }}
        >
          <span className="text-sm font-han-serif font-bold text-white leading-none">
            {elem.name}
          </span>
          <span className="text-[9px] text-white/70">V</span>
        </button>

        {/* 3 Small Skill Buttons (普通 5s / 強度 15s / 特殊 30s) */}
        <div className="flex items-center gap-2">
          {(
            [
              { slot: 'normal' as SkillSlot, keyLabel: '1', short: '普通' },
              { slot: 'power' as SkillSlot, keyLabel: '2', short: '強度' },
              { slot: 'special' as SkillSlot, keyLabel: '3', short: '特殊' },
            ]
          ).map(({ slot, keyLabel, short }) => {
            const cd = hud.cooldowns[slot];
            const isPrimed = hud.primedSkill === slot;
            const meta = elem.skills[slot];
            return (
              <button
                key={slot}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSkillClick(slot);
                }}
                aria-label={`${short}技能 ${meta.name} (${keyLabel})`}
                title={`${meta.name}：${meta.desc}`}
                className={`relative w-14 h-14 rounded-full flex flex-col items-center justify-center border-2 transition-all cursor-pointer shadow-[inset_0_0_18px_rgba(16,12,8,0.48),0_2px_10px_rgba(0,0,0,0.45)] ${
                  isPrimed
                    ? 'bg-[rgba(255,255,255,0.45)] border-[#facc15] shadow-[0_0_14px_rgba(250,204,21,0.8)]'
                    : cd > 0
                      ? 'bg-[rgba(24,20,16,0.68)] border-white/35 text-white/75'
                      : 'bg-[rgba(255,255,255,0.28)] hover:bg-[rgba(255,255,255,0.44)] border-white/80 text-white'
                }`}
              >
                {cd > 0 ? (
                  <span className="text-base font-bold text-[#fde68a] tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                    {cd.toFixed(1)}
                  </span>
                ) : (
                  <>
                    <span className="text-xs font-bold leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">{short}</span>
                    <span className="text-[10px] text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">[{keyLabel}]</span>
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* 1 Large Translucent White Basic Attack Button (no CD; tap sword / hold bow) */}
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.currentTarget.blur();
            onAttackDown();
          }}
          onMouseUp={onAttackUp}
          onMouseLeave={onAttackUp}
          aria-label="一般攻擊 (Q)"
          className="w-20 h-20 rounded-full flex flex-col items-center justify-center bg-[rgba(255,255,255,0.3)] hover:bg-[rgba(255,255,255,0.46)] active:scale-95 border-2 border-white/85 text-white shadow-[inset_0_0_22px_rgba(16,12,8,0.48),0_4px_14px_rgba(0,0,0,0.5)] transition-all cursor-pointer"
        >
          <span className="font-han-serif text-base font-bold drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">攻擊</span>
          <span className="text-[11px] text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">[Q]</span>
        </button>
      </div>
    </div>
  );
};
