import React from 'react';
import { Plus, Trash2 } from 'lucide-react';

export interface ValuationDraftLineItem {
  itemType: 'NORMAL' | 'DEDUCTION';
  itemName: string;
  unit: string;
  contractQuantity: number;
  contractUnitPrice: number;
  previousQty: number;
  currentQty: number;
  currentAmount: number;
  remark: string;
}

interface ValuationItemsSectionProps {
  items: ValuationDraftLineItem[];
  isLocked: boolean;
  isFinalPeriod: boolean;
  remainingCeiling: number;
  effectiveGross: number;
  onChangeItems: React.Dispatch<React.SetStateAction<ValuationDraftLineItem[]>>;
  onAddItemRow: (type: 'NORMAL' | 'DEDUCTION') => void;
}

export const ValuationItemsSection: React.FC<ValuationItemsSectionProps> = ({
  items,
  isLocked,
  isFinalPeriod,
  remainingCeiling,
  effectiveGross,
  onChangeItems,
  onAddItemRow,
}) => {
  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <span className="font-bold text-slate-800">
          估驗工項明細與粉紅扣款 (正數存儲·自動加總減除)
        </span>
        {!isLocked && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isFinalPeriod}
              onClick={() => onAddItemRow('NORMAL')}
              className="px-2.5 py-1 rounded bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-40 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>加項工項</span>
            </button>
            <button
              type="button"
              onClick={() => onAddItemRow('DEDUCTION')}
              className="px-2.5 py-1 rounded bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-800 font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>粉紅扣款明細</span>
            </button>
          </div>
        )}
      </div>

      {isFinalPeriod && (
        <div className="px-4 py-2 bg-indigo-50 text-indigo-800 border-b border-indigo-200 text-[11px] font-medium">
          已啟動「最後一期結案防呆閘門」：本期請款毛額自動強制對齊合約剩餘未領額 NT${' '}
          {remainingCeiling.toLocaleString()}，過帳後合約將自動結案。
        </div>
      )}

      <table className="w-full text-left border-collapse">
        <thead className="bg-slate-100/70 text-slate-600 font-semibold border-b border-slate-200">
          <tr>
            <th className="py-2 px-3 w-24">類別</th>
            <th className="py-2 px-3">工項／扣款項目說明</th>
            <th className="py-2 px-2 w-16 text-center">單位</th>
            <th className="py-2 px-3 w-28 text-right">本期數量</th>
            <th className="py-2 px-3 w-32 text-right">本期金額 (NTD)</th>
            <th className="py-2 px-3 w-36">備註</th>
            {!isLocked && <th className="py-2 px-2 w-10" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((row, idx) => {
            const isDed = row.itemType === 'DEDUCTION';
            return (
              <tr key={idx} className={isDed ? 'bg-rose-50/70 text-rose-950' : ''}>
                <td className="py-2 px-3 font-bold">
                  {isDed ? (
                    <span className="text-rose-700">扣款減項 (-)</span>
                  ) : (
                    <span className="text-slate-700">工程計價</span>
                  )}
                </td>
                <td className="py-2 px-3">
                  <input
                    type="text"
                    disabled={isLocked}
                    value={row.itemName}
                    onChange={e =>
                      onChangeItems(prev => prev.map((it, i) => (i === idx ? { ...it, itemName: e.target.value } : it)))
                    }
                    className="w-full px-2 py-1 border border-slate-300/80 rounded bg-white disabled:bg-transparent"
                  />
                </td>
                <td className="py-2 px-2 text-center">
                  <input
                    type="text"
                    disabled={isLocked}
                    value={row.unit}
                    onChange={e =>
                      onChangeItems(prev => prev.map((it, i) => (i === idx ? { ...it, unit: e.target.value } : it)))
                    }
                    className="w-full px-1 py-1 border border-slate-300/80 rounded text-center bg-white disabled:bg-transparent"
                  />
                </td>
                <td className="py-2 px-3">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={isLocked || (isFinalPeriod && !isDed)}
                    value={row.currentQty}
                    onChange={e =>
                      onChangeItems(prev =>
                        prev.map((it, i) => (i === idx ? { ...it, currentQty: Number(e.target.value || 0) } : it))
                      )
                    }
                    className="w-full px-2 py-1 border border-slate-300/80 rounded font-mono tabular-nums text-right bg-white disabled:bg-slate-100"
                  />
                </td>
                <td className="py-2 px-3">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    disabled={isLocked || (isFinalPeriod && !isDed)}
                    value={isFinalPeriod && !isDed ? effectiveGross : row.currentAmount || ''}
                    onChange={e =>
                      onChangeItems(prev =>
                        prev.map((it, i) =>
                          i === idx
                            ? { ...it, currentAmount: Math.max(0, Math.round(Number(e.target.value || 0))) }
                            : it
                        )
                      )
                    }
                    className={`w-full px-2 py-1 border rounded font-mono tabular-nums text-right font-bold bg-white disabled:bg-slate-100 ${
                      isDed ? 'border-rose-300 text-rose-700' : 'border-slate-300/80 text-slate-900'
                    }`}
                  />
                </td>
                <td className="py-2 px-3">
                  <input
                    type="text"
                    disabled={isLocked}
                    value={row.remark}
                    onChange={e =>
                      onChangeItems(prev => prev.map((it, i) => (i === idx ? { ...it, remark: e.target.value } : it)))
                    }
                    className="w-full px-2 py-1 border border-slate-300/80 rounded bg-white disabled:bg-transparent"
                  />
                </td>
                {!isLocked && (
                  <td className="py-2 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => onChangeItems(prev => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
