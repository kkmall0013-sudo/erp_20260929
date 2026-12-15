import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  FolderGit2,
  HardHat,
  Landmark,
  LineChart,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  getAllBankChecks,
  getAllBusinessPartners,
  getAllInboundReceipts,
  getAllQuotations,
  getAllValuations,
  getDashboardSummaryStats,
  subscribeToDatabase,
} from '../../db/sqlite';
import type { DashboardSummaryStats } from '../../types/erp';
import type { LeftNavId } from '../LeftSubWindow';
import { BusinessLifecycleMapCard, type LifecycleMetricCounts } from './BusinessLifecycleMapCard';

interface DashboardOverviewWidgetsProps {
  projectsCount: number;
  onNavigateNav: (id: LeftNavId) => void;
}

const fmtNtd = (val: number) => `$ ${Math.round(val).toLocaleString()}`;

const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE: '新增',
  UPDATE: '修改',
  DELETE: '刪除',
  POST: '過帳',
  VOID: '作廢',
  APPROVE: '核准',
  REJECT: '駁回',
  LOGIN: '登入',
  SWITCH_USER: '切換身分',
};

export const DashboardOverviewWidgets: React.FC<DashboardOverviewWidgetsProps> = ({
  projectsCount,
  onNavigateNav,
}) => {
  const { activeCompanyId, isBoss, isSuperadmin } = useAuth();
  const canViewBossPrivate = isBoss || isSuperadmin;
  const [dbTick, setDbTick] = useState(0);

  useEffect(() => {
    const sync = () => setDbTick(t => t + 1);
    const unsub = subscribeToDatabase(sync);
    return () => unsub();
  }, []);

  const { stats, liveCounts } = useMemo(() => {
    void dbTick;
    const summary: DashboardSummaryStats = getDashboardSummaryStats({
      companyScope: activeCompanyId || 'ALL',
      includeBossPrivate: canViewBossPrivate,
    });

    const partners = getAllBusinessPartners().filter(p => !p.isDeleted);
    const quotations = getAllQuotations().filter(q => !q.isDeleted);
    const inbounds = getAllInboundReceipts().filter(r => !r.isDeleted && r.status !== 'VOIDED');
    const valuations = getAllValuations().filter(v => v.status !== 'VOIDED');
    const checks = getAllBankChecks();

    const counts: LifecycleMetricCounts = {
      partnersCount: partners.length,
      quotationsCount: quotations.length,
      inboundCount: inbounds.length,
      valuationsCount: valuations.length,
      checksCount: checks.length,
      bankLiquidityWan: summary.realBankBalance + (canViewBossPrivate ? summary.bossPrivateBalance : 0),
    };

    return { stats: summary, liveCounts: counts };
  }, [activeCompanyId, canViewBossPrivate, dbTick]);

  const totalBankVisible = stats.realBankBalance + (canViewBossPrivate ? stats.bossPrivateBalance : 0);

  return (
    <div className="space-y-5">
      {/* 1. 營造業務生命週期地圖 (即時單據數穿透) */}
      <BusinessLifecycleMapCard
        onNavigateNav={onNavigateNav}
        projectsCount={projectsCount}
        liveCounts={liveCounts}
      />

      {/* 2. 四張即時營運核心 KPI 卡 (100% SQLite 實時集計) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          onClick={() => onNavigateNav('PROJECTS')}
          className="bg-white hover:border-indigo-300 rounded-xl shadow-2xs border border-slate-200 p-4 text-left transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">在建案場 & 合約規模</span>
            <FolderGit2 className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 group-hover:text-indigo-700">
            {fmtNtd(stats.totalContractAmount)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>進行中 {stats.activeProjectsCount} / 共 {stats.totalProjectsCount} 案</span>
            <span className="text-slate-700 font-semibold">實績 {fmtNtd(stats.totalActualCost)}</span>
          </div>
        </button>

        <button
          onClick={() => onNavigateNav('INBOUND')}
          className="bg-white hover:border-amber-300 rounded-xl shadow-2xs border border-slate-200 p-4 text-left transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">GR/IR 進貨暫估待對帳</span>
            <Truck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-700">
            {fmtNtd(stats.pendingInboundAmount)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>待請款驗收單</span>
            <span className="font-bold text-slate-800">{stats.pendingInboundCount} 張</span>
          </div>
        </button>

        <button
          onClick={() => onNavigateNav('VALUATIONS')}
          className="bg-white hover:border-purple-300 rounded-xl shadow-2xs border border-slate-200 p-4 text-left transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">待審／待拋轉估驗請款</span>
            <HardHat className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 group-hover:text-purple-700">
            {fmtNtd(stats.pendingValuationsAmount)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>待處理 {stats.pendingValuationsCount} 期</span>
            <span className="text-slate-700 font-semibold">生效分包 {stats.activeSubcontractsCount} 份</span>
          </div>
        </button>

        <button
          onClick={() => onNavigateNav('FINANCE')}
          className="bg-white hover:border-emerald-300 rounded-xl shadow-2xs border border-slate-200 p-4 text-left transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">銀行資金水位 & 應收付</span>
            <Landmark className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700">
            {fmtNtd(totalBankVisible)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>應收 {fmtNtd(stats.openArAmount)}</span>
            <span className="text-rose-700 font-semibold">待付 {fmtNtd(stats.pendingApAmount)}</span>
          </div>
        </button>
      </div>

      {/* 3. 下半部：案場預算執行進度 vs 近期系統稽核動態 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl shadow-2xs border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <LineChart className="w-4 h-4 text-indigo-600" />
              <span className="text-xs font-bold text-slate-800">案場預算執行與實績成本追蹤 (含 GR/IR)</span>
            </div>
            <button
              onClick={() => onNavigateNav('COMMAND_CENTER')}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 whitespace-nowrap cursor-pointer"
            >
              <span>開啟戰情指揮分析</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="p-4 space-y-3.5 flex-1">
            {stats.projectProgressBars.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                尚無進行中工程案場資料
              </div>
            ) : (
              stats.projectProgressBars.map(p => {
                const isOver = p.budgetAmount > 0 && p.actualCost > p.budgetAmount;
                return (
                  <div key={p.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="truncate font-semibold text-slate-800">
                        <span className="font-mono text-[11px] text-slate-400 mr-1.5">{p.projectCode}</span>
                        {p.name}
                      </div>
                      <div className="font-mono tabular-nums text-[11px] shrink-0">
                        <span className={isOver ? 'text-rose-700 font-bold' : 'text-slate-700 font-semibold'}>
                          {fmtNtd(p.actualCost)}
                        </span>
                        <span className="text-slate-400"> / {fmtNtd(p.budgetAmount)}</span>
                        <span className={`ml-2 font-bold ${isOver ? 'text-rose-700' : 'text-indigo-700'}`}>
                          ({p.executionPct.toFixed(1)}%)
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isOver ? 'bg-rose-600' : p.executionPct >= 85 ? 'bg-amber-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, p.executionPct))}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-2xs border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-600" />
              <span className="text-xs font-bold text-slate-800">近期單據異動與稽核軌跡</span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              未兌付支票 {fmtNtd(stats.unclearedChecksAmount)}
            </span>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {stats.recentAuditItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                尚無近期系統稽核紀錄
              </div>
            ) : (
              stats.recentAuditItems.map(item => (
                <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold whitespace-nowrap">
                        {AUDIT_ACTION_LABELS[item.action] || item.action}
                      </span>
                      <span className="font-semibold text-slate-800 truncate">{item.targetTable}</span>
                      <span className="text-slate-500 truncate">{item.targetId}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      操作者：{item.userName}
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0 whitespace-nowrap">
                    {item.createdAt.slice(0, 16).replace('T', ' ')}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
