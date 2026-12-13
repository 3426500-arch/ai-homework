import React, { useEffect, useState } from 'react';
import { ITEMS, RAW_TO_COOKED, REGIONS, SHOP_CATALOG } from '../game/data';
import { countItemInInventory, getCookedItemId, stepCooking } from '../game/rules';
import type { DialogueState, InventorySlot, QuestDef, RegionId } from '../game/types';

/* ================= 30-SLOT BACKPACK (B) ================= */
interface BackpackModalProps {
  inventory: (InventorySlot | null)[];
  hotbarSlotIndices: [number, number, number];
  coins: number;
  onClose: () => void;
  onDropItem: (slotIndex: number, dropAll: boolean) => void;
  onAssignHotbar: (hotbarIdx: 0 | 1 | 2, invIdx: number) => void;
}

export const BackpackModal: React.FC<BackpackModalProps> = ({
  inventory,
  hotbarSlotIndices,
  coins,
  onClose,
  onDropItem,
  onAssignHotbar,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Spec: Delete drops 1 item; Shift + Delete drops entire stack!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (selectedIdx === null) return;
      if (e.key === 'Delete' || e.code === 'Delete') {
        e.preventDefault();
        onDropItem(selectedIdx, e.shiftKey);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIdx, onDropItem]);

  const selSlot = selectedIdx !== null ? inventory[selectedIdx] : null;
  const selDef = selSlot ? ITEMS[selSlot.itemId] : null;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.78)' }}
    >
      <div className="w-full max-w-3xl bg-[#18130f] border-2 border-[#c49a5c]/60 rounded-md p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-han-serif text-xl font-bold text-[#fde68a]">行囊背包（30 格）</h2>
            <p className="text-xs text-[#bfa98a]">
              每格可堆疊 999 件 · 選取物品按 Delete 丟棄 1 個，Shift+Delete 整疊丟棄 · 獨立錢財：
              <span className="text-[#facc15] font-bold tabular-nums ml-1">{coins} 錢</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs bg-[#2c2218] text-[#f5efe2] border border-[#c49a5c]/40 rounded cursor-pointer"
          >
            關閉 [B]
          </button>
        </div>

        <div className="grid grid-cols-6 gap-2 mb-5">
          {inventory.map((slot, idx) => {
            const def = slot ? ITEMS[slot.itemId] : null;
            const isSel = selectedIdx === idx;
            const hotbarNum = hotbarSlotIndices.indexOf(idx);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                aria-label={def && slot ? `${def.name} x${slot.count}` : `空背包格 ${idx + 1}`}
                className={`relative h-16 rounded border flex flex-col items-center justify-center p-1 transition-all cursor-pointer ${
                  isSel
                    ? 'bg-[#36281b] border-[#facc15]'
                    : 'bg-[#110d0a] border-white/15 hover:border-[#c49a5c]'
                }`}
              >
                {hotbarNum >= 0 && (
                  <span className="absolute top-0.5 left-1 text-[9px] font-bold text-[#facc15]">
                    捷{hotbarNum + 1}
                  </span>
                )}
                {def && slot ? (
                  <>
                    <span
                      className="w-4 h-4 rounded-xs mb-0.5 border border-black/40"
                      style={{ backgroundColor: def.color }}
                    />
                    <span className="text-[11px] text-[#f5efe2] truncate max-w-full">
                      {slot.salted ? '鹽·' : ''}
                      {def.name}
                    </span>
                    <span className="absolute bottom-0.5 right-1 text-[10px] font-bold text-[#fde68a] tabular-nums">
                      {slot.count}
                    </span>
                    {slot.spoilage > 0 && (
                      <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/60">
                        <div
                          className="h-full bg-[#84cc16]"
                          style={{ width: `${Math.min(100, slot.spoilage)}%` }}
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <span className="text-[10px] text-white/20">{idx + 1}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected item detail & actions */}
        <div className="min-h-[82px] p-3.5 bg-[#120e0b] border border-white/10 rounded flex flex-wrap items-center justify-between gap-4">
          {selSlot && selDef && selectedIdx !== null ? (
            <>
              <div className="max-w-md">
                <div className="font-bold text-sm text-[#fde68a]">
                  {selSlot.salted ? '加鹽 ' : ''}
                  {selDef.name} ×{selSlot.count}
                  {selDef.heal ? ` · 回血 +${selSlot.salted ? Math.round(selDef.heal * 1.35) : selDef.heal}` : ''}
                </div>
                <p className="text-xs text-[#c4b59d] mt-1">{selDef.description}</p>
                {selSlot.spoilage > 0 && (
                  <p className="text-[11px] text-[#a3e635] mt-1 tabular-nums">
                    腐敗進度：{Math.round(selSlot.spoilage)}%（滿 100% 轉化為餿水）
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {([0, 1, 2] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => onAssignHotbar(h, selectedIdx)}
                    className="px-2.5 py-1.5 text-xs bg-[#2c2218] hover:bg-[#3f3123] text-[#fde68a] border border-[#c49a5c]/40 rounded cursor-pointer"
                  >
                    設為快捷{h + 1}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onDropItem(selectedIdx, false)}
                  className="px-2.5 py-1.5 text-xs bg-[#5c1c18] hover:bg-[#7a241e] text-white rounded cursor-pointer"
                >
                  丟棄 1 個 [Del]
                </button>
                <button
                  type="button"
                  onClick={() => onDropItem(selectedIdx, true)}
                  className="px-2.5 py-1.5 text-xs bg-[#7f1d1d] hover:bg-[#991b1b] text-white rounded cursor-pointer"
                >
                  整疊丟棄 [Shift+Del]
                </button>
              </div>
            </>
          ) : (
            <div className="text-xs text-[#8f806b]">點選任一背包格檢視詳情、裝備至快捷欄或丟棄。</div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ================= WORLD MAP (M) WITH FOG OF WAR & YAMEN TELEPORT ================= */
interface WorldMapModalProps {
  unlockedRegions: RegionId[];
  playerPos: [number, number, number];
  teleportCooldown: number;
  onClose: () => void;
  onTeleport: (regionId: RegionId) => { ok: boolean; reason?: string };
}

export const WorldMapModal: React.FC<WorldMapModalProps> = ({
  unlockedRegions,
  playerPos,
  teleportCooldown,
  onClose,
  onTeleport,
}) => {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.82)' }}
    >
      <div className="w-full max-w-4xl bg-[#18130f] border-2 border-[#c49a5c]/70 rounded-md p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-han-serif text-xl font-bold text-[#fde68a]">西漢關中郡縣輿圖</h2>
            <p className="text-xs text-[#bfa98a]">
              未造訪之縣域呈現暗幕，親赴各縣官府後方可點亮。身處已解鎖官府時可傳送至其他已解鎖官府（冷卻 5 分鐘）。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs bg-[#2c2218] text-[#f5efe2] border border-[#c49a5c]/40 rounded cursor-pointer"
          >
            關閉 [M]
          </button>
        </div>

        {/* Visual Map Canvas Grid */}
        <div className="relative w-full h-[380px] bg-[#0e0c0a] border border-[#c49a5c]/40 rounded overflow-hidden mb-4">
          {/* Map world [-100..100] -> [0..100%] */}
          {REGIONS.map((r) => {
            const unlocked = unlockedRegions.includes(r.id);
            const leftPct = ((r.bounds.minX + 100) / 200) * 100;
            const topPct = ((r.bounds.minZ + 100) / 200) * 100;
            const widthPct = ((r.bounds.maxX - r.bounds.minX) / 200) * 100;
            const heightPct = ((r.bounds.maxZ - r.bounds.minZ) / 200) * 100;
            return (
              <div
                key={r.id}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  width: `${widthPct}%`,
                  height: `${heightPct}%`,
                }}
                className={`absolute border transition-colors flex flex-col items-center justify-start pt-3 p-2 text-center ${
                  unlocked
                    ? 'bg-[#35462f]/80 border-[#d9a74a]/70 text-[#fef3c7]'
                    : 'bg-[#13110f]/95 border-white/10 text-[#8a8072]'
                }`}
              >
                <div className="font-han-serif font-bold text-sm">{r.name}</div>
                <div className="text-[10px] mt-0.5">
                  {unlocked ? r.yamenName : '未探索（尋訪官府解鎖）'}
                </div>
                {unlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = onTeleport(r.id);
                      setStatusMsg(res.ok ? `已傳送至 ${r.yamenName}` : res.reason || '無法傳送');
                    }}
                    className="mt-2 px-2.5 py-1 text-[10px] font-bold bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer"
                  >
                    官府傳送
                  </button>
                )}
              </div>
            );
          })}

          {/* Player live marker */}
          <div
            style={{
              left: `${((playerPos[0] + 100) / 200) * 100}%`,
              top: `${((playerPos[2] + 100) / 200) * 100}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className="absolute w-3.5 h-3.5 rounded-full bg-white border-2 border-[#dc2626] shadow"
            title="你目前的位置"
          />
        </div>

        <div className="flex items-center justify-between text-xs text-[#d9c39b]">
          <span>
            已解鎖郡縣：{unlockedRegions.length} / {REGIONS.length}
            {teleportCooldown > 0 ? ` · 傳送冷卻尚餘 ${Math.ceil(teleportCooldown)} 秒` : ' · 官府傳送就緒'}
          </span>
          {statusMsg && <span className="text-[#fde68a] font-bold">{statusMsg}</span>}
        </div>
      </div>
    </div>
  );
};

/* ================= QUEST LOG (L) WITH BOTTOM-LEFT 導航 BUTTON ================= */
interface QuestModalProps {
  quests: QuestDef[];
  activeNavQuestId: string | null;
  onClose: () => void;
  onNavigate: (questId: string) => void;
}

export const QuestModal: React.FC<QuestModalProps> = ({
  quests,
  activeNavQuestId,
  onClose,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    activeNavQuestId || quests.find((q) => q.status === 'active')?.id || quests[0].id,
  );
  const selected = quests.find((q) => q.id === selectedId) || quests[0];

  const statusText = (s: QuestDef['status']) => {
    if (s === 'active') return '進行中';
    if (s === 'completed') return '已完成';
    if (s === 'available') return '可觸發';
    if (s === 'missed') return '已錯過';
    return '未解鎖';
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.8)' }}
    >
      <div className="w-full max-w-4xl bg-[#18130f] border-2 border-[#c49a5c]/65 rounded-md p-6 shadow-2xl flex flex-col h-[520px]">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-han-serif text-xl font-bold text-[#fde68a]">漢書卷宗 · 任務介面</h2>
            <p className="text-xs text-[#bfa98a]">主線以「章」敘事，支線以「節」附於章下（錯過指定章節後無法再觸發）</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs bg-[#2c2218] text-[#f5efe2] border border-[#c49a5c]/40 rounded cursor-pointer"
          >
            關閉 [L]
          </button>
        </div>

        <div className="flex-1 grid grid-cols-12 gap-4 overflow-hidden">
          <div className="col-span-5 overflow-y-auto space-y-1.5 pr-1">
            {quests.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setSelectedId(q.id)}
                className={`w-full text-left px-3 py-2.5 rounded border transition-colors cursor-pointer ${
                  q.id === selected.id
                    ? 'bg-[#332619] border-[#facc15]'
                    : 'bg-[#120e0b] border-white/10 hover:border-[#c49a5c]/50'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className={q.type === 'main' ? 'text-[#fde68a] font-bold' : 'text-[#93c5fd]'}>
                    {q.type === 'main' ? '主線' : '支線'}
                  </span>
                  <span className="text-[11px] text-[#bfa98a]">{statusText(q.status)}</span>
                </div>
                <div className="font-han-serif text-sm font-bold text-[#f5efe2] mt-0.5">
                  {q.title}
                </div>
              </button>
            ))}
          </div>

          <div className="col-span-7 bg-[#120e0b] border border-white/10 rounded p-5 flex flex-col justify-between overflow-y-auto">
            <div>
              <div className="text-xs text-[#c49a5c] mb-1">
                {selected.type === 'main' ? '史實主線篇章' : '漢書列傳支線'} · {statusText(selected.status)}
              </div>
              <h3 className="font-han-serif text-lg font-bold text-[#fde68a] mb-3">
                {selected.title}
              </h3>
              <p className="text-sm text-[#e7dcc8] leading-relaxed mb-4">{selected.summary}</p>
              <div className="text-xs text-[#d9c39b] mb-4">
                觸發說明：{selected.triggerHint}
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-[#c49a5c]">任務目標</div>
                {selected.objectives.map((o) => (
                  <div
                    key={o.id}
                    className={`text-xs flex items-center gap-2 ${
                      o.done ? 'line-through text-[#84cc16]' : 'text-[#f5efe2]'
                    }`}
                  >
                    <span>{o.done ? '✓' : '○'}</span>
                    <span>{o.text}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Spec: Bottom-left "導航" button inside quest description box! */}
            <div className="pt-4 mt-4 border-t border-white/10 flex items-center justify-between">
              <button
                type="button"
                disabled={selected.status === 'completed' || selected.status === 'missed'}
                onClick={() => {
                  onNavigate(selected.id);
                  onClose();
                }}
                className="px-5 py-2 text-xs font-bold bg-[#facc15] text-[#1a120b] hover:bg-[#fde047] disabled:opacity-40 rounded cursor-pointer"
              >
                {activeNavQuestId === selected.id ? '導航中（更新標記）' : '導航'}
              </button>
              <span className="text-xs text-[#facc15] tabular-nums">
                獎賞：{selected.rewardCoins} 錢
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ================= COOKING STOVE (灶台 G) ================= */
interface CookingStoveModalProps {
  inventory: (InventorySlot | null)[];
  onClose: () => void;
  onConsumeItem: (itemId: string, count: number) => boolean;
  onGiveItem: (itemId: string, count: number, opts?: { salted?: boolean; halfCooked?: boolean; spoilage?: number }) => void;
}

export const CookingStoveModal: React.FC<CookingStoveModalProps> = ({
  inventory,
  onClose,
  onConsumeItem,
  onGiveItem,
}) => {
  const [selectedRawId, setSelectedRawId] = useState<string | null>(null);
  const [addSalt, setAddSalt] = useState(false);
  const [cooking, setCooking] = useState(false);
  const [fireTime, setFireTime] = useState(0);
  const [heating, setHeating] = useState(0);
  const [spoilage, setSpoilage] = useState(0);
  const [degraded, setDegraded] = useState(false);
  const [log, setLog] = useState<string>('選擇生肉食材後點擊「開火烹煮」，並持續添入薪柴維持火勢！');

  const firewoodCount = countItemInInventory(inventory, 'firewood');
  const saltCount = countItemInInventory(inventory, 'salt');
  const rawOptions = Object.keys(RAW_TO_COOKED).filter(
    (id) => countItemInInventory(inventory, id) > 0,
  );

  useEffect(() => {
    if (!cooking || !selectedRawId) return;
    const timer = window.setInterval(() => {
      setFireTime((prevFire) => {
        const res = stepCooking(
          {
            fireTimeRemaining: prevFire,
            heatingProgress: heating,
            spoilageProgress: spoilage,
            degraded,
          },
          0.2,
        );
        setHeating(res.heatingProgress);
        setSpoilage(res.spoilageProgress);
        setDegraded(res.degraded);

        if (res.finished) {
          const cookedId = getCookedItemId(selectedRawId);
          onGiveItem(cookedId, 1, { salted: addSalt });
          setCooking(false);
          setHeating(0);
          setSpoilage(0);
          setDegraded(false);
          setLog(`烹煮完成！獲得${addSalt ? '加鹽' : ''}${ITEMS[cookedId].name}（絕不料理失敗）！`);
        } else if (res.turnedToSwill) {
          onGiveItem('swill', 1);
          setCooking(false);
          setHeating(0);
          setSpoilage(0);
          setDegraded(false);
          setLog('火熄過久且未重新烹煮，食材已腐敗轉化為「餿水」！');
        }
        return res.fireTimeRemaining;
      });
    }, 200);
    return () => window.clearInterval(timer);
  }, [cooking, selectedRawId, heating, spoilage, degraded, addSalt, onGiveItem]);

  const handleStartCook = () => {
    if (!selectedRawId) return;
    if (firewoodCount < 1) {
      setLog('背包中缺少薪柴，請先至城外砍樹或至商店購買薪柴！');
      return;
    }
    if (!onConsumeItem(selectedRawId, 1)) return;
    onConsumeItem('firewood', 1);
    if (addSalt && saltCount > 0) {
      onConsumeItem('salt', 1);
    } else if (addSalt) {
      setAddSalt(false);
    }
    setFireTime(3.2);
    setHeating(5);
    setSpoilage(0);
    setDegraded(false);
    setCooking(true);
    setLog('鍋底起火！請持續點擊「添入薪柴」直至加熱值達 100%！');
  };

  const handleAddWood = () => {
    if (!cooking) return;
    if (!onConsumeItem('firewood', 1)) {
      setLog('薪柴已耗盡！火焰即將熄滅！');
      return;
    }
    setFireTime((f) => f + 3.2);
    setLog('添入一捆薪柴，火勢重燃！');
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.82)' }}
    >
      <div className="w-full max-w-xl bg-[#18130f] border-2 border-[#c49a5c]/70 rounded-md p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-han-serif text-xl font-bold text-[#fde68a]">長安灶台 · 烹煮料理</h2>
          <button
            type="button"
            onClick={() => {
              if (cooking && selectedRawId) {
                // Return degraded half-cooked food if interrupted
                onGiveItem(selectedRawId, 1, { halfCooked: degraded, spoilage });
              }
              onClose();
            }}
            className="px-3 py-1.5 text-xs bg-[#2c2218] text-[#f5efe2] border border-[#c49a5c]/40 rounded cursor-pointer"
          >
            離開灶台
          </button>
        </div>

        <div className="flex items-center gap-4 text-xs text-[#d9c39b] mb-4 tabular-nums">
          <span>薪柴：{firewoodCount}</span>
          <span>食鹽：{saltCount}</span>
        </div>

        {!cooking ? (
          <div className="space-y-4">
            <div className="text-xs text-[#bfa98a]">選擇待烹煮之生肉：</div>
            {rawOptions.length === 0 ? (
              <div className="p-4 bg-[#110d0a] border border-white/10 rounded text-xs text-[#9c8c76]">
                背包內尚無生肉。請至長安城外獵殺雞、豬、牛、兔、狗獲取生肉！
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {rawOptions.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSelectedRawId(id)}
                    className={`p-3 rounded border text-left text-xs cursor-pointer ${
                      selectedRawId === id
                        ? 'bg-[#36281b] border-[#facc15] text-[#fde68a]'
                        : 'bg-[#120e0b] border-white/15 text-[#e7dcc8]'
                    }`}
                  >
                    <div className="font-bold">{ITEMS[id].name}</div>
                    <div className="text-[11px] text-[#bfa98a]">
                      持有 {countItemInInventory(inventory, id)} → {ITEMS[getCookedItemId(id)].name}
                    </div>
                  </button>
                ))}
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-[#e7dcc8] cursor-pointer">
              <input
                type="checkbox"
                checked={addSalt}
                disabled={saltCount === 0}
                onChange={(e) => setAddSalt(e.target.checked)}
                className="accent-[#d9a74a]"
              />
              加入食鹽（回血量 +35%，腐敗速率降低 45%）
            </label>

            <button
              type="button"
              disabled={!selectedRawId || firewoodCount < 1}
              onClick={handleStartCook}
              className="w-full py-2.5 text-sm font-bold bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] disabled:opacity-40 rounded cursor-pointer"
            >
              點火烹煮（消耗 1 薪柴）
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1 tabular-nums">
                <span>灶火燃燒剩餘</span>
                <span className={fireTime > 0 ? 'text-[#fb923c] font-bold' : 'text-[#ef4444] font-bold'}>
                  {fireTime.toFixed(1)} 秒
                </span>
              </div>
              <div className="h-2.5 bg-black/70 rounded overflow-hidden">
                <div
                  className="h-full bg-[#f97316] transition-all"
                  style={{ width: `${Math.min(100, (fireTime / 6) * 100)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1 tabular-nums">
                <span>加熱值（滿 100% 即完成）</span>
                <span className="text-[#fde68a] font-bold">{Math.round(heating)}%</span>
              </div>
              <div className="h-3 bg-black/70 rounded overflow-hidden">
                <div
                  className="h-full bg-[#eab308] transition-all"
                  style={{ width: `${heating}%` }}
                />
              </div>
            </div>

            {degraded && (
              <div>
                <div className="flex justify-between text-xs mb-1 tabular-nums">
                  <span className="text-[#a3e635]">半熟腐敗進度（滿 100% 變為餿水！）</span>
                  <span className="text-[#a3e635] font-bold">{Math.round(spoilage)}%</span>
                </div>
                <div className="h-2.5 bg-black/70 rounded overflow-hidden">
                  <div className="h-full bg-[#65a30d]" style={{ width: `${spoilage}%` }} />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={firewoodCount < 1}
              onClick={handleAddWood}
              className="w-full py-2.5 text-sm font-bold bg-[#c2410c] hover:bg-[#ea580c] text-white disabled:opacity-40 rounded cursor-pointer"
            >
              添入薪柴（剩餘 {firewoodCount}）
            </button>
          </div>
        )}

        <p className="mt-4 text-xs text-[#fde68a]">{log}</p>
      </div>
    </div>
  );
};

/* ================= WEST MARKET SHOP (商店 G) ================= */
interface ShopModalProps {
  coins: number;
  onClose: () => void;
  onBuy: (itemId: string) => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({ coins, onClose, onBuy }) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.8)' }}
    >
      <div className="w-full max-w-2xl bg-[#18130f] border-2 border-[#c49a5c]/70 rounded-md p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-han-serif text-xl font-bold text-[#fde68a]">長安西市商店</h2>
            <p className="text-xs text-[#bfa98a]">
              販售食鹽、水果、熟食、乾糧、薪柴與兵刃 · 持有錢財：
              <span className="text-[#facc15] font-bold tabular-nums ml-1">{coins} 錢</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs bg-[#2c2218] text-[#f5efe2] border border-[#c49a5c]/40 rounded cursor-pointer"
          >
            離開商店
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 max-h-[380px] overflow-y-auto">
          {SHOP_CATALOG.map((id) => {
            const def = ITEMS[id];
            return (
              <div
                key={id}
                className="p-3 bg-[#120e0b] border border-white/10 rounded flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-sm font-bold text-[#f5efe2]">{def.name}</div>
                  <div className="text-[11px] text-[#bfa98a] line-clamp-2">{def.description}</div>
                </div>
                <button
                  type="button"
                  disabled={coins < (def.price ?? 0)}
                  onClick={() => onBuy(id)}
                  className="px-3 py-1.5 text-xs font-bold bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] disabled:opacity-40 rounded shrink-0 tabular-nums cursor-pointer"
                >
                  {def.price} 錢
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ================= DIALOGUE OVERLAY ================= */
interface DialogueBoxProps {
  dialogue: DialogueState;
  onAdvance: () => void;
}

export const DialogueBox: React.FC<DialogueBoxProps> = ({ dialogue, onAdvance }) => {
  const isLast = dialogue.currentIndex >= dialogue.lines.length - 1;
  return (
    <div className="fixed bottom-8 left-1/2 -translate-x-1/2 w-[92vw] max-w-2xl z-35 pointer-events-auto bg-[rgba(18,13,9,0.95)] border-2 border-[#c49a5c] rounded-md p-6 shadow-2xl">
      <div className="flex items-baseline gap-2 mb-2">
        <span className="font-han-serif text-lg font-bold text-[#fde68a]">{dialogue.speaker}</span>
        <span className="text-xs text-[#bfa98a]">{dialogue.title}</span>
      </div>
      <p className="text-sm text-[#f5efe2] leading-relaxed min-h-[56px]">
        {dialogue.lines[dialogue.currentIndex]}
      </p>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={onAdvance}
          className="px-5 py-2 text-xs font-bold bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer"
        >
          {isLast ? '結束對話' : '下一句'}
        </button>
      </div>
    </div>
  );
};

/* ================= ESC PAUSE & SAVE MODAL (EXACT 2 BUTTONS) ================= */
interface PauseModalProps {
  isTestWorld?: boolean;
  onResume: () => void;
  onSaveAndReturnTitle: () => void;
}

export const PauseSaveModal: React.FC<PauseModalProps> = ({
  isTestWorld = false,
  onResume,
  onSaveAndReturnTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.84)' }}
    >
      <div className="w-full max-w-sm bg-[#18130f] border-2 border-[#c49a5c] rounded-md p-8 text-center shadow-2xl">
        <h2 className="font-han-serif text-2xl font-bold text-[#fde68a] mb-6">遊戲暫停</h2>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 text-sm font-bold tracking-wider bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer"
          >
            繼續遊戲
          </button>
          <button
            type="button"
            onClick={onSaveAndReturnTitle}
            className="w-full py-3 text-sm font-bold tracking-wider bg-[#2b2017] text-[#f5efe2] hover:bg-[#3d2e21] border border-[#c49a5c]/60 rounded cursor-pointer"
          >
            {isTestWorld ? '結束測試並跳回標題頁面' : '儲存進度並跳回標題頁面'}
          </button>
        </div>
      </div>
    </div>
  );
};

/* ================= DEATH / EXECUTION MODAL ================= */
interface DeathModalProps {
  coins: number;
  isTestWorld?: boolean;
  onRespawn: () => void;
}

export const DeathModal: React.FC<DeathModalProps> = ({
  coins,
  isTestWorld = false,
  onRespawn,
}) => {
  const lost = Math.floor(coins * 0.5);
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(20, 6, 6, 0.88)' }}
    >
      <div className="w-full max-w-md bg-[#1a1110] border-2 border-[#b91c1c] rounded-md p-8 text-center shadow-2xl">
        <h2 className="font-han-serif text-3xl font-bold text-[#f87171] mb-3">力竭身亡</h2>
        <p className="text-sm text-[#e7dcc8] mb-5 leading-relaxed">
          {isTestWorld ? '你將於測試世界原點復活。' : '你將於長安城內住屋復活。'}
          依規則損失所持半數錢財（<span className="text-[#facc15] tabular-nums">{lost} 錢</span>），背包內所有物品將完整保留。
        </p>
        <button
          type="button"
          data-start="true"
          onClick={onRespawn}
          className="px-7 py-3 text-sm font-bold tracking-widest bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer"
        >
          {isTestWorld ? '返回測試世界原點復活' : '返回長安住屋復活'}
        </button>
      </div>
    </div>
  );
};
