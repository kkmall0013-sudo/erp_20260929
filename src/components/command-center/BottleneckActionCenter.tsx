import React from 'react';
import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2, Info } from 'lucide-react';
import type { BottleneckAlertItem } from '../../types/erp';
import type { LeftNavId } from '../LeftSubWindow';

interface BottleneckActionCenterProps {
  bottlenecks: BottleneckAlertItem[];
  onNavigateNav: (id: LeftNavId) => void;
}

const fmtNtd = (val: number) => `$ ${Math.round(val).toLocaleString()}`;

const NAV_LABELS: Record<BottleneckAlertItem['targetNav'], string> = {
  VALUATIONS: '前往估驗請款處理',
  FINANCE: '前往財務收支處理',
  INBOUND: '前往進貨管理檢視',
  PROJECTS: '前往案場工程檢視',
  PARTNERS: '前往聯絡明細檢視',
};

export const BottleneckActionCenter: React.FC<BottleneckActionCenterProps> = ({
  bottlenecks,
  onNavigateNav,
}) => {
  const highCount = bottlenecks.filter(b => b.severity === 'HIGH').length;
  const mediumCount = bottlenecks.filter(b => b.severity === 'MEDIUM').length;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-800">營運瓶頸＆跨模組預警行動中心 (Action Deep-Link)</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            自動彙整超額特簽估驗、待審／待拋轉單據、退票異常、未認領暫收、GR/IR 暫估滯留與高風險往來對象
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold whitespace-nowrap">
            高優先 {highCount}
          </span>
          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold whitespace-nowrap">
            中優先 {mediumCount}
          </span>
        </div>
      </div>

      {bottlenecks.length === 0 ? (
        <div className="p-10 text-center flex flex-col items-center gap-2 text-emerald-700">
          <CheckCircle2 className="w-8 h-8 text-emerald-500" />
          <div className="text-sm font-bold">目前全公司營運瓶頸全數清零</div>
          <p className="text-xs text-slate-500">無超額待特簽單據、退票異常或超時暫估待對帳積壓。</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {bottlenecks.map(item => {
            const isHigh = item.severity === 'HIGH';
            const isMed = item.severity === 'MEDIUM';
            return (
              <div
                key={item.id}
                className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  isHigh ? 'bg-rose-50/35 hover:bg-rose-50/60' : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className={`mt-0.5 shrink-0 ${isHigh ? 'text-rose-600' : isMed ? 'text-amber-600' : 'text-slate-500'}`}>
                    {isHigh ? (
                      <AlertCircle className="w-4 h-4" />
                    ) : isMed ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <Info className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                        isHigh
                          ? 'bg-rose-100 text-rose-800 border-rose-200'
                          : isMed
                          ? 'bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}>
                        {item.category}
                      </span>
                      <span className="text-xs font-bold text-slate-800 truncate">{item.title}</span>
                      {typeof item.stalledDays === 'number' && item.stalledDays > 0 && (
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          停滯 {item.stalledDays} 天
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 truncate">{item.detail}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  {item.amount > 0 && (
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-900 whitespace-nowrap">
                      {fmtNtd(item.amount)}
                    </span>
                  )}
                  <button
                    onClick={() => onNavigateNav(item.targetNav)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>{NAV_LABELS[item.targetNav]}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
