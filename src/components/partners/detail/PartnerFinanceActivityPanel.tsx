import React from 'react';
import {
  Landmark,
  PackageCheck,
  Briefcase,
  Calendar,
  ChevronRight,
  ChevronDown
} from 'lucide-react';
import { BPBankAccount, BusinessPartner } from '../../../types/erp';
import { formatMonthLabel, PartnerMonthlyActivity } from '../partnerActivityUtils';

interface PartnerFinanceActivityPanelProps {
  partner: BusinessPartner;
  bankAccounts: BPBankAccount[];
  shouldMergeGroup: boolean;
  canViewFinanceTerms: boolean;
  showVendorActivitySection: boolean;
  canViewAp: boolean;
  canViewPayments: boolean;
  canViewInbound: boolean;
  canViewInboundMoney: boolean;
  canViewSubcontracts: boolean;
  activeSubcontracts: Array<{
    id: string;
    contractCode?: string;
    contractName?: string;
    projectName?: string;
  }>;
  months: PartnerMonthlyActivity[];
  displayedMonths: PartnerMonthlyActivity[];
  showAllMonths: boolean;
  onToggleShowAllMonths: () => void;
  onSelectMonthActivity: (month: PartnerMonthlyActivity) => void;
}

export const PartnerFinanceActivityPanel: React.FC<PartnerFinanceActivityPanelProps> = ({
  partner,
  bankAccounts,
  shouldMergeGroup,
  canViewFinanceTerms,
  showVendorActivitySection,
  canViewAp,
  canViewPayments,
  canViewInbound,
  canViewInboundMoney,
  canViewSubcontracts,
  activeSubcontracts,
  months,
  displayedMonths,
  showAllMonths,
  onToggleShowAllMonths,
  onSelectMonthActivity
}) => {
  const showBankSection = partner.isVendor && canViewFinanceTerms;
  if (!showBankSection && !showVendorActivitySection) return null;

  return (
    <>
      {/* 4. 廠商金融帳戶 (僅具備財務/出納權限才顯示，工務完全屏蔽) */}
      {showBankSection && (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
          <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
            <Landmark className="w-4 h-4 text-amber-600" />
            <span>收款金融帳戶 ({bankAccounts.length || (partner.bankAccount ? 1 : 0)})</span>
          </h4>
          {bankAccounts.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {bankAccounts.map((acc, idx) => {
                const bCode = acc.bankCode || partner.bankCode || '';
                const brCode = acc.branchCode || (idx === 0 ? partner.branchCode : '') || '';
                const brName = acc.branchName || (idx === 0 ? partner.branchName : '') || '';
                const fisc7 = bCode.length === 3 && brCode.length === 4 ? `${bCode}${brCode}` : '';
                return (
                  <div
                    key={acc.id || idx}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-bold text-slate-800">
                        {bCode}
                        {brCode ? `-${brCode}` : ''} {acc.bankName} {brName}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {fisc7 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono font-bold">
                            匯款7碼：{fisc7}
                          </span>
                        )}
                        {acc.isPrimary && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold">
                            主要帳戶
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="font-mono font-bold text-slate-900">
                      {acc.accountNumber || '未填帳號'}
                    </div>
                    {acc.accountName && (
                      <div className="text-[11px] text-slate-500">戶名：{acc.accountName}</div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : partner.bankAccount ? (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-600 flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-800">
                {partner.bankCode}
                {partner.branchCode ? `-${partner.branchCode}` : ''} {partner.bankName}{' '}
                {partner.branchName || ''}
              </span>
              {partner.bankCode && partner.branchCode && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono font-bold">
                  匯款7碼：{partner.bankCode}
                  {partner.branchCode}
                </span>
              )}
              <span>· 帳號：{partner.bankAccount}</span>
            </div>
          ) : (
            // 尚未設定收款帳戶時只顯示空狀態，不顯示預設銀行代碼／名稱，避免誤認已設定
            <div className="p-2.5 rounded-lg bg-slate-50 border border-dashed border-slate-300 text-slate-500">
              尚未設定收款帳戶
            </div>
          )}
        </section>
      )}

      {/* 4-B. 合作廠商近期進料與往來月報 (會計看金額與付款、工務看月進料單/案場/發包合約，點擊月份下鑽) */}
      {showVendorActivitySection && (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
              <PackageCheck className="w-4 h-4 text-amber-600" />
              <span>
                {canViewAp || canViewPayments
                  ? shouldMergeGroup
                    ? '合作廠商近期進料與往來月報（同體系合併）'
                    : '合作廠商近期進料與往來月報'
                  : shouldMergeGroup
                  ? '合作廠商近期現場進料與發包紀錄（同體系合併）'
                  : '合作廠商近期現場進料與發包紀錄'}
              </span>
            </h4>
            <span className="text-[11px] text-slate-400">
              點擊月份可查看當月進貨品項與往來明細
            </span>
          </div>

          {/* 執行中發包合約摘要標籤（具 SUBCONTRACTS 權限） */}
          {canViewSubcontracts && activeSubcontracts.length > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50/50 border border-amber-200/80 flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 shrink-0">
                <Briefcase className="w-3.5 h-3.5 text-amber-600" />
                <span>執行中發包合約 ({activeSubcontracts.length})：</span>
              </span>
              {activeSubcontracts.map(sub => (
                <span
                  key={sub.id}
                  className="text-[11px] px-2 py-0.5 rounded bg-white border border-amber-200 text-slate-800 font-medium"
                >
                  <span className="font-mono text-amber-800 font-bold mr-1">
                    {sub.contractCode}
                  </span>
                  <span>{sub.contractName}</span>
                  {sub.projectName && (
                    <span className="text-slate-400 ml-1">({sub.projectName})</span>
                  )}
                </span>
              ))}
            </div>
          )}

          {months.length === 0 ? (
            <div className="p-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-slate-400">
              目前尚無歷史進料、對帳或付款往來紀錄
            </div>
          ) : (
            <div className="space-y-2">
              {displayedMonths.map(m => {
                const monthLabel = formatMonthLabel(m.month);
                const isAllPaid = m.inboundTotalAmount > 0 && m.unpaidInboundAmount === 0;
                const hasPartialPaid = m.paidInboundAmount > 0 && m.unpaidInboundAmount > 0;
                const isPureCashier = !canViewAp && !canViewInbound && canViewPayments;

                return (
                  <button
                    key={m.month}
                    type="button"
                    onClick={() => onSelectMonthActivity(m)}
                    className="w-full text-left p-3 rounded-xl bg-slate-50/80 hover:bg-amber-50/60 border border-slate-200 hover:border-amber-300 flex flex-wrap items-center justify-between gap-2.5 transition-all cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-800 group-hover:border-amber-300">
                        <Calendar className="w-3.5 h-3.5 text-amber-600" />
                        <span>{monthLabel}</span>
                      </span>

                      {shouldMergeGroup &&
                        m.involvedPartnerNames.map(pName => (
                          <span
                            key={pName}
                            className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold"
                          >
                            {pName}
                          </span>
                        ))}

                      {canViewInbound && (
                        <span className="text-[11px] text-slate-600 font-medium">
                          進料 <strong className="font-mono text-slate-900">{m.receiptCount}</strong>{' '}
                          筆
                          {!canViewAp && m.receiptCount > 0 && (
                            <span className="text-slate-400 ml-1">
                              (已過帳 {m.postedCount} / 草稿 {m.draftCount})
                            </span>
                          )}
                        </span>
                      )}

                      {canViewInbound && m.projectNames.length > 0 && (
                        <span className="text-[11px] text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200/70 truncate max-w-[260px]">
                          {m.projectNames.join('、')}
                        </span>
                      )}

                      {isPureCashier && (
                        <span className="text-[11px] text-slate-600">
                          付款紀錄{' '}
                          <strong className="font-mono text-slate-900">{m.payments.length}</strong> 筆
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                      {/* 會計 / 財務視角 */}
                      {canViewAp ? (
                        <>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            進貨 NT$ {m.inboundTotalAmount.toLocaleString()}
                          </span>
                          {m.monthlyPaidOutTotal > 0 && (
                            <span className="font-mono text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 tabular-nums">
                              實付 NT$ {m.monthlyPaidOutTotal.toLocaleString()}
                            </span>
                          )}
                          {m.inboundTotalAmount > 0 && (
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                isAllPaid
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : hasPartialPaid
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isAllPaid ? '已結清' : hasPartialPaid ? '部分已付' : '待請款 / 待付'}
                            </span>
                          )}
                        </>
                      ) : isPureCashier ? (
                        <span className="font-mono font-bold text-emerald-800 tabular-nums">
                          本月出款 NT$ {m.monthlyPaidOutTotal.toLocaleString()}
                        </span>
                      ) : (
                        canViewInboundMoney && (
                          <span className="font-mono font-bold text-slate-800 tabular-nums">
                            進貨 NT$ {m.inboundTotalAmount.toLocaleString()}
                          </span>
                        )
                      )}

                      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-700 group-hover:text-amber-900">
                        <span>看明細</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}

              {months.length > 6 && (
                <button
                  type="button"
                  onClick={onToggleShowAllMonths}
                  className="w-full py-2 rounded-lg border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showAllMonths ? 'rotate-180' : ''
                    }`}
                  />
                  <span>
                    {showAllMonths ? '收合顯示近期 6 個月' : `展開全部 ${months.length} 個往來月份`}
                  </span>
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
};
