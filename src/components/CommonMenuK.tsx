import React, { useState } from 'react';
import { DEFAULT_KEY_BINDINGS } from '../game/data';
import type {
  AudioSettings,
  FriendEntry,
  GraphicsSettings,
  KeyBindings,
} from '../game/types';

interface CommonMenuKProps {
  uid: string;
  timeOfDay: number;
  timeDialCooldown: number;
  audioSettings: AudioSettings;
  graphicsSettings: GraphicsSettings;
  keyBindings: KeyBindings;
  friends: FriendEntry[];
  onClose: () => void;
  onAudioChange: (next: AudioSettings) => void;
  onGraphicsChange: (next: GraphicsSettings) => void;
  onKeyBindingsChange: (next: KeyBindings) => void;
  onApplyTime: (hour: number) => { ok: boolean; reason?: string };
  onAddFriend: (uid: string) => { ok: boolean; message: string };
  onJoinFriend: (uid: string) => string;
}

type KTab = 'audio' | 'time' | 'keys' | 'graphics' | 'friends';

const KEY_LABELS: Record<keyof KeyBindings, string> = {
  forward: '前進',
  left: '左移',
  backward: '後退',
  right: '右移',
  sprint: '奔跑切換',
  jump: '跳躍',
  climb: '攀爬牆壁',
  interact: '互動 / 對話',
  backpack: '開啟背包',
  map: '開啟大地圖',
  menu: '常用功能',
  elementWheel: '屬性輪盤',
  quests: '任務介面',
  attack: '一般攻擊',
  skillNormal: '普通技能',
  skillPower: '強度技能',
  skillSpecial: '特殊技能',
  hotbarCycle: '切換快捷欄',
};

export const CommonMenuK: React.FC<CommonMenuKProps> = ({
  uid,
  timeOfDay,
  timeDialCooldown,
  audioSettings,
  graphicsSettings,
  keyBindings,
  friends,
  onClose,
  onAudioChange,
  onGraphicsChange,
  onKeyBindingsChange,
  onApplyTime,
  onAddFriend,
  onJoinFriend,
}) => {
  const [tab, setTab] = useState<KTab>('audio');
  const [dialHour, setDialHour] = useState<number>(Math.round(timeOfDay));
  const [timeMsg, setTimeMsg] = useState<string | null>(null);
  const [rebindingKey, setRebindingKey] = useState<keyof KeyBindings | null>(null);
  const [friendUidInput, setFriendUidInput] = useState('');
  const [friendMsg, setFriendMsg] = useState<string | null>(null);

  // Key capture listener when rebinding
  React.useEffect(() => {
    if (!rebindingKey) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRebindingKey(null);
        return;
      }
      onKeyBindingsChange({ ...keyBindings, [rebindingKey]: e.code });
      setRebindingKey(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [rebindingKey, keyBindings, onKeyBindingsChange]);

  const needleAngle = ((dialHour / 24) * 360 - 90) * (Math.PI / 180);
  const nx = 90 + Math.cos(needleAngle) * 58;
  const ny = 90 + Math.sin(needleAngle) * 58;

  return (
    /* Spec: K menu occupies LEFT HALF of viewport while player can STILL control movement! */
    <aside
      aria-label="常用功能選單"
      className="fixed top-0 left-0 bottom-0 w-full max-w-[50vw] min-w-[360px] z-25 bg-[rgba(18,14,10,0.93)] border-r-2 border-[#c49a5c]/60 flex flex-col pointer-events-auto shadow-2xl"
    >
      <div className="flex items-center justify-between px-6 py-4 border-b border-[#c49a5c]/30">
        <div>
          <h2 className="font-han-serif text-xl font-bold text-[#fde68a]">常用功能</h2>
          <p className="text-[11px] text-[#b8a68e]">開啟此面板時仍可正常操控角色移動（按 K 關閉）</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 text-xs bg-[#2c2218] hover:bg-[#3d2f21] text-[#f5efe2] border border-[#c49a5c]/40 rounded cursor-pointer"
        >
          關閉 [K]
        </button>
      </div>

      {/* 5 Primary Function Buttons */}
      <div className="flex flex-wrap gap-1.5 px-6 py-3 border-b border-white/10">
        {(
          [
            { id: 'audio' as KTab, label: '音效設定' },
            { id: 'time' as KTab, label: '時間調節' },
            { id: 'keys' as KTab, label: '按鍵綁定' },
            { id: 'graphics' as KTab, label: '畫質調整' },
            { id: 'friends' as KTab, label: '好友關係' },
          ]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs font-bold rounded transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'bg-[#d9a74a] text-[#1a120b]'
                : 'bg-[#261e16] text-[#e7dcc8] hover:bg-[#362a1f]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-6 text-sm text-[#e7dcc8]">
        {tab === 'audio' && (
          <div className="space-y-6">
            <div>
              <div className="flex justify-between mb-1.5">
                <label htmlFor="vol-bgm">背景音樂（古箏雅樂）</label>
                <span className="tabular-nums text-[#fde68a]">{Math.round(audioSettings.bgmVolume * 100)}%</span>
              </div>
              <input
                id="vol-bgm"
                type="range"
                min={0}
                max={100}
                value={Math.round(audioSettings.bgmVolume * 100)}
                onChange={(e) =>
                  onAudioChange({ ...audioSettings, bgmVolume: Number(e.target.value) / 100 })
                }
                className="w-full accent-[#d9a74a]"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1.5">
                <label htmlFor="vol-creature">生物與戰鬥音效</label>
                <span className="tabular-nums text-[#fde68a]">{Math.round(audioSettings.creatureVolume * 100)}%</span>
              </div>
              <input
                id="vol-creature"
                type="range"
                min={0}
                max={100}
                value={Math.round(audioSettings.creatureVolume * 100)}
                onChange={(e) =>
                  onAudioChange({ ...audioSettings, creatureVolume: Number(e.target.value) / 100 })
                }
                className="w-full accent-[#d9a74a]"
              />
            </div>
            <div>
              <div className="flex justify-between mb-1.5">
                <label htmlFor="vol-dialogue">劇情對話音效</label>
                <span className="tabular-nums text-[#fde68a]">{Math.round(audioSettings.dialogueVolume * 100)}%</span>
              </div>
              <input
                id="vol-dialogue"
                type="range"
                min={0}
                max={100}
                value={Math.round(audioSettings.dialogueVolume * 100)}
                onChange={(e) =>
                  onAudioChange({ ...audioSettings, dialogueVolume: Number(e.target.value) / 100 })
                }
                className="w-full accent-[#d9a74a]"
              />
            </div>
          </div>
        )}

        {tab === 'time' && (
          <div className="flex flex-col items-center">
            <p className="text-xs text-[#bfa98a] mb-4 text-center">
              撥動時辰輪盤調節天色（每次使用冷卻 10 分鐘）。調至白天將立即解除夜行符印，且不會跳過作物實際生長所需 120 分鐘。
            </p>
            <svg viewBox="0 0 180 180" className="w-48 h-48 mb-4">
              <circle cx="90" cy="90" r="82" fill="#14100c" stroke="#c49a5c" strokeWidth="2.5" />
              <circle cx="90" cy="90" r="64" fill="none" stroke="rgba(196,154,92,0.28)" strokeWidth="1" />
              {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => {
                const a = ((h / 24) * 360 - 90) * (Math.PI / 180);
                const tx = 90 + Math.cos(a) * 72;
                const ty = 90 + Math.sin(a) * 72 + 4;
                return (
                  <text key={h} x={tx} y={ty} textAnchor="middle" fill="#d9c39b" fontSize="10">
                    {h}時
                  </text>
                );
              })}
              <line x1="90" y1="90" x2={nx} y2={ny} stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
              <circle cx="90" cy="90" r="5" fill="#d9a74a" />
            </svg>

            <div className="w-full max-w-xs mb-4">
              <div className="flex justify-between text-xs mb-1">
                <span>指定時辰</span>
                <span className="font-bold text-[#fde68a] tabular-nums">
                  {String(dialHour).padStart(2, '0')}:00（{dialHour >= 19 || dialHour < 5 ? '夜晚' : '白日'}）
                </span>
              </div>
              <input
                aria-label="時辰輪盤調節"
                type="range"
                min={0}
                max={23}
                value={dialHour}
                onChange={(e) => setDialHour(Number(e.target.value))}
                className="w-full accent-[#d9a74a]"
              />
            </div>

            <button
              type="button"
              disabled={timeDialCooldown > 0}
              onClick={() => {
                const res = onApplyTime(dialHour);
                setTimeMsg(res.ok ? `已將天色流轉至 ${dialHour}:00` : res.reason || '無法調節');
              }}
              className="px-6 py-2.5 text-sm font-bold rounded bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] disabled:opacity-45 cursor-pointer"
            >
              {timeDialCooldown > 0
                ? `冷卻中（尚餘 ${Math.ceil(timeDialCooldown)} 秒）`
                : '確定調節天色'}
            </button>
            {timeMsg && <p className="mt-3 text-xs text-[#fde68a]">{timeMsg}</p>}
          </div>
        )}

        {tab === 'keys' && (
          <div className="space-y-2">
            <div className="flex justify-between items-center mb-3">
              <span className="text-xs text-[#bfa98a]">點擊右側按鍵後按下鍵盤任意鍵重新綁定</span>
              <button
                type="button"
                onClick={() => onKeyBindingsChange({ ...DEFAULT_KEY_BINDINGS })}
                className="px-2.5 py-1 text-xs bg-[#2c2218] border border-[#c49a5c]/40 rounded hover:bg-[#3d2f21] cursor-pointer"
              >
                恢復預設
              </button>
            </div>
            {(Object.keys(KEY_LABELS) as (keyof KeyBindings)[]).map((k) => (
              <div
                key={k}
                className="flex items-center justify-between py-1.5 border-b border-white/10"
              >
                <span className="text-xs">{KEY_LABELS[k]}</span>
                <button
                  type="button"
                  onClick={() => setRebindingKey(k)}
                  className={`px-3 py-1 text-xs rounded border tabular-nums cursor-pointer ${
                    rebindingKey === k
                      ? 'bg-[#8c241b] border-[#facc15] text-white'
                      : 'bg-[#261e16] border-white/20 text-[#fde68a] hover:border-[#d9a74a]'
                  }`}
                >
                  {rebindingKey === k ? '請按下新按鍵...' : keyBindings[k]}
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'graphics' && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between">
              <span>河水清澈狀況</span>
              <div className="flex gap-1">
                {(['low', 'medium', 'high'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onGraphicsChange({ ...graphicsSettings, waterClarity: lvl })}
                    className={`px-3 py-1 rounded cursor-pointer ${
                      graphicsSettings.waterClarity === lvl ? 'bg-[#d9a74a] text-[#1a120b] font-bold' : 'bg-[#261e16]'
                    }`}
                  >
                    {lvl === 'low' ? '渾濁' : lvl === 'medium' ? '適中' : '清澈'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span>樹葉精細程度</span>
              <div className="flex gap-1">
                {(['low', 'medium', 'high'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onGraphicsChange({ ...graphicsSettings, foliageDetail: lvl })}
                    className={`px-3 py-1 rounded cursor-pointer ${
                      graphicsSettings.foliageDetail === lvl ? 'bg-[#d9a74a] text-[#1a120b] font-bold' : 'bg-[#261e16]'
                    }`}
                  >
                    {lvl === 'low' ? '簡略' : lvl === 'medium' ? '標準' : '精細'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span>天空雲朵</span>
              <button
                type="button"
                onClick={() =>
                  onGraphicsChange({ ...graphicsSettings, cloudsEnabled: !graphicsSettings.cloudsEnabled })
                }
                className={`px-4 py-1 rounded cursor-pointer ${
                  graphicsSettings.cloudsEnabled ? 'bg-[#d9a74a] text-[#1a120b] font-bold' : 'bg-[#261e16]'
                }`}
              >
                {graphicsSettings.cloudsEnabled ? '顯示雲朵' : '關閉雲朵'}
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span>每秒幀數上限</span>
              <div className="flex gap-1">
                {([30, 60, 120] as const).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() => onGraphicsChange({ ...graphicsSettings, fpsLimit: fps })}
                    className={`px-3 py-1 rounded tabular-nums cursor-pointer ${
                      graphicsSettings.fpsLimit === fps ? 'bg-[#d9a74a] text-[#1a120b] font-bold' : 'bg-[#261e16]'
                    }`}
                  >
                    {fps} FPS
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="view-dist">視距範圍</label>
                <span className="tabular-nums text-[#fde68a]">{graphicsSettings.viewDistance} m</span>
              </div>
              <input
                id="view-dist"
                type="range"
                min={80}
                max={220}
                step={10}
                value={graphicsSettings.viewDistance}
                onChange={(e) =>
                  onGraphicsChange({ ...graphicsSettings, viewDistance: Number(e.target.value) })
                }
                className="w-full accent-[#d9a74a]"
              />
            </div>

            <div className="flex items-center justify-between">
              <span>陰影擬真程度</span>
              <div className="flex gap-1">
                {(['off', 'low', 'high'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onGraphicsChange({ ...graphicsSettings, shadowQuality: lvl })}
                    className={`px-3 py-1 rounded cursor-pointer ${
                      graphicsSettings.shadowQuality === lvl ? 'bg-[#d9a74a] text-[#1a120b] font-bold' : 'bg-[#261e16]'
                    }`}
                  >
                    {lvl === 'off' ? '關閉' : lvl === 'low' ? '柔和' : '擬真'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'friends' && (
          <div className="space-y-4">
            <div className="p-3 bg-[#14100c] border border-[#c49a5c]/40 rounded flex items-center justify-between">
              <div>
                <div className="text-[11px] text-[#bfa98a]">你的八碼 UID</div>
                <div className="text-lg font-bold tracking-widest text-[#fde68a] tabular-nums">{uid}</div>
              </div>
              <div className="text-[11px] text-[#a89b87] text-right max-w-[180px]">
                最多 4 人同遊；聯機時任務暫停，天氣天色以房主為準
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={8}
                placeholder="輸入好友八碼 UID..."
                value={friendUidInput}
                onChange={(e) => setFriendUidInput(e.target.value)}
                className="flex-1 px-3 py-2 bg-[#0f0c09] border border-[#6e5940] rounded text-xs text-[#f5efe2] tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  const res = onAddFriend(friendUidInput);
                  setFriendMsg(res.message);
                  if (res.ok) setFriendUidInput('');
                }}
                className="px-4 py-2 text-xs font-bold bg-[#d9a74a] text-[#1a120b] rounded cursor-pointer whitespace-nowrap"
              >
                添加好友
              </button>
            </div>
            {friendMsg && <p className="text-xs text-[#fde68a]">{friendMsg}</p>}

            <div className="space-y-2 pt-2">
              {friends.map((f) => (
                <div
                  key={f.uid}
                  className="p-3 bg-[#211a14] border border-white/10 rounded flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-bold text-[#f5efe2]">{f.name}</div>
                    <div className="text-[11px] text-[#b8a68e] tabular-nums">
                      UID {f.uid} · {f.region} · {f.online ? '在線' : '離線'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFriendMsg(onJoinFriend(f.uid))}
                    className="px-3 py-1.5 text-xs bg-[#8c241b] hover:bg-[#a62d22] text-white rounded cursor-pointer whitespace-nowrap"
                  >
                    申請進入世界
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
