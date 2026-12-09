// src/components/finance/ap/ApInvoiceSplitsSection.tsx
// 🧾 應付對帳多發票／跨法人／混合現金拆帳編輯區塊（升級版 B 方案）

import React from 'react';
import { AlertTriangle, CheckCircle2, Layers, Plus, Trash2 } from 'lucide-react';
import {
  ApReconciliationInvoiceSplit,
  Company,
} from '../../../types/erp';

export interface SplitValidationSummary {
  splitsNetSum: number;
  splitsTaxSum: number;
  splitsGrandTotal: number;
  netDiff: number;
  isNetBalanced: boolean;
  hasInvalidTax: boolean;
  hasMissingCompany: boolean;
  hasNonPositiveNet: boolean;
  isAllValid: boolean;
}

export function evaluateInvoiceSplits(
  splits: ApReconciliationInvoiceSplit[],
  baseNetAmount: number,
  taxRate: number,
  taxTolerance: number
): SplitValidationSummary {
  const active = splits.filter(s => s.status !== 'VOIDED');
  let splitsNetSum = 0;
  let splitsTaxSum = 0;
  let splitsGrandTotal = 0;
  let hasInvalidTax = false;
  let hasMissingCompany = false;
  let hasNonPositiveNet = false;

  for (const sp of active) {
    const net = Number(sp.netAmount || 0);
    const tax = sp.hasInvoice ? Number(sp.taxAmount || 0) : 0;
    const total = Number(sp.totalAmount ?? net + tax);
    splitsNetSum += net;
    splitsTaxSum += tax;
    splitsGrandTotal += total;
    if (!sp.buyerCompanyId) hasMissingCompany = true;
    if (net <= 0) hasNonPositiveNet = true;
    if (sp.hasInvoice) {
      const autoTax = Math.round(net * taxRate);
      if (Math.abs(tax - autoTax) > taxTolerance) {
        hasInvalidTax = true;
      }
    }
  }

  const netDiff = baseNetAmount - splitsNetSum;
  const isNetBalanced = active.length > 0 && Math.abs(netDiff) <= 1;
  const isAllValid =
    isNetBalanced && !hasInvalidTax && !hasMissingCompany && !hasNonPositiveNet;

  return {
    splitsNetSum,
    splitsTaxSum,
    splitsGrandTotal,
    netDiff,
    isNetBalanced,
    hasInvalidTax,
    hasMissingCompany,
    hasNonPositiveNet,
    isAllValid,
  };
}

interface ApInvoiceSplitsSectionProps {
  multiSplitMode: boolean;
  onToggleMultiSplitMode: (next: boolean) => void;
  splits: ApReconciliationInvoiceSplit[];
  onChangeSplits: (next: ApReconciliationInvoiceSplit[]) => void;
  baseNetAmount: number;
  defaultCompanyId: string;
  defaultInvoiceDate: string;
  companies: Company[];
  taxRate: number;
  taxRatePct: number;
  taxTolerance: number;
  bossInvoicePolicy: 'STRICT_INVOICE_MATCH' | 'ALLOW_BOSS_ADVANCE';
}

export const ApInvoiceSplitsSection: React.FC<ApInvoiceSplitsSectionProps> = ({
  multiSplitMode,
  onToggleMultiSplitMode,
  splits,
  onChangeSplits,
  baseNetAmount,
  defaultCompanyId,
  defaultInvoiceDate,
  companies,
  taxRate,
  taxRatePct,
  taxTolerance,
  bossInvoicePolicy,
}) => {
  const summary = evaluateInvoiceSplits(splits, baseNetAmount, taxRate, taxTolerance);
  const remainingNet = Math.max(0, baseNetAmount - summary.splitsNetSum);

  const createSplitRow = (
    hasInvoice: boolean,
    netAmount: number,
    buyerCompId?: string
  ): ApReconciliationInvoiceSplit => {
    const cleanNet = Math.max(0, Math.round(netAmount));
    const tax = hasInvoice ? Math.round(cleanNet * taxRate) : 0;
    return {
      id: `APS-${Date.now()}-${Math.floor(Math.random() * 9000) + 1000}`,
      reconciliationId: '',
      seqIndex: splits.length + 1,
      buyerCompanyId: buyerCompId || defaultCompanyId || companies[0]?.id || 'COMP-01',
      hasInvoice,
      invoiceNumber: '',
      invoiceDate: hasInvoice ? defaultInvoiceDate : undefined,
      taxType: hasInvoice ? 'TAX_EXCLUSIVE' : 'TAX_EXEMPT',
      netAmount: cleanNet,
      taxAmount: tax,
      totalAmount: cleanNet + tax,
      isBossAdvance: false,
      status: 'APPROVED',
      notes: '',
    };
  };

  const updateRow = (
    rowId: string,
    updater: (prev: ApReconciliationInvoiceSplit) => ApReconciliationInvoiceSplit
  ) => {
    onChangeSplits(
      splits.map(sp => (sp.id === rowId ? updater(sp) : sp))
    );
  };

  const handleAddRow = (hasInvoice: boolean, prefillRemaining: boolean = false) => {
    const initialNet = prefillRemaining ? remainingNet : 0;
    const altComp =
      !prefillRemaining && companies.length > 1 && splits.length > 0
        ? companies.find(c => c.id !== splits[splits.length - 1].buyerCompanyId)?.id || defaultCompanyId
        : defaultCompanyId;
    onChangeSplits([...splits, createSplitRow(hasInvoice, initialNet, altComp)]);
  };

  const handleRemoveRow = (rowId: string) => {
    if (splits.length <= 1) return;
    onChangeSplits(
      splits
        .filter(s => s.id !== rowId)
        .map((s, idx) => ({ ...s, seqIndex: idx + 1 }))
    );
  };

  return (
    <div className="bg-slate-50/70 border border-indigo-200 rounded-xl p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-indigo-600" />
          <div>
            <div className="text-xs font-bold text-slate-900">
              憑證開立與拆帳方式（單張整筆立帳 ／ 多張發票・跨法人・混合現金拆帳）
            </div>
            <div className="text-[11px] text-slate-500">
              支援同一批進貨要求廠商開立多張不同公司抬頭發票（如甲公司 60+20 萬、乙公司 20 萬），或部分品項免票現金價，出納將依各列公司別各自開票或付款。
            </div>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] shrink-0">
          <button
            type="button"
            onClick={() => onToggleMultiSplitMode(false)}
            className={`px-2.5 py-1 rounded-md font-bold cursor-pointer transition-colors ${
              !multiSplitMode
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            單一憑證／整單立帳
          </button>
          <button
            type="button"
            onClick={() => onToggleMultiSplitMode(true)}
            className={`px-2.5 py-1 rounded-md font-bold cursor-pointer transition-colors ${
              multiSplitMode
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            多發票／跨法人／混合現金拆帳
          </button>
        </div>
      </div>

      {multiSplitMode && (
        <div className="space-y-2.5">
          {/* 操作按鈕列 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAddRow(true, false)}
                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>新增發票拆帳列</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddRow(false, false)}
                className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>新增免票現金列</span>
              </button>
              {remainingNet > 0 && (
                <button
                  type="button"
                  onClick={() => handleAddRow(true, true)}
                  className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  ＋依剩餘未稅額 (NT$ {remainingNet.toLocaleString()}) 補開一列
                </button>
              )}
            </div>

            <span className="text-[11px] text-slate-500">
              本期應核對未稅淨額：<b className="font-mono text-slate-900">NT$ {baseNetAmount.toLocaleString()}</b>
            </span>
          </div>

          {/* 明細表格 */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="p-2 w-10 text-center">#</th>
                  <th className="p-2 min-w-[130px]">買受法人公司</th>
                  <th className="p-2 min-w-[115px]">憑證模式</th>
                  <th className="p-2 min-w-[120px]">發票字軌 / 日期</th>
                  <th className="p-2 text-right min-w-[135px]">未稅金額 (NT$)</th>
                  <th className="p-2 text-right min-w-[110px]">營業稅 ({taxRatePct}%)</th>
                  <th className="p-2 text-right min-w-[100px]">含稅實付小計</th>
                  <th className="p-2 text-center w-12">刪除</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {splits.map((sp, idx) => {
                  const isPaid = sp.status === 'PAID';
                  const autoTax = sp.hasInvoice ? Math.round((sp.netAmount || 0) * taxRate) : 0;
                  const taxDiff = sp.hasInvoice ? Math.abs((sp.taxAmount || 0) - autoTax) : 0;
                  const isTaxBad = sp.hasInvoice && taxDiff > taxTolerance;
                  const fillAmount = Math.max(0, (sp.netAmount || 0) + summary.netDiff);

                  return (
                    <tr key={sp.id} className={isPaid ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'}>
                      <td className="p-2 text-center font-mono font-bold text-slate-500">
                        <div>#{idx + 1}</div>
                        {isPaid && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-emerald-100 text-emerald-800 block mt-0.5">
                            已付
                          </span>
                        )}
                      </td>
                      <td className="p-2 space-y-1">
                        <select
                          disabled={isPaid}
                          value={sp.buyerCompanyId}
                          onChange={e =>
                            updateRow(sp.id, prev => ({ ...prev, buyerCompanyId: e.target.value }))
                          }
                          className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 font-bold text-slate-800 outline-none disabled:bg-slate-100"
                        >
                          {companies.map(c => (
                            <option key={c.id} value={c.id}>
                              {c.shortName || c.name} {c.taxId ? `(${c.taxId})` : ''}
                            </option>
                          ))}
                        </select>
                        {sp.hasInvoice && bossInvoicePolicy === 'ALLOW_BOSS_ADVANCE' && (
                          <label className="inline-flex items-center gap-1 text-[10px] text-amber-800 font-semibold cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={isPaid}
                              checked={Boolean(sp.isBossAdvance)}
                              onChange={e =>
                                updateRow(sp.id, prev => ({ ...prev, isBossAdvance: e.target.checked }))
                              }
                            />
                            <span>老闆私帳代墊</span>
                          </label>
                        )}
                      </td>
                      <td className="p-2">
                        <select
                          disabled={isPaid}
                          value={sp.hasInvoice ? 'INVOICE' : 'NO_INVOICE_CASH'}
                          onChange={e => {
                            const nextHasInv = e.target.value === 'INVOICE';
                            updateRow(sp.id, prev => {
                              const nextTax = nextHasInv ? Math.round((prev.netAmount || 0) * taxRate) : 0;
                              return {
                                ...prev,
                                hasInvoice: nextHasInv,
                                taxType: nextHasInv ? 'TAX_EXCLUSIVE' : 'TAX_EXEMPT',
                                invoiceNumber: nextHasInv ? prev.invoiceNumber : '',
                                invoiceDate: nextHasInv ? prev.invoiceDate || defaultInvoiceDate : undefined,
                                taxAmount: nextTax,
                                totalAmount: (prev.netAmount || 0) + nextTax,
                                isBossAdvance: nextHasInv ? prev.isBossAdvance : false,
                              };
                            });
                          }}
                          className={`w-full border rounded px-1.5 py-1 font-bold outline-none disabled:bg-slate-100 ${
                            sp.hasInvoice
                              ? 'bg-indigo-50/50 border-indigo-200 text-indigo-800'
                              : 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                          }`}
                        >
                          <option value="INVOICE">進項發票 (含稅)</option>
                          <option value="NO_INVOICE_CASH">免票現金價 (0稅)</option>
                        </select>
                      </td>
                      <td className="p-2 space-y-1">
                        <input
                          type="text"
                          disabled={isPaid || !sp.hasInvoice}
                          value={sp.hasInvoice ? sp.invoiceNumber || '' : ''}
                          onChange={e =>
                            updateRow(sp.id, prev => ({
                              ...prev,
                              invoiceNumber: e.target.value.toUpperCase(),
                            }))
                          }
                          placeholder={sp.hasInvoice ? '如 AB-12345678' : '免開發票'}
                          className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 font-mono font-bold text-slate-800 outline-none disabled:bg-slate-100 disabled:text-slate-400"
                        />
                        {sp.hasInvoice && (
                          <input
                            type="date"
                            disabled={isPaid}
                            value={sp.invoiceDate || defaultInvoiceDate}
                            onChange={e =>
                              updateRow(sp.id, prev => ({ ...prev, invoiceDate: e.target.value }))
                            }
                            className="w-full bg-white border border-slate-200 rounded px-1.5 py-0.5 font-mono text-[10px] text-slate-600 outline-none disabled:bg-slate-100"
                          />
                        )}
                      </td>
                      <td className="p-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <input
                            type="number"
                            min="0"
                            disabled={isPaid}
                            value={sp.netAmount || ''}
                            onChange={e => {
                              const nextNet = Math.max(0, Math.round(Number(e.target.value) || 0));
                              updateRow(sp.id, prev => {
                                const nextTax = prev.hasInvoice ? Math.round(nextNet * taxRate) : 0;
                                return {
                                  ...prev,
                                  netAmount: nextNet,
                                  taxAmount: nextTax,
                                  totalAmount: nextNet + nextTax,
                                };
                              });
                            }}
                            className="w-24 text-right bg-white border border-slate-300 rounded px-1.5 py-1 font-mono font-bold text-slate-900 outline-none disabled:bg-slate-100"
                          />
                          {!isPaid && summary.netDiff !== 0 && fillAmount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(sp.id, prev => {
                                  const nextTax = prev.hasInvoice ? Math.round(fillAmount * taxRate) : 0;
                                  return {
                                    ...prev,
                                    netAmount: fillAmount,
                                    taxAmount: nextTax,
                                    totalAmount: fillAmount + nextTax,
                                  };
                                })
                              }
                              className="px-1.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[10px] font-bold cursor-pointer shrink-0"
                              title="自動帶入未稅差額以達平衡"
                            >
                              補齊
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          min="0"
                          disabled={isPaid || !sp.hasInvoice}
                          value={sp.hasInvoice ? sp.taxAmount : 0}
                          onChange={e => {
                            const nextTax = Math.max(0, Math.round(Number(e.target.value) || 0));
                            updateRow(sp.id, prev => ({
                              ...prev,
                              taxAmount: nextTax,
                              totalAmount: (prev.netAmount || 0) + nextTax,
                            }));
                          }}
                          className={`w-20 text-right bg-white border rounded px-1.5 py-1 font-mono font-bold outline-none disabled:bg-slate-100 disabled:text-slate-400 ${
                            isTaxBad ? 'border-rose-500 text-rose-600 ring-1 ring-rose-500' : 'border-slate-300 text-slate-800'
                          }`}
                        />
                        {isTaxBad && (
                          <div className="text-[9px] text-rose-600 font-bold mt-0.5">
                            差 {taxDiff} &gt; ±{taxTolerance}
                          </div>
                        )}
                      </td>
                      <td className="p-2 text-right font-mono font-black text-indigo-700">
                        NT$ {(sp.totalAmount || 0).toLocaleString()}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          disabled={isPaid || splits.length <= 1}
                          onClick={() => handleRemoveRow(sp.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          title={isPaid ? '已放款不可刪除' : '刪除此拆帳列'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 核對平衡儀表條 */}
          <div
            className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
              summary.isAllValid
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2 text-xs">
              {summary.isAllValid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <div>
                <div className="font-bold">
                  {summary.isAllValid
                    ? `拆帳核對完全一致（共 ${splits.length} 筆憑證／付款單元，未稅合計與進貨淨額零誤差）`
                    : !summary.isNetBalanced
                    ? `拆帳未稅合計與本期應核對淨額尚差 NT$ ${Math.abs(summary.netDiff).toLocaleString()}（${
                        summary.netDiff > 0 ? '尚少分配' : '超出分配'
                      }）`
                    : summary.hasInvalidTax
                    ? `部分發票稅額與 ${taxRatePct}% 試算差異超出容差 ±${taxTolerance} 元`
                    : summary.hasNonPositiveNet
                    ? '所有拆帳列之未稅金額皆需大於 0'
                    : '請為每一列指定買受法人公司'}
                </div>
                <div className="text-[11px] opacity-85 font-mono">
                  拆帳未稅合計 NT$ {summary.splitsNetSum.toLocaleString()} / 應核對 NT$ {baseNetAmount.toLocaleString()} · 營業稅合計 NT$ {summary.splitsTaxSum.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="text-right font-mono">
              <div className="text-[10px] opacity-75">總計各公司實際含稅總支出</div>
              <div className="text-lg font-black">
                NT$ {summary.splitsGrandTotal.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
