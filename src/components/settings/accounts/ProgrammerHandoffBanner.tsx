import React, { useState, useEffect } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  Code2,
  Crown,
  EyeOff,
  KeyRound,
  Shield,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { User } from '../../../types/erp';

interface ProgrammerHandoffBannerProps {
  isHandedOff: boolean;
  bossUser?: User;
  adminUsers: User[];
  onEditBoss: (boss: User) => void;
  onResetBossPassword: (boss: User) => void;
  onQuickCreateCompanyIt: () => void;
  onCompleteHandoff: (targetUser: User) => void;
  onExitBackdoorToBoss: () => void;
}

export const ProgrammerHandoffBanner: React.FC<ProgrammerHandoffBannerProps> = ({
  isHandedOff,
  bossUser,
  adminUsers,
  onEditBoss,
  onResetBossPassword,
  onQuickCreateCompanyIt,
  onCompleteHandoff,
  onExitBackdoorToBoss,
}) => {
  const candidates: User[] = [
    ...(bossUser ? [bossUser] : []),
    ...adminUsers.filter(u => u.status === 'ACTIVE'),
  ];
  const [selectedTargetId, setSelectedTargetId] = useState<string>(
    () => bossUser?.id || adminUsers[0]?.id || ''
  );

  useEffect(() => {
    if (!candidates.some(c => c.id === selectedTargetId)) {
      setSelectedTargetId(candidates[0]?.id || '');
    }
  }, [bossUser?.id, adminUsers.length, selectedTargetId]);

  const selectedTarget = candidates.find(c => c.id === selectedTargetId) || bossUser;

  return (
    <div className="bg-slate-900 text-slate-100 rounded-xl border border-amber-500/40 p-4 shadow-md space-y-3.5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
            <Code2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-white">
                程式設計師建置控制台（系統移交與隱密後門治理）
              </h3>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                  isHandedOff
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}
              >
                {isHandedOff ? '✅ 已正式移交 · 目前透過後門維護中' : '🛠️ 尚未移交 · 建置設定中'}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
              標準授權階層：<strong className="text-amber-300">程式設計師（開發後門）</strong> ➔{' '}
              <strong className="text-yellow-300">企業負責人 (BOSS)</strong> ➔{' '}
              <strong className="text-indigo-300">公司 IT 系統管理員 (ADMIN)</strong> ➔{' '}
              <strong className="text-emerald-300">各部門同仁</strong>。
              完成移交後，程式設計師帳號將於一般使用者視角完全隱藏，日後僅可透過隱密後門進入維護。
            </p>
          </div>
        </div>

        {isHandedOff && bossUser && (
          <button
            type="button"
            onClick={onExitBackdoorToBoss}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 self-start lg:self-auto"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>收起後門・切回負責人視角</span>
          </button>
        )}
      </div>

      {/* 三步驟建置與移交流程 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
        {/* 步驟 1：設定企業負責人 (BOSS) */}
        <div className="bg-slate-800/70 border border-slate-700 rounded-lg p-3 flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                <Crown className="w-3.5 h-3.5" />
                步驟 1 · 開啟企業負責人權限
              </span>
              <span className="text-[10px] text-emerald-300 bg-emerald-500/15 px-1.5 py-0.2 rounded border border-emerald-500/30">
                全模組已開放
              </span>
            </div>
            <div className="text-xs font-bold text-white">
              {bossUser ? `${bossUser.fullName} (@${bossUser.username})` : '尚未設定負責人'}
            </div>
            <div className="text-[11px] text-slate-400">
              {bossUser?.title || '企業最高負責人 (BOSS · 全模組穿透與最高決策權)'}
            </div>
          </div>

          {bossUser && (
            <div className="flex items-center gap-1.5 pt-1 border-t border-slate-700/70">
              <button
                type="button"
                onClick={() => onEditBoss(bossUser)}
                className="flex-1 px-2.5 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white text-[11px] font-semibold transition-colors cursor-pointer"
              >
                編輯負責人資料
              </button>
              <button
                type="button"
                onClick={() => onResetBossPassword(bossUser)}
                className="px-2.5 py-1.5 rounded bg-slate-700 hover:bg-amber-600 text-amber-200 hover:text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                title="為負責人重設初始登入密碼"
              >
                <KeyRound className="w-3 h-3" />
                <span>設密碼</span>
              </button>
            </div>
          )}
        </div>

        {/* 步驟 2：建立／設定公司 IT (ADMIN) */}
        <div className="bg-slate-800/70 border border-slate-700 rounded-lg p-3 flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-indigo-300 flex items-center gap-1">
                <Shield className="w-3.5 h-3.5" />
                步驟 2 · 設定公司 IT 管理員
              </span>
              <span className="text-[10px] font-mono text-indigo-200 bg-indigo-500/20 px-1.5 py-0.2 rounded border border-indigo-400/30">
                {adminUsers.length} 位 IT
              </span>
            </div>
            {adminUsers.length > 0 ? (
              <div className="text-[11px] text-slate-200 space-y-0.5">
                {adminUsers.slice(0, 2).map(a => (
                  <div key={a.id} className="truncate">
                    • {a.fullName} (@{a.username})
                    {a.canManageUsers ? ' · 帳號專人' : ''}
                  </div>
                ))}
                {adminUsers.length > 2 && (
                  <div className="text-[10px] text-slate-400">
                    另有 {adminUsers.length - 2} 位管理員
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                尚未建立公司 IT 管理員帳號，可由程式設計師預建或交由負責人登入後自行指派。
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onQuickCreateCompanyIt}
            className="w-full px-2.5 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>快速新增公司 IT 管理員</span>
          </button>
        </div>

        {/* 步驟 3：移交並隱蔽程式設計師 ID */}
        <div className="bg-slate-800/90 border border-emerald-500/40 rounded-lg p-3 flex flex-col justify-between gap-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-emerald-300 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                步驟 3 · 移交並隱藏程式設計師
              </span>
            </div>
            <select
              value={selectedTargetId}
              onChange={e => setSelectedTargetId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-white outline-none focus:border-emerald-400"
            >
              {candidates.map(u => (
                <option key={u.id} value={u.id}>
                  移交給：{u.fullName} ({u.role === 'BOSS' ? '企業負責人' : '公司 IT'})
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 leading-snug">
              移交後介面只會顯示負責人／公司 IT／同仁；日後可雙擊左上角版本號或按 Ctrl+Shift+L（或 Alt+Shift+P）登入後門。
            </p>
          </div>

          <button
            type="button"
            disabled={!selectedTarget}
            onClick={() => selectedTarget && onCompleteHandoff(selectedTarget)}
            className="w-full px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isHandedOff ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ArrowRightCircle className="w-3.5 h-3.5" />}
            <span>
              {isHandedOff ? '完成維護 · 移交並隱藏後門' : '完成設定 · 正式移交並隱蔽 ID'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
