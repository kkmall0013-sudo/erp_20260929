// src/components/inbound/InboundReceiptSplitModal.tsx
// ✂️ 現場進貨單明細層拆單 Modal（將同一進貨單內指定材料品項拆出為獨立子單號 INB-xxxx-1）

import React, { useEffect, useMemo, useState } from 'react';
import { Scissors, X, Building2, CheckSquare, Square, ShieldCheck, AlertCircle } from 'lucide-react';
import type { Company, InboundReceipt } from '../../types/erp';
import { splitInboundReceiptByItems } from '../../db/sqlite';

export interface InboundReceiptSplitModalProps {
  isOpen: boolean;
  receipt: InboundReceipt | null;
  companies?: Company[];
  operatorName?: string;
  onClose: () => void;
  onSplitSuccess: (result: { parentReceipt: InboundReceipt; childReceipt: InboundReceipt }) => void;
  triggerToast?: (msg: string, type?: 'success' | 'warn' | 'error') => void;
}

const SPLIT_TAG_PRESETS = [
  '現金免票拆單',
  '甲公司帳獨立請款',
  '乙公司帳獨立請款',
  '單獨開票結算',
];

export const InboundReceiptSplitModal: React.FC<InboundReceiptSplitModalProps> = ({
  isOpen,
  receipt,
  companies = [],
  operatorName = '系統操作員',
  onClose,
  onSplitSuccess,
  triggerToast = () => {},
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [splitTag, setSplitTag] = useState<string>('現金免票拆單');
  const [childCompanyId, setChildCompanyId] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const items = receipt?.items || [];

  useEffect(() => {
    if (isOpen && receipt) {
      // 預設預選第一筆以外或清空讓使用者自行勾選（至少留 1 筆給母單）
      setSelectedIds(new Set());
      setSplitTag('現金免票拆單');
      setChildCompanyId(receipt.companyId || '');
      setNotes('');
      setIsSubmitting(false);
    }
  }, [isOpen, receipt]);

  const stats = useMemo(() => {
    let childAmount = 0;
    let remainingAmount = 0;
    let selectedCount = 0;
    for (const it of items) {
      const amt = Number(it.lineTotal || 0);
      if (selectedIds.has(it.id)) {
        childAmount += amt;
        selectedCount += 1;
      } else {
        remainingAmount += amt;
      }
    }
    const remainingCount = items.length - selectedCount;
    return { childAmount, remainingAmount, selectedCount, remainingCount };
  }, [items, selectedIds]);

  if (!isOpen || !receipt) return null;

  const canConfirmSplit =
    items.length >= 2 && stats.selectedCount >= 1 && stats.remainingCount >= 1 && !isSubmitting;

  const handleToggleItem = (itemId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        if (next.size + 1 >= items.length) {
          triggerToast('⚠️ 不可將全部明細都拆出，母單須至少保留 1 筆明細項目', 'warn');
          return prev;
        }
        next.add(itemId);
      }
      return next;
    });
  };

  const handleSubmitSplit = () => {
    if (!canConfirmSplit) return;
    setIsSubmitting(true);
    try {
      const result = splitInboundReceiptByItems(receipt.id, Array.from(selectedIds), {
        operatorName,
        splitTag: splitTag.trim() || undefined,
        companyId: childCompanyId || receipt.companyId,
        notes: notes.trim() || undefined,
      });
      triggerToast(
        `✂️ 拆單完成！已產生子單【${result.childReceipt.receiptNumber}】（NT$ ${result.childReceipt.totalAmount.toLocaleString()}），母單剩餘 NT$ ${result.parentReceipt.totalAmount.toLocaleString()}`,
        'success'
      );
      onSplitSuccess(result);
      onClose();
    } catch (err: any) {
      triggerToast(err?.message || '拆單執行失敗', 'error');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl my-6 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* 頂欄 */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-amber-500/20 border border-amber-400/40 rounded-lg text-amber-300">
              <Scissors className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base">進貨簽收單明細層拆單</h3>
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-indigo-500/30 border border-indigo-400/40 text-indigo-200">
                  {receipt.receiptNumber}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                勾選要獨立結算（如免開發票現金價或獨立公司帳）的明細，系統將自動抽離至尾綴新子單號
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 主內容區 */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
          {/* 母單資訊摘要 */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
            <div>
              <span className="text-[11px] text-slate-500 block">供料廠商</span>
              <span className="font-bold text-slate-900">{receipt.vendorNameSnapshot || receipt.vendorId}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">歸屬案場</span>
              <span className="font-bold text-indigo-700">{receipt.projectNameSnapshot || receipt.projectId}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">送貨簽收單號</span>
              <span className="font-mono font-bold text-slate-800">{receipt.deliveryNoteNumber || '—'}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">原未稅總額</span>
              <span className="font-mono font-bold text-slate-900">NT$ {receipt.totalAmount.toLocaleString()}</span>
            </div>
          </div>

          {items.length < 2 ? (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>此進貨單僅包含 {items.length} 筆明細，須至少 2 筆以上材料項目才能拆出獨立子單。</span>
            </div>
          ) : (
            <>
              {/* 可勾選明細清冊 */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-bold text-slate-800">
                    步驟 1：勾選要拆出獨立請款的材料明細（已選 {stats.selectedCount} / {items.length} 筆）
                  </span>
                  <span className="text-[11px] text-slate-500">
                    母單須至少保留 1 筆明細
                  </span>
                </div>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3 w-10 text-center">拆出</th>
                        <th className="py-2.5 px-3">品名 / 規格</th>
                        <th className="py-2.5 px-3 text-right">數量 / 單位</th>
                        <th className="py-2.5 px-3 text-right">單價</th>
                        <th className="py-2.5 px-3 text-right">未稅小計</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map(it => {
                        const checked = selectedIds.has(it.id);
                        return (
                          <tr
                            key={it.id}
                            onClick={() => handleToggleItem(it.id)}
                            className={`cursor-pointer transition-colors ${
                              checked ? 'bg-amber-50/80 hover:bg-amber-100/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center">
                              {checked ? (
                                <CheckSquare className="w-4 h-4 text-amber-600 mx-auto" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400 mx-auto" />
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-slate-900">{it.itemName}</div>
                              {it.spec && <div className="text-[11px] text-slate-500 font-mono">{it.spec}</div>}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                              {Number(it.quantity).toLocaleString()} {it.unit}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                              ${Number(it.unitPrice).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-indigo-700">
                              ${Number(it.lineTotal).toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 步驟 2：分組標籤與法人設定 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1.5">
                    步驟 2：子單分類標籤（選填，便於對帳辨識）
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {SPLIT_TAG_PRESETS.map(tag => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSplitTag(tag)}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
                          splitTag === tag
                            ? 'bg-amber-500 text-white border-amber-600'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={splitTag}
                    onChange={e => setSplitTag(e.target.value)}
                    placeholder="自訂標籤（例：現金免票、甲公司帳）"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <div className="space-y-3">
                  {companies.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1 flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                        <span>子單暫掛法人公司</span>
                      </label>
                      <select
                        value={childCompanyId}
                        onChange={e => setChildCompanyId(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      >
                        {companies.map(c => (
                          <option key={c.id} value={c.id}>
                            {c.shortName || c.name} ({c.taxId || c.companyCode})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">拆單說明備註</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="選填說明（將附註於拆出子單）"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* 金額守恆預覽 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[11px] text-slate-500 font-semibold">
                    母單保留（{receipt.receiptNumber}）
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-slate-700 font-medium">{stats.remainingCount} 筆明細</span>
                    <span className="font-mono font-bold text-base text-slate-900">
                      NT$ {stats.remainingAmount.toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300">
                  <div className="text-[11px] text-amber-800 font-bold">
                    拆出新子單（{receipt.receiptNumber}-1 / 後綴遞增）
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-amber-900 font-medium">{stats.selectedCount} 筆明細</span>
                    <span className="font-mono font-bold text-base text-amber-900">
                      NT$ {stats.childAmount.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2 text-[11px]">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  總額守恆核對：母單 + 子單 ={' '}
                  <strong className="font-mono">
                    NT$ {(stats.remainingAmount + stats.childAmount).toLocaleString()}
                  </strong>
                  （原額 NT$ {receipt.totalAmount.toLocaleString()}，案場累計成本不重複計入）
                </span>
              </div>
            </>
          )}
        </div>

        {/* 底部按鈕 */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!canConfirmSplit}
            onClick={handleSubmitSplit}
            className="px-5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>確認拆出獨立進貨子單</span>
          </button>
        </div>
      </div>
    </div>
  );
};
