import React from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Calendar,
  PackageCheck,
  Receipt,
  CheckCircle2,
  Clock,
  FileText,
  CreditCard,
  Building2,
  Shield
} from 'lucide-react';
import { BusinessPartner } from '../../types/erp';
import { computeReceiptBillingAmounts } from '../../db/sqlite';
import { DeliveryNoteBadge } from '../inbound/DeliveryNoteBadge';
import { getSplitMode } from '../finance/ap/ApInvoiceSplitsSection';
import { formatMonthLabel, PartnerMonthlyActivity } from './partnerActivityUtils';

interface PartnerMonthlyDetailModalProps {
  isOpen: boolean;
  partner: BusinessPartner | null;
  activity: PartnerMonthlyActivity | null;
  isMergedGroup?: boolean;
  canViewInbound: boolean;
  canViewInboundMoney: boolean;
  canViewAp: boolean;
  canViewPayments: boolean;
  onClose: () => void;
}

const PAYMENT_METHOD_LABEL: Record<string, string> = {
  TT: '銀行電匯',
  CHECK: '支票付款',
  CASH: '現金給付'
};

const RECON_STATUS_META: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: '對帳草稿', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  APPROVED: { label: '待出納放款', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  RETURNED: { label: '退回重算', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  PAID: { label: '已完成付款', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
};

export const PartnerMonthlyDetailModal: React.FC<PartnerMonthlyDetailModalProps> = ({
  isOpen,
  partner,
  activity,
  isMergedGroup = false,
  canViewInbound,
  canViewInboundMoney,
  canViewAp,
  canViewPayments,
  onClose
}) => {
  if (!isOpen || !partner || !activity) return null;

  const monthTitle = formatMonthLabel(activity.month);
  const showFinancialSummary = canViewAp || canViewPayments;

  return createPortal(
    <div
      onClick={e => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 z-[1000010] flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-white w-[92vw] max-w-4xl h-[82vh] min-h-[500px] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* 頂部 Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-600 flex items-center justify-center text-white shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-white truncate">
                  {isMergedGroup
                    ? `${partner.partnerGroupName || partner.name} (同體系合併) · ${monthTitle}`
                    : `${partner.name} · ${monthTitle} 往來明細`}
                </h3>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                  {activity.month}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                <Shield className="w-3 h-3 text-slate-400" />
                <span>
                  {showFinancialSummary
                    ? '財務會計視角 · 當月進貨品項、對帳單與付款流水'
                    : canViewInboundMoney
                    ? '工務檢視模式（含進料單價）· 當月現場點收品項明細'
                    : '工務現場視角 · 當月點收品項與數量明細（金額已依權限遮蔽）'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
            title="關閉當月明細"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 中段捲動內容區 */}
        <div className="flex-1 min-h-0 overflow-y-scroll p-6 space-y-5 text-xs bg-slate-50/40">
          {/* 頂部月度摘要卡片 */}
          {showFinancialSummary ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
                <div className="text-[11px] text-slate-500">當月進貨合計 (未稅)</div>
                <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                  NT$ {activity.inboundTotalAmount.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  共 {activity.receiptCount} 張進貨單
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
                <div className="text-[11px] text-slate-500">進貨已請款／對帳</div>
                <div className="text-base font-bold text-indigo-700 font-mono tabular-nums mt-0.5">
                  NT$ {activity.reconciledInboundAmount.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  當期對帳單 {activity.reconciliations.length} 筆
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
                <div className="text-[11px] text-slate-500">進貨對應已結清額</div>
                <div className="text-base font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                  NT$ {activity.paidInboundAmount.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  含後續月份完成沖帳放款
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
                <div className="text-[11px] text-slate-500">本月實際出款實付</div>
                <div className="text-base font-bold text-amber-700 font-mono tabular-nums mt-0.5">
                  NT$ {activity.monthlyPaidOutTotal.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  付款紀錄 {activity.payments.length} 筆
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
                <div className="text-[11px] text-slate-500">當月現場進料筆數</div>
                <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                  {activity.receiptCount} 筆
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  已過帳 {activity.postedCount} · 草稿 {activity.draftCount}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
                <div className="text-[11px] text-slate-500">供料涵蓋案場</div>
                <div className="text-sm font-bold text-indigo-700 mt-0.5 truncate" title={activity.projectNames.join('、')}>
                  {activity.projectNames.length > 0 ? `${activity.projectNames.length} 個案場` : '無'}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                  {activity.projectNames.join('、') || '-'}
                </div>
              </div>

              {canViewInboundMoney && (
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
                  <div className="text-[11px] text-slate-500">當月進料金額小計</div>
                  <div className="text-base font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    NT$ {activity.inboundTotalAmount.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-amber-700 mt-0.5">已依 BOSS 設定開放對價</div>
                </div>
              )}
            </div>
          )}

          {/* 1. 當月現場進貨與料件明細（具備 INBOUND_RECEIPTS 權限才顯示） */}
          {canViewInbound && (
            <section className="space-y-3">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                <PackageCheck className="w-4 h-4 text-indigo-600" />
                <span>當月進貨簽收單與品項明細 ({activity.receipts.length} 張單據)</span>
              </h4>

              {activity.receipts.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-slate-200 p-6 text-center text-slate-400">
                  此月份無現場進貨簽收單據（僅有帳務對帳或付款紀錄）
                </div>
              ) : (
                <div className="space-y-3">
                  {activity.receipts.map(({ receipt, partnerName, reconciliation, linkedPayment, linkedPayments, isPaid, isPartiallyPaid }) => {
                    const billing = computeReceiptBillingAmounts(receipt);
                    return (
                    <div
                      key={receipt.id}
                      className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs"
                    >
                      {/* 單據表頭 */}
                      <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          {(isMergedGroup || activity.involvedPartnerNames.length > 1) && (partnerName || receipt.vendorNameSnapshot) && (
                            <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold text-[10px]">
                              {partnerName || receipt.vendorNameSnapshot}
                            </span>
                          )}
                          <span className="font-mono font-bold text-indigo-700">
                            {receipt.receiptNumber}
                          </span>
                          {receipt.parentReceiptNumber && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 font-bold">
                              拆自 {receipt.parentReceiptNumber}
                            </span>
                          )}
                          <span className="font-mono text-slate-500">{receipt.receivedDate}</span>
                          {(receipt.projectNameSnapshot || receipt.projectCodeSnapshot) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold text-[11px]">
                              <Building2 className="w-3 h-3" />
                              <span>{receipt.projectNameSnapshot || receipt.projectCodeSnapshot}</span>
                            </span>
                          )}
                          <DeliveryNoteBadge deliveryNoteNumber={receipt.deliveryNoteNumber} compact />
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded font-bold border ${
                              receipt.status === 'POSTED'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {receipt.status === 'POSTED' ? '已過帳點收' : '草稿未過帳'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {canViewAp && (
                            isPaid ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>
                                  {linkedPayments && linkedPayments.length > 1
                                    ? `已結清 (分 ${linkedPayments.length} 筆付款)`
                                    : linkedPayment
                                    ? `已付款 (${linkedPayment.postingDate})`
                                    : '已對帳結清'}
                                </span>
                              </span>
                            ) : isPartiallyPaid ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800">
                                <Clock className="w-3 h-3" />
                                <span>部分已付 ({linkedPayments?.length || 1} 筆付款) · {reconciliation?.reconciliationNumber}</span>
                              </span>
                            ) : reconciliation ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                                <FileText className="w-3 h-3" />
                                <span>已入對帳單 {reconciliation.reconciliationNumber}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                <Clock className="w-3 h-3" />
                                <span>尚未對帳請款</span>
                              </span>
                            )
                          )}

                          {canViewInboundMoney && (
                            <div className="text-right">
                              <span className="font-mono font-bold text-slate-900 tabular-nums">
                                NT$ {billing.selfPayableAmount.toLocaleString()}
                              </span>
                              {billing.partnerDirectAmount > 0 && (
                                <span className="ml-1.5 text-[10px] font-mono text-amber-700">
                                  (另直付 ${billing.partnerDirectAmount.toLocaleString()})
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 品項表格 */}
                      {receipt.items && receipt.items.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-50 text-slate-500 border-b border-slate-100">
                                <th className="py-2 px-3 font-semibold">品名 / 料號</th>
                                <th className="py-2 px-3 font-semibold">案場 / 款項歸屬</th>
                                <th className="py-2 px-3 font-semibold">規格說明</th>
                                <th className="py-2 px-3 font-semibold text-right">數量</th>
                                <th className="py-2 px-3 font-semibold text-center">單位</th>
                                {canViewInboundMoney && (
                                  <>
                                    <th className="py-2 px-3 font-semibold text-right">單價</th>
                                    <th className="py-2 px-3 font-semibold text-right">小計</th>
                                  </>
                                )}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {receipt.items.map((item, idx) => {
                                const isDirect = item.billingOwnership === 'PARTNER_DIRECT';
                                return (
                                <tr key={item.id || idx} className={isDirect ? 'bg-amber-50/40' : 'hover:bg-slate-50/70'}>
                                  <td className="py-2 px-3 font-medium text-slate-800">
                                    {item.itemName}
                                    {item.itemCode && (
                                      <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                        [{item.itemCode}]
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3">
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="text-slate-700">{item.projectNameSnapshot || receipt.projectNameSnapshot || '—'}</span>
                                      {isDirect && (
                                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold">
                                          🤝 直付{item.directPayPartnerNameSnapshot ? ` (${item.directPayPartnerNameSnapshot})` : ''}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2 px-3 text-slate-500">{item.spec || '-'}</td>
                                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-800 tabular-nums">
                                    {Number(item.quantity || 0).toLocaleString()}
                                  </td>
                                  <td className="py-2 px-3 text-center text-slate-600">{item.unit}</td>
                                  {canViewInboundMoney && (
                                    <>
                                      <td className="py-2 px-3 text-right font-mono text-slate-600 tabular-nums">
                                        {Number(item.unitPrice || 0).toLocaleString()}
                                      </td>
                                      <td className={`py-2 px-3 text-right font-mono font-bold tabular-nums ${isDirect ? 'text-amber-800 line-through' : 'text-slate-900'}`}>
                                        NT$ {Number(item.lineTotal || 0).toLocaleString()}
                                      </td>
                                    </>
                                  )}
                                </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="px-4 py-2.5 text-slate-400 text-[11px]">
                          無展開料件細項（簽收人：{receipt.receivedBy || '未填寫'}）
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 2. 當月應付對帳單（僅 FINANCE_AP 權限顯示） */}
          {canViewAp && activity.reconciliations.length > 0 && (
            <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                <Receipt className="w-4 h-4 text-indigo-600" />
                <span>本期對帳請款單 ({activity.reconciliations.length} 筆)</span>
              </h4>
              <div className="space-y-2">
                {activity.reconciliations.map(rec => {
                  const st = RECON_STATUS_META[rec.status] || {
                    label: rec.status,
                    cls: 'bg-slate-100 text-slate-700 border-slate-200'
                  };
                  const activeSplits = (rec.invoiceSplits || []).filter(s => s.status !== 'VOIDED');
                  const isMultiSplit = activeSplits.length > 1;
                  return (
                    <div
                      key={rec.id}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          {(isMergedGroup || activity.involvedPartnerNames.length > 1) && rec.vendorName && (
                            <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold text-[10px]">
                              {rec.vendorName}
                            </span>
                          )}
                          <span className="font-mono font-bold text-indigo-700">
                            {rec.reconciliationNumber}
                          </span>
                          <span className={`text-[10px] px-2 py-0.5 rounded border font-bold ${st.cls}`}>
                            {st.label}
                          </span>
                          {!isMultiSplit && rec.invoiceNumber && (
                            <span className="font-mono text-[11px] text-slate-600">
                              發票：{rec.invoiceNumber}
                            </span>
                          )}
                          {isMultiSplit && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                              分 {activeSplits.length} 筆憑證拆帳
                            </span>
                          )}
                          <span className="text-[11px] text-slate-500">
                            預計付款：{rec.paymentDueDate || '-'}
                          </span>
                        </div>
                        <div className="font-mono font-bold text-slate-900 tabular-nums">
                          應付淨額 NT$ {Number(rec.netPayableAmount || 0).toLocaleString()}
                        </div>
                      </div>
                      {isMultiSplit && (
                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200/70">
                          {activeSplits.map(sp => {
                            const isDirect = getSplitMode(sp) === 'PARTNER_DIRECT';
                            return (
                              <span
                                key={sp.id}
                                className={`text-[10px] px-2 py-0.5 rounded border font-mono ${
                                  isDirect
                                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                                    : sp.status === 'PAID'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-white text-slate-700 border-slate-200'
                                }`}
                              >
                                {isDirect
                                  ? `#${sp.seqIndex} 🤝 協力直付 (${sp.directPayPartnerName || '廠商另開'}) · 轉出 NT$ ${sp.netAmount.toLocaleString()}`
                                  : `#${sp.seqIndex} ${sp.hasInvoice ? (sp.invoiceNumber || '待補票') : '免票現金'} · NT$ ${sp.totalAmount.toLocaleString()} (${sp.status === 'PAID' ? '已付' : '待付'})`}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. 當月實際付款紀錄（具備 FINANCE_AP 或 BANK_CHECKS 權限顯示） */}
          {canViewPayments && (
            <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>當月實際付款與出納放款紀錄 ({activity.payments.length} 筆)</span>
              </h4>
              {activity.payments.length === 0 ? (
                <div className="p-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-slate-400">
                  此月份無實際出款記錄（可能尚未放款或於其他月份合併出款）
                </div>
              ) : (
                <div className="space-y-2">
                  {activity.payments.map(pay => (
                    <div
                      key={pay.id}
                      className="p-3 rounded-lg bg-emerald-50/40 border border-emerald-200/70 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        {(isMergedGroup || activity.involvedPartnerNames.length > 1) && pay.partnerName && (
                          <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold text-[10px]">
                            {pay.partnerName}
                          </span>
                        )}
                        <span className="font-mono font-bold text-emerald-800">{pay.paymentNo}</span>
                        <span className="font-mono text-slate-500">{pay.postingDate}</span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-800 font-bold">
                          {PAYMENT_METHOD_LABEL[pay.paymentMethod] || pay.paymentMethod}
                        </span>
                        {pay.bankAccountName && (
                          <span className="text-[11px] text-slate-600">{pay.bankAccountName}</span>
                        )}
                        {pay.notes && (
                          <span className="text-[11px] text-slate-500 truncate max-w-[240px]">
                            · {pay.notes}
                          </span>
                        )}
                      </div>
                      <div className="font-mono font-bold text-slate-900 tabular-nums">
                        {pay.isReversal ? '-' : ''}NT$ {Number(pay.totalAmount || 0).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* 底部關閉列 */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-400">
            夥伴代碼：{partner.bpCode} · {monthTitle}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer transition-colors"
          >
            關閉視窗
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
