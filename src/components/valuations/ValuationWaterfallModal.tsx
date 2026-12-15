import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Lock, Send, X } from 'lucide-react';
import type { Subcontract, Valuation, ValuationItem } from '../../types/erp';
import {
  approveValuation,
  calculateValuationMath,
  computeSubcontractWaterfallSummary,
  getValuationItems,
  postValuationToAp,
  saveValuation,
  voidValuation
} from '../../db/sqlite';
import { ConfirmDialogModal } from '../widgets/ConfirmDialogModal';
import { ValuationItemsSection, type ValuationDraftLineItem } from './ValuationItemsSection';

interface ValuationWaterfallModalProps {
  isOpen: boolean;
  subcontract: Subcontract | null;
  editingValuation: Valuation | null;
  canWrite: boolean;
  canApprove: boolean;
  operatorName: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
  onChanged: () => void;
}

export const ValuationWaterfallModal: React.FC<ValuationWaterfallModalProps> = ({
  isOpen,
  subcontract,
  editingValuation,
  canWrite,
  canApprove,
  operatorName,
  onClose,
  onNotify,
  onChanged,
}) => {
  const [periodName, setPeriodName] = useState('');
  const [billingPeriod, setBillingPeriod] = useState('');
  const [isFinalPeriod, setIsFinalPeriod] = useState(false);
  const [isTaxExclusive, setIsTaxExclusive] = useState(true);
  const [manualGrossAmount, setManualGrossAmount] = useState(0);
  const [retentionDeductionAmount, setRetentionDeductionAmount] = useState(0);
  const [prepaidDeductionAmount, setPrepaidDeductionAmount] = useState(0);
  const [extraOtherDeduction, setExtraOtherDeduction] = useState(0);
  const [overrideReason, setOverrideReason] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [items, setItems] = useState<ValuationDraftLineItem[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [postConfirmOpen, setPostConfirmOpen] = useState(false);

  const waterfall = useMemo(() => {
    if (!subcontract) return null;
    return computeSubcontractWaterfallSummary(subcontract.id, editingValuation?.id);
  }, [subcontract, editingValuation]);

  useEffect(() => {
    if (!isOpen || !subcontract) return;
    setErrorMsg('');
    setVoidModalOpen(false);
    setPostConfirmOpen(false);
    setVoidReason('');

    const today = new Date().toISOString().slice(0, 10);
    const dueDefault = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

    if (editingValuation) {
      const loadedItems: ValuationItem[] = getValuationItems(editingValuation.id);
      const itemDedSum = loadedItems.filter(i => i.itemType === 'DEDUCTION').reduce((s, i) => s + i.currentAmount, 0);
      setPeriodName(editingValuation.periodName);
      setBillingPeriod(editingValuation.billingPeriod || today.slice(0, 7));
      setIsFinalPeriod(Boolean(editingValuation.isFinalPeriod));
      setIsTaxExclusive(editingValuation.isTaxExclusive !== false);
      setManualGrossAmount(editingValuation.grossAmount);
      setRetentionDeductionAmount(editingValuation.retentionDeductionAmount);
      setPrepaidDeductionAmount(editingValuation.prepaidDeductionAmount);
      setExtraOtherDeduction(Math.max(0, editingValuation.otherDeductionAmount - itemDedSum));
      setOverrideReason(editingValuation.overrideReason || '');
      setInvoiceNumber('');
      setPaymentDueDate(dueDefault);
      setItems(
        loadedItems.map(i => ({
          itemType: i.itemType,
          itemName: i.itemName,
          unit: i.unit,
          contractQuantity: i.contractQuantity,
          contractUnitPrice: i.contractUnitPrice,
          previousQty: i.previousQty,
          currentQty: i.currentQty,
          currentAmount: i.currentAmount,
          remark: i.remark || '',
        }))
      );
    } else {
      const nextPeriod = 1;
      setPeriodName(`第 ${nextPeriod} 期估驗`);
      setBillingPeriod(today.slice(0, 7));
      setIsFinalPeriod(false);
      setIsTaxExclusive(subcontract.isTaxExclusive !== false);
      setManualGrossAmount(0);
      setRetentionDeductionAmount(0);
      setPrepaidDeductionAmount(0);
      setExtraOtherDeduction(0);
      setOverrideReason('');
      setInvoiceNumber('');
      setPaymentDueDate(dueDefault);
      setItems([
        {
          itemType: 'NORMAL',
          itemName: `${subcontract.contractName} - 本期施工完成`,
          unit: '式',
          contractQuantity: 1,
          contractUnitPrice: 0,
          previousQty: 0,
          currentQty: 1,
          currentAmount: 0,
          remark: '',
        },
      ]);
    }
  }, [isOpen, subcontract, editingValuation]);

  if (!isOpen || !subcontract || !waterfall) return null;

  const isLocked = editingValuation?.status === 'POSTED' || editingValuation?.status === 'VOIDED';
  const itemNormalSum = items.filter(i => i.itemType !== 'DEDUCTION').reduce((s, i) => s + Math.round(i.currentAmount || 0), 0);
  const itemDedSum = items.filter(i => i.itemType === 'DEDUCTION').reduce((s, i) => s + Math.round(i.currentAmount || 0), 0);

  const effectiveGross = isFinalPeriod
    ? waterfall.remainingCeiling
    : itemNormalSum > 0
    ? itemNormalSum
    : Math.round(manualGrossAmount || 0);

  const math = calculateValuationMath({
    grossAmount: effectiveGross,
    retentionDeductionAmount,
    prepaidDeductionAmount: Math.min(subcontract.prepaidRemaining, prepaidDeductionAmount),
    itemDeductionAmount: itemDedSum,
    extraOtherDeduction,
    isTaxExclusive,
    taxRate: 0.05,
  });

  const cumulativeAfter = waterfall.previousApprovedGross + math.grossAmount;
  const exceedsCeiling = !isFinalPeriod && cumulativeAfter > waterfall.contractCeiling;
  const cumulativePct =
    waterfall.contractCeiling > 0
      ? Math.min(120, Number(((cumulativeAfter / waterfall.contractCeiling) * 100).toFixed(1)))
      : 0;

  const handleSave = (submitMode: 'DRAFT' | 'SUBMIT') => {
    setErrorMsg('');
    try {
      const saved = saveValuation(
        {
          id: editingValuation?.id,
          subcontractId: subcontract.id,
          periodName,
          billingPeriod,
          grossAmount: effectiveGross,
          retentionDeductionAmount: math.retentionDeductionAmount,
          prepaidDeductionAmount: math.prepaidDeductionAmount,
          extraOtherDeduction,
          isFinalPeriod,
          isTaxExclusive,
          taxRate: 0.05,
          submitMode,
          overrideReason,
          items,
        },
        operatorName
      );
      onNotify(
        saved.status === 'PENDING_OVERRIDE'
          ? `估驗單 ${saved.valuationNumber} 累計超過合約天花板，已送出進入「超額特簽審核」！`
          : submitMode === 'SUBMIT'
          ? `估驗單 ${saved.valuationNumber} 已正式送審。`
          : `估驗單 ${saved.valuationNumber} 已暫存草稿。`
      );
      onChanged();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || '儲存估驗單失敗');
    }
  };

  const handleApprove = () => {
    if (!editingValuation) return;
    setErrorMsg('');
    try {
      approveValuation(editingValuation.id, operatorName, overrideReason);
      onNotify(`估驗單 ${editingValuation.valuationNumber} 已核准，可執行過帳立帳拋轉出納 AP。`);
      onChanged();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || '核准失敗');
    }
  };

  const handleConfirmPost = () => {
    if (!editingValuation) return;
    setErrorMsg('');
    try {
      postValuationToAp(editingValuation.id, invoiceNumber, paymentDueDate, operatorName);
      onNotify(`估驗單 ${editingValuation.valuationNumber} 已過帳，並自動轉立應付對帳與 AP 清冊！`);
      setPostConfirmOpen(false);
      onChanged();
      onClose();
    } catch (err: any) {
      setPostConfirmOpen(false);
      setErrorMsg(err?.message || '過帳失敗');
    }
  };

  const handleConfirmVoid = () => {
    if (!editingValuation) return;
    setErrorMsg('');
    try {
      voidValuation(editingValuation.id, voidReason, operatorName);
      onNotify(`已作廢沖銷估驗單 ${editingValuation.valuationNumber}，並還原合約預付款與案場成本。`);
      setVoidModalOpen(false);
      onChanged();
      onClose();
    } catch (err: any) {
      setVoidModalOpen(false);
      setErrorMsg(err?.message || '作廢失敗');
    }
  };

  const addItemRow = (type: 'NORMAL' | 'DEDUCTION') => {
    setItems(prev => [
      ...prev,
      {
        itemType: type,
        itemName: type === 'DEDUCTION' ? '工區違規／代料扣款 (粉紅扣項)' : '新增工程計價項目',
        unit: '式',
        contractQuantity: 1,
        contractUnitPrice: 0,
        previousQty: 0,
        currentQty: 1,
        currentAmount: 0,
        remark: '',
      },
    ]);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-2xs p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-white w-full max-w-5xl rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Top Bar */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-bold text-indigo-700">
                {editingValuation ? editingValuation.valuationNumber : '新建期別估驗單'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{subcontract.contractCode}</span>
              <span aria-hidden="true">·</span>
              <span>{subcontract.subcontractorName}</span>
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

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
              {errorMsg}
            </div>
          )}

          {/* 瀑布累計進度基準條 */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <div className="text-slate-500">最新合約天花板</div>
                <div className="font-mono tabular-nums text-sm font-bold text-slate-900">
                  NT$ {waterfall.contractCeiling.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500">歷次累計已送審/核准</div>
                <div className="font-mono tabular-nums text-sm font-bold text-indigo-700">
                  NT$ {waterfall.previousApprovedGross.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500">本期請款毛額 (A)</div>
                <div className="font-mono tabular-nums text-sm font-bold text-emerald-700">
                  NT$ {math.grossAmount.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-500">尚未請領餘額 (含本期後)</div>
                <div
                  className={`font-mono tabular-nums text-sm font-bold ${
                    exceedsCeiling ? 'text-rose-700' : 'text-slate-900'
                  }`}
                >
                  NT$ {(waterfall.contractCeiling - cumulativeAfter).toLocaleString()}
                </div>
              </div>
            </div>
            <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden flex">
              <div
                className="bg-indigo-600 h-full"
                style={{
                  width: `${
                    waterfall.contractCeiling > 0
                      ? Math.min(100, (waterfall.previousApprovedGross / waterfall.contractCeiling) * 100)
                      : 0
                  }%`,
                }}
              />
              <div
                className={`h-full ${exceedsCeiling ? 'bg-rose-500' : 'bg-emerald-500'}`}
                style={{
                  width: `${
                    waterfall.contractCeiling > 0
                      ? Math.min(100, (math.grossAmount / waterfall.contractCeiling) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-slate-500 font-mono tabular-nums">
              <span>歷次累計 + 本期請款佔合約天花板比例：{cumulativePct}%</span>
              <span>預付款待抵餘額：NT$ {subcontract.prepaidRemaining.toLocaleString()}</span>
            </div>
          </div>

          {exceedsCeiling && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">超越合約天花板警示：</span>
                目前累計估驗毛額 (NT$ {cumulativeAfter.toLocaleString()}) 已超過合約總額天花板 (NT${' '}
                {waterfall.contractCeiling.toLocaleString()})。送出後將自動轉入「超額特簽 (PENDING_OVERRIDE)」，需主管填寫核准理由方能核定！
              </div>
            </div>
          )}

          {/* 期別控制與硬防呆閘門 */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">請款期別摘要名稱</label>
              <input
                type="text"
                disabled={isLocked}
                value={periodName}
                onChange={e => setPeriodName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100 text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">請款歸屬期別 (YYYY-MM)</label>
              <input
                type="month"
                disabled={isLocked}
                value={billingPeriod}
                onChange={e => setBillingPeriod(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono disabled:bg-slate-100 text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex items-center gap-2 pb-1">
              <label
                className={`w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border font-bold cursor-pointer transition-colors ${
                  isFinalPeriod
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={isLocked}
                  checked={isFinalPeriod}
                  onChange={e => setIsFinalPeriod(e.target.checked)}
                  className="sr-only"
                />
                <Lock className="w-3.5 h-3.5" />
                <span>{isFinalPeriod ? '已鎖定：最後一期結案' : '設為最後一期結案'}</span>
              </label>
            </div>
          </div>

          <ValuationItemsSection
            items={items}
            isLocked={isLocked}
            isFinalPeriod={isFinalPeriod}
            remainingCeiling={waterfall.remainingCeiling}
            effectiveGross={effectiveGross}
            onChangeItems={setItems}
            onAddItemRow={addItemRow}
          />

          {/* 扣抵計算與應付總計瀑布面板 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-slate-800">押款、預付沖抵與稅制設定</h4>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => setIsTaxExclusive(prev => !prev)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer border ${
                    isTaxExclusive
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {isTaxExclusive ? '開立發票 · 計 5% 營業稅' : '免稅工班 · 稅額鎖定 0'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">本期扣留保留款</label>
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={() =>
                          setRetentionDeductionAmount(Math.round(effectiveGross * ((subcontract.retentionRate || 10) / 100)))
                        }
                        className="text-[11px] text-indigo-600 hover:underline font-semibold cursor-pointer"
                      >
                        依 {subcontract.retentionRate}% 試算
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    disabled={isLocked}
                    value={retentionDeductionAmount || ''}
                    onChange={e => setRetentionDeductionAmount(Math.max(0, Math.round(Number(e.target.value || 0))))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono tabular-nums text-right disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">本期抵扣預付款</label>
                    <span className="text-[11px] text-slate-400 font-mono">
                      餘 {subcontract.prepaidRemaining.toLocaleString()}
                    </span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={subcontract.prepaidRemaining}
                    step={1}
                    disabled={isLocked || subcontract.prepaidRemaining <= 0}
                    value={prepaidDeductionAmount || ''}
                    onChange={e =>
                      setPrepaidDeductionAmount(
                        Math.min(subcontract.prepaidRemaining, Math.max(0, Math.round(Number(e.target.value || 0))))
                      )
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono tabular-nums text-right disabled:bg-slate-100"
                  />
                </div>
              </div>

              {itemNormalSum === 0 && !isFinalPeriod && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">本期手動請款毛額 (未細分工項時)</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    disabled={isLocked}
                    value={manualGrossAmount || ''}
                    onChange={e => setManualGrossAmount(Math.max(0, Math.round(Number(e.target.value || 0))))}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono tabular-nums text-right disabled:bg-slate-100"
                  />
                </div>
              )}

              {(exceedsCeiling || editingValuation?.status === 'PENDING_OVERRIDE' || overrideReason) && (
                <div>
                  <label className="block font-semibold text-amber-800 mb-1">超額特簽例外核准理由</label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={overrideReason}
                    onChange={e => setOverrideReason(e.target.value)}
                    placeholder="說明超額計價之工程背景與核准依據..."
                    className="w-full px-3 py-1.5 border border-amber-300 bg-amber-50/50 rounded-lg text-slate-900"
                  />
                </div>
              )}

              {editingValuation?.status === 'APPROVED' && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">廠商發票字軌 (過帳選填)</label>
                    <input
                      type="text"
                      value={invoiceNumber}
                      onChange={e => setInvoiceNumber(e.target.value)}
                      placeholder="例：CD-44556677"
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">預計應付到期日</label>
                    <input
                      type="date"
                      value={paymentDueDate}
                      onChange={e => setPaymentDueDate(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 結算公式摘要卡 */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2 font-mono tabular-nums">
              <div className="flex justify-between text-slate-700">
                <span className="font-sans">本期施工請款毛額 (A)</span>
                <span className="font-bold">NT$ {math.grossAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans">減：本期扣留保留款 (B)</span>
                <span>- NT$ {math.retentionDeductionAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span className="font-sans">減：本期預付款沖抵 (C)</span>
                <span>- NT$ {math.prepaidDeductionAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-rose-700">
                <span className="font-sans font-semibold">減：粉紅扣款與罰款減項 (D)</span>
                <span className="font-bold">- NT$ {math.otherDeductionAmount.toLocaleString()}</span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex justify-between text-slate-900 font-bold">
                <span className="font-sans">未稅計稅基準 (E = A - B - C - D)</span>
                <span>NT$ {math.netPayableAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-indigo-700">
                <span className="font-sans">加：營業稅額 ({isTaxExclusive ? '5%' : '免稅鎖定 0%'})</span>
                <span>+ NT$ {math.taxAmount.toLocaleString()}</span>
              </div>
              <div className="border-t border-slate-300 pt-2 flex justify-between items-baseline text-slate-900">
                <span className="font-sans font-bold text-sm">本期實付含稅應付總額</span>
                <span className="text-xl font-bold text-indigo-700">NT$ {math.totalAmount.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* 底部動作列 */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              {editingValuation && editingValuation.status !== 'VOIDED' && canApprove && (
                <button
                  type="button"
                  onClick={() => setVoidModalOpen(true)}
                  className="px-3.5 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>作廢沖銷此估驗單</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
              >
                關閉
              </button>

              {!isLocked && canWrite && (
                <>
                  <button
                    type="button"
                    onClick={() => handleSave('DRAFT')}
                    className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold cursor-pointer"
                  >
                    暫存草稿
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave('SUBMIT')}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{exceedsCeiling ? '送出並呈核超額特簽' : '送出審核'}</span>
                  </button>
                </>
              )}

              {editingValuation &&
                ['DRAFT', 'SUBMITTED', 'PENDING_OVERRIDE'].includes(editingValuation.status) &&
                canApprove && (
                  <button
                    type="button"
                    onClick={handleApprove}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{editingValuation.status === 'PENDING_OVERRIDE' ? '特簽核准放行' : '主管核准估驗'}</span>
                  </button>
                )}

              {editingValuation?.status === 'APPROVED' && canApprove && (
                <button
                  type="button"
                  onClick={() => setPostConfirmOpen(true)}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>正式過帳立帳 ➔ 拋轉出納應付</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 過帳二次確認 */}
      <ConfirmDialogModal
        isOpen={postConfirmOpen}
        title="確認過帳估驗單並拋轉應付帳款？"
        variant="warning"
        message={
          <span>
            過帳單號 <strong>{editingValuation?.valuationNumber}</strong> 後，將鎖定本期明細並自動立帳應付{' '}
            <strong>NT$ {math.totalAmount.toLocaleString()}</strong> 至出納待放款清冊與案場實績成本。
          </span>
        }
        confirmText="確認過帳並拋轉 AP"
        onConfirm={handleConfirmPost}
        onCancel={() => setPostConfirmOpen(false)}
      />

      {/* 作廢輸入理由確認 */}
      <ConfirmDialogModal
        isOpen={voidModalOpen}
        title="作廢並沖銷估驗單"
        variant="danger"
        message={
          <div className="space-y-2">
            <p>確定作廢 {editingValuation?.valuationNumber}？系統將同步沖銷未付款 AP 並回滾預付款扣抵額度。</p>
            <input
              type="text"
              value={voidReason}
              onChange={e => setVoidReason(e.target.value)}
              placeholder="請填寫作廢原因（必填）..."
              className="w-full px-3 py-2 border border-rose-300 rounded-lg text-xs text-slate-900 outline-none"
            />
          </div>
        }
        confirmText="確認作廢沖銷"
        onConfirm={handleConfirmVoid}
        onCancel={() => setVoidModalOpen(false)}
      />
    </div>
  );
};
