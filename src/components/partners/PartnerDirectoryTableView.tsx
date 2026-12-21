import React, { useMemo } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Contact,
  Plus,
  HardHat,
  Edit,
  Trash2,
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Link2,
  Wallet
} from 'lucide-react';
import { BusinessPartner, PartnerChequeRecord } from '../../types/erp';
import { validateTaiwanTaxId } from '../../utils/taiwanValidation';
import { formatTaiwanPhoneInput } from '../../utils/phoneFormat';
import { MediaPreviewItem } from '../widgets/MediaPreviewLightbox';
import { HoverMediaPreviewData } from '../widgets/HoverMediaPopover';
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

export interface DeletePartnerRequest {
  type: 'PARTNER';
  id: string;
  name: string;
  isBoth: boolean;
  extraNotice: string;
}

interface PartnerDirectoryTableViewProps {
  pagedPartners: BusinessPartner[];
  allPartners?: BusinessPartner[];
  totalFilteredCount: number;
  activeTab: PartnerTabKey;
  partnerProjectMap: Map<string, PartnerProjectSummary>;
  partnerFundsMap?: Map<string, PartnerFundTransaction[]>;
  evalSummaryMap?: Map<string, PartnerEvalSummary>;
  selectedMainCategory: string;
  onSelectMainCategory: (tag: string) => void;
  vendorSortMode?: VendorSortMode;
  categoryColorMap?: Map<string, CategoryPastelTheme>;
  recentPartnerId?: string | null;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  canWrite: boolean;
  canViewCheques: boolean;
  onViewPartner: (p: BusinessPartner) => void;
  onEditPartner: (p: BusinessPartner) => void;
  onSelectChequeDetail: (cheque: PartnerChequeRecord) => void;
  onOpenAddCard: (partner: BusinessPartner) => void;
  onUpgradeClient: (partner: BusinessPartner) => void;
  onRequestDeletePartner: (req: DeletePartnerRequest) => void;
  onOpenLightbox: (media: MediaPreviewItem) => void;
  onHoverPreview: (preview: HoverMediaPreviewData | null) => void;
  onToggleFavorite?: (partner: BusinessPartner) => void;
  onJumpToPartner?: (partnerId: string) => void;
}

export const PartnerDirectoryTableView: React.FC<PartnerDirectoryTableViewProps> = ({
  pagedPartners,
  allPartners = [],
  totalFilteredCount,
  activeTab,
  partnerProjectMap,
  partnerFundsMap,
  evalSummaryMap,
  selectedMainCategory,
  onSelectMainCategory,
  vendorSortMode = 'CODE',
  categoryColorMap,
  recentPartnerId,
  currentPage,
  totalPages,
  pageSize,
  onPageChange,
  canWrite,
  canViewCheques,
  onViewPartner,
  onEditPartner,
  onSelectChequeDetail,
  onOpenAddCard,
  onUpgradeClient,
  onRequestDeletePartner,
  onOpenLightbox,
  onHoverPreview,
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
    <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden flex flex-col">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] table-fixed text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-bold select-none">
              <th className="py-2.5 px-3 w-[25%]">夥伴名稱 / 編號統編</th>
              <th className="py-2.5 px-3 w-[20%]">
                {isClientView ? '進行中案場（未結算）' : '主要分類 / 專長'}
              </th>
              <th className="py-2.5 px-3 w-[12%]">負責人 / 窗口</th>
              <th className="py-2.5 px-3 w-[12%]">主要電話</th>
              <th className="py-2.5 px-3">通訊地址</th>
              <th className="py-2.5 px-2 w-[78px] text-center">
                {canViewCheques ? '資金/片' : '名片'}
              </th>
              <th className="py-2.5 px-2.5 w-[84px] text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70">
            {pagedPartners.map(p => {
              const isTaxValid = p.taxId ? validateTaiwanTaxId(p.taxId).isValid : false;
              const partnerFunds = partnerFundsMap?.get(p.id) || [];
              const fundCount = partnerFunds.length;
              const firstCheckTx = partnerFunds.find(f => f.linkedBankCheck);
              const cardCount = p.businessCards?.length || 0;
              const primaryCard = p.businessCards?.[0];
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
              const serviceList = p.serviceCategories || [];

              const catTheme = useCategoryColors && !isSuspended ? categoryColorMap?.get(primaryCategory) : undefined;
              const isRecent = recentPartnerId === p.id;

              const rowBgClass = isRecent
                ? 'bg-emerald-50/90 hover:bg-emerald-100/70 ring-1 ring-inset ring-emerald-400'
                : isSuspended
                ? 'bg-slate-100/85 hover:bg-slate-200/70 text-slate-500 border-l-4 border-l-slate-400'
                : catTheme
                ? catTheme.rowClass
                : 'bg-white hover:bg-indigo-50/40';

              return (
                <tr
                  key={p.id}
                  onClick={() => onViewPartner(p)}
                  className={`${rowBgClass} transition-colors group cursor-pointer`}
                  title="點擊瀏覽完整夥伴資訊"
                >
                  {/* 1. 夥伴名稱 / 身分 / 編號與統編合併顯示 */}
                  <td className="py-2.5 px-3 align-top">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <PartnerFavoriteStarButton
                        partner={p}
                        canWrite={canWrite}
                        onToggleFavorite={onToggleFavorite}
                      />
                      <span
                        className={`font-bold transition-colors truncate max-w-full ${
                          isSuspended
                            ? 'text-slate-600 line-through decoration-slate-400/70'
                            : 'text-slate-900 group-hover:text-indigo-700'
                        }`}
                        title={p.name}
                      >
                        {p.name}
                      </span>
                      {isSuspended && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-slate-200 text-slate-700 border border-slate-300 shrink-0 whitespace-nowrap">
                          {p.archiveReason || '已停業'}
                        </span>
                      )}
                      {vendorKindMeta && (
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded font-bold shrink-0 whitespace-nowrap ${vendorKindMeta.badgeClass}`}
                          title={vendorKindMeta.label}
                        >
                          {vendorKindMeta.shortLabel}
                        </span>
                      )}
                      {p.isVendor && !isSuspended && tier !== 'STANDARD' && (
                        <span
                          className={`text-[10px] px-1.5 py-0.2 rounded border font-bold shrink-0 whitespace-nowrap ${tierMeta.badgeClass}`}
                          title={tierMeta.description}
                        >
                          {tierMeta.shortLabel}
                        </span>
                      )}
                      {p.isCustomer && p.isVendor ? (
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-purple-100 text-purple-800 shrink-0 whitespace-nowrap">
                          雙重
                        </span>
                      ) : p.isCustomer ? (
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-indigo-100 text-indigo-800 shrink-0 whitespace-nowrap">
                          業主
                        </span>
                      ) : null}
                      {sisterMembers.length > 0 && (
                        <span
                          className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-violet-100 text-violet-800 border border-violet-200 inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap"
                          title={`同體系／多統編關聯（共 ${groupMembers.length} 家）：${groupMembers
                            .map(m => `${m.name}${m.taxId ? ` (${m.taxId})` : ''}`)
                            .join('、')}`}
                        >
                          <Link2 className="w-2.5 h-2.5" />
                          <span>體系{groupMembers.length}</span>
                        </span>
                      )}
                      {p.isHighRisk && (
                        <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.2 rounded font-bold shrink-0 whitespace-nowrap">
                          高風險
                        </span>
                      )}
                      {isRecent && (
                        <span className="text-[10px] bg-emerald-600 text-white px-1.5 py-0.2 rounded font-bold shrink-0 whitespace-nowrap">
                          剛儲存
                        </span>
                      )}
                    </div>

                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 min-w-0 flex-wrap">
                      <span className="font-semibold text-slate-600">{p.bpCode}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5 text-slate-700">
                        <span>{p.taxId || '無統編'}</span>
                        {p.taxId ? (
                          isTaxValid ? (
                            <span
                              className="w-3 h-3 text-emerald-600 inline-flex items-center justify-center shrink-0"
                              title="統一編號邏輯檢核正確"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                            </span>
                          ) : (
                            <span
                              className="w-3 h-3 text-amber-500 inline-flex items-center justify-center shrink-0"
                              title="統編待驗證或為自然人身分證"
                            >
                              <AlertTriangle className="w-3 h-3" />
                            </span>
                          )
                        ) : null}
                      </span>
                      <PartnerEvalScoreBadges
                        partner={p}
                        isSuspended={isSuspended}
                        effectiveScore={effectiveScore}
                        evalSummary={evalSummary}
                        compact
                      />
                    </div>

                    <PartnerLineageLinks
                      successor={successor}
                      predecessor={predecessor}
                      sisterMembers={sisterMembers}
                      onJumpToPartner={onJumpToPartner}
                      variant="table"
                    />
                  </td>

                  {/* 2. 進行中案場 / 主要業務分類與營業項目 */}
                  <td className="py-2.5 px-3 align-top">
                    {isClientView ? (
                      ongoingProjects.length > 0 ? (
                        <div className="flex items-center gap-1 flex-wrap">
                          {ongoingProjects.slice(0, 2).map(proj => {
                            const meta = getProjectStatusMeta(proj.status);
                            return (
                              <span
                                key={proj.id}
                                className={`text-[10px] px-1.5 py-0.5 rounded border font-bold inline-flex items-center gap-1 max-w-full ${meta.badgeClass}`}
                                title={`[${meta.label}] ${proj.name}`}
                              >
                                <span className="shrink-0">{meta.label}</span>
                                <span className="truncate font-semibold">{proj.name}</span>
                              </span>
                            );
                          })}
                          {ongoingProjects.length > 2 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono font-bold">
                              +{ongoingProjects.length - 2} 案
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">尚無進行中案場</span>
                      )
                    ) : (
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1 flex-wrap">
                          {primaryCategory !== '未分類' ? (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onSelectMainCategory(
                                  primaryCategory === selectedMainCategory ? 'ALL' : primaryCategory
                                );
                              }}
                              className={`text-[10px] px-1.5 py-0.5 rounded font-bold inline-flex items-center gap-0.5 shrink-0 cursor-pointer transition-colors max-w-full truncate ${
                                useCategoryColors
                                  ? selectedMainCategory === primaryCategory
                                    ? catTheme?.selectedBadgeClass || UNIFORM_TAG_SELECTED_CLASS
                                    : catTheme?.badgeClass || UNIFORM_TAG_BADGE_CLASS
                                  : selectedMainCategory === primaryCategory
                                  ? UNIFORM_TAG_SELECTED_CLASS
                                  : UNIFORM_TAG_BADGE_CLASS
                              }`}
                              title={`點擊快速篩選「${primaryCategory}」`}
                            >
                              {primaryCategory}
                            </button>
                          ) : null}
                          {primarySub && (
                            <span
                              className="text-[10px] bg-white/85 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200 font-medium truncate max-w-full"
                              title={`主要子分類：${primarySub}`}
                            >
                              {primarySub}
                            </span>
                          )}
                          {extraServiceCount > 0 && (
                            <span
                              className="text-[10px] font-mono text-slate-500 font-semibold"
                              title={`另兼營：${serviceList
                                .filter(sc => !sc.isPrimary)
                                .map(sc => (sc.sub ? `${sc.main}›${sc.sub}` : sc.main))
                                .join('、')}`}
                            >
                              +{extraServiceCount}
                            </span>
                          )}
                          {primaryCategory === '未分類' && !primarySub && (
                            <span className="text-[10px] text-slate-400">-</span>
                          )}
                        </div>
                        {p.businessItems && (
                          <div
                            className="text-[10px] text-slate-500 truncate"
                            title={p.businessItems}
                          >
                            {p.businessItems}
                          </div>
                        )}
                        <PartnerFitTagsRow fitTags={fitTags} compact />
                      </div>
                    )}
                  </td>

                  {/* 3. 負責人 / 窗口 */}
                  <td className="py-2.5 px-3 align-top text-slate-700">
                    <div className="truncate font-medium" title={p.representative || p.contactPerson}>
                      {p.representative ? p.representative : p.contactPerson || '-'}
                    </div>
                    {p.representative && p.contactPerson && p.representative !== p.contactPerson && (
                      <div className="text-[10px] text-slate-500 truncate" title={`窗口: ${p.contactPerson}`}>
                        窗: {p.contactPerson}
                      </div>
                    )}
                  </td>

                  {/* 4. 主要電話 */}
                  <td className="py-2.5 px-3 align-top font-mono text-slate-700 truncate" title={p.phone ? formatTaiwanPhoneInput(p.phone) : ''}>
                    {p.phone ? formatTaiwanPhoneInput(p.phone) : '-'}
                  </td>

                  {/* 5. 通訊地址 */}
                  <td className="py-2.5 px-3 align-top text-slate-600">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="truncate flex-1" title={p.address}>
                        {p.address || '-'}
                      </span>
                      {activeBranchCount > 1 && (
                        <span className="text-[10px] px-1 py-0.2 rounded bg-white/80 text-slate-700 border border-slate-200 font-bold shrink-0 whitespace-nowrap">
                          {activeBranchCount}處
                        </span>
                      )}
                    </div>
                  </td>

                  {/* 6. 資金往來 / 名片 */}
                  <td className="py-2.5 px-2 align-top text-center whitespace-nowrap">
                    <div className="inline-flex items-center justify-center gap-1">
                      {canViewCheques && (
                        fundCount > 0 ? (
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
                            className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-0.5 rounded-full border border-indigo-200 transition-colors cursor-pointer"
                            title="點擊查看唯讀資金往來紀錄（同步財務收支模組）"
                          >
                            <Wallet className="w-2.5 h-2.5" />
                            <span>{fundCount}</span>
                          </button>
                        ) : null
                      )}

                      {cardCount > 0 ? (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            const frontUrl = primaryCard?.cardFrontUrl || primaryCard?.cardBackUrl;
                            if (frontUrl && primaryCard) {
                              onOpenLightbox({
                                url: frontUrl,
                                title: `名片：${p.name} - ${primaryCard.name}`,
                                isPdf: primaryCard.cardFrontUrl
                                  ? primaryCard.cardFileType === 'PDF' ||
                                    primaryCard.cardFrontUrl.startsWith('data:application/pdf')
                                  : Boolean(primaryCard.cardBackUrl?.startsWith('data:application/pdf')),
                                backUrl: primaryCard.cardFrontUrl ? primaryCard.cardBackUrl : undefined,
                                backIsPdf: Boolean(primaryCard.cardBackUrl?.startsWith('data:application/pdf'))
                              });
                            } else {
                              onOpenAddCard(p);
                            }
                          }}
                          onMouseEnter={e => {
                            const frontUrl = primaryCard?.cardFrontUrl || primaryCard?.cardBackUrl;
                            if (!frontUrl || !primaryCard) return;
                            const rect = e.currentTarget.getBoundingClientRect();
                            onHoverPreview({
                              url: frontUrl,
                              title: `名片：${primaryCard.name} (${primaryCard.title || ''})`,
                              isPdf: primaryCard.cardFrontUrl
                                ? primaryCard.cardFileType === 'PDF' ||
                                  primaryCard.cardFrontUrl.startsWith('data:application/pdf')
                                : Boolean(primaryCard.cardBackUrl?.startsWith('data:application/pdf')),
                              x: rect.left - 400,
                              y: rect.top - 80
                            });
                          }}
                          onMouseLeave={() => onHoverPreview(null)}
                          className="p-1 text-indigo-600 hover:bg-indigo-50 rounded cursor-pointer"
                          title={`名片 (${cardCount}張)：移入看大圖，點擊全螢幕預覽`}
                        >
                          <Contact className="w-3.5 h-3.5" />
                        </button>
                      ) : canWrite ? (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onOpenAddCard(p);
                          }}
                          className="text-slate-400 hover:text-indigo-600 p-1 rounded cursor-pointer"
                          title="上傳名片圖檔/PDF"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        !canViewCheques && <span className="text-slate-300">-</span>
                      )}
                    </div>
                  </td>

                  {/* 7. 精簡操作按鈕 */}
                  <td className="py-2.5 px-2.5 align-top text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-0.5">

                      {isClientView && !p.isVendor && canWrite && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onUpgradeClient(p);
                          }}
                          className="p-1 rounded text-amber-600 hover:text-amber-800 hover:bg-amber-50 transition-colors cursor-pointer"
                          title="兼具合作廠商：啟動補填廠商工料分類與銀行帳戶流程"
                        >
                          <HardHat className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {canWrite && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onEditPartner(p);
                          }}
                          className="p-1 rounded text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                          title="編輯夥伴主檔"
                        >
                          <Edit className="w-3.5 h-3.5" />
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
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="刪除夥伴"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 表格底部翻頁控制列 */}
      <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div>
          顯示第 <strong className="font-mono">{(currentPage - 1) * pageSize + 1}</strong> 至{' '}
          <strong className="font-mono">{Math.min(currentPage * pageSize, totalFilteredCount)}</strong> 筆，共{' '}
          <strong className="font-mono text-slate-900">{totalFilteredCount}</strong> 筆夥伴
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onPageChange(1)}
              disabled={currentPage === 1}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
              title="第一頁"
            >
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
              title="上一頁"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <span className="px-3 py-1 font-mono font-bold text-slate-800">
              {currentPage} / {totalPages}
            </span>

            <button
              type="button"
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
              title="下一頁"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onPageChange(totalPages)}
              disabled={currentPage === totalPages}
              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
              title="最後一頁"
            >
              <ChevronsRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
