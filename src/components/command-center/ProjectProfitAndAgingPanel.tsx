import React from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import type { AgingBucketSummary, ProjectProfitHealthRow } from '../../types/erp';
import type { LeftNavId } from '../LeftSubWindow';

interface ProjectProfitAndAgingPanelProps {
  projectHealthRows: ProjectProfitHealthRow[];
  agingBuckets: AgingBucketSummary[];
  onNavigateNav: (id: LeftNavId) => void;
}

const fmtNtd = (val: number) => `${val < 0 ? '-' : ''}$ ${Math.abs(Math.round(val)).toLocaleString()}`;

export const ProjectProfitAndAgingPanel: React.FC<ProjectProfitAndAgingPanelProps> = ({
  projectHealthRows,
  agingBuckets,
  onNavigateNav,
}) => {
  const totalArAging = agingBuckets.reduce((s, b) => s + b.arAmount, 0);
  const totalApAging = agingBuckets.reduce((s, b) => s + b.apAmount, 0);

  return (
    <div className="space-y-5">
      {/* 1. 案場獲利健康度、成本執行率與 GR/IR 未請款追蹤表 */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-800">案場即時獲利健康度與 GR/IR 進貨暫估矩陣</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              成本計算基準 = 已過帳實績成本 + GR/IR 進貨暫估待對帳；待核准變更單採未核准風險列示
            </p>
          </div>
          <button
            onClick={() => onNavigateNav('PROJECTS')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 whitespace-nowrap cursor-pointer"
          >
            <span>前往案場主檔</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">案場代碼 / 名稱</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">合約總額</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">目標預算</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">已認列實績</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">GR/IR 暫估</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">發包承諾 / 已估驗</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">待審 CO 風險</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">預估毛利率</th>
                <th className="px-4 py-2.5 font-semibold w-40 whitespace-nowrap">預算執行率</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projectHealthRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    目前所選條件下無案場資料
                  </td>
                </tr>
              ) : (
                projectHealthRows.map(row => (
                  <tr
                    key={row.projectId}
                    className={`hover:bg-slate-50/70 transition-colors ${row.isOverBudget ? 'bg-rose-50/30' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-slate-500">{row.projectCode}</span>
                        {row.isOverBudget && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold whitespace-nowrap">
                            <AlertTriangle className="w-3 h-3" />
                            超支
                          </span>
                        )}
                      </div>
                      <div className="font-semibold text-slate-800 truncate max-w-[220px]" title={row.projectName}>
                        {row.projectName}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {fmtNtd(row.contractAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {fmtNtd(row.budgetAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {fmtNtd(row.actualCost)}
                    </td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                      row.grIrUnbilledCost > 0 ? 'text-amber-700 font-semibold' : 'text-slate-400'
                    }`}>
                      {fmtNtd(row.grIrUnbilledCost)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="text-slate-700">{fmtNtd(row.subcontractCommitted)}</div>
                      <div className="text-[10px] text-slate-400">已估驗 {fmtNtd(row.subcontractValuated)}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {row.pendingCoAmount !== 0 ? (
                        <span className="px-1.5 py-0.5 rounded border border-dashed border-amber-400 bg-amber-50 text-amber-800 font-semibold">
                          {fmtNtd(row.pendingCoAmount)}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                      row.estimatedMarginPct === null
                        ? 'text-slate-400'
                        : row.estimatedMarginPct < 10
                        ? 'text-rose-700'
                        : 'text-emerald-700'
                    }`}>
                      {row.estimatedMarginPct === null ? '0.00%' : `${row.estimatedMarginPct.toFixed(2)}%`}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                        <span className={row.isOverBudget ? 'text-rose-700 font-bold' : 'text-slate-700 font-semibold'}>
                          {row.costExecutionPct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.isOverBudget
                              ? 'bg-rose-600'
                              : row.costExecutionPct >= 85
                              ? 'bg-amber-500'
                              : 'bg-indigo-600'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, row.costExecutionPct))}%` }}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. 5 段式應收／應付帳齡矩陣 */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-800">AR 應收 / AP 應付五級帳齡分佈矩陣</h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              即時檢視逾期債權催收與應付債務到期分布，便於安排對外請款及開票排程
            </p>
          </div>
          <button
            onClick={() => onNavigateNav('FINANCE')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900 whitespace-nowrap cursor-pointer"
          >
            <span>前往財務收支</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">帳齡區段</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">應收未收筆數</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">應收未收金額</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">應收佔比</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">應付未付筆數</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">應付未付金額</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">應付佔比</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {agingBuckets.map(b => {
                const arPct = totalArAging > 0 ? (b.arAmount / totalArAging) * 100 : 0;
                const apPct = totalApAging > 0 ? (b.apAmount / totalApAging) * 100 : 0;
                const isSevere = b.bucketKey === 'D61_90' || b.bucketKey === 'D90_PLUS';

                return (
                  <tr key={b.bucketKey} className="hover:bg-slate-50/70 transition-colors">
                    <td className={`px-4 py-3 font-semibold whitespace-nowrap ${
                      isSevere && (b.arAmount > 0 || b.apAmount > 0) ? 'text-rose-700' : 'text-slate-800'
                    }`}>
                      {b.label}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">{b.arCount} 筆</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                      {fmtNtd(b.arAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{arPct.toFixed(1)}%</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">{b.apCount} 筆</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                      {fmtNtd(b.apAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{apPct.toFixed(1)}%</td>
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
