import React from 'react';
import {
  Building2,
  CheckCircle2,
  Phone,
  Smartphone,
  FileText,
  Mail,
  MapPin,
  UserRound
} from 'lucide-react';
import { BusinessPartner, PartnerAddress } from '../../../types/erp';
import { formatTaiwanPhoneInput } from '../../../utils/phoneFormat';
import type { PartnerEvalSummary } from '../../../db/sqlite';
import { COOPERATION_TIER_META, getScoreToneClass } from '../partnerEvaluationUtils';

interface PartnerBasicSummaryPanelProps {
  partner: BusinessPartner;
  isPerson: boolean;
  hasTaxId: boolean;
  isTaxValid: boolean;
  activeAddresses: PartnerAddress[];
  tags: string[];
  canViewFinanceTerms: boolean;
  evalSummary?: PartnerEvalSummary;
  effectiveScore: number;
}

export const PartnerBasicSummaryPanel: React.FC<PartnerBasicSummaryPanelProps> = ({
  partner,
  isPerson,
  hasTaxId,
  isTaxValid,
  activeAddresses,
  tags,
  canViewFinanceTerms,
  evalSummary,
  effectiveScore
}) => {
  const cooperationTier = partner.cooperationTier || 'STANDARD';
  const tierMeta = COOPERATION_TIER_META[cooperationTier] || COOPERATION_TIER_META.STANDARD;

  const activeContacts = (partner.contacts || []).filter(c => !c.isDeleted);
  const contactPriority = (c: (typeof activeContacts)[number]) => {
    const isSales = c.contactType === 'SALES' || (c.title || '').includes('業務');
    if (isSales) return 0;
    if (c.contactType === 'PRIMARY') return 1;
    return 2;
  };
  const prioritizedContacts = [...activeContacts].sort(
    (a, b) => contactPriority(a) - contactPriority(b)
  );
  const featuredContacts = prioritizedContacts.slice(0, 3);
  const branchLabelById = new Map(activeAddresses.map(a => [a.id, a.label]));
  const getContactRoleBadge = (c: (typeof activeContacts)[number]) => {
    if (c.contactType === 'SALES' || (c.title || '').includes('業務')) {
      return { label: '業務', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
    }
    if (c.contactType === 'PRIMARY') {
      return { label: '主要窗口', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
    }
    if (c.contactType === 'FINANCE') {
      return { label: '會計/帳務', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
    }
    if (c.contactType === 'ENGINEERING') {
      return { label: '工務', cls: 'bg-sky-50 text-sky-800 border-sky-200' };
    }
    if (c.contactType === 'PURCHASE') {
      return { label: '採購', cls: 'bg-violet-50 text-violet-800 border-violet-200' };
    }
    return { label: '聯絡人', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
      <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
        <Building2 className="w-4 h-4 text-indigo-600" />
        <span>{canViewFinanceTerms ? '基本聯絡與帳務摘要' : '基本聯絡摘要'}</span>
      </h4>

      {/* 優先顯示業務／主要聯絡窗口資訊 */}
      <div className="p-3 rounded-xl bg-indigo-50/55 border border-indigo-200/80 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5">
            <UserRound className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>業務／聯絡窗口資訊</span>
          </div>
          {activeContacts.length > featuredContacts.length && (
            <span className="text-[10px] text-indigo-700 font-medium">
              共 {activeContacts.length} 位（其餘請見下方聯絡人名冊）
            </span>
          )}
        </div>

        {featuredContacts.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {featuredContacts.map((con, idx) => {
              const roleBadge = getContactRoleBadge(con);
              const branchName =
                (con.addressId ? branchLabelById.get(con.addressId) : undefined) ||
                con.branchLabel ||
                undefined;
              return (
                <div
                  key={con.id || idx}
                  className="p-2.5 rounded-lg bg-white border border-indigo-100 space-y-1 shadow-2xs"
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-slate-900 text-xs">
                      {con.name || '未命名聯絡人'}
                    </span>
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded border font-bold ${roleBadge.cls}`}
                    >
                      {roleBadge.label}
                    </span>
                    {con.title && con.title !== roleBadge.label && (
                      <span className="text-[10px] text-slate-500">{con.title}</span>
                    )}
                  </div>
                  {branchName && (
                    <div className="text-[10px] text-amber-800 font-medium">📍 {branchName}</div>
                  )}
                  <div className="space-y-0.5 text-[11px] text-slate-700 font-mono">
                    {con.mobile && (
                      <div className="flex items-center gap-1.5">
                        <Smartphone className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span className="font-bold text-slate-900">
                          {formatTaiwanPhoneInput(con.mobile)}
                        </span>
                      </div>
                    )}
                    {con.phone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>
                          {formatTaiwanPhoneInput(con.phone)}
                          {con.extension ? ` #${con.extension}` : ''}
                        </span>
                      </div>
                    )}
                    {con.email && (
                      <div className="flex items-center gap-1.5 font-sans truncate" title={con.email}>
                        <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate">{con.email}</span>
                      </div>
                    )}
                    {!con.mobile && !con.phone && !con.email && (
                      <div className="text-[10px] font-sans text-slate-400">未填寫聯絡電話/信箱</div>
                    )}
                  </div>
                  {con.notes && (
                    <div className="text-[10px] text-amber-900 bg-amber-50/80 border border-amber-200/70 rounded px-1.5 py-0.5 leading-snug">
                      {con.notes}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : partner.contactPerson && partner.contactPerson !== partner.representative ? (
          <div className="text-xs text-slate-800 font-bold">
            {partner.contactPerson}
            <span className="text-[10px] font-normal text-slate-500 ml-1.5">
              （尚未建立詳細業務電話，可於編輯器「聯絡人」分頁補登）
            </span>
          </div>
        ) : (
          <div className="text-[11px] text-slate-500">
            尚未建立業務／聯絡窗口資料（可於編輯器「聯絡人」分頁補登）。
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
          <div className="text-[10px] text-slate-400 font-bold mb-0.5">
            {isPerson ? '身分證字號 / 統編' : '統一編號'}
          </div>
          <div className="font-mono font-bold text-slate-800 flex items-center gap-1.5">
            <span>{partner.taxId || '未填寫'}</span>
            {hasTaxId && isTaxValid && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                <CheckCircle2 className="w-3 h-3" />
                <span>合規</span>
              </span>
            )}
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
          <div className="text-[10px] text-slate-400 font-bold mb-0.5">負責人</div>
          <div className="font-bold text-slate-800">{partner.representative || '未填寫'}</div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
          <div className="text-[10px] text-slate-400 font-bold mb-0.5">公司電話</div>
          <div className="font-mono font-bold text-slate-800 flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{partner.phone ? formatTaiwanPhoneInput(partner.phone) : '未填寫'}</span>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
          <div className="text-[10px] text-slate-400 font-bold mb-0.5">傳真機號碼 (Fax)</div>
          <div className="font-mono font-bold text-slate-800 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{partner.fax ? formatTaiwanPhoneInput(partner.fax) : '未填寫'}</span>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
          <div className="text-[10px] text-slate-400 font-bold mb-0.5">電子信箱</div>
          <div className="text-slate-800 flex items-center gap-1.5 truncate" title={partner.email}>
            <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{partner.email || '未填寫'}</span>
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 sm:col-span-2 lg:col-span-3">
          <div className="text-[10px] text-slate-400 font-bold mb-0.5">主要公司／聯絡住址</div>
          <div className="text-slate-800 font-medium flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="break-words">
              {activeAddresses[0]?.fullAddress || partner.address || '未填寫'}
            </span>
          </div>
        </div>

        {canViewFinanceTerms && (
          <>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[10px] text-slate-400 font-bold mb-0.5">常用收付款方式 / 票期</div>
              <div className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-bold border ${
                    partner.preferredPaymentMethod === 'TRANSFER' ||
                    partner.preferredPaymentMethod === 'CHECK' ||
                    partner.preferredPaymentMethod === 'CASH'
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {partner.preferredPaymentMethod === 'CHECK'
                    ? '💳 支票'
                    : partner.preferredPaymentMethod === 'CASH'
                    ? '💵 現金'
                    : partner.preferredPaymentMethod === 'TRANSFER'
                    ? '🏦 匯款轉帳'
                    : '未指定'}
                </span>
                {partner.preferredPaymentMethod === 'TRANSFER' && partner.isVendor && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                      partner.bankFeePayer === 'PARTNER'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {partner.bankFeePayer === 'PARTNER' ? '手續費自付' : '手續費公司吸收'}
                  </span>
                )}
                <span className="font-mono text-slate-600">
                  {partner.paymentTermsDays === -1 ? '未指定' : `${partner.paymentTermsDays ?? 30} 天`}
                </span>
                {partner.isVendor && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-bold border ${
                      partner.hasInvoice === false
                        ? 'bg-slate-100 text-slate-700 border-slate-300'
                        : 'bg-indigo-50 text-indigo-800 border-indigo-200'
                    }`}
                  >
                    {partner.hasInvoice === false ? '免用統一發票' : '開立統一發票'}
                  </span>
                )}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[10px] text-slate-400 font-bold mb-0.5">評鑑 / 風控狀態</div>
              <div className="flex items-center gap-1.5 flex-wrap font-bold text-slate-800">
                {partner.isHighRisk ? (
                  <span className="text-red-600">高風險管制</span>
                ) : (
                  <>
                    <span
                      className={`font-mono px-1.5 py-0.5 rounded border text-[11px] ${getScoreToneClass(effectiveScore)}`}
                    >
                      {effectiveScore} 分
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${tierMeta.badgeClass}`}>
                      {tierMeta.label}
                    </span>
                  </>
                )}
                {(evalSummary?.pendingCount || 0) > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                    待審 {evalSummary?.pendingCount}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {partner.isVendor &&
        ((partner.serviceCategories && partner.serviceCategories.length > 0) ||
          tags.length > 0 ||
          partner.categorySub ||
          partner.serviceCategorySub ||
          partner.businessItems) && (
          <div className="pt-2.5 border-t border-slate-100 space-y-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-slate-500 mr-1">廠商專長分類：</span>
              {partner.serviceCategories && partner.serviceCategories.length > 0 ? (
                partner.serviceCategories.map((sc, idx) => (
                  <span
                    key={sc.id || idx}
                    className={`text-[11px] px-2 py-0.5 rounded border font-bold ${
                      sc.isPrimary
                        ? 'bg-amber-100 text-amber-950 border-amber-300'
                        : 'bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {sc.isPrimary ? '★ ' : ''}
                    {sc.main}
                    {sc.sub ? ` › ${sc.sub}` : ''}
                  </span>
                ))
              ) : (
                <>
                  {tags.map((t, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold"
                    >
                      {t}
                    </span>
                  ))}
                  {(partner.categorySub || partner.serviceCategorySub) && (
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-medium">
                      {partner.categorySub || partner.serviceCategorySub}
                    </span>
                  )}
                </>
              )}
            </div>
            {partner.businessItems && (
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-700">
                <span className="text-[10px] font-bold text-slate-400 block mb-0.5">
                  營業項目 / 供應產品明細
                </span>
                <span className="leading-relaxed">{partner.businessItems}</span>
              </div>
            )}
          </div>
        )}
    </section>
  );
};
