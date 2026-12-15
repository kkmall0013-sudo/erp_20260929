import React, { useState } from 'react';
import { CheckCircle2, FilePlus2, Lock, X, XCircle } from 'lucide-react';
import type { Subcontract, SubcontractChangeOrder } from '../../types/erp';
import {
  approveSubcontractChangeOrder,
  computeSubcontractWaterfallSummary,
  createSubcontractChangeOrder,
  getChangeOrdersBySubcontract,
  rejectSubcontractChangeOrder
} from '../../db/sqlite';

interface SubcontractDetailAndCoModalProps {
  subcontract: Subcontract | null;
  canWrite: boolean;
  canApprove: boolean;
  operatorName: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
  onChanged: () => void;
}

export const SubcontractDetailAndCoModal: React.FC<SubcontractDetailAndCoModalProps> = ({
  subcontract,
  canWrite,
  canApprove,
  operatorName,
  onClose,
  onNotify,
  onChanged,
}) => {
  const [itemType, setItemType] = useState<'NORMAL' | 'DEDUCTION'>('NORMAL');
  const [amount, setAmount] = useState<number>(0);
  const [reason, setReason] = useState('');
  const [autoApprove, setAutoApprove] = useState(false);

  if (!subcontract) return null;

  const summary = computeSubcontractWaterfallSummary(subcontract.id);
  const changeOrders: SubcontractChangeOrder[] = getChangeOrdersBySubcontract(subcontract.id);

  const handleCreateCo = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const co = createSubcontractChangeOrder(
        {
          subcontractId: subcontract.id,
          itemType,
          amount,
          reason,
          autoApprove: canApprove && autoApprove,
        },
        operatorName
      );
      setAmount(0);
      setReason('');
      onNotify(
        co.status === 'APPROVED'
          ? `已新增並核准變更單 ${co.coNumber}，合約天花板已即時重算。`
          : `已送審變更單 ${co.coNumber}，待主管核准後計入合約天花板。`
      );
      onChanged();
    } catch (err: any) {
      onNotify(err?.message || '建立變更單失敗');
    }
  };

  const handleApproveCo = (co: SubcontractChangeOrder) => {
    try {
      const nextCeiling = approveSubcontractChangeOrder(co.id, operatorName);
      onNotify(`已核准變更單 ${co.coNumber}，最新合約天花板為 NT$ ${nextCeiling.toLocaleString()}。`);
      onChanged();
    } catch (err: any) {
      onNotify(err?.message || '核准失敗');
    }
  };

  const handleRejectCo = (co: SubcontractChangeOrder) => {
    try {
      rejectSubcontractChangeOrder(co.id, operatorName);
      onNotify(`已駁回變更單 ${co.coNumber}。`);
      onChanged();
    } catch (err: any) {
      onNotify(err?.message || '駁回失敗');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-2xs p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-white w-full max-w-4xl rounded-xl border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-bold text-indigo-700">{subcontract.contractCode}</span>
              <span aria-hidden="true">·</span>
              <span>{subcontract.subcontractorName}</span>
              <span aria-hidden="true">·</span>
              <span>{subcontract.projectName}</span>
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">{subcontract.contractName}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* 合約天花板結構算式卡 */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <div className="text-slate-500 flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>簽約原始總價</span>
              </div>
              <div className="font-mono tabular-nums text-sm font-bold text-slate-800 mt-1">
                NT$ {summary.originalAmount.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-500">已核准追加 (+)</div>
              <div className="font-mono tabular-nums text-sm font-bold text-emerald-700 mt-1">
                + NT$ {summary.approvedAddTotal.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-rose-700 font-medium">已核准追減 (-)</div>
              <div className="font-mono tabular-nums text-sm font-bold text-rose-700 mt-1">
                - NT$ {summary.approvedDeductTotal.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-500">最新合約天花板</div>
              <div className="font-mono tabular-nums text-base font-bold text-indigo-700 mt-1">
                NT$ {summary.contractCeiling.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-slate-500">尚未請領餘額</div>
              <div className="font-mono tabular-nums text-base font-bold text-slate-900 mt-1">
                NT$ {summary.remainingCeiling.toLocaleString()}
              </div>
            </div>
          </div>

          {/* 新增追加減變更單表單 */}
          {canWrite && (
            <form onSubmit={handleCreateCo} className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                  <FilePlus2 className="w-4 h-4 text-indigo-600" />
                  <span>開立追加／追減變更單 (Change Order)</span>
                </h4>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setItemType('NORMAL')}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      itemType === 'NORMAL' ? 'bg-white text-emerald-700 font-bold shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    追加工程款 (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => setItemType('DEDUCTION')}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      itemType === 'DEDUCTION' ? 'bg-rose-600 text-white font-bold shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    粉紅追減扣項 (-)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-3">
                  <label className="block text-slate-600 font-semibold mb-1">
                    變更金額 ({itemType === 'DEDUCTION' ? '正數鍵入·自動減除' : '未稅 NTD'})
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    required
                    value={amount || ''}
                    onChange={e => setAmount(Math.max(0, Math.round(Number(e.target.value || 0))))}
                    className={`w-full px-3 py-2 border rounded-lg font-mono tabular-nums text-right font-bold outline-none focus:ring-2 ${
                      itemType === 'DEDUCTION'
                        ? 'bg-rose-50 border-rose-300 text-rose-800 focus:ring-rose-500'
                        : 'border-slate-300 text-slate-900 focus:ring-indigo-500'
                    }`}
                  />
                </div>
                <div className="md:col-span-6">
                  <label className="block text-slate-600 font-semibold mb-1">變更工程說明與現場依據</label>
                  <input
                    type="text"
                    required
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    placeholder="例：地下室遇堅硬岩層增加鑽掘深度，或減做部分工區項目"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="md:col-span-3 flex items-center justify-end gap-2">
                  {canApprove && (
                    <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={autoApprove}
                        onChange={e => setAutoApprove(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>直接核准</span>
                    </label>
                  )}
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    送出變更單
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* 變更單歷史清單 */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-800">合約變更單 (CO) 稽核歷程</span>
              <span className="text-slate-500 font-mono tabular-nums">共 {changeOrders.length} 筆</span>
            </div>
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-100/70 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">變更單號</th>
                  <th className="py-2.5 px-3">類型</th>
                  <th className="py-2.5 px-3">變更事由</th>
                  <th className="py-2.5 px-3 text-right">金額 (NTD)</th>
                  <th className="py-2.5 px-3">開單／狀態</th>
                  <th className="py-2.5 px-3 text-right">審核操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {changeOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      尚無追加減變更單，目前合約維持原始發包總價。
                    </td>
                  </tr>
                ) : (
                  changeOrders.map(co => {
                    const isDeduct = co.itemType === 'DEDUCTION';
                    return (
                      <tr key={co.id} className={isDeduct ? 'bg-rose-50/50 text-rose-950' : 'hover:bg-slate-50'}>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{co.coNumber}</td>
                        <td className="py-2.5 px-3 font-semibold">
                          {isDeduct ? (
                            <span className="text-rose-700">追減扣項 (-)</span>
                          ) : (
                            <span className="text-emerald-700">追加工程 (+)</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{co.reason}</td>
                        <td className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${isDeduct ? 'text-rose-700' : 'text-slate-900'}`}>
                          {isDeduct ? '- ' : '+ '}NT$ {co.amount.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">
                          {co.createdAt} ·{' '}
                          <span
                            className={`font-bold ${
                              co.status === 'APPROVED'
                                ? 'text-emerald-700'
                                : co.status === 'REJECTED'
                                ? 'text-slate-400'
                                : 'text-amber-700'
                            }`}
                          >
                            {co.status === 'APPROVED' ? '已核准併入天花板' : co.status === 'REJECTED' ? '已駁回' : '待簽核'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {co.status === 'PENDING' && canApprove ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleApproveCo(co)}
                                className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>核准</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRejectCo(co)}
                                className="px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>駁回</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">{co.approvedAt || '-'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
