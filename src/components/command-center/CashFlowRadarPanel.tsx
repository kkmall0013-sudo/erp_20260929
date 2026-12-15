import React from 'react';
import { ShieldAlert, Wallet, ArrowDownRight, ArrowUpRight, Info } from 'lucide-react';
import type { CommandCenterSnapshot } from '../../types/erp';

interface CashFlowRadarPanelProps {
  snapshot: CommandCenterSnapshot;
  canViewBossPrivate: boolean;
}

const fmtNtd = (val: number) => `${val < 0 ? '-' : ''}$ ${Math.abs(Math.round(val)).toLocaleString()}`;

export const CashFlowRadarPanel: React.FC<CashFlowRadarPanelProps> = ({
  snapshot,
  canViewBossPrivate,
}) => {
  const baseLiquidity = snapshot.bankLiquidityTotal + (canViewBossPrivate && snapshot.includesBossPrivate ? snapshot.bossPrivateTotal : 0);
  const maxBarMagnitude = Math.max(
    1,
    ...snapshot.radarBuckets.flatMap(b => [b.arInflow, b.apOutflow + b.checkOutflow])
  );

  return (
    <div className="space-y-4">
      {/* 軟隔離資金與資金池健康拆解條 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">可自由動支淨水位 (已扣預收軟隔離)</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {fmtNtd(snapshot.netUsableLiquidity)}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
            <span>帳面銀行總餘額</span>
            <span className="font-semibold text-slate-700">{fmtNtd(baseLiquidity)}</span>
          </div>
        </div>

        <div className="bg-amber-50/60 rounded-xl border border-amber-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-amber-900">案場專款軟隔離警戒額 (`fin_project_advances`)</span>
            <ShieldAlert className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-900">
            {fmtNtd(snapshot.softIsolatedAdvancesTotal)}
          </div>
          <p className="mt-2 pt-2 border-t border-amber-200/70 text-[11px] text-amber-800 leading-relaxed">
            屬業主撥入之案場工程專款／貸款先撥額，必須優先保留予對應工區成本支應，不計入自由現金池。
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-500">暫收待認領＆保留款資金結構</span>
            <Info className="w-4 h-4 text-slate-400" />
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">未認領暫收資金池</span>
              <span className="font-mono tabular-nums font-bold text-slate-800">{fmtNtd(snapshot.suspensePoolTotal)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">累計已扣留廠商保留款</span>
              <span className="font-mono tabular-nums font-bold text-indigo-700">{fmtNtd(snapshot.retentionHeldTotal)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">GR/IR 進貨暫估待對帳</span>
              <span className="font-mono tabular-nums font-bold text-rose-700">{fmtNtd(snapshot.grIrUnbilledTotal)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 90 天五區段資金流入/流出雷達明細表 */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div>
            <h3 className="text-sm font-bold text-slate-800">未來 90 天資金水位推估雷達 (依應收票據／應付對帳／未兌支票到期日序列滾算)</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              起始水位 {fmtNtd(baseLiquidity)} ・ 長條圖按當期區段最高收支比例縮放，紅色負值代表需預作資金調度
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-bold px-2.5 py-1 rounded bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
            90 天預估期末結餘：{fmtNtd(snapshot.projectedNetCash90d)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">時間區段</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">預計應收／收票流入</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">應付帳款流出</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">已開未兌支票流出</th>
                <th className="px-4 py-2.5 font-semibold w-56 whitespace-nowrap">收支結構比較條</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">區段淨變動</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">累計滾動資金水位</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {snapshot.radarBuckets.map(bucket => {
                const totalOut = bucket.apOutflow + bucket.checkOutflow;
                const inPct = Math.min(100, Math.round((bucket.arInflow / maxBarMagnitude) * 100));
                const outPct = Math.min(100, Math.round((totalOut / maxBarMagnitude) * 100));
                const isDeficit = bucket.projectedEndBalance < snapshot.softIsolatedAdvancesTotal;

                return (
                  <tr key={bucket.key} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                      {bucket.label}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 font-semibold whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5 justify-end">
                        <ArrowDownRight className="w-3 h-3" />
                        {fmtNtd(bucket.arInflow)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {fmtNtd(bucket.apOutflow)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 whitespace-nowrap">
                      <span className="inline-flex items-center gap-0.5 justify-end">
                        <ArrowUpRight className="w-3 h-3" />
                        {fmtNtd(bucket.checkOutflow)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-1">
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full transition-all"
                            style={{ width: `${inPct}%` }}
                          />
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-rose-500 rounded-full transition-all"
                            style={{ width: `${outPct}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                      bucket.netDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}>
                      {bucket.netDelta >= 0 ? `+${fmtNtd(bucket.netDelta)}` : fmtNtd(bucket.netDelta)}
                    </td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                      bucket.projectedEndBalance < 0
                        ? 'text-rose-700'
                        : isDeficit
                        ? 'text-amber-700'
                        : 'text-slate-900'
                    }`}>
                      {fmtNtd(bucket.projectedEndBalance)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
