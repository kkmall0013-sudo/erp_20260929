import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Phone,
  MapPin,
  Wallet,
  Contact,
  HardHat,
  Trash2,
  FolderGit2,
  Link2
} from 'lucide-react';
import { BusinessPartner, PartnerChequeRecord } from '../../types/erp';
import { validateTaiwanTaxId } from '../../utils/taiwanValidation';
import { formatTaiwanPhoneInput } from '../../utils/phoneFormat';
import { DeletePartnerRequest } from './PartnerDirectoryTableView';
import {
  PartnerTabKey,
  PartnerProjectSummary,
  VendorSortMode,
  CategoryPastelTheme,
  UNIFORM_TAG_BADGE_CLASS,
  UNIFORM_TAG_SELECTED_CLASS,
  getProjectStatusMeta
} from './partnerWorkspaceUtils';
import {
  mapBankCheckToPartnerChequeRecord,
  PartnerFundTransaction
} from './partnerFundsUtils';
import type { PartnerEvalSummary } from '../../db/sqlite';
import {
  derivePartnerRowMeta,
  PartnerEvalScoreBadges,
  PartnerFavoriteStarButton,
  PartnerFitTagsRow,
  PartnerLineageLinks
} from './PartnerDirectoryBadges';

interface PartnerDirectoryCardViewProps {
  pagedPartners: BusinessPartner[];
  allPartners?: BusinessPartner[];
  activeTab: PartnerTabKey;
  partnerProjectMap: Map<string, PartnerProjectSummary>;
  partnerFundsMap?: Map<string, PartnerFundTransaction[]>;
  evalSummaryMap?: Map<string, PartnerEvalSummary>;
  selectedMainCategory: string;
  onSelectMainCategory: (tag: string) => void;
  vendorSortMode?: VendorSortMode;
  categoryColorMap?: Map<string, CategoryPastelTheme>;
  recentPartnerId?: string | null;
  canWrite: boolean;
  canViewCheques: boolean;
  onViewPartner: (p: BusinessPartner) => void;
  onEditPartner: (p: BusinessPartner) => void;
  onSelectChequeDetail: (cheque: PartnerChequeRecord) => void;
  onOpenAddCard: (partner: BusinessPartner) => void;
  onUpgradeClient: (partner: BusinessPartner) => void;
  onRequestDeletePartner: (req: DeletePartnerRequest) => void;
  onToggleFavorite?: (partner: BusinessPartner) => void;
  onJumpToPartner?: (partnerId: string) => void;
}

export const PartnerDirectoryCardView: React.FC<PartnerDirectoryCardViewProps> = ({
  pagedPartners,
  allPartners = [],
  activeTab,
  partnerProjectMap,
  partnerFundsMap,
  evalSummaryMap,
  selectedMainCategory,
  onSelectMainCategory,
  vendorSortMode = 'CODE',
  categoryColorMap,
  recentPartnerId,
  canWrite,
  canViewCheques,
  onViewPartner,
  onEditPartner,
  onSelectChequeDetail,
  onOpenAddCard,
  onUpgradeClient,
  onRequestDeletePartner,
  onToggleFavorite,
  onJumpToPartner
}) => {
  const isClientView = activeTab === 'ACTIVE_CLIENTS' || activeTab === 'CLIENTS';
  const useCategoryColors = !isClientView && vendorSortMode === 'CATEGORY';

  const partnerByIdMap = useMemo(() => {
    const map = new Map<string, BusinessPartner>();
    const source = allPartners.length > 0 ? allPartners : pagedPartners;
    source.forEach(item => map.set(item.id, item));
    return map;
  }, [allPartners, pagedPartners]);

  const partnerGroupMap = useMemo(() => {
    const map = new Map<string, BusinessPartner[]>();
    const source = allPartners.length > 0 ? allPartners : pagedPartners;
    source.forEach(item => {
      if (!item.partnerGroupId) return;
      const list = map.get(item.partnerGroupId) || [];
      list.push(item);
      map.set(item.partnerGroupId, list);
    });
    return map;
  }, [allPartners, pagedPartners]);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {pagedPartners.map(p => {
        const isTaxValid = p.taxId ? validateTaiwanTaxId(p.taxId).isValid : false;
        const partnerFunds = partnerFundsMap?.get(p.id) || [];
        const fundCount = partnerFunds.length;
        const firstCheckTx = partnerFunds.find(f => f.linkedBankCheck);
        const cardCount = p.businessCards?.length || 0;
        const ongoingProjects = partnerProjectMap.get(p.id)?.ongoingProjects || [];
        const evalSummary = evalSummaryMap?.get(p.id);
        const {
          isSuspended,
          successor,
          predecessor,
          groupMembers,
          sisterMembers,
          primaryCategory,
          primarySub,
          extraServiceCount,
          vendorKindMeta,
          tier,
          tierMeta,
          effectiveScore,
          fitTags,
          activeBranchCount
        } = derivePartnerRowMeta(p, partnerByIdMap, partnerGroupMap, evalSummary);
        const catTheme = useCategoryColors && !isSuspended ? categoryColorMap?.get(primaryCategory) : undefined;
        const isRecent = recentPartnerId === p.id;
        const cardSurfaceCls = isRecent
          ? 'bg-emerald-50/80 border-emerald-400 ring-1 ring-emerald-300'
          : isSuspended
          ? 'bg-slate-100/90 border-slate-300 text-slate-600'
          : catTheme
          ? catTheme.cardClass
          : 'bg-white border-slate-200 hover:border-indigo-300';

        return (
          <div
            key={p.id}
            onClick={() => onViewPartner(p)}
            title="點擊瀏覽完整夥伴資訊"
            className={`${cardSurfaceCls} rounded-2xl border shadow-xs hover:shadow-md transition-all p-5 flex flex-col justify-between space-y-4 cursor-pointer`}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <PartnerFavoriteStarButton
                      partner={p}
                      canWrite={canWrite}
                      onToggleFavorite={onToggleFavorite}
                    />
                    <span className="font-mono text-xs font-bold text-slate-400">{p.bpCode}</span>
                    {p.isCustomer && p.isVendor ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-purple-100 text-purple-800 whitespace-nowrap">
                        業主暨廠商
                      </span>
                    ) : p.isCustomer ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-indigo-100 text-indigo-800 whitespace-nowrap">
                        業主
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-amber-100 text-amber-800 whitespace-nowrap">
                        合作廠商
                      </span>
                    )}
                    {vendorKindMeta && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold whitespace-nowrap ${vendorKindMeta.badgeClass}`}>
                        {vendorKindMeta.shortLabel}
                      </span>
                    )}
                    {p.isVendor && !isSuspended && tier !== 'STANDARD' && (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border font-bold whitespace-nowrap ${tierMeta.badgeClass}`}
                        title={tierMeta.description}
                      >
                        {tierMeta.shortLabel}
                      </span>
                    )}
                    {isSuspended && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-slate-200 text-slate-700 border border-slate-300 whitespace-nowrap">
                        {p.archiveReason || '已停業'}
                      </span>
                    )}
                    {sisterMembers.length > 0 && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-violet-100 text-violet-800 border border-violet-200 inline-flex items-center gap-0.5 whitespace-nowrap"
                        title={`同體系／多統編關聯（共 ${groupMembers.length} 家）：${groupMembers
                          .map(m => `${m.name}${m.taxId ? ` (${m.taxId})` : ''}`)
                          .join('、')}`}
                      >
                        <Link2 className="w-2.5 h-2.5" />
                        <span>同體系 {groupMembers.length}家</span>
                      </span>
                    )}
                  </div>
                  <h3
                    className={`text-sm font-bold truncate mt-1 ${
                      isSuspended ? 'text-slate-600 line-through decoration-slate-400/70' : 'text-slate-900'
                    }`}
                    title={p.name}
                  >
                    {p.name}
                  </h3>
                  <PartnerLineageLinks
                    successor={successor}
                    predecessor={predecessor}
                    sisterMembers={sisterMembers}
                    onJumpToPartner={onJumpToPartner}
                    variant="card"
                  />
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <PartnerEvalScoreBadges
                    partner={p}
                    isSuspended={isSuspended}
                    effectiveScore={effectiveScore}
                    evalSummary={evalSummary}
                    compact={false}
                  />
                  {p.isHighRisk && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 whitespace-nowrap">
                      高風險
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-slate-400 text-[11px]">統編：</span>
                  <span className="font-mono font-bold text-slate-800">{p.taxId || '未填寫'}</span>
                  {p.taxId && isTaxValid && (
                    <span className="text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded font-bold inline-flex items-center gap-0.5 whitespace-nowrap">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>驗證通過</span>
                    </span>
                  )}
                </div>

                {isClientView ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <FolderGit2 className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    {ongoingProjects.length > 0 ? (
                      <>
                        {ongoingProjects.slice(0, 2).map(proj => {
                          const meta = getProjectStatusMeta(proj.status);
                          return (
                            <span
                              key={proj.id}
                              className={`text-[10px] px-1.5 py-0.5 rounded border font-bold truncate max-w-[180px] ${meta.badgeClass}`}
                              title={`[${meta.label}] ${proj.name}`}
                            >
                              {meta.label} · {proj.name}
                            </span>
                          );
                        })}
                        {ongoingProjects.length > 2 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono font-bold">
                            +{ongoingProjects.length - 2} 案
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-400">尚無進行中案場</span>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-slate-400 text-[11px]">分類：</span>
                      {primaryCategory !== '未分類' && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onSelectMainCategory(
                              primaryCategory === selectedMainCategory ? 'ALL' : primaryCategory
                            );
                          }}
                          className={`text-[10px] px-1.5 py-0.5 rounded font-bold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap ${
                            useCategoryColors
                              ? selectedMainCategory === primaryCategory
                                ? catTheme?.selectedBadgeClass || UNIFORM_TAG_SELECTED_CLASS
                                : catTheme?.badgeClass || UNIFORM_TAG_BADGE_CLASS
                              : selectedMainCategory === primaryCategory
                              ? UNIFORM_TAG_SELECTED_CLASS
                              : UNIFORM_TAG_BADGE_CLASS
                          }`}
                          title={`點擊快速篩選標籤「${primaryCategory}」`}
                        >
                          {primaryCategory}
                        </button>
                      )}
                      {primarySub && (
                        <span className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200 font-medium">
                          {primarySub}
                        </span>
                      )}
                      {extraServiceCount > 0 && (
                        <span className="text-[10px] font-mono text-slate-500 font-semibold">
                          +{extraServiceCount}
                        </span>
                      )}
                    </div>
                    {p.businessItems && (
                      <div className="text-[10px] text-slate-500 truncate" title={p.businessItems}>
                        營業：{p.businessItems}
                      </div>
                    )}
                    <PartnerFitTagsRow fitTags={fitTags} compact={false} />
                  </div>
                )}

                <div className="flex items-center gap-2 text-slate-600">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-mono">
                    {p.phone ? formatTaiwanPhoneInput(p.phone) : '未登記電話'}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-slate-600">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate flex-1">{p.address || '未登記通訊地址'}</span>
                  {activeBranchCount > 1 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-bold shrink-0">
                      {activeBranchCount}據點
                    </span>
                  )}
                </div>
              </div>

              {canViewCheques && (
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span className="font-semibold text-slate-700">資金往來：</span>
                    <strong className="text-indigo-700 font-mono font-bold">{fundCount} 筆</strong>
                  </div>
                  {fundCount > 0 && (
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        if (firstCheckTx?.linkedBankCheck) {
                          onSelectChequeDetail(
                            mapBankCheckToPartnerChequeRecord(firstCheckTx.linkedBankCheck, p.id)
                          );
                        } else {
                          onViewPartner(p);
                        }
                      }}
                      className="text-[11px] text-indigo-600 hover:underline font-bold cursor-pointer whitespace-nowrap"
                    >
                      查看明細
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
              <div className="flex items-center gap-1 min-w-0">
                {cardCount > 0 && (
                  <span className="text-[10px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full font-bold whitespace-nowrap">
                    名片 {cardCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {canWrite && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onOpenAddCard(p);
                    }}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                    title="交換名片"
                  >
                    <Contact className="w-3.5 h-3.5" />
                  </button>
                )}
                {isClientView && !p.isVendor && canWrite && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onUpgradeClient(p);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold flex items-center gap-1 border border-amber-300 cursor-pointer whitespace-nowrap"
                    title="啟動補填廠商工料分類與銀行帳戶流程"
                  >
                    <HardHat className="w-3.5 h-3.5 text-amber-600" />
                    <span>兼任廠商</span>
                  </button>
                )}
                {canWrite && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onEditPartner(p);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    編輯
                  </button>
                )}
                {canWrite && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onRequestDeletePartner({
                        type: 'PARTNER',
                        id: p.id,
                        name: p.name,
                        isBoth: Boolean(p.isCustomer && p.isVendor),
                        extraNotice:
                          p.isCustomer && p.isVendor
                            ? '此夥伴同時具備業主與合作廠商雙重身分。您可以選擇僅移除業主身分，或完全刪除。'
                            : '執行刪除後將對商業夥伴執行軟刪除，相關歷史估驗與報價單據仍完整保留備查。'
                      });
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
