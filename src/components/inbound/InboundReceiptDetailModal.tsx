// src/components/inbound/InboundReceiptDetailModal.tsx
// 👁️ 進貨簽收單詳情檢視 Modal (含直達編輯鈕) + 🖨️ 工程現場進貨簽收單列印預覽 Modal

import React from 'react';
import {
  FileText,
  Edit,
  X,
  Printer,
  Paperclip,
  ChevronLeft,
  ChevronRight,
  Scissors,
} from 'lucide-react';
import { Company, InboundReceipt } from '../../types/erp';
import { PrintDocumentModal } from '../widgets/PrintDocumentModal';
import { DeliveryNoteBadge } from './DeliveryNoteBadge';
import { computeReceiptBillingAmounts, isAutoDeliveryNote } from '../../db/sqlite';

export interface InboundReceiptDetailModalProps {
  selectedReceipt: InboundReceipt | null;
  companies?: Company[];
  isDetailOpen: boolean;
  isPrintOpen: boolean;
  canWrite: boolean;
  hasPrev?: boolean;
  hasNext?: boolean;
  positionLabel?: string;
  onPrev?: () => void;
  onNext?: () => void;
  onCloseDetail: () => void;
  onClosePrint: () => void;
  onEditFromDetail: (receipt: InboundReceipt) => void;
  onPrintFromDetail: (receipt: InboundReceipt) => void;
  onSplitFromDetail?: (receipt: InboundReceipt) => void;
}

export const InboundReceiptDetailModal: React.FC<InboundReceiptDetailModalProps> = ({
  selectedReceipt,
  companies = [],
  isDetailOpen,
  isPrintOpen,
  canWrite,
  hasPrev = false,
  hasNext = false,
  positionLabel,
  onPrev,
  onNext,
  onCloseDetail,
  onClosePrint,
  onEditFromDetail,
  onPrintFromDetail,
  onSplitFromDetail,
}) => {
  if (!selectedReceipt) return null;
  const assignedComp =
    selectedReceipt.companyId && selectedReceipt.companyId !== 'UNASSIGNED'
      ? companies.find(c => c.id === selectedReceipt.companyId)
      : undefined;
  const billingSummary = computeReceiptBillingAmounts(selectedReceipt);

  return (
    <>
      {/* ------------------------------------------------------------- */}
      {/* 👁️ 檢視詳情 Modal (含直接點選修改按鈕)                        */}
      {/* ------------------------------------------------------------- */}
      {isDetailOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-3xl my-8 overflow-hidden animate-in fade-in zoom-in-95">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-400" />
                <h3 className="font-bold text-white">現場進貨簽收單詳情</h3>
                <span className="font-mono text-xs text-indigo-300 bg-indigo-900/50 px-2 py-0.5 rounded border border-indigo-700/50">
                  {selectedReceipt.receiptNumber}
                </span>
                {selectedReceipt.parentReceiptNumber && (
                  <span className="text-[11px] bg-amber-500/20 text-amber-200 px-2 py-0.5 rounded border border-amber-400/40 font-mono">
                    拆自 {selectedReceipt.parentReceiptNumber}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onCloseDetail}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-400 block mb-0.5">廠商送貨單號</span>
                  <DeliveryNoteBadge deliveryNoteNumber={selectedReceipt.deliveryNoteNumber} />
                </div>

                <div>
                  <span className="text-slate-400 block mb-0.5">簽收日期</span>
                  <span className="font-mono font-bold text-slate-800">
                    {selectedReceipt.receivedDate}
                  </span>
                </div>

                <div>
                  <span className="text-slate-400 block mb-0.5">現場點收人</span>
                  <span className="font-bold text-slate-800">
                    {selectedReceipt.receivedBy || '現場人員'}
                  </span>
                </div>

                <div>
                  <span className="text-slate-400 block mb-0.5">點收狀態</span>
                  <span className="font-bold text-emerald-700">
                    {selectedReceipt.status === 'POSTED'
                      ? '現場已點收簽收'
                      : selectedReceipt.status === 'DRAFT'
                      ? '現場草稿'
                      : '已作廢'}
                  </span>
                </div>

                <div className="col-span-2">
                  <span className="text-slate-400 block mb-0.5">供料合作廠商</span>
                  <span className="font-bold text-slate-900 text-sm">
                    {selectedReceipt.vendorNameSnapshot}{' '}
                    {selectedReceipt.vendorTaxIdSnapshot ? `(${selectedReceipt.vendorTaxIdSnapshot})` : ''}
                  </span>
                </div>

                <div className="col-span-2">
                  <span className="text-slate-400 block mb-0.5">歸屬工區案場 (直入成本)</span>
                  <span className="font-bold text-indigo-700 text-sm">
                    {selectedReceipt.projectNameSnapshot}
                  </span>
                </div>

                <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-200/80 flex items-center justify-between">
                  <span className="text-slate-400">開票／歸屬公司</span>
                  {assignedComp ? (
                    <span className="font-bold text-slate-800">
                      {assignedComp.name} {assignedComp.taxId ? `(統編: ${assignedComp.taxId})` : ''}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                      ⏳ 尚未指定開票公司（待確認補填或由會計對帳決定）
                    </span>
                  )}
                </div>
              </div>

              {selectedReceipt.attachmentFileName && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-medium">現場簽收單拍照存證：</span>
                  <div className="flex items-center gap-1.5 text-slate-700 bg-white px-2.5 py-1 rounded border border-slate-200">
                    <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{selectedReceipt.attachmentFileName}</span>
                  </div>
                </div>
              )}

              {/* 明細清冊 */}
              <div>
                <h4 className="font-bold text-slate-800 mb-2">物料簽收明細</h4>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2 px-2.5 text-center w-8">#</th>
                        <th className="py-2 px-2.5">明細歸屬案場</th>
                        <th className="py-2 px-2.5">品名 / 款項歸屬</th>
                        <th className="py-2 px-2.5">規格</th>
                        <th className="py-2 px-2.5 text-center">單位</th>
                        <th className="py-2 px-2.5 text-right">數量</th>
                        <th className="py-2 px-2.5 text-right">單價</th>
                        <th className="py-2 px-2.5 text-right">小計</th>
                        <th className="py-2 px-2.5">備註</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedReceipt.items || []).map((it, idx) => {
                        const isDirect = it.billingOwnership === 'PARTNER_DIRECT';
                        return (
                          <tr key={it.id || idx} className={isDirect ? 'bg-amber-50/40' : ''}>
                            <td className="py-2 px-2.5 text-center text-slate-400 font-mono">{idx + 1}</td>
                            <td className="py-2 px-2.5 text-indigo-700 font-semibold">
                              {it.projectNameSnapshot || selectedReceipt.projectNameSnapshot || '—'}
                            </td>
                            <td className="py-2 px-2.5">
                              <div className="font-bold text-slate-900">{it.itemName}</div>
                              {isDirect && (
                                <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] bg-amber-100 text-amber-900 border border-amber-300 font-bold">
                                  🤝 協力直付{it.directPayPartnerNameSnapshot ? `：${it.directPayPartnerNameSnapshot}` : ' (不入我帳)'}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2.5 text-slate-600">{it.spec || '—'}</td>
                            <td className="py-2 px-2.5 text-center text-slate-600 font-medium">{it.unit}</td>
                            <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-800">{it.quantity}</td>
                            <td className="py-2 px-2.5 text-right font-mono text-slate-600">
                              ${Number(it.unitPrice).toLocaleString()}
                            </td>
                            <td className={`py-2 px-2.5 text-right font-mono font-bold ${
                              isDirect ? 'text-amber-700 line-through' : 'text-indigo-700'
                            }`}>
                              ${Number(it.lineTotal).toLocaleString()}
                            </td>
                            <td className="py-2 px-2.5 text-slate-500">{it.notes || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-50 font-bold border-t border-slate-200">
                        <td colSpan={7} className="py-2 px-3 text-right text-slate-700">
                          {billingSummary.partnerDirectAmount > 0 ? '我方應計未稅合計：' : '合計未稅金額：'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-indigo-700">
                          ${billingSummary.selfPayableAmount.toLocaleString()}
                        </td>
                        <td className="py-2 px-2.5 text-[11px] font-normal text-amber-800">
                          {billingSummary.partnerDirectAmount > 0
                            ? `協力直付備查 $${billingSummary.partnerDirectAmount.toLocaleString()}`
                            : ''}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {selectedReceipt.notes && (
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <span className="text-slate-400 block mb-0.5">現場備註</span>
                  <p className="text-slate-700">{selectedReceipt.notes}</p>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {(onPrev || onNext) && (
                  <div className="inline-flex items-center gap-1 mr-2">
                    <button
                      type="button"
                      disabled={!hasPrev}
                      onClick={onPrev}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>上一筆</span>
                    </button>
                    {positionLabel && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 px-1.5">
                        {positionLabel}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={!hasNext}
                      onClick={onNext}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>下一筆</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <span className="text-xs text-slate-400 font-mono">
                  建立時間: {selectedReceipt.createdAt}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {/* 詳情內直接修改 / 拆單按鈕 */}
                {canWrite &&
                  selectedReceipt.status !== 'VOIDED' &&
                  selectedReceipt.billingStatus === 'PENDING_BILLING' &&
                  (selectedReceipt.items?.length || 0) > 1 &&
                  onSplitFromDetail && (
                    <button
                      type="button"
                      onClick={() => onSplitFromDetail(selectedReceipt)}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      title="將指定明細項目拆出至獨立子單"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>明細拆單</span>
                    </button>
                  )}

                {canWrite && selectedReceipt.billingStatus !== 'BILLED' && (
                  <button
                    type="button"
                    onClick={() => onEditFromDetail(selectedReceipt)}
                    className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
                    title="修改此張簽收單內容"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>編輯修改此單</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onPrintFromDetail(selectedReceipt)}
                  className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>列印簽單</span>
                </button>

                <button
                  type="button"
                  onClick={onCloseDetail}
                  className="px-4 py-1.5 bg-slate-800 text-white hover:bg-slate-700 rounded-lg text-xs font-medium cursor-pointer"
                >
                  關閉
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🖨️ 列印預覽 Modal（複用共用 PrintDocumentModal 外框） */}
      <PrintDocumentModal
        isOpen={isPrintOpen}
        onClose={onClosePrint}
        title="工程現場進貨簽收單列印預覽"
        subtitle={`單號: ${selectedReceipt.receiptNumber} ｜ 送貨單號: ${selectedReceipt.deliveryNoteNumber || '未填寫'}`}
        printButtonLabel="列印此頁"
        modalMaxWidthClass="max-w-3xl"
        paperMaxWidthClass="max-w-3xl"
      >
        <div className="space-y-6">
          <div className="text-center border-b pb-4">
            <h2 className="text-xl font-bold tracking-wider text-slate-900">工程現場進貨簽收單</h2>
            <div className="text-xs text-slate-500 font-mono mt-1">
              單號: {selectedReceipt.receiptNumber} | 送貨單號: {selectedReceipt.deliveryNoteNumber || '待簽收自編'}
              {isAutoDeliveryNote(selectedReceipt.deliveryNoteNumber) ? ' (系統自編)' : ''}
            </div>
          </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-500">供料廠商：</span>
                  <span className="font-bold text-slate-900">{selectedReceipt.vendorNameSnapshot}</span>
                </div>
                <div>
                  <span className="text-slate-500">歸屬案場：</span>
                  <span className="font-bold text-slate-900">{selectedReceipt.projectNameSnapshot}</span>
                </div>
                <div>
                  <span className="text-slate-500">進貨簽收日：</span>
                  <span className="font-mono text-slate-900">{selectedReceipt.receivedDate}</span>
                </div>
                <div>
                  <span className="text-slate-500">現場點收人員：</span>
                  <span className="font-bold text-slate-900">{selectedReceipt.receivedBy || '現場人員'}</span>
                </div>
              </div>

              <table className="w-full text-xs border border-slate-300">
                <thead className="bg-slate-100 border-b border-slate-300 font-bold">
                  <tr>
                    <th className="p-2 border-r border-slate-300 text-center w-10">項</th>
                    <th className="p-2 border-r border-slate-300">案場</th>
                    <th className="p-2 border-r border-slate-300">品名</th>
                    <th className="p-2 border-r border-slate-300">規格</th>
                    <th className="p-2 border-r border-slate-300 text-center">單位</th>
                    <th className="p-2 border-r border-slate-300 text-right">數量</th>
                    <th className="p-2 border-r border-slate-300 text-right">單價</th>
                    <th className="p-2 text-right">小計</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(selectedReceipt.items || []).map((it, i) => (
                    <tr key={i}>
                      <td className="p-2 border-r border-slate-200 text-center font-mono">{i + 1}</td>
                      <td className="p-2 border-r border-slate-200">{it.projectNameSnapshot || selectedReceipt.projectNameSnapshot}</td>
                      <td className="p-2 border-r border-slate-200 font-bold">
                        {it.itemName}
                        {it.billingOwnership === 'PARTNER_DIRECT' ? ' (協力直付)' : ''}
                      </td>
                      <td className="p-2 border-r border-slate-200">{it.spec || '-'}</td>
                      <td className="p-2 border-r border-slate-200 text-center">{it.unit}</td>
                      <td className="p-2 border-r border-slate-200 text-right font-mono">{it.quantity}</td>
                      <td className="p-2 border-r border-slate-200 text-right font-mono">
                        ${it.unitPrice.toLocaleString()}
                      </td>
                      <td className="p-2 text-right font-mono font-bold">${it.lineTotal.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-300 font-bold">
                    <td colSpan={7} className="p-2 text-right">
                      {billingSummary.partnerDirectAmount > 0 ? '我方應計未稅合計 (NT$)：' : '合計未稅 (NT$)：'}
                    </td>
                    <td className="p-2 text-right font-mono">${billingSummary.selfPayableAmount.toLocaleString()}</td>
                  </tr>
                </tfoot>
              </table>

          <div className="grid grid-cols-3 gap-4 pt-8 text-xs border-t">
            <div className="border-t border-slate-400 pt-2 text-center text-slate-600">
              供料司機簽收：_______________
            </div>
            <div className="border-t border-slate-400 pt-2 text-center text-slate-600">
              現場點收人：_______________
            </div>
            <div className="border-t border-slate-400 pt-2 text-center text-slate-600">
              工務所主管：_______________
            </div>
          </div>
        </div>
      </PrintDocumentModal>
    </>
  );
};
