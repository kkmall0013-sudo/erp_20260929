import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  Eye,
  EyeOff,
  Landmark,
  Layers,
  Lock,
  Receipt,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  getAllCompanies,
  getCommandCenterSnapshot,
  subscribeToDatabase,
} from '../../db/sqlite';
import type { Company, CommandCenterSnapshot } from '../../types/erp';
import type { LeftNavId } from '../LeftSubWindow';
import { CashFlowRadarPanel } from './CashFlowRadarPanel';
import { ProjectProfitAndAgingPanel } from './ProjectProfitAndAgingPanel';
import { BottleneckActionCenter } from './BottleneckActionCenter';

interface CommandCenterWorkspaceProps {
  onNavigateNav: (id: LeftNavId) => void;
}

type CommandCenterTab = 'OVERVIEW' | 'RADAR' | 'PROFIT_AGING' | 'BOTTLENECKS';

const fmtNtd = (val: number) => `${val < 0 ? '-' : ''}$ ${Math.abs(Math.round(val)).toLocaleString()}`;

export const CommandCenterWorkspace: React.FC<CommandCenterWorkspaceProps> = ({
  onNavigateNav,
}) => {
  const { isBoss, isSuperadmin } = useAuth();
  const canViewBossPrivate = isBoss || isSuperadmin;

  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyScope, setCompanyScope] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'MANAGEMENT' | 'TAX'>('MANAGEMENT');
  const [includeBossPrivate, setIncludeBossPrivate] = useState<boolean>(canViewBossPrivate);
  const [activeTab, setActiveTab] = useState<CommandCenterTab>('OVERVIEW');
  const [dbTick, setDbTick] = useState(0);

  useEffect(() => {
    setIncludeBossPrivate(canViewBossPrivate);
  }, [canViewBossPrivate]);

  useEffect(() => {
    const sync = () => {
      setCompanies(getAllCompanies());
      setDbTick(t => t + 1);
    };
    sync();
    const unsub = subscribeToDatabase(sync);
    return () => unsub();
  }, []);

  const corpCompanies = useMemo(
    () => companies.filter(c => !c.isDeleted && (c.entityType === 'CORPORATION' || (canViewBossPrivate && c.entityType === 'PERSONAL'))),
    [companies, canViewBossPrivate]
  );

  const effectiveIncludeBoss = canViewBossPrivate && includeBossPrivate;

  const snapshot: CommandCenterSnapshot = useMemo(() => {
    void dbTick;
    return getCommandCenterSnapshot({
      companyScope,
      viewMode,
      includeBossPrivate: effectiveIncludeBoss,
    });
  }, [companyScope, viewMode, effectiveIncludeBoss, dbTick]);

  const displayedTotalLiquidity = snapshot.bankLiquidityTotal + (effectiveIncludeBoss ? snapshot.bossPrivateTotal : 0);

  return (
    <div className="space-y-5">
      {/* 1. 戰情指揮中心唯讀控制列 */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600">法人維度：</span>
            <select
              value={companyScope}
              onChange={e => setCompanyScope(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">全集團合併視角</option>
              {corpCompanies.map(c => (
                <option key={c.id} value={c.id}>
                  {c.shortName || c.name} ({c.companyCode})
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200 text-xs">
            <button
              onClick={() => setViewMode('MANAGEMENT')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'MANAGEMENT'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              管理實務視角 (含無發票)
            </button>
            <button
              onClick={() => setViewMode('TAX')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'TAX'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              稅務申報視角 (僅有發票)
            </button>
          </div>

          {/* 僅 BOSS / SUPERADMIN 可見之老闆私帳隔離切換 */}
          {canViewBossPrivate && (
            <button
              onClick={() => setIncludeBossPrivate(v => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                includeBossPrivate
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {includeBossPrivate ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{includeBossPrivate ? '已納入私帳資金池' : '僅檢視公司法人帳戶'}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-50 border border-slate-200 font-semibold text-slate-600 whitespace-nowrap">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            <span>100% 唯讀即時 BI 彙總</span>
          </span>
        </div>
      </div>

      {/* 2. 四大核心資金與營運 KPI 卡 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-2">
            <span>銀行即時總水位</span>
            <Landmark className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {fmtNtd(displayedTotalLiquidity)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] flex items-center justify-between text-slate-500 font-mono tabular-nums">
            <span>自由可用 (扣專款隔離)</span>
            <span className="font-semibold text-emerald-700">{fmtNtd(snapshot.netUsableLiquidity)}</span>
          </div>
          {effectiveIncludeBoss && (
            <div className="mt-1 text-[11px] flex items-center justify-between text-slate-400 font-mono tabular-nums">
              <span>其中私帳專戶</span>
              <span>{fmtNtd(snapshot.bossPrivateTotal)}</span>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-2">
            <span>應收未收 / 未兌收票</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {fmtNtd(snapshot.arOpenTotal + snapshot.unclearedReceivableChecks)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] space-y-0.5 text-slate-500 font-mono tabular-nums">
            <div className="flex justify-between">
              <span>應收帳款餘額</span>
              <span className="font-semibold text-slate-700">{fmtNtd(snapshot.arOpenTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>待兌現應收支票</span>
              <span className="font-semibold text-slate-700">{fmtNtd(snapshot.unclearedReceivableChecks)}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-2">
            <span>應付待付 / 未兌付票</span>
            <Receipt className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-rose-700">
            {fmtNtd(snapshot.apOpenTotal + snapshot.unclearedPayableChecks)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] space-y-0.5 text-slate-500 font-mono tabular-nums">
            <div className="flex justify-between">
              <span>已立帳待付 AP</span>
              <span className="font-semibold text-slate-700">{fmtNtd(snapshot.apOpenTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>已開未兌付支票</span>
              <span className="font-semibold text-amber-700">{fmtNtd(snapshot.unclearedPayableChecks)}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold mb-2">
            <span>90 天預估淨現金＆全案毛利</span>
            <Activity className="w-4 h-4 text-slate-700" />
          </div>
          <div className={`text-2xl font-bold font-mono tabular-nums ${
            snapshot.projectedNetCash90d >= 0 ? 'text-slate-900' : 'text-rose-700'
          }`}>
            {fmtNtd(snapshot.projectedNetCash90d)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] space-y-0.5 text-slate-500 font-mono tabular-nums">
            <div className="flex justify-between">
              <span>加權案場毛利率</span>
              <span className="font-semibold text-indigo-700">{snapshot.weightedMarginPct.toFixed(2)}%</span>
            </div>
            <div className="flex justify-between">
              <span>GR/IR 暫估未請</span>
              <span className="font-semibold text-amber-700">{fmtNtd(snapshot.grIrUnbilledTotal)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. 分頁切換列 */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 shadow-2xs flex flex-wrap items-center gap-1.5">
        {([
          { id: 'OVERVIEW', label: '戰情總覽 (全指標)', icon: Layers },
          { id: 'RADAR', label: '90 天資金雷達＆軟隔離', icon: Landmark },
          { id: 'PROFIT_AGING', label: '案場獲利＆帳齡矩陣', icon: TrendingUp },
          { id: 'BOTTLENECKS', label: `營運瓶頸＆行動處置 (${snapshot.bottlenecks.length})`, icon: ShieldCheck },
        ] as const).map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 4. 依分頁呈現子面板 */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-5">
          <BottleneckActionCenter bottlenecks={snapshot.bottlenecks} onNavigateNav={onNavigateNav} />
          <CashFlowRadarPanel snapshot={snapshot} canViewBossPrivate={canViewBossPrivate} />
          <ProjectProfitAndAgingPanel
            projectHealthRows={snapshot.projectHealthRows}
            agingBuckets={snapshot.agingBuckets}
            onNavigateNav={onNavigateNav}
          />
        </div>
      )}

      {activeTab === 'RADAR' && (
        <CashFlowRadarPanel snapshot={snapshot} canViewBossPrivate={canViewBossPrivate} />
      )}

      {activeTab === 'PROFIT_AGING' && (
        <ProjectProfitAndAgingPanel
          projectHealthRows={snapshot.projectHealthRows}
          agingBuckets={snapshot.agingBuckets}
          onNavigateNav={onNavigateNav}
        />
      )}

      {activeTab === 'BOTTLENECKS' && (
        <BottleneckActionCenter bottlenecks={snapshot.bottlenecks} onNavigateNav={onNavigateNav} />
      )}
    </div>
  );
};
