import { useState, useEffect, useRef } from "react";
import { db } from "../lib/firebase";
import { ref, onValue, set, push, update, remove, get } from "firebase/database";

// ─── CONSTANTS ────────────────────────────────────────────────
const MY_NAME = ""; // ← 動的ログインに移行。AppのcurrentUser.nameを使用

// バージョン管理
const DATA_VERSION = "v2";

const STATUS_CONFIG = {
  募集中: { color: "text-emerald-400", bg: "bg-emerald-400/10 border-emerald-500/40", dot: "bg-emerald-400", pulse: true },
  対戦中: { color: "text-red-400",     bg: "bg-red-400/10 border-red-500/40",         dot: "bg-red-500",    pulse: true },
  投票中: { color: "text-amber-400",   bg: "bg-amber-400/10 border-amber-500/40",     dot: "bg-amber-400",  pulse: false },
  終了:   { color: "text-zinc-500",    bg: "bg-zinc-700/30 border-zinc-600/30",       dot: "bg-zinc-500",   pulse: false },
};

const TITLE_COLOR = {
  見習いレスバラー: "text-zinc-400",
  一般レスバラー:   "text-sky-400",
  中堅レスバラー:   "text-teal-400",
  上級レスバラー:   "text-violet-400",
  論客:             "text-orange-400",
  論破王:           "text-red-400",
  レスバ覇者:       "text-yellow-400",
};


// ─── TIMERS ───────────────────────────────────────────────────
// 終了部屋の自動消滅タイマー
// 本番用: 1800000 (30分)  テスト用: 10000 (10秒)
const ROOM_EXPIRE_MS = 120000; // 2分

// AI判定ローディング時間
// 本番用: 4000 (4秒)  テスト用: 2000 (2秒)
const AI_LOADING_MS = 3500;

// ─── USER DATA ────────────────────────────────────────────────
const USERS_INITIAL = {};

// ─── ROOMS ────────────────────────────────────────────────────
const ROOMS_INITIAL = [];

// ─── AI JUDGE DUMMY DATA ──────────────────────────────────────
const AI_JUDGE_DUMMY = {};

// ─── SHARED COMPONENTS ────────────────────────────────────────
function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-xs font-bold tracking-wider ${cfg.bg} ${cfg.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} ${cfg.pulse ? "animate-pulse" : ""}`} />
      {status}
    </span>
  );
}

// クリッカブルなユーザー名
function UserLink({ name, onNavigate, className = "" }) {
  return (
    <button
      onClick={e => { e.stopPropagation(); onNavigate("profile", name); }}
      className={`hover:text-orange-400 transition-colors underline-offset-2 hover:underline ${className}`}
    >
      {name}
    </button>
  );
}

// ─── AUTH MODAL ───────────────────────────────────────────────
function AuthModal({ onClose, onRegister }) {
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [bio, setBio] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!displayName.trim()) { setError("表示名を入力してください"); return; }
    if (!password.trim()) { setError("パスワードを入力してください"); return; }
    if (mode === "register" && password.length < 4) { setError("パスワードは4文字以上にしてください"); return; }
    setLoading(true);
    setError("");
    await onRegister({ name: displayName.trim(), bio: bio.trim(), password: password.trim(), isNew: mode === "register" }, setError);
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-sm bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div>
            <h2 className="font-black text-zinc-100 tracking-tight">⚔ RESBATTLE</h2>
            <p className="text-xs text-zinc-500 mt-0.5">{mode === "login" ? "表示名でログイン" : "新規アカウント作成"}</p>
          </div>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 transition-colors text-xl leading-none">×</button>
        </div>
        {/* ログイン/新規登録タブ */}
        <div className="flex border-b border-zinc-800">
          {[["login", "ログイン"], ["register", "新規登録"]].map(([m, label]) => (
            <button key={m} onClick={() => { setMode(m); setError(""); }}
              className={`flex-1 py-2.5 text-sm font-bold transition-colors ${mode === m ? "text-orange-400 border-b-2 border-orange-500" : "text-zinc-500 hover:text-zinc-300"}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="px-5 py-5 space-y-4">
          <div>
            <label className="block text-xs text-zinc-500 font-mono uppercase tracking-widest mb-1.5">
              表示名 <span className="text-red-400">*</span>
            </label>
            <input
              value={displayName}
              onChange={e => { setDisplayName(e.target.value); setError(""); }}
              onKeyDown={e => e.key === "Enter" && handleSubmit()}
              placeholder="例: 闇の論客"
              maxLength={20}
              autoFocus
              className={`w-full bg-zinc-800 border rounded px-3 py-2.5 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none transition-colors ${error ? "border-red-500/60" : "border-zinc-700 focus:border-orange-500/60"}`}
            />
            {error && <p className="text-xs text-red-400 mt-1">{error}</p>}
            <p className="text-xs text-zinc-600 mt-1 text-right">{displayName.length} / 20</p>
          </div>
          <div>
            <label className="block text-xs text-zinc-500 font-mono uppercase tracking-widest mb-1.5">
              パスワード <span className="text-red-400">*</span>
            </label>
            <input
              type="password"
              value={password}
              onChange={e => { setPassword(e.target.value); setError(""); }}
              onKeyDown={e => e.key === "Enter" && handleSubmit()}
              placeholder="4文字以上"
              maxLength={30}
              className={`w-full bg-zinc-800 border rounded px-3 py-2.5 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none transition-colors ${error ? "border-red-500/60" : "border-zinc-700 focus:border-orange-500/60"}`}
            />
          </div>
          {mode === "register" && (
            <div>
              <label className="block text-xs text-zinc-500 font-mono uppercase tracking-widest mb-1.5">
                一言プロフィール <span className="text-zinc-600">（任意）</span>
              </label>
              <input
                value={bio}
                onChange={e => setBio(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleSubmit()}
                placeholder="例: 短文戦歓迎"
                maxLength={40}
                className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-2.5 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-orange-500/60 transition-colors"
              />
            </div>
          )}
        </div>
        <div className="px-5 pb-5">
          <button
            onClick={handleSubmit}
            disabled={!displayName.trim() || !password.trim() || loading}
            className={`w-full py-2.5 rounded font-black text-sm transition-all tracking-wide ${displayName.trim() && password.trim() && !loading ? "bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-900/30" : "bg-zinc-700 text-zinc-500 cursor-not-allowed"}`}
          >
            {loading ? "処理中..." : mode === "login" ? "ログイン" : "登録する"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── PROFILE PAGE ─────────────────────────────────────────────
function ProfilePage({ userName, users, currentUser, onUpdateUser, onNavigate, onBack }) {
  const user = users[userName];
  const isSelf = !!currentUser && (userName === currentUser.name);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(user?.name || "");
  const [editBio, setEditBio] = useState(user?.bio || "");

  if (!user) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center" style={{ fontFamily: "'Noto Sans JP', 'DM Mono', monospace" }}>
        <div className="text-center">
          <p className="text-zinc-500 mb-4">ユーザーが見つかりません</p>
          <button onClick={onBack} className="text-orange-400 hover:text-orange-300 text-sm">← 戻る</button>
        </div>
      </div>
    );
  }

  const handleSave = () => {
    onUpdateUser(userName, { name: editName.trim() || user.name, bio: editBio });
    setEditing(false);
  };

  const resultColor = { 勝利: "text-emerald-400", 敗北: "text-red-400", 引分: "text-zinc-400" };
  const resultBg   = { 勝利: "bg-emerald-400/10 border-emerald-500/30", 敗北: "bg-red-400/10 border-red-500/30", 引分: "bg-zinc-700/20 border-zinc-600/30" };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100" style={{ fontFamily: "'Noto Sans JP', 'DM Mono', monospace" }}>
      {/* Header */}
      <header className="border-b border-zinc-800 bg-zinc-900/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-2xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
          <button onClick={onBack} className="flex items-center gap-1.5 text-zinc-400 hover:text-orange-400 transition-colors text-sm">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            戻る
          </button>
          <span className="text-orange-500 font-black tracking-tighter">⚔ RESBATTLE</span>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">

        {/* プレイヤーカード */}
        <div className="relative border border-zinc-700 rounded-xl bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-800/50 overflow-hidden">
          {/* 装飾ライン */}
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-orange-500/60 to-transparent" />
          <div className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                {/* アバター + 名前 */}
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-12 h-12 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xl font-black text-orange-400 shrink-0">
                    {user.name.charAt(0)}
                  </div>
                  <div>
                    <h1 className="text-xl font-black text-zinc-100 tracking-tight">{user.name}</h1>
                    {isSelf && <span className="text-xs text-orange-500 font-bold font-mono">— あなた</span>}
                  </div>
                </div>
                {/* 一言 */}
                <p className="text-sm text-zinc-400 italic mb-3">「{user.bio || "一言なし"}」</p>
                {/* 称号 */}
                <div className={`inline-flex items-center gap-1 text-sm font-bold ${TITLE_COLOR[user.title] || "text-zinc-400"}`}>
                  ◆ {user.title}
                </div>
              </div>
              {/* 編集ボタン */}
              {isSelf && !editing && (
                <button
                  onClick={() => { setEditName(user.name); setEditBio(user.bio); setEditing(true); }}
                  className="shrink-0 px-3 py-1.5 border border-zinc-600 hover:border-orange-500/60 text-zinc-400 hover:text-orange-400 text-xs font-bold rounded transition-all"
                >
                  プロフィール編集
                </button>
              )}
            </div>

            {/* 編集フォーム */}
            {editing && (
              <div className="mt-4 pt-4 border-t border-zinc-700 space-y-3">
                <div>
                  <label className="block text-xs text-zinc-500 font-mono mb-1">表示名</label>
                  <input
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    maxLength={20}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-orange-500/60 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-500 font-mono mb-1">一言</label>
                  <input
                    value={editBio}
                    onChange={e => setEditBio(e.target.value)}
                    maxLength={40}
                    className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-orange-500/60 transition-colors"
                  />
                </div>
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setEditing(false)} className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors">キャンセル</button>
                  <button onClick={handleSave} className="px-4 py-1.5 bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold rounded transition-colors">保存</button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 戦績カード */}
        <div className="border border-zinc-800 rounded-xl bg-zinc-900/60 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-800">
            <p className="text-xs text-zinc-500 uppercase tracking-widest font-mono">STATS</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-zinc-800">
            {[
              { label: "勝率", value: `${user.winRate}%`, color: "text-orange-400" },
              { label: "戦績", value: `${user.wins}勝 ${user.losses}敗`, color: "text-zinc-100" },
              { label: "総対戦数", value: `${user.total}戦`, color: "text-zinc-100" },
              { label: "逃亡率", value: `${user.fleeRate}%`, color: user.fleeRate > 5 ? "text-red-400" : "text-zinc-400" },
            ].map(s => (
              <div key={s.label} className="px-4 py-4 text-center">
                <div className="text-xs text-zinc-500 font-mono mb-1">{s.label}</div>
                <div className={`text-lg font-black ${s.color}`}>{s.value}</div>
              </div>
            ))}
          </div>
          {/* 勝率バー */}
          <div className="px-4 pb-4">
            <div className="flex justify-between text-xs text-zinc-600 mb-1">
              <span>勝率</span>
              <span>{user.winRate}%</span>
            </div>
            <div className="w-full bg-zinc-800 rounded-full h-1.5 overflow-hidden">
              <div
                className="h-1.5 rounded-full bg-gradient-to-r from-orange-600 to-orange-400 transition-all"
                style={{ width: `${user.winRate}%` }}
              />
            </div>
          </div>
        </div>

        {/* 最近の対戦履歴 */}
        <div className="border border-zinc-800 rounded-xl bg-zinc-900/60 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-800">
            <p className="text-xs text-zinc-500 uppercase tracking-widest font-mono">RECENT BATTLES</p>
          </div>
          <div className="divide-y divide-zinc-800">
            {(user.history || []).map((h, i) => (
              <div key={i} className="px-4 py-3 flex items-center gap-3">
                <span className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded border ${resultBg[h.result]} ${resultColor[h.result]}`}>
                  {h.result}
                </span>
                <div className="flex-1 min-w-0">
                  <span className="text-xs text-zinc-500">vs </span>
                  <UserLink name={h.opponent} onNavigate={onNavigate} className="text-sm font-bold text-zinc-200" />
                </div>
                <span className="text-xs text-zinc-600 truncate hidden sm:block">{h.topic}</span>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── ROOM ROW ─────────────────────────────────────────────────
function RoomRow({ room, onEnterRoom, onNavigate, currentUser }) {
  const isEnded = room.status === "終了";
  return (
    <div
      className={`group relative border-b border-zinc-800 transition-all duration-150 bg-zinc-900/40 ${isEnded ? "opacity-50" : "hover:bg-zinc-800/60 cursor-pointer"}`}
      style={{ borderLeft: "3px solid transparent" }}
      onMouseEnter={e => { if (!isEnded) e.currentTarget.style.borderLeft = "3px solid #f97316"; }}
      onMouseLeave={e => { e.currentTarget.style.borderLeft = "3px solid transparent"; }}
      onClick={() => onEnterRoom(room)}
    >
      <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <StatusBadge status={room.status} />
          {room.status === "募集中" && room.playerA?.name === currentUser?.name && (
            <span className="text-xs text-zinc-500 font-mono shrink-0">🏠 自分の部屋</span>
          )}
          <span className="font-bold text-zinc-100 truncate text-sm sm:text-base tracking-tight group-hover:text-orange-300 transition-colors">
            {room.title}
          </span>
          {room.status === "終了" && room.winner && (
            <span className="text-xs text-zinc-500 shrink-0">
              勝者: {room.winner === "A" ? room.playerA.name : room.playerB?.name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-xs sm:text-sm shrink-0">
          <UserLink name={room.playerA.name} onNavigate={onNavigate} className="text-zinc-200 font-semibold text-xs sm:text-sm" />
          <span className="text-zinc-600 font-bold">vs</span>
          {room.playerB
            ? <UserLink name={room.playerB.name} onNavigate={onNavigate} className="text-zinc-200 font-semibold text-xs sm:text-sm" />
            : <span className="text-zinc-600 italic text-xs sm:text-sm">参加待ち</span>
          }
        </div>
        <div className="flex items-center gap-3 text-xs text-zinc-500 shrink-0">
          <span className="flex items-center gap-1">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            {room.viewers}人
          </span>
          <span className="hidden sm:inline text-zinc-700">|</span>
          <span className="hidden sm:inline">{room.turns}T / {room.chars}字 / {room.seconds}秒</span>
          {room.judgeMode === "AI判定" && (
            <span className="hidden sm:inline text-xs font-bold text-violet-400 bg-violet-400/10 border border-violet-500/30 rounded px-1.5 py-0.5">🤖 AI</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── CREATE ROOM MODAL ────────────────────────────────────────
function CreateRoomModal({ onClose, onCreate, currentUser }) {
  const [title, setTitle] = useState("");
  const [turns, setTurns] = useState(5);
  const [chars, setChars] = useState(80);
  const [seconds, setSeconds] = useState(30);
  const [judgeMode, setJudgeMode] = useState("観覧者投票");

  const handleSubmit = () => {
    if (!title.trim()) return;
    onCreate({ title: title.trim(), turns, chars, seconds, judgeMode });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <h2 className="font-black text-zinc-100 tracking-tight">⚔ 部屋を作る</h2>
          <button onClick={onClose} className="text-zinc-500 hover:text-zinc-300 transition-colors text-xl leading-none">×</button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs text-zinc-500 font-mono uppercase tracking-widest mb-1.5">
              お題 / 部屋名 <span className="text-red-400">*</span>
            </label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="例: AIは人類の敵か？"
              maxLength={40}
              className="w-full bg-zinc-800 border border-zinc-700 rounded px-3 py-2 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-orange-500/60 transition-colors"
            />
            <p className="text-xs text-zinc-600 mt-1 text-right">{title.length} / 40字</p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "ターン数", val: turns, set: setTurns, opts: [3,5,7,10], fmt: n => `${n}T` },
              { label: "文字制限", val: chars, set: setChars, opts: [30,60,80,120,200], fmt: n => `${n}字` },
              { label: "制限時間", val: seconds, set: setSeconds, opts: [10,20,30,45,60,120], fmt: n => `${n}秒` },
            ].map(({ label, val, set, opts, fmt }) => (
              <div key={label}>
                <label className="block text-xs text-zinc-500 font-mono uppercase tracking-widest mb-1.5">{label}</label>
                <select value={val} onChange={e => set(Number(e.target.value))} className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-2 text-sm text-zinc-200 focus:outline-none focus:border-orange-500/60">
                  {opts.map(n => <option key={n} value={n}>{fmt(n)}</option>)}
                </select>
              </div>
            ))}
          </div>
          {/* 判定方式 */}
          <div>
            <label className="block text-xs text-zinc-500 font-mono uppercase tracking-widest mb-1.5">勝敗判定方法</label>
            <div className="grid grid-cols-2 gap-2">
              {["観覧者投票", "AI判定"].map(mode => (
                <button
                  key={mode}
                  onClick={() => setJudgeMode(mode)}
                  className={`py-2.5 px-3 rounded-lg border text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                    judgeMode === mode
                      ? mode === "AI判定"
                        ? "bg-violet-600/20 border-violet-500/60 text-violet-300"
                        : "bg-orange-600/20 border-orange-500/60 text-orange-300"
                      : "bg-zinc-800 border-zinc-700 text-zinc-500 hover:border-zinc-600 hover:text-zinc-300"
                  }`}
                >
                  <span>{mode === "AI判定" ? "🤖" : "👥"}</span>
                  {mode}
                </button>
              ))}
            </div>
            {judgeMode === "AI判定" && (
              <p className="text-xs text-zinc-600 mt-1.5">対戦終了後、AIが全ログをもとに勝者・スコア・ベストレスを判定します</p>
            )}
          </div>

          <div className="bg-zinc-800/40 border border-zinc-700/50 rounded-lg px-4 py-3">
            <p className="text-xs text-zinc-500 font-mono mb-1.5">プレビュー</p>
            <p className="text-sm font-bold text-zinc-200 mb-1">{title || "（お題未入力）"}</p>
            <p className="text-xs text-zinc-500">{currentUser?.name || "あなた"} vs 参加待ち　{turns}T / {chars}字 / {seconds}秒　判定: {judgeMode}</p>
          </div>
        </div>
        <div className="px-5 py-4 border-t border-zinc-800 flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-zinc-400 hover:text-zinc-200 transition-colors">キャンセル</button>
          <button
            onClick={handleSubmit}
            disabled={!title.trim()}
            className={`px-5 py-2 rounded font-bold text-sm transition-all ${title.trim() ? "bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-900/30" : "bg-zinc-700 text-zinc-500 cursor-not-allowed"}`}
          >
            部屋を作成する
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── LOBBY PAGE ───────────────────────────────────────────────
function LobbyPage({ users, currentUser, onEnterRoom, onNavigate, onRoomExpire, expiredRoomIds = new Set(), onShowAuth, onLogout, rooms, archivedRooms = [], onCreateRoom }) {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);

  // expiredを除いた有効な部屋だけカウント
  const activeRooms = rooms.filter(r => !expiredRoomIds?.has(r.id));

  const counts = {
    all:        activeRooms.length,
    recruiting: activeRooms.filter(r => r.status === "募集中").length,
    battling:   activeRooms.filter(r => r.status === "対戦中").length,
    voting:     activeRooms.filter(r => r.status === "投票中").length,
    finished:   archivedRooms.length,
  };

  const baseRooms = filter === "finished" ? archivedRooms : activeRooms;
  const filtered = baseRooms.filter(r => {
    if (filter === "recruiting" && r.status !== "募集中") return false;
    if (filter === "battling"   && r.status !== "対戦中") return false;
    if (filter === "voting"     && r.status !== "投票中") return false;
    if (search && !r.title?.includes(search) && !r.playerA?.name?.includes(search) && !(r.playerB?.name?.includes(search))) return false;
    return true;
  });

  const handleCreate = ({ title, turns, chars, seconds, judgeMode }) => {
    if (!currentUser) { onShowAuth(); return; }
    const myData = users[currentUser.name] || currentUser;
    const newRoom = {
      id: Date.now(), title,
      playerA: myData,
      playerB: null,
      status: "募集中", viewers: 0, turns, chars, seconds, judgeMode, currentTurn: 0,
      jeerLogs: [], logs: [],
    };
    onCreateRoom(newRoom);
    setShowModal(false);  // モーダルを閉じる
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100" style={{ fontFamily: "'Noto Sans JP', 'DM Mono', monospace" }}>
      <header className="border-b border-zinc-800 bg-zinc-900/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-orange-500 font-black text-xl tracking-tighter">⚔ RESBATTLE</span>
            <span className="hidden sm:inline text-zinc-600 text-xs font-mono">v0.1 BETA</span>
          </div>
          <div className="flex items-center gap-2">
            {currentUser ? (
              <>
                <span className="text-xs text-zinc-500">ログイン中: </span>
                <UserLink name={currentUser.name} onNavigate={onNavigate} className="text-xs font-bold text-orange-400" />
                <span className={`text-xs text-zinc-600 border border-zinc-700 rounded px-1.5 py-0.5 ${TITLE_COLOR[users[currentUser.name]?.title] || "text-zinc-400"}`}>
                  {users[currentUser.name]?.title || "見習い"}
                </span>
                <button onClick={onLogout} className="text-xs text-zinc-600 hover:text-zinc-400 transition-colors ml-1">ログアウト</button>
              </>
            ) : (
              <button
                onClick={onShowAuth}
                className="px-3 py-1.5 bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold rounded transition-colors"
              >
                新規登録 / ログイン
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-6">
        <div className="mb-6 relative overflow-hidden rounded-lg border border-zinc-800 bg-gradient-to-r from-zinc-900 via-zinc-900 to-orange-950/30 p-5">
          <div className="absolute right-4 top-1/2 -translate-y-1/2 text-6xl opacity-10 select-none">⚔</div>
          <h1 className="text-xl font-black tracking-tight text-zinc-100 mb-1">レスバトルロビー</h1>
          <div className="mt-3 flex gap-2 flex-wrap">
            <div className="text-xs font-mono bg-zinc-800 rounded px-2 py-1 text-zinc-400">
              稼働部屋: <span className="text-orange-400 font-bold">{activeRooms.filter(r => r.status !== "終了").length}</span>
            </div>
            <div className="text-xs font-mono bg-zinc-800 rounded px-2 py-1 text-zinc-400">
              対戦中: <span className="text-red-400 font-bold">{counts.battling}</span>
            </div>
            <div className="text-xs font-mono bg-zinc-800 rounded px-2 py-1 text-zinc-400">
              募集中: <span className="text-emerald-400 font-bold">{counts.recruiting}</span>
            </div>
          </div>
        </div>

        <div className="mb-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="部屋名・プレイヤーで検索..."
              className="w-full pl-9 pr-3 py-2 bg-zinc-800 border border-zinc-700 rounded text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-orange-500/60 transition-colors"
            />
          </div>
          <div className="flex gap-1 bg-zinc-800 rounded p-1 shrink-0 flex-wrap">
            {[["all", "すべて"], ["recruiting", "募集中"], ["battling", "対戦中"], ["voting", "投票中"], ["finished", "終了"]].map(([val, label]) => (
              <button
                key={val}
                onClick={() => setFilter(val)}
                className={`px-3 py-1 rounded text-xs font-bold transition-all ${filter === val ? "bg-orange-600 text-white" : "text-zinc-400 hover:text-zinc-200"}`}
              >
                {label} <span className={filter === val ? "text-orange-200" : "text-zinc-600"}>{counts[val] ?? 0}</span>
              </button>
            ))}
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-orange-600 hover:bg-orange-500 text-white font-bold text-sm rounded transition-colors shrink-0 shadow-lg shadow-orange-900/30"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            部屋を作る
          </button>
        </div>

        {showModal && <CreateRoomModal onClose={() => setShowModal(false)} onCreate={handleCreate} currentUser={currentUser} />}

        <div className="border border-zinc-800 rounded-lg overflow-hidden">
          <div className="bg-zinc-900 border-b border-zinc-800 px-4 py-2 hidden sm:flex items-center gap-4 text-xs font-bold text-zinc-500 uppercase tracking-widest">
            <span className="flex-1">状態 / タイトル</span>
            <span className="w-48">プレイヤー</span>
            <span className="w-32 text-right">観覧者 / ルール</span>
          </div>
          {filtered.length === 0
            ? <div className="py-12 text-center text-zinc-600 text-sm">条件に合う部屋はありません</div>
            : filtered.map(room => (
                <RoomRow key={room.id} room={room} onEnterRoom={onEnterRoom} onNavigate={onNavigate} currentUser={currentUser} />
              ))
          }
        </div>
        <p className="mt-3 text-center text-xs text-zinc-700">ユーザー名クリックでプロフィール表示 • 同時参加は1試合まで</p>

        {/* 勝率ランキング */}
        <div className="mt-8">
          <WinRateRanking users={users} currentUser={currentUser} onNavigate={onNavigate} />
        </div>
      </div>
    </div>
  );
}

// ─── WIN RATE RANKING ────────────────────────────────────────
function WinRateRanking({ users, currentUser, onNavigate }) {
  // 総対戦数3以上のユーザーを勝率降順でトップ10
  const ranked = Object.values(users)
    .filter(u => u.total >= 3)
    .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins)
    .slice(0, 10);

  const RANK_STYLE = [
    { medal: "🥇", color: "text-yellow-400", border: "border-yellow-500/40", bg: "bg-yellow-500/5" },
    { medal: "🥈", color: "text-zinc-300",   border: "border-zinc-500/40",   bg: "bg-zinc-700/10" },
    { medal: "🥉", color: "text-amber-600",  border: "border-amber-700/40",  bg: "bg-amber-900/10" },
  ];

  return (
    <div className="border border-zinc-800 rounded-xl overflow-hidden">
      {/* ヘッダー */}
      <div className="px-4 py-3 bg-gradient-to-r from-zinc-900 to-zinc-800/60 border-b border-zinc-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-base">🏆</span>
          <span className="text-xs font-black text-zinc-300 uppercase tracking-widest font-mono">WIN RATE RANKING</span>
        </div>
        <span className="text-xs text-zinc-600 font-mono">3戦以上</span>
      </div>

      {ranked.length === 0 ? (
        <div className="py-8 text-center text-zinc-600 text-sm">まだランキングデータがありません</div>
      ) : (
        <div className="divide-y divide-zinc-800/60">
          {ranked.map((user, i) => {
            const rank = i + 1;
            const style = RANK_STYLE[i] || { medal: `${rank}`, color: "text-zinc-500", border: "border-zinc-800/60", bg: "" };
            const isMe = currentUser?.name === user.name;

            return (
              <div
                key={user.name}
                className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-zinc-800/30 ${style.bg} ${isMe ? "ring-1 ring-inset ring-orange-500/30" : ""}`}
              >
                {/* 順位 */}
                <div className={`w-8 text-center font-black text-sm shrink-0 ${style.color}`}>
                  {rank <= 3 ? style.medal : <span className="text-zinc-600 font-mono">{rank}</span>}
                </div>

                {/* ユーザー名・称号 */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <UserLink
                      name={user.name}
                      onNavigate={onNavigate}
                      className={`font-bold text-sm truncate ${rank === 1 ? "text-yellow-300" : "text-zinc-100"}`}
                    />
                    {isMe && <span className="text-xs text-orange-400 font-bold shrink-0">← YOU</span>}
                  </div>
                  <div className={`text-xs font-bold mt-0.5 ${TITLE_COLOR[user.title] || "text-zinc-500"}`}>
                    ◆ {user.title}
                  </div>
                </div>

                {/* 勝率バー + 数値 */}
                <div className="w-28 shrink-0">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-xs text-zinc-500">{user.wins}勝{user.losses}敗</span>
                    <span className={`text-sm font-black ${rank === 1 ? "text-yellow-400" : rank <= 3 ? style.color : "text-zinc-200"}`}>
                      {user.winRate}%
                    </span>
                  </div>
                  <div className="w-full bg-zinc-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-1.5 rounded-full transition-all duration-700 ${
                        rank === 1 ? "bg-gradient-to-r from-yellow-500 to-yellow-300" :
                        rank === 2 ? "bg-gradient-to-r from-zinc-400 to-zinc-300" :
                        rank === 3 ? "bg-gradient-to-r from-amber-700 to-amber-500" :
                        "bg-gradient-to-r from-orange-700 to-orange-500"
                      }`}
                      style={{ width: `${user.winRate}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── AI JUDGE RESULT ─────────────────────────────────────────
function AIJudgeResult({ result, pA, pB, onNavigate }) {
  const METRICS = ["論理性", "反論力", "一貫性", "説得力", "読みやすさ"];
  const winnerPlayer = result.winner === "A" ? pA : pB;

  const ScoreBar = ({ score }) => (
    <div className="flex items-center gap-2">
      <div className="flex-1 bg-zinc-800 rounded-full h-1.5 overflow-hidden">
        <div
          className="h-1.5 rounded-full bg-gradient-to-r from-violet-600 to-violet-400 transition-all"
          style={{ width: `${score * 10}%` }}
        />
      </div>
      <span className="text-xs font-bold text-zinc-200 w-4 text-right">{score}</span>
    </div>
  );

  return (
    <div className="border border-violet-500/40 rounded-xl bg-violet-950/20 overflow-hidden">
      {/* ヘッダー */}
      <div className="px-4 py-3 border-b border-violet-500/30 bg-violet-900/20 flex items-center gap-2">
        <span className="text-lg">🤖</span>
        <span className="text-sm font-black text-violet-300 uppercase tracking-widest font-mono">AI JUDGMENT</span>
      </div>

      <div className="p-4 space-y-5">
        {/* 勝者 */}
        <div className="text-center py-3 border border-violet-500/20 rounded-lg bg-violet-900/10">
          <p className="text-xs text-violet-400 font-mono mb-1 uppercase tracking-widest">WINNER</p>
          <div className="flex items-center justify-center gap-2">
            <span className="text-2xl font-black text-zinc-100">
              <UserLink name={winnerPlayer.name} onNavigate={onNavigate} className="text-2xl font-black text-violet-200 hover:text-violet-100" />
            </span>
            <span className="text-yellow-400 text-xl">👑</span>
          </div>
        </div>

        {/* 判定理由 */}
        <div>
          <p className="text-xs text-zinc-500 font-mono uppercase tracking-widest mb-2">判定理由</p>
          <p className="text-sm text-zinc-300 leading-relaxed border-l-2 border-violet-500/50 pl-3">{result.reason}</p>
        </div>

        {/* スコア比較 */}
        <div>
          <p className="text-xs text-zinc-500 font-mono uppercase tracking-widest mb-3">SCORE</p>
          <div className="grid grid-cols-2 gap-4">
            {[
              { p: pA, side: "A", scores: result.scores.A, color: "text-blue-400", isWinner: result.winner === "A" },
              { p: pB, side: "B", scores: result.scores.B, color: "text-red-400",  isWinner: result.winner === "B" },
            ].map(({ p, side, scores, color, isWinner }) => (
              <div key={side} className={`rounded-lg border p-3 ${isWinner ? "border-violet-500/50 bg-violet-900/10" : "border-zinc-700/50 bg-zinc-800/30"}`}>
                <div className="flex items-center gap-1.5 mb-3">
                  <span className={`text-xs font-black font-mono ${color}`}>[{side}]</span>
                  <UserLink name={p.name} onNavigate={onNavigate} className={`text-xs font-bold ${isWinner ? "text-violet-200" : "text-zinc-300"} truncate`} />
                  {isWinner && <span className="text-xs">👑</span>}
                </div>
                <div className="space-y-2">
                  {METRICS.map(m => (
                    <div key={m}>
                      <div className="flex justify-between text-xs mb-0.5">
                        <span className="text-zinc-500">{m}</span>
                      </div>
                      <ScoreBar score={scores[m]} />
                    </div>
                  ))}
                </div>
                <div className="mt-2 pt-2 border-t border-zinc-700/50 flex justify-between text-xs">
                  <span className="text-zinc-500">合計</span>
                  <span className={`font-black ${isWinner ? "text-violet-300" : "text-zinc-400"}`}>
                    {Object.values(scores).reduce((a, b) => a + b, 0)} / 50
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ベストレス */}
        <div>
          <p className="text-xs text-zinc-500 font-mono uppercase tracking-widest mb-2">BEST REPLY</p>
          <div className="border border-amber-500/30 rounded-lg bg-amber-950/20 px-4 py-3">
            <p className="text-xs text-amber-500 font-bold mb-1">
              ⭐ {result.bestReplyPlayer === "A" ? pA.name : pB.name}
            </p>
            <p className="text-sm text-zinc-200 italic">「{result.bestReply}」</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── BATTLE PAGE ──────────────────────────────────────────────
function BattlePage({ room, onBack, onNavigate, onRoomExpire, onWinnerDecided, onUpdateRoom, users, currentUser, onShowAuth }) {
  const [input, setInput] = useState("");
  const [jeerInput, setJeerInput] = useState("");
  const [jeers, setJeers] = useState(room.jeerLogs || []);
  const [logs, setLogs] = useState(room.logs || []);  // ← ローカルstateに引き上げ
  const logsEndRef = useRef(null);
  const maxChars = room.chars;

  // AI判定ステート: "idle" | "loading" | "done"
  const [aiPhase, setAiPhase] = useState(
    room.judgeMode === "AI判定" && (room.status === "終了" || room.status === "投票中")
      ? "done"   // ダミーデータ付き既存部屋は即done
      : "idle"
  );
  const [aiResult, setAiResult] = useState(
    room.aiResult || (room.judgeMode === "AI判定" && AI_JUDGE_DUMMY[room.id] ? AI_JUDGE_DUMMY[room.id] : null)
  );

  // 対戦終了シミュレーション用ステート（デモボタン）
  const [battleStatus, setBattleStatus] = useState(room.status);
  const expireTimerRef = useRef(null);
  const loadTimerRef  = useRef(null);

  // 挑戦参加：B枠を自分で埋める
  const [playerB, setPlayerB] = useState(room.playerB);


  // 投票ステート（room.votesがあれば復元、なければ0スタート）
  const [votes, setVotes] = useState(room.votes || { A: 0, B: 0 });
  const [myVote, setMyVote] = useState(null); // 再入室時はリセット（完全防止にはサーバーが必要）
  const [voteWinner, setVoteWinner] = useState(room.voteWinner || null);

  // タイムアウト決着: null=通常, "A"/"B"=タイムアウト時の勝者スロット
  const [timeoutWinner, setTimeoutWinner] = useState(room.timeoutWinner || null);

  // users stateから最新データを参照（勝率がリアルタイムで反映される）
  // room.playerA.name をキーに users を引く。見つからなければ room のスナップショットを fallback
  const pA = (users && room.playerA?.name && users[room.playerA.name]) || room.playerA;
  const pB = (users && playerB?.name && users[playerB.name]) || playerB;

  const myName = currentUser?.name || "";
  const isParticipant = !!myName && (room.playerA?.name === myName || pB?.name === myName);
  const mySlot = room.playerA?.name === myName ? "A" : pB?.name === myName ? "B" : null;
  // currentTurnは0ベース: 0,2,4...=Aのターン / 1,3,5...=Bのターン
  // ただし挑戦直後(playerBが自分)は currentTurn が room 固定値なので
  // battleStatus を見て判定する
  const [turnCount, setTurnCount] = useState(room.currentTurn ?? 0);
  // firstSlot: 先攻スロット ("A" or "B")。挑戦時にランダム決定
  const [firstSlot, setFirstSlot] = useState(room.firstSlot || "A");

  // 現在のターン保持スロット: 偶数=先攻, 奇数=後攻
  const currentTurnSlot = turnCount % 2 === 0 ? firstSlot : (firstSlot === "A" ? "B" : "A");
  const currentTurnPlayer = currentTurnSlot === "A" ? pA : pB;

  const isMyTurn = isParticipant && battleStatus === "対戦中" && mySlot === currentTurnSlot;

  // ── ターンタイマー（残り秒数）
  // room.timeLeftがあれば復元（再入室対応）、なければroom.secondsで初期化
  const [timeLeft, setTimeLeft] = useState(room.timeLeft ?? room.seconds);
  const turnTimerRef = useRef(null);

  // finalizeVote / doTimeout をrefで保持（クロージャ問題回避）
  const finalizeVoteRef = useRef(null);
  const doTimeoutRef = useRef(null);
  useEffect(() => {
    finalizeVoteRef.current = finalizeVote;
    doTimeoutRef.current = () => {
      const loserSlot  = currentTurnSlot;
      const winnerSlot = loserSlot === "A" ? "B" : "A";
      setTimeoutWinner(winnerSlot);
      setBattleStatus("終了");
      notifyWinner(winnerSlot);
      onUpdateRoom?.(room.id, { status: "終了", winner: winnerSlot, timeoutWinner: winnerSlot });
      startExpireTimer();
    };
  });

  // 【useEffect A】純粋なカウントダウン専用 — 副作用を一切含まない
  useEffect(() => {
    const clear = () => {
      if (turnTimerRef.current) {
        clearInterval(turnTimerRef.current);
        turnTimerRef.current = null;
      }
    };

    if (battleStatus !== "対戦中") {
      clear();
      setTimeLeft(room.seconds);
      return;
    }

    // ターンが変わるたびにリセットして再スタート
    setTimeLeft(room.seconds);
    turnTimerRef.current = setInterval(() => {
      setTimeLeft(prev => Math.max(0, prev - 1));
    }, 1000);

    return clear;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battleStatus, turnCount, room.id]);

  // 【useEffect B】0秒監視専用 — タイムアウト判定のみ
  useEffect(() => {
    if (timeLeft !== 0 || battleStatus !== "対戦中") return;
    doTimeoutRef.current?.();
  }, [timeLeft, battleStatus]);

  // 勝者確定ヘルパー（勝率・履歴を更新してコールバックを呼ぶ）
  const notifyWinner = (winnerSide) => {
    const winner = winnerSide === "A" ? pA : pB;
    const loser  = winnerSide === "A" ? pB : pA;
    if (!winner || !loser) return;
    if (onWinnerDecided) {
      onWinnerDecided(winner.name, "win",  loser.name,  room.title);
      onWinnerDecided(loser.name,  "lose", winner.name, room.title);
    }
  };

  // 挑戦ハンドラ：即座に対戦開始（先攻をランダム決定）
  const handleChallenge = () => {
    if (!currentUser) { onShowAuth?.(); return; }
    // 自分がAの部屋には入れない
    if (room.playerA?.name === currentUser.name) return;
    const myData = (users && users[currentUser.name]) || currentUser;
    const decided = Math.random() < 0.5 ? "A" : "B";
    setPlayerB(myData);
    setFirstSlot(decided);
    setBattleStatus("対戦中");
    onUpdateRoom?.(room.id, { status: "対戦中", playerB: myData, firstSlot: decided });
  };

  // 投票ハンドラ（対戦者本人は投票不可）
  const handleVote = (side) => {
    if (myVote || isParticipant) return;
    setMyVote(side);
    setVotes(prev => {
      const updated = { ...prev, [side]: prev[side] + 1 };
      onUpdateRoom?.(room.id, { votes: updated });
      return updated;
    });
  };

  // 投票締め切り → 勝者確定
  const finalizeVote = (currentVotes) => {
    const { A, B } = currentVotes;
    if (A === 0 && B === 0) {
      setVoteWinner("draw");
      onUpdateRoom?.(room.id, { voteWinner: "draw" });
      return;
    }
    const winner = A > B ? "A" : B > A ? "B" : "draw";
    setVoteWinner(winner);
    onUpdateRoom?.(room.id, { voteWinner: winner });
    if (winner !== "draw") notifyWinner(winner);
  };

  useEffect(() => { logsEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);

  // ── Firebase: roomのリアルタイム購読（観覧者含む全員が同期）
  useEffect(() => {
    const roomRef = ref(db, `rooms/${room.id}`);
    const unsub = onValue(roomRef, (snap) => {
      const data = snap.val();
      if (!data) return;
      // logs/jeers/status/playerB/votes/voteWinner/timeoutWinner/aiResultを同期
      if (data.logs) setLogs(data.logs);
      if (data.jeerLogs) setJeers(data.jeerLogs);
      if (data.status && data.status !== battleStatus) setBattleStatus(data.status);
      if (data.playerB) setPlayerB(data.playerB);
      if (data.votes) setVotes(data.votes);
      if (data.voteWinner) setVoteWinner(data.voteWinner);
      if (data.timeoutWinner) setTimeoutWinner(data.timeoutWinner);
      if (data.aiResult) { setAiResult(data.aiResult); setAiPhase("done"); }
      if (data.firstSlot) setFirstSlot(data.firstSlot);
      if (data.currentTurn !== undefined) setTurnCount(data.currentTurn);
    });
    return () => unsub();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id]);

  // ── 終了時の処理（AI判定ローディング + 部屋消滅タイマー）
  // surrenderWinnerSlot: 降参時に渡す勝者スロット（通常はundefined）
  const handleBattleEnd = async (surrenderWinnerSlot) => {
    if (room.judgeMode !== "AI判定") {
      if (surrenderWinnerSlot) {
        // 降参: 即終了・notifyWinnerを1回だけ呼ぶ
        notifyWinner(surrenderWinnerSlot);
        setBattleStatus("終了");
        onUpdateRoom?.(room.id, { status: "終了", winner: surrenderWinnerSlot });
        startExpireTimer();
      } else {
        // 通常終了: 投票フェーズへ
        setBattleStatus("投票中");
        onUpdateRoom?.(room.id, { status: "投票中" });
        expireTimerRef.current = setTimeout(() => {
          setVotes(currentVotes => {
            finalizeVoteRef.current?.(currentVotes);
            return currentVotes;
          });
          setBattleStatus("終了");
          onUpdateRoom?.(room.id, { status: "終了" });
          onRoomExpire(room.id);
        }, ROOM_EXPIRE_MS);
      }
      return;
    }

    // ── AI判定モードここから ──
    // 降参の場合は勝者確定してAI判定をスキップ
    if (surrenderWinnerSlot) {
      notifyWinner(surrenderWinnerSlot);
      setBattleStatus("終了");
      onUpdateRoom?.(room.id, { status: "終了", winner: surrenderWinnerSlot });
      startExpireTimer();
      return;
    }
    setBattleStatus("終了");
    setAiPhase("loading");
    loadTimerRef.current = setTimeout(async () => {
      let result;
      try {
        const response = await fetch("/api/judge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            logs: logsRef.current,
            playerA: pA?.name,
            playerB: pB?.name,
            topic: room.title,
          }),
        });
        result = await response.json();
        if (result.error) throw new Error(result.error);
      } catch (e) {
        const winnerSide = Math.random() < 0.5 ? "A" : "B";
        const winnerPlayer = winnerSide === "A" ? pA : pB;
        result = {
          winner: winnerSide,
          winnerName: winnerPlayer?.name || "",
          reason: "AI判定に失敗したため自動採点しました。",
          scores: {
            A: { 論理性: 6, 反論力: 6, 一貫性: 6, 説得力: 6, 読みやすさ: 6 },
            B: { 論理性: 6, 反論力: 6, 一貫性: 6, 説得力: 6, 読みやすさ: 6 },
          },
          bestReply: logsRef.current.length > 0 ? logsRef.current[0].text : "（発言なし）",
          bestReplyPlayer: "A",
        };
      }
      setAiResult(result);
      setAiPhase("done");
      notifyWinner(result.winner);
      onUpdateRoom?.(room.id, { status: "終了", winner: result.winner, aiResult: result });
      startExpireTimer();
    }, AI_LOADING_MS);
  };

  // ── タイムアウト専用決着
  const handleTimeoutLose = () => {
    const loserSlot  = currentTurnSlot;
    const winnerSlot = loserSlot === "A" ? "B" : "A";
    setTimeoutWinner(winnerSlot);
    setBattleStatus("終了");
    notifyWinner(winnerSlot);
    onUpdateRoom?.(room.id, { status: "終了", winner: winnerSlot });
    startExpireTimer();
  };

  // ── 部屋消滅タイマー
  const startExpireTimer = () => {
    expireTimerRef.current = setTimeout(() => {
      onRoomExpire(room.id);
    }, ROOM_EXPIRE_MS);
  };

  // クリーンアップ（expireTimer + turnTimer）
  // timeLeftをrefで追跡（アンマウント時にroomsへ保存するため）
  const timeLeftRef = useRef(timeLeft);
  useEffect(() => { timeLeftRef.current = timeLeft; }, [timeLeft]);

  useEffect(() => {
    return () => {
      if (expireTimerRef.current) clearTimeout(expireTimerRef.current);
      if (loadTimerRef.current)   clearTimeout(loadTimerRef.current);
      if (turnTimerRef.current)   clearInterval(turnTimerRef.current);
      // アンマウント時だけroomsに残り時間を保存（毎秒書かない）
      onUpdateRoom?.(room.id, { timeLeft: timeLeftRef.current });
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendJeer = () => {
    if (!jeerInput.trim()) return;
    setJeers(prev => {
      const updated = [...prev, { user: currentUser?.name || "名無し", text: jeerInput.trim(), time: "今" }];
      onUpdateRoom?.(room.id, { jeerLogs: updated });
      return updated;
    });
    setJeerInput("");
  };

  const logsByTurn = {};
  logs.forEach(log => {
    if (!logsByTurn[log.turn]) logsByTurn[log.turn] = [];
    logsByTurn[log.turn].push(log);
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100" style={{ fontFamily: "'Noto Sans JP', 'DM Mono', monospace" }}>
      <header className="border-b border-zinc-800 bg-zinc-900/90 backdrop-blur sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
          <button
            onClick={() => {
              if (battleStatus === "対戦中" && isParticipant) {
                if (!window.confirm("対戦中です。ロビーに戻ると途中退出になります。よろしいですか？")) return;
              }
              onBack();
            }}
            className="flex items-center gap-1.5 text-zinc-400 hover:text-orange-400 transition-colors text-sm"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            ロビーに戻る
          </button>
          <div className="flex items-center gap-2">
            <StatusBadge status={battleStatus} />
            <span className="text-xs text-zinc-500">観覧 {room.viewers}人</span>
          </div>
        </div>
        {/* ── 全員に見えるターンタイマーバナー ── */}
        {battleStatus === "対戦中" && currentTurnPlayer && (
          <div className={`px-4 py-1.5 flex items-center justify-between text-xs border-t ${timeLeft <= 5 ? "border-red-500/40 bg-red-950/20" : timeLeft <= 10 ? "border-amber-500/30 bg-amber-950/10" : "border-zinc-800 bg-zinc-900/60"}`}>
            <span className={`font-bold ${timeLeft <= 5 ? "text-red-400" : timeLeft <= 10 ? "text-amber-400" : "text-zinc-300"}`}>
              {currentTurnPlayer.name} のターン
            </span>
            <div className={`flex items-center gap-2 font-mono font-black ${timeLeft <= 5 ? "text-red-400 animate-pulse" : timeLeft <= 10 ? "text-amber-400" : "text-zinc-400"}`}>
              <div className="w-20 bg-zinc-800 rounded-full h-1 overflow-hidden">
                <div
                  className={`h-1 rounded-full transition-all duration-1000 ${timeLeft <= 5 ? "bg-red-500" : timeLeft <= 10 ? "bg-amber-400" : "bg-orange-500"}`}
                  style={{ width: `${(timeLeft / room.seconds) * 100}%` }}
                />
              </div>
              {timeLeft}秒
            </div>
          </div>
        )}
      </header>

      <div className="max-w-5xl mx-auto px-4 py-5 space-y-5">

        {/* お題 */}
        <div className="relative text-center py-5 border border-zinc-800 rounded-lg bg-gradient-to-b from-zinc-900 to-zinc-950 overflow-hidden">
          <div className="absolute inset-0 opacity-5" style={{ backgroundImage: "repeating-linear-gradient(0deg, transparent, transparent 30px, #f97316 30px, #f97316 31px)" }} />
          <p className="text-xs text-zinc-500 uppercase tracking-widest mb-1 font-mono">— THEME —</p>
          <h1 className="text-2xl sm:text-3xl font-black text-zinc-100 tracking-tight">{room.title}</h1>
        </div>

        {/* ルールカード */}
        <div className="border border-zinc-800 rounded-lg bg-zinc-900/60 px-4 py-3">
          <p className="text-xs text-zinc-500 uppercase tracking-widest mb-2 font-mono">RULES</p>
          <div className="flex flex-wrap gap-2">
            {[
              { label: "ターン数", val: `${room.turns}T` },
              { label: "文字制限", val: `${room.chars}字` },
              { label: "制限時間", val: `${room.seconds}秒` },
              { label: "形式", val: "ターン制" },
              { label: "判定", val: room.judgeMode || "観覧者投票", color: room.judgeMode === "AI判定" ? "text-violet-400" : "text-orange-400" },
            ].map(r => (
              <div key={r.label} className="bg-zinc-800 rounded px-3 py-1.5 text-center">
                <div className="text-xs text-zinc-500 font-mono">{r.label}</div>
                <div className="font-bold text-sm text-orange-400">{r.val}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 pt-2 border-t border-zinc-800 flex flex-wrap gap-3 text-xs text-zinc-600">
            <span>⚠ 切断30秒猶予</span>
            <span>⚠ タイムアウト負け</span>
            <span>⚠ 途中退出負け</span>
            <span>🏳 降参あり</span>
          </div>
        </div>

        {/* プレイヤー情報 */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { p: pA, side: "A", borderColor: "border-blue-500/50", fromColor: "from-blue-950/20", labelColor: "text-blue-400", barColor: "bg-blue-500" },
            { p: pB, side: "B", borderColor: "border-red-500/50",  fromColor: "from-red-950/20",  labelColor: "text-red-400",  barColor: "bg-red-500" },
          ].map(({ p, side, borderColor, fromColor, labelColor, barColor }) => (
            <div key={side} className={`border ${borderColor} rounded-lg bg-gradient-to-b ${fromColor} to-zinc-900/80 p-3`}>
              {p ? (
                <>
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <span className={`text-xs font-black font-mono ${labelColor}`}>[{side}]</span>
                    <UserLink name={p.name} onNavigate={onNavigate} className={`font-bold text-sm text-zinc-100 truncate`} />

                  </div>
                  <div className={`text-xs font-bold mb-2 ${TITLE_COLOR[p.title] || "text-zinc-400"}`}>◆ {p.title}</div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-500">勝率</span>
                      <span className="text-zinc-200 font-bold">{p.winRate}%</span>
                    </div>
                    <div className="w-full bg-zinc-800 rounded-full h-1">
                      <div className={`h-1 rounded-full ${barColor}`} style={{ width: `${p.winRate}%` }} />
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-zinc-500">逃亡率</span>
                      <span className={`font-bold ${p.fleeRate > 5 ? "text-red-400" : "text-zinc-400"}`}>{p.fleeRate}%</span>
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-4 text-center">
                  {battleStatus === "募集中" ? (
                    <>
                      <div className="text-zinc-600 text-xs mb-2">参加者募集中</div>
                      {room.playerA?.name !== currentUser?.name && (
                        <button
                          onClick={handleChallenge}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold rounded transition-colors"
                        >
                          ⚔ 挑戦する
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="text-zinc-600 text-xs">空席</div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* 対戦ログ */}
        <div className="border border-zinc-800 rounded-lg bg-zinc-900/60 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between">
            <p className="text-xs text-zinc-500 uppercase tracking-widest font-mono">BATTLE LOG</p>
            {battleStatus === "対戦中" && <span className="text-xs font-mono text-orange-400 font-bold">ターン {Math.ceil(turnCount / 2)} / {room.turns}</span>}
            {battleStatus === "終了" && <span className="text-xs font-mono text-zinc-500">FINISHED</span>}
            {battleStatus === "投票中" && <span className="text-xs font-mono text-amber-400 font-bold">投票受付中</span>}
          </div>
          <div className="p-4 space-y-4 max-h-72 overflow-y-auto">
            {logs.length === 0
              ? <p className="text-zinc-600 text-sm text-center py-4">まだ発言はありません</p>
              : Object.entries(logsByTurn).map(([turn, logs]) => (
                  <div key={turn}>
                    <div className="flex items-center gap-2 mb-2">
                      <div className="h-px flex-1 bg-zinc-800" />
                      <span className="text-xs font-mono text-zinc-600">TURN {turn}</span>
                      <div className="h-px flex-1 bg-zinc-800" />
                    </div>
                    <div className="space-y-3">
                      {logs.map((log, i) => {
                        const isA = log.player === "A";
                        return (
                          <div key={i} className={`flex gap-2 ${isA ? "" : "flex-row-reverse"}`}>
                            <div className={`w-6 h-6 rounded flex-shrink-0 flex items-center justify-center text-xs font-black ${isA ? "bg-blue-900/60 text-blue-400" : "bg-red-900/60 text-red-400"}`}>
                              {log.player}
                            </div>
                            <div className="max-w-xs sm:max-w-md">
                              <div className={`text-xs mb-0.5 ${isA ? "text-left" : "text-right"}`}>
                                <UserLink name={isA ? pA.name : pB?.name} onNavigate={onNavigate} className={`font-bold ${isA ? "text-blue-400" : "text-red-400"}`} />
                              </div>
                              <div className={`rounded-lg px-3 py-2 text-sm text-zinc-200 leading-relaxed bg-zinc-800 border border-zinc-700 ${isA ? "rounded-tl-none" : "rounded-tr-none"}`}>
                                {log.text}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
            }
            <div ref={logsEndRef} />
          </div>
        </div>

        {/* 投稿フォーム（対戦者のみ） */}
        {isParticipant && battleStatus === "対戦中" && (
          <div className={`border rounded-lg bg-zinc-900/80 p-4 transition-colors ${isMyTurn ? "border-orange-500/40" : "border-zinc-700"}`}>

            {/* ヘッダー行: ターン表示 + タイマー */}
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                {isMyTurn
                  ? <p className="text-xs text-orange-400 font-bold uppercase tracking-widest font-mono">⚡ あなたのターンです</p>
                  : <p className="text-xs text-zinc-500 uppercase tracking-widest font-mono">相手のターン待ち...</p>
                }
              </div>

            </div>



            {/* テキストエリア（maxLengthで入力を厳格に制限） */}
            <textarea
              value={input}
              onChange={e => setInput(e.target.value.slice(0, room.chars))}
              placeholder={isMyTurn ? "ここに入力..." : ""}
              disabled={!isMyTurn}
              maxLength={room.chars}
              rows={3}
              className={`w-full bg-zinc-800 border rounded text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none resize-none transition-colors p-3 ${isMyTurn ? "border-zinc-600 focus:border-orange-500/60" : "border-zinc-800 opacity-50 cursor-not-allowed"}`}
            />

            {/* フッター: 降参 + 文字カウンター + 送信 */}
            <div className="mt-2 flex items-center justify-between">
              <button
                onClick={() => {
                  // 降参: 自分が負け・相手が勝者（handleBattleEndに勝者を渡して1回だけnotifyWinner）
                  const winnerSlot = mySlot === "A" ? "B" : "A";
                  handleBattleEnd(winnerSlot);
                }}
                className="text-xs text-zinc-600 hover:text-red-400 transition-colors"
              >🏳 降参</button>

              <div className="flex items-center gap-3">
                <span className={`text-xs font-mono ${input.length >= room.chars ? "text-red-400 font-bold" : input.length >= room.chars * 0.8 ? "text-amber-400" : "text-zinc-500"}`}>
                  {input.length} / {room.chars}字
                </span>
                <button
                  onClick={() => {
                    if (!isMyTurn || !input.trim()) return;
                    const text = input.trim();
                    const nextTurn = turnCount + 1;
                    // ログに追加してroomsにも同期
                    const newLog = { player: mySlot, text, turn: Math.ceil((turnCount + 1) / 2) };
                    setLogs(prev => {
                      const updated = [...prev, newLog];
                      onUpdateRoom?.(room.id, { logs: updated });
                      return updated;
                    });
                    setInput("");
                    setTurnCount(nextTurn);
                    onUpdateRoom?.(room.id, { currentTurn: nextTurn });
                    if (nextTurn >= room.turns * 2) {
                      handleBattleEnd();
                    }
                  }}
                  disabled={!isMyTurn || input.trim().length === 0}
                  className={`px-5 py-1.5 rounded font-bold text-sm transition-all ${isMyTurn && input.trim().length > 0 ? "bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-900/40" : "bg-zinc-700 text-zinc-500 cursor-not-allowed"}`}
                >
                  送信
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── 観覧者投票モード: 「投票中」ステータスのときのみ表示 ── */}
        {battleStatus === "投票中" && room.judgeMode !== "AI判定" && (
          <div className="border border-amber-500/40 rounded-lg bg-amber-950/20 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-amber-400 font-bold text-sm">⚡ 勝者投票中</p>
              <p className="text-xs text-zinc-500">{votes.A + votes.B}票</p>
            </div>
            {/* 投票バー（0票のときは均等表示） */}
            {(() => {
              const total = votes.A + votes.B;
              const pctA = total === 0 ? 50 : Math.round((votes.A / total) * 100);
              const pctB = 100 - pctA;
              return (
                <div>
                  <div className="flex justify-between text-xs text-zinc-400 mb-1">
                    <span>{pA.name}　{pctA}%</span>
                    <span>{pctB}%　{pB?.name}</span>
                  </div>
                  <div className="flex h-2 rounded-full overflow-hidden bg-zinc-800">
                    {total > 0 && <div className="bg-blue-500 transition-all duration-500" style={{ width: `${pctA}%` }} />}
                    {total > 0 && <div className="bg-red-500 transition-all duration-500" style={{ width: `${pctB}%` }} />}
                  </div>
                  <div className="flex justify-between text-xs text-zinc-600 mt-1">
                    <span>{votes.A}票</span>
                    <span>{votes.B}票</span>
                  </div>
                </div>
              );
            })()}
            {/* 対戦者には投票ボタンを出さない */}
            {isParticipant ? (
              <p className="text-center text-xs text-zinc-500 py-2">対戦者は投票できません</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { side: "A", player: pA, border: "border-blue-500/50", bg: "bg-blue-950/30", activeBg: "bg-blue-800/50", text: "text-blue-400" },
                    { side: "B", player: pB, border: "border-red-500/50",  bg: "bg-red-950/30",  activeBg: "bg-red-800/50",  text: "text-red-400" },
                  ].map(({ side, player, border, bg, activeBg, text }) => (
                    <button
                      key={side}
                      onClick={() => handleVote(side)}
                      disabled={!!myVote}
                      className={`py-3 border ${border} rounded-lg font-bold text-sm transition-all
                        ${myVote === side ? activeBg + " ring-2 ring-offset-1 ring-offset-zinc-900 " + (side === "A" ? "ring-blue-500" : "ring-red-500") : bg}
                        ${myVote && myVote !== side ? "opacity-40 cursor-not-allowed" : "hover:opacity-90 cursor-pointer"}
                        ${text}`}
                    >
                      {myVote === side && <span className="mr-1">✓</span>}
                      [{player?.name}] の勝ち
                    </button>
                  ))}
                </div>
                {myVote && (
                  <p className="text-center text-xs text-zinc-500">投票済みです — 結果をお待ちください</p>
                )}
              </>
            )}
          </div>
        )}

        {/* ── 終了: 勝者表示（投票画面は出さない）── */}
        {battleStatus === "終了" && room.judgeMode !== "AI判定" && (
          <div className={`border rounded-lg p-5 ${timeoutWinner ? "border-red-500/40 bg-red-950/10" : "border-zinc-700 bg-zinc-900/60"}`}>
            <p className="text-xs text-zinc-500 uppercase tracking-widest font-mono text-center mb-3">RESULT</p>
            {(() => {
              // 優先順位: タイムアウト > 投票 > room.winner
              const winSlot = timeoutWinner || (voteWinner !== "draw" ? voteWinner : null) || room.winner;
              const isDraw  = voteWinner === "draw" && !timeoutWinner;
              const winnerName = winSlot === "A" ? pA?.name : winSlot === "B" ? pB?.name : null;
              const loserName  = winSlot === "A" ? pB?.name : winSlot === "B" ? pA?.name : null;
              const winnerWR   = winSlot === "A" ? pA?.winRate : pB?.winRate;
              const loserWR    = winSlot === "A" ? pB?.winRate : pA?.winRate;
              if (isDraw) return (
                <div className="text-center space-y-2">
                  <p className="text-3xl">🤝</p>
                  <p className="text-lg font-black text-zinc-300">引き分け</p>
                  <p className="text-xs text-zinc-500">票数が同数または投票なし</p>
                </div>
              );
              return (
                <div className="space-y-3">
                  <div className="text-center">
                    <span className="text-yellow-400 text-xl">👑</span>
                    <p className="text-lg font-black text-zinc-100 mt-1">{winnerName ?? "—"}</p>
                    {timeoutWinner ? (
                      <p className="text-xs text-red-400 font-bold mt-0.5">⏱ タイムアウトによる勝利</p>
                    ) : voteWinner ? (
                      <p className="text-xs text-amber-400 font-bold mt-0.5">🗳 観覧者投票による勝利（{votes[winSlot]}票 vs {votes[winSlot === "A" ? "B" : "A"]}票）</p>
                    ) : (
                      <p className="text-xs text-zinc-500">勝者</p>
                    )}
                    {timeoutWinner && loserName && (
                      <p className="text-xs text-zinc-600 mt-1">{loserName} — 時間切れ負け</p>
                    )}
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span>勝者 {winnerName}</span>
                      <span>{loserName} 敗者</span>
                    </div>
                    <div className="flex h-2.5 rounded-full overflow-hidden">
                      <div className={`${timeoutWinner ? "bg-gradient-to-r from-red-700 to-red-500" : "bg-gradient-to-r from-orange-600 to-orange-400"}`} style={{ width: `${winnerWR ?? 50}%` }} />
                      <div className="bg-zinc-700" style={{ width: `${100 - (winnerWR ?? 50)}%` }} />
                    </div>
                    <div className="flex justify-between text-xs text-zinc-600 mt-1">
                      <span>勝率 {winnerWR}%</span>
                      <span>勝率 {loserWR}%</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ── AI判定: ローディング ── */}
        {aiPhase === "loading" && (
          <div className="border border-violet-500/40 rounded-xl bg-violet-950/20 p-8">
            <div className="flex flex-col items-center gap-4">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-4 border-violet-900" />
                <div className="absolute inset-0 rounded-full border-4 border-t-violet-400 border-r-transparent border-b-transparent border-l-transparent animate-spin" />
                <div className="absolute inset-2 rounded-full border-2 border-t-transparent border-r-violet-600 border-b-transparent border-l-transparent animate-spin" style={{ animationDuration: "0.8s", animationDirection: "reverse" }} />
              </div>
              <div className="text-center">
                <p className="text-violet-300 font-black text-sm tracking-wide">🤖 AIがバトルのログを分析中...</p>
                <p className="text-zinc-500 text-xs mt-1">論理性・反論力・一貫性を評価しています</p>
              </div>
              <div className="w-full max-w-xs bg-zinc-800 rounded-full h-1 overflow-hidden">
                <div className="h-1 bg-gradient-to-r from-violet-600 to-violet-400 rounded-full animate-pulse" style={{ width: "70%" }} />
              </div>
              <div className="flex gap-3 text-xs text-zinc-600">
                {["論理性", "反論力", "一貫性", "説得力", "読みやすさ"].map((m, i) => (
                  <span key={m} className="animate-pulse" style={{ animationDelay: `${i * 0.15}s` }}>{m}...</span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ── AI判定: 結果（デモ終了後に生成されたもの）── */}
        {aiPhase === "done" && aiResult && pA && pB && (
          <AIJudgeResult result={aiResult} pA={pA} pB={pB} onNavigate={onNavigate} />
        )}

        {/* ── AI判定: 既存部屋のダミーデータ結果（投票中/終了ステータスで入室した場合）── */}
        {aiPhase === "idle" && (battleStatus === "終了" || battleStatus === "投票中") && room.judgeMode === "AI判定" && AI_JUDGE_DUMMY[room.id] && pA && pB && (
          <AIJudgeResult result={AI_JUDGE_DUMMY[room.id]} pA={pA} pB={pB} onNavigate={onNavigate} />
        )}

        {/* 観覧者コメント */}
        <div className="border border-zinc-800 rounded-lg bg-zinc-900/40 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-zinc-800 bg-zinc-900/60">
            <p className="text-xs text-zinc-500 uppercase tracking-widest font-mono">
              観覧者 <span className="text-zinc-700">— {room.viewers}人観戦中</span>
            </p>
          </div>
          <div className="p-3 max-h-40 overflow-y-auto space-y-1.5">
            {jeers.length === 0
              ? <p className="text-zinc-600 text-xs text-center py-2">コメントはまだありません</p>
              : jeers.map((j, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs">
                    <span className="text-zinc-600 shrink-0 font-mono">{j.time}</span>
                    <span className="text-zinc-500 shrink-0">{j.user}</span>
                    <span className="text-zinc-300">{j.text}</span>
                  </div>
                ))
            }
          </div>
          <div className="px-3 pb-3 pt-1 flex gap-2">
            <input
              value={jeerInput}
              onChange={e => setJeerInput(e.target.value)}
              onKeyDown={e => e.key === "Enter" && sendJeer()}
              placeholder="チャットを打つ..."
              maxLength={40}
              className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-zinc-500 transition-colors"
            />
            <button onClick={sendJeer} className="px-3 py-1.5 bg-zinc-700 hover:bg-zinc-600 text-zinc-300 text-xs font-bold rounded transition-colors shrink-0">
              送信
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

// ─── ROOT ─────────────────────────────────────────────────────
const LS_KEY = "resbattle_user"; // localStorageのキー

export default function App() {
  const [page, setPage]           = useState("lobby");
  const [currentRoom, setCurrentRoom] = useState(null);
  const [profileTarget, setProfileTarget] = useState(null);
  const [prevPage, setPrevPage]   = useState("lobby");
  const [users, setUsers]         = useState(USERS_INITIAL);
  const [rooms, setRooms] = useState([]);
  const [roomsLoaded, setRoomsLoaded] = useState(false);
  const [expiredRoomIds, setExpiredRoomIds] = useState(new Set());
  const [archivedRooms, setArchivedRooms] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [showAuth, setShowAuth]   = useState(false);

  // 初回ロード時: バージョンチェック＋自動ログイン
  useEffect(() => {
    try {
      if (localStorage.getItem("resbattle_version") !== DATA_VERSION) {
        localStorage.clear();
        localStorage.setItem("resbattle_version", DATA_VERSION);
      }
    } catch (e) {}
    try {
      const saved = localStorage.getItem(LS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.name) {
          setCurrentUser(parsed);
          // usersにも登録（保存済みの戦績・称号を優先して復元）
          setUsers(prev => ({
            ...prev,
            [parsed.name]: {
              name: parsed.name,
              bio: parsed.bio || "",
              title: parsed.title || "見習いレスバラー",
              winRate: parsed.winRate || 0,
              wins: parsed.wins || 0,
              losses: parsed.losses || 0,
              total: parsed.total || 0,
              fleeRate: parsed.fleeRate || 0,
              history: parsed.history || [],
              // USERS_INITIALに同名ユーザーがいれば上書きして反映
              ...(prev[parsed.name] ? {} : {}),
            },
          }));
        }
      }
    } catch (e) { /* localStorageが使えない環境はスキップ */ }

    // Firebase: roomsをリアルタイム購読
    const roomsRef = ref(db, "rooms");
    const unsubRooms = onValue(roomsRef, (snap) => {
      const data = snap.val();
      if (data) {
        const arr = Object.values(data).sort((a, b) => b.id - a.id);
        setRooms(arr);
      } else {
        setRooms([]);
      }
      setRoomsLoaded(true);
    });

    // Firebase: archivedRoomsをリアルタイム購読
    const archRef = ref(db, "archive");
    const unsubArch = onValue(archRef, (snap) => {
      const data = snap.val();
      if (data) {
        const arr = Object.values(data).sort((a, b) => b.archivedAt - a.archivedAt);
        setArchivedRooms(arr);
      } else {
        setArchivedRooms([]);
      }
    });

    return () => {
      unsubRooms();
      unsubArch();
    };
  }, []);

  // 登録/ログインハンドラ
  const handleRegister = async ({ name, bio, password, isNew }, setError) => {
    const userRef = ref(db, `users/${name}`);
    const snap = await get(userRef);
    const existing = snap.val();

    if (isNew) {
      // 新規登録: 同名ユーザーがいたらエラー
      if (existing) { setError("その表示名はすでに使われています"); return; }
      const userData = { name, bio, password, title: "見習いレスバラー", winRate: 0, wins: 0, losses: 0, total: 0, fleeRate: 0, history: [] };
      await set(userRef, userData);
      const safeUser = { name, bio, title: userData.title, winRate: 0, wins: 0, losses: 0, total: 0, fleeRate: 0, history: [] };
      try { localStorage.setItem(LS_KEY, JSON.stringify(safeUser)); } catch (e) {}
      setUsers(prev => ({ ...prev, [name]: safeUser }));
      setCurrentUser(safeUser);
    } else {
      // ログイン: Firebaseからパスワード照合
      if (!existing) { setError("ユーザーが見つかりません"); return; }
      if (existing.password !== password) { setError("パスワードが違います"); return; }
      const safeUser = { name, bio: existing.bio || "", title: existing.title || "見習いレスバラー", winRate: existing.winRate || 0, wins: existing.wins || 0, losses: existing.losses || 0, total: existing.total || 0, fleeRate: existing.fleeRate || 0, history: existing.history || [] };
      try { localStorage.setItem(LS_KEY, JSON.stringify(safeUser)); } catch (e) {}
      setUsers(prev => ({ ...prev, [name]: safeUser }));
      setCurrentUser(safeUser);
    }
    setShowAuth(false);
  };

  // ログアウトハンドラ
  const handleLogout = () => {
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
    setCurrentUser(null);
    setPage("lobby");
  };

  // プロフィール編集を保存した時にlocalStorageも更新
  const updateUser = (key, updates) => {
    setUsers(prev => {
      if (!prev[key]) return prev; // ユーザーが存在しない場合はスキップ
      const updated = { ...prev, [key]: { ...prev[key], ...updates } };
      // ログイン中ユーザー自身の変更ならlocalStorageも更新
      if (currentUser && prev[key]?.name === currentUser.name) {
        const newCU = { ...currentUser, ...updates };
        setCurrentUser(newCU);
        try { localStorage.setItem(LS_KEY, JSON.stringify(newCU)); } catch (e) {}
      }
      return updated;
    });
  };

  // 部屋消滅ハンドラ（Firebaseから削除してarchiveへ移動）
  const handleRoomExpire = (roomId) => {
    setExpiredRoomIds(prev => new Set([...prev, roomId]));
    // Firebaseから削除
    const expiredRoom = rooms.find(r => r.id === roomId);
    remove(ref(db, `rooms/${roomId}`)).catch(console.error);
    // アーカイブに追加（最大20件）
    if (expiredRoom) {
      const archRoom = { ...expiredRoom, archivedAt: Date.now() };
      set(ref(db, `archive/${roomId}`), archRoom).catch(console.error);
      // 20件超えたら古いものを削除
      get(ref(db, "archive")).then(snap => {
        const data = snap.val();
        if (data) {
          const sorted = Object.values(data).sort((a, b) => b.archivedAt - a.archivedAt);
          if (sorted.length > 20) {
            sorted.slice(20).forEach(r => remove(ref(db, `archive/${r.id}`)).catch(console.error));
          }
        }
      }).catch(console.error);
    }
    if (currentRoom?.id === roomId) setPage("lobby");
  };

  const navigate = (target, param) => {
    if (target === "profile") {
      setPrevPage(page);
      setProfileTarget(param);
      setPage("profile");
    } else if (target === "battle") {
      setPrevPage(page);
      // rooms stateから最新データを取得（二重管理を解消）
      const latestRoom = rooms.find(r => r.id === param.id) || param;
      setCurrentRoom(latestRoom);
      setPage("battle");
    } else if (target === "lobby") {
      setCurrentRoom(null);
      setPage("lobby");
    }
  };

  const goBack = () => {
    if (prevPage === "battle" && currentRoom) setPage("battle");
    else setPage("lobby");
  };

  // 称号をwinRateから決定
  const calcTitle = (winRate, total) => {
    if (total < 3)    return "見習いレスバラー";
    if (winRate >= 90) return "レスバ覇者";
    if (winRate >= 75) return "論破王";
    if (winRate >= 60) return "論客";
    if (winRate >= 50) return "上級レスバラー";
    if (winRate >= 35) return "中堅レスバラー";
    if (winRate >= 20) return "一般レスバラー";
    return "見習いレスバラー";
  };

  const handleWinnerDecided = (playerName, result, opponentName, topic) => {
    setUsers(prev => {
      const user = Object.values(prev).find(u => u.name === playerName);
      if (!user) return prev;
      const key = Object.keys(prev).find(k => prev[k].name === playerName);
      const newWins    = result === "win"  ? user.wins   + 1 : user.wins;
      const newLosses  = result === "lose" ? user.losses + 1 : user.losses;
      const newTotal   = user.total + 1;
      const newWinRate = Math.round((newWins / newTotal) * 100);
      const newTitle   = calcTitle(newWinRate, newTotal);
      const newHistory = [
        { result: result === "win" ? "勝利" : "敗北", opponent: opponentName, topic: topic || "不明" },
        ...(user.history || []),
      ].slice(0, 20); // 最大20件
      const updatedUser = { ...user, wins: newWins, losses: newLosses, total: newTotal, winRate: newWinRate, title: newTitle, history: newHistory };
      // ログイン中ユーザー自身ならlocalStorageも完全に更新
      if (currentUser && user.name === currentUser.name) {
        const newCU = { ...currentUser, title: newTitle, winRate: newWinRate, wins: newWins, losses: newLosses, total: newTotal, history: newHistory };
        setCurrentUser(newCU);
        try { localStorage.setItem(LS_KEY, JSON.stringify(newCU)); } catch (e) {}
      }
      return { ...prev, [key]: updatedUser };
    });
  };

  // roomsをFirebaseに保存するヘルパー
  const saveRooms = (updated) => {
    // Firebase: roomsを配列→オブジェクトに変換して保存
    const obj = {};
    updated.forEach(r => { obj[r.id] = r; });
    set(ref(db, "rooms"), obj).catch(console.error);
  };

  // 部屋データを更新（BattlePage → App への同期）
  const updateRoom = (roomId, updates) => {
    setRooms(prev => {
      const updated = prev.map(r => r.id === roomId ? { ...r, ...updates } : r);
      saveRooms(updated);
      return updated;
    });
    setCurrentRoom(prev => prev?.id === roomId ? { ...prev, ...updates } : prev);
  };

  // 部屋作成（LobbyPage → App）
  const handleCreateRoom = (newRoom) => {
    setRooms(prev => {
      const updated = [newRoom, ...prev];
      saveRooms(updated);
      return updated;
    });
    // 作成後すぐバトル画面へ（setRoomsは非同期だがnewRoomをそのまま渡す）
    navigate("battle", newRoom);
  };

  return (
    <>
      {/* 登録/ログインモーダル（どのページでも表示可能） */}
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} onRegister={handleRegister} />}

      {page === "profile" && (
        <ProfilePage
          userName={profileTarget}
          users={users}
          currentUser={currentUser}
          onUpdateUser={updateUser}
          onNavigate={navigate}
          onBack={goBack}
        />
      )}

      {page === "battle" && currentRoom && (
        <BattlePage
          room={currentRoom}
          onBack={() => { setCurrentRoom(null); setPage("lobby"); }}
          onNavigate={navigate}
          onRoomExpire={handleRoomExpire}
          onWinnerDecided={handleWinnerDecided}
          onUpdateRoom={updateRoom}
          users={users}
          currentUser={currentUser}
          onShowAuth={() => setShowAuth(true)}
        />
      )}

      {(page === "lobby" || (!currentRoom && page === "battle")) && (
        <LobbyPage
          users={users}
          currentUser={currentUser}
          rooms={rooms}
          archivedRooms={archivedRooms}
          onCreateRoom={handleCreateRoom}
          onEnterRoom={room => navigate("battle", room)}
          onNavigate={navigate}
          onRoomExpire={handleRoomExpire}
          expiredRoomIds={expiredRoomIds}
          onShowAuth={() => setShowAuth(true)}
          onLogout={handleLogout}
        />
      )}
    </>
  );
}
