import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Building2, Edit, AlertTriangle, Star } from 'lucide-react';
import {
  BusinessPartner,
  PartnerAddress,
  PartnerChequeRecord,
  PartnerContact,
  Project,
  SystemFile
} from '../../types/erp';
import { useAuth } from '../../context/AuthContext';
import {
  getAllBusinessPartners,
  getAllCompanies,
  getAppConfigMap,
  getProjectById,
  getProjectSiteByProjectId,
  getSystemFilesByTarget,
  getPartnerEvaluationSummaryMap,
  subscribeToDatabase,
  updateProjectRecord
} from '../../db/sqlite';
import { validateTaiwanTaxId, validateTaiwanNationalId } from '../../utils/taiwanValidation';
import { MediaPreviewItem } from '../widgets/MediaPreviewLightbox';
import {
  getPartnerGroupMembers,
  getVendorKindMeta,
  PartnerProjectSummary
} from './partnerWorkspaceUtils';
import { buildVendorActivityBundle, PartnerMonthlyActivity } from './partnerActivityUtils';
import { PartnerFundTransaction, resolvePartnerFundsAccess } from './partnerFundsUtils';
import { PartnerMonthlyDetailModal } from './PartnerMonthlyDetailModal';
import { PartnerEvaluationSection } from './PartnerEvaluationSection';
import { COOPERATION_TIER_META, getScoreToneClass } from './partnerEvaluationUtils';
import { ProjectDetailModal } from '../projects/ProjectDetailModal';
import { ProjectEditorModal } from '../projects/ProjectEditorModal';
import { ProjectVendorInboundModal } from '../projects/ProjectVendorInboundModal';
import { PartnerGroupAndProjectsPanel } from './detail/PartnerGroupAndProjectsPanel';
import { PartnerBasicSummaryPanel } from './detail/PartnerBasicSummaryPanel';
import { PartnerBranchesContactsPanel } from './detail/PartnerBranchesContactsPanel';
import { PartnerFinanceActivityPanel } from './detail/PartnerFinanceActivityPanel';
import { PartnerFundsCardsVaultPanel } from './detail/PartnerFundsCardsVaultPanel';

interface PartnerDetailModalProps {
  isOpen: boolean;
  partner: BusinessPartner | null;
  allPartners?: BusinessPartner[];
  projectSummary?: PartnerProjectSummary;
  partnerProjectMap?: Map<string, PartnerProjectSummary>;
  partnerFundsMap?: Map<string, PartnerFundTransaction[]>;
  canWrite: boolean;
  canNavigateToFinance?: boolean;
  onNavigateToFinance?: () => void;
  onClose: () => void;
  onEdit: (partner: BusinessPartner) => void;
  onSwitchPartner?: (partner: BusinessPartner) => void;
  onUpgradeClient?: (partner: BusinessPartner) => void;
  onSelectChequeDetail?: (cheque: PartnerChequeRecord) => void;
  onOpenLightbox?: (media: MediaPreviewItem) => void;
  onNotify?: (message: string) => void;
}

export const PartnerDetailModal: React.FC<PartnerDetailModalProps> = ({
  isOpen,
  partner,
  allPartners,
  projectSummary,
  partnerProjectMap,
  partnerFundsMap,
  canWrite,
  canNavigateToFinance,
  onNavigateToFinance,
  onClose,
  onEdit,
  onSwitchPartner,
  onSelectChequeDetail,
  onOpenLightbox,
  onNotify
}) => {
  const { currentUser, isSuperadmin, isBoss, isAdmin, can } = useAuth();
  const [dbRevision, setDbRevision] = useState(0);
  const [mergeGroupData, setMergeGroupData] = useState(true);
  const [selectedMonthActivity, setSelectedMonthActivity] = useState<PartnerMonthlyActivity | null>(null);
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [branchSearch, setBranchSearch] = useState('');
  const [drillProjectId, setDrillProjectId] = useState<string | null>(null);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [drillingVendor, setDrillingVendor] = useState<{
    project: Project;
    partnerId: string;
    partnerName: string;
    workScope?: string;
    estimatedAmount?: number;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setSelectedMonthActivity(null);
      setShowAllMonths(false);
      setBranchSearch('');
      setDrillProjectId(null);
      setEditingProject(null);
      setDrillingVendor(null);
      return;
    }
    setMergeGroupData(true);
    const unsub = subscribeToDatabase(() => {
      setDbRevision(prev => prev + 1);
    });
    return () => unsub();
  }, [isOpen]);

  useEffect(() => {
    setSelectedMonthActivity(null);
    setShowAllMonths(false);
    setBranchSearch('');
    setDrillProjectId(null);
    setEditingProject(null);
    setDrillingVendor(null);
  }, [partner?.id]);

  // 角色權限判斷（會計/財務/唯讀查帳 vs 工務現場隔離）
  const fundsAccess = resolvePartnerFundsAccess({ isSuperadmin, isBoss, can });
  const canViewFinanceTerms = fundsAccess.canViewPartnerFunds;
  const canViewProjectMoney =
    isSuperadmin ||
    isBoss ||
    can('FINANCE_AP', 'read') ||
    can('FINANCE_AR', 'read') ||
    can('QUOTATIONS', 'read');
  const canViewAp = fundsAccess.canReadAp;
  const canViewPayments = fundsAccess.canReadAp || fundsAccess.canReadChecks;
  const canViewChecks = fundsAccess.canViewPartnerFunds;
  const effectiveCanNavigateToFinance = Boolean(
    canNavigateToFinance && onNavigateToFinance && fundsAccess.canEditFinance
  );
  const canViewInbound = isSuperadmin || isBoss || can('INBOUND_RECEIPTS', 'read');
  const canViewSubcontracts = isSuperadmin || isBoss || can('SUBCONTRACTS', 'read');
  const canViewVault = isSuperadmin || isBoss || isAdmin || canViewFinanceTerms;

  const resolvedAllPartners = useMemo(() => {
    if (!isOpen) return [];
    if (allPartners && allPartners.length > 0) return allPartners;
    try {
      return getAllBusinessPartners();
    } catch {
      return [];
    }
  }, [isOpen, allPartners, dbRevision]);

  const groupMembers = useMemo(
    () => getPartnerGroupMembers(partner, resolvedAllPartners),
    [partner, resolvedAllPartners]
  );
  const hasSisterGroup = groupMembers.length > 1;
  const shouldMergeGroup = hasSisterGroup && mergeGroupData;
  const groupMemberIds = useMemo(
    () => (shouldMergeGroup ? groupMembers.map(m => m.id) : partner?.id ? [partner.id] : []),
    [shouldMergeGroup, groupMembers, partner?.id]
  );
  const groupNameMap = useMemo(
    () => new Map(groupMembers.map(m => [m.id, m.name])),
    [groupMembers]
  );

  const canViewInboundMoney = useMemo(() => {
    if (isSuperadmin || isBoss || can('FINANCE_AP', 'read')) return true;
    try {
      return getAppConfigMap().APP_ENG_VIEW_INBOUND_AMOUNT === 'true';
    } catch {
      return false;
    }
  }, [isSuperadmin, isBoss, can, dbRevision, isOpen]);

  const vaultFiles = useMemo<SystemFile[]>(() => {
    if (!isOpen || !partner?.id || !canViewVault) return [];
    try {
      return getSystemFilesByTarget('business_partners', partner.id);
    } catch {
      return [];
    }
  }, [isOpen, partner?.id, canViewVault, dbRevision]);

  const hasVendorMember = shouldMergeGroup
    ? groupMembers.some(m => m.isVendor)
    : Boolean(partner?.isVendor);

  const vendorActivity = useMemo(() => {
    if (
      !isOpen ||
      groupMemberIds.length === 0 ||
      !hasVendorMember ||
      (!canViewInbound && !canViewAp && !canViewPayments && !canViewSubcontracts)
    ) {
      return { months: [], activeSubcontracts: [] };
    }
    try {
      return buildVendorActivityBundle(groupMemberIds, groupNameMap);
    } catch {
      return { months: [], activeSubcontracts: [] };
    }
  }, [
    isOpen,
    groupMemberIds,
    groupNameMap,
    hasVendorMember,
    canViewInbound,
    canViewAp,
    canViewPayments,
    canViewSubcontracts,
    dbRevision
  ]);

  const companies = useMemo(() => {
    if (!isOpen) return [];
    try {
      return getAllCompanies();
    } catch {
      return [];
    }
  }, [isOpen, dbRevision]);

  const drillProject = useMemo(() => {
    if (!isOpen || !drillProjectId) return null;
    try {
      return getProjectById(drillProjectId);
    } catch {
      return null;
    }
  }, [isOpen, drillProjectId, dbRevision]);

  const drillSite = useMemo(() => {
    if (!drillProject) return null;
    try {
      return getProjectSiteByProjectId(drillProject.id);
    } catch {
      return null;
    }
  }, [drillProject, dbRevision]);

  const evalSummary = useMemo(() => {
    if (!isOpen || !partner?.id || !partner.isVendor) return undefined;
    try {
      return getPartnerEvaluationSummaryMap().get(partner.id);
    } catch {
      return undefined;
    }
  }, [isOpen, partner?.id, partner?.isVendor, dbRevision]);

  if (!isOpen || !partner) return null;

  // 若為同體系群組且開啟合併檢視，整合所有姊妹公司名下案場與資金
  const ongoingProjectsWithOwner: Array<{ project: Project; ownerEntityName: string }> = [];
  const closedProjectsWithOwner: Array<{ project: Project; ownerEntityName: string }> = [];
  const seenProjectIds = new Set<string>();

  if (shouldMergeGroup && partnerProjectMap) {
    for (const member of groupMembers) {
      const memSummary = partnerProjectMap.get(member.id);
      for (const proj of memSummary?.ongoingProjects || []) {
        if (!seenProjectIds.has(proj.id)) {
          seenProjectIds.add(proj.id);
          ongoingProjectsWithOwner.push({ project: proj, ownerEntityName: member.name });
        }
      }
      for (const proj of memSummary?.closedProjects || []) {
        if (!seenProjectIds.has(proj.id)) {
          seenProjectIds.add(proj.id);
          closedProjectsWithOwner.push({ project: proj, ownerEntityName: member.name });
        }
      }
    }
  } else {
    for (const proj of projectSummary?.ongoingProjects || []) {
      ongoingProjectsWithOwner.push({ project: proj, ownerEntityName: partner.name });
    }
    for (const proj of projectSummary?.closedProjects || []) {
      closedProjectsWithOwner.push({ project: proj, ownerEntityName: partner.name });
    }
  }

  const hasCustomerMember = shouldMergeGroup
    ? groupMembers.some(m => m.isCustomer)
    : Boolean(partner.isCustomer);

  const isPerson = Boolean(partner.entityType === 'NATURAL_PERSON' || partner.isIndividual);
  const hasTaxId = Boolean(partner.taxId?.trim());
  const isTaxValid = hasTaxId
    ? isPerson
      ? validateTaiwanNationalId(partner.taxId.trim()).isValid
      : validateTaiwanTaxId(partner.taxId.trim()).isValid
    : false;

  const activeAddresses = (partner.addresses || []).filter(a => !a.isHistorical && !a.isDeleted);
  const historicalAddresses = (partner.addresses || []).filter(
    a => Boolean(a.isHistorical) && !a.isDeleted
  );
  const branchEntityList: Array<{ addr: PartnerAddress; entityName: string }> = shouldMergeGroup
    ? groupMembers.flatMap(m =>
        (m.addresses || [])
          .filter(a => !a.isHistorical && !a.isDeleted)
          .map(addr => ({ addr, entityName: m.name }))
      )
    : activeAddresses.map(addr => ({ addr, entityName: partner.name }));

  const filteredBranchEntities = branchSearch.trim()
    ? branchEntityList.filter(({ addr, entityName }) => {
        const q = branchSearch.trim().toLowerCase();
        const qDigits = q.replace(/\D/g, '');
        const hay = [
          entityName,
          addr.label || '',
          addr.postalCode || '',
          addr.city || '',
          addr.district || '',
          addr.streetAddress || '',
          addr.fullAddress || '',
          addr.contactPerson || '',
          addr.notes || ''
        ]
          .join(' ')
          .toLowerCase();
        if (hay.includes(q)) return true;
        if (qDigits && ((addr.phone || '').includes(qDigits) || (addr.fax || '').includes(qDigits))) {
          return true;
        }
        return false;
      })
    : branchEntityList;

  const contactEntityList: Array<{
    con: PartnerContact;
    entityName: string;
    resolvedBranchName?: string;
  }> = (shouldMergeGroup ? groupMembers : [partner]).flatMap(m => {
    const branchById = new Map((m.addresses || []).map(a => [a.id, a]));
    return (m.contacts || [])
      .filter(c => !c.isDeleted)
      .map(con => ({
        con,
        entityName: m.name,
        resolvedBranchName:
          (con.addressId ? branchById.get(con.addressId)?.label : undefined) ||
          con.branchLabel ||
          undefined
      }));
  });

  const bankAccounts = (partner.bankAccounts || []).filter(b => !b.isDeleted);
  const fundsWithEntity: PartnerFundTransaction[] = shouldMergeGroup
    ? groupMembers
        .flatMap(m => partnerFundsMap?.get(m.id) || [])
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    : partnerFundsMap?.get(partner.id) || [];
  const cards = partner.businessCards || [];
  const tags =
    partner.categoryTags && partner.categoryTags.length > 0
      ? partner.categoryTags
      : partner.categoryMain || partner.serviceCategoryMain
      ? [partner.categoryMain || partner.serviceCategoryMain!]
      : [];

  const showVendorActivitySection =
    hasVendorMember && (canViewInbound || canViewAp || canViewPayments || canViewSubcontracts);
  const displayedMonths = showAllMonths
    ? vendorActivity.months
    : vendorActivity.months.slice(0, 6);
  const successorPartner = partner.successorPartnerId
    ? resolvedAllPartners.find(p => p.id === partner.successorPartnerId)
    : undefined;
  const predecessorPartner = partner.predecessorPartnerId
    ? resolvedAllPartners.find(p => p.id === partner.predecessorPartnerId)
    : undefined;
  const vendorKindMeta = partner.isVendor ? getVendorKindMeta(partner.vendorKind) : null;
  const cooperationTier = partner.cooperationTier || 'STANDARD';
  const tierMeta = COOPERATION_TIER_META[cooperationTier] || COOPERATION_TIER_META.STANDARD;
  const effectiveScore = evalSummary?.currentScore ?? partner.currentScore ?? 85;

  return createPortal(
    <>
      <div
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
        className="fixed inset-0 z-[999999] flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in"
      >
        <div
          onClick={e => e.stopPropagation()}
          className="bg-white w-[92vw] max-w-4xl h-[84vh] min-h-[540px] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
        >
          {/* 固定頂部 Header */}
          <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-bold text-white truncate">{partner.name}</h3>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                    {partner.bpCode}
                  </span>
                  {partner.isCustomer && partner.isVendor ? (
                    <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-purple-500/20 text-purple-200 border border-purple-400/30 shrink-0">
                      業主暨廠商
                    </span>
                  ) : partner.isCustomer ? (
                    <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 shrink-0">
                      業主
                    </span>
                  ) : (
                    <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-amber-500/20 text-amber-200 border border-amber-400/30 shrink-0">
                      合作廠商
                    </span>
                  )}
                  {vendorKindMeta && partner.vendorKind !== 'COMPANY' && (
                    <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-sky-500/20 text-sky-200 border border-sky-400/30 shrink-0">
                      {vendorKindMeta.label}
                    </span>
                  )}
                  {partner.status === 'SUSPENDED' && (
                    <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-slate-700 text-slate-200 border border-slate-500 shrink-0">
                      {partner.archiveReason || '已解散／停業封存'}
                    </span>
                  )}
                  {partner.isVendor && partner.isFavorite && (
                    <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-amber-400/20 text-amber-200 border border-amber-300/40 inline-flex items-center gap-1 shrink-0">
                      <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                      <span>常用</span>
                    </span>
                  )}
                  {partner.isVendor && cooperationTier !== 'STANDARD' && (
                    <span className={`text-[11px] px-2 py-0.5 rounded font-bold border shrink-0 ${tierMeta.badgeClass}`}>
                      {tierMeta.label}
                    </span>
                  )}
                  {partner.isHighRisk && (
                    <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-red-500 text-white flex items-center gap-1 shrink-0">
                      <AlertTriangle className="w-3 h-3" />
                      <span>高風險</span>
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isPerson ? '自然人 / 個人' : '公司法人'}
                  {vendorKindMeta ? ` · ${vendorKindMeta.label}` : ''} ·{' '}
                  {canViewFinanceTerms ? '完整往來總覽' : '工程 / 現場窗口總覽（財務敏感欄位已依權限隱藏）'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
              title="關閉視窗"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 中段固定捲動內容區 */}
          <div className="flex-1 min-h-0 overflow-y-scroll p-6 space-y-5 text-xs bg-slate-50/40">
            {/* 已解散／停業／改名引導橫幅 */}
            {(partner.status === 'SUSPENDED' || successorPartner || predecessorPartner) && (
              <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-bold flex items-center gap-1.5">
                    <span>
                      {partner.status === 'SUSPENDED'
                        ? `營運狀態留底：${partner.archiveReason || '已解散 / 廢止 / 停業封存'}`
                        : '廠商沿革承接指引'}
                    </span>
                  </div>
                  {successorPartner && (
                    <div className="text-[11px] text-slate-600">
                      日後接洽／叫料與開立發票請改找新承接公司：
                      <strong className="text-indigo-800 ml-1">{successorPartner.name}</strong>
                      {successorPartner.taxId ? `（統編 ${successorPartner.taxId}）` : ''}
                    </div>
                  )}
                  {predecessorPartner && (
                    <div className="text-[11px] text-slate-600">
                      前身留底公司：
                      <strong className="text-slate-800 ml-1">{predecessorPartner.name}</strong>
                      {predecessorPartner.taxId ? `（統編 ${predecessorPartner.taxId}）` : ''}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {successorPartner && onSwitchPartner && (
                    <button
                      type="button"
                      onClick={() => onSwitchPartner(successorPartner)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer transition-colors"
                    >
                      ➔ 前往新公司：{successorPartner.name}
                    </button>
                  )}
                  {predecessorPartner && onSwitchPartner && (
                    <button
                      type="button"
                      onClick={() => onSwitchPartner(predecessorPartner)}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer transition-colors"
                    >
                      檢視前身：{predecessorPartner.name}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 高風險警示原因 */}
            {partner.isHighRisk && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">高風險管制警示</div>
                  <div className="text-red-700 mt-0.5">
                    {partner.riskReason?.trim() || '此夥伴已標記為高風險管制對象，請留意往來與配合條件。'}
                  </div>
                </div>
              </div>
            )}

            {/* 合作分級提醒橫幅 */}
            {partner.isVendor &&
              (cooperationTier === 'AVOID' ||
                cooperationTier === 'CAUTION' ||
                cooperationTier === 'TRIAL') && (
                <div className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${tierMeta.bannerClass}`}>
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-xs">合作分級提醒：{tierMeta.label}</div>
                      <div className="text-[11px] opacity-90 mt-0.5">{tierMeta.description}</div>
                    </div>
                  </div>
                  <span className={`font-mono font-bold text-xs px-2 py-0.5 rounded border bg-white/80 shrink-0 ${getScoreToneClass(effectiveScore)}`}>
                    {effectiveScore} 分
                  </span>
                </div>
              )}

            <PartnerGroupAndProjectsPanel
              partner={partner}
              groupMembers={groupMembers}
              hasSisterGroup={hasSisterGroup}
              shouldMergeGroup={shouldMergeGroup}
              onChangeMergeGroupData={setMergeGroupData}
              onSwitchPartner={onSwitchPartner}
              onManageGroup={canWrite ? () => onEdit(partner) : undefined}
              canViewFinanceTerms={canViewFinanceTerms}
              hasCustomerMember={hasCustomerMember}
              ongoingProjectsWithOwner={ongoingProjectsWithOwner}
              closedProjectsWithOwner={closedProjectsWithOwner}
              canViewProjectMoney={canViewProjectMoney}
              canReadProject={companyId => isSuperadmin || isBoss || can('PROJECTS', 'read', companyId)}
              onDrillProject={setDrillProjectId}
            />

            <PartnerBasicSummaryPanel
              partner={partner}
              isPerson={isPerson}
              hasTaxId={hasTaxId}
              isTaxValid={isTaxValid}
              activeAddresses={activeAddresses}
              tags={tags}
              canViewFinanceTerms={canViewFinanceTerms}
              evalSummary={evalSummary}
              effectiveScore={effectiveScore}
            />

            {partner.isVendor && (
              <PartnerEvaluationSection
                partner={partner}
                canWrite={canWrite}
                dbRevision={dbRevision}
                onOpenLightbox={onOpenLightbox}
                onNotify={onNotify}
              />
            )}

            <PartnerBranchesContactsPanel
              partner={partner}
              shouldMergeGroup={shouldMergeGroup}
              branchEntityList={branchEntityList}
              filteredBranchEntities={filteredBranchEntities}
              historicalAddressesCount={historicalAddresses.length}
              branchSearch={branchSearch}
              onBranchSearchChange={setBranchSearch}
              contactEntityList={contactEntityList}
            />

            <PartnerFinanceActivityPanel
              partner={partner}
              bankAccounts={bankAccounts}
              shouldMergeGroup={shouldMergeGroup}
              canViewFinanceTerms={canViewFinanceTerms}
              showVendorActivitySection={showVendorActivitySection}
              canViewAp={canViewAp}
              canViewPayments={canViewPayments}
              canViewInbound={canViewInbound}
              canViewInboundMoney={canViewInboundMoney}
              canViewSubcontracts={canViewSubcontracts}
              activeSubcontracts={vendorActivity.activeSubcontracts}
              months={vendorActivity.months}
              displayedMonths={displayedMonths}
              showAllMonths={showAllMonths}
              onToggleShowAllMonths={() => setShowAllMonths(prev => !prev)}
              onSelectMonthActivity={setSelectedMonthActivity}
            />

            <PartnerFundsCardsVaultPanel
              partner={partner}
              shouldMergeGroup={shouldMergeGroup}
              canViewChecks={canViewChecks}
              canViewVault={canViewVault}
              effectiveCanNavigateToFinance={effectiveCanNavigateToFinance}
              onNavigateToFinance={onNavigateToFinance}
              onCloseModal={onClose}
              fundsWithEntity={fundsWithEntity}
              cards={cards}
              vaultFiles={vaultFiles}
              onSelectChequeDetail={onSelectChequeDetail}
              onOpenLightbox={onOpenLightbox}
            />
          </div>

          {/* 固定底部操作列 */}
          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
            <span className="text-[11px] text-slate-400 font-mono">
              夥伴編號：{partner.bpCode}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer transition-colors"
              >
                關閉
              </button>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(partner);
                  }}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer transition-colors"
                >
                  <Edit className="w-4 h-4" />
                  <span>進入編輯資料</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 協力廠商單月進料／付款明細彈窗 */}
      <PartnerMonthlyDetailModal
        isOpen={Boolean(selectedMonthActivity)}
        partner={partner}
        activity={selectedMonthActivity}
        isMergedGroup={shouldMergeGroup}
        canViewInbound={canViewInbound}
        canViewInboundMoney={canViewInboundMoney}
        canViewAp={canViewAp}
        canViewPayments={canViewPayments}
        onClose={() => setSelectedMonthActivity(null)}
      />

      {/* 業主關聯案場穿透檢視視窗 */}
      {drillProject && (
        <ProjectDetailModal
          project={drillProject}
          site={drillSite}
          companies={companies}
          zIndexClass="z-[1000010]"
          onEdit={() => setEditingProject(drillProject)}
          onClose={() => {
            setEditingProject(null);
            setDrillingVendor(null);
            setDrillProjectId(null);
          }}
          onDrillVendor={(proj, pId, pName, workScope, estimatedAmount) => {
            setDrillingVendor({
              project: proj,
              partnerId: pId,
              partnerName: pName,
              workScope,
              estimatedAmount
            });
          }}
        />
      )}

      {/* 從穿透檢視案場點選「修改資料」開啟案場編輯器 */}
      {editingProject && (
        <ProjectEditorModal
          isOpen={Boolean(editingProject)}
          initialProject={editingProject}
          initialSite={getProjectSiteByProjectId(editingProject.id)}
          companies={companies}
          zIndexClass="z-[1000015]"
          onClose={() => setEditingProject(null)}
          onSave={(projectData, siteData) => {
            try {
              const updated = updateProjectRecord(
                editingProject.id,
                projectData,
                siteData,
                currentUser?.fullName || '系統管理員'
              );
              setEditingProject(null);
              setDbRevision(prev => prev + 1);
              onNotify?.(`✅ 已更新案場「${updated.name}」資料`);
            } catch (err: any) {
              onNotify?.(`❌ 更新案場失敗：${err?.message || '未知錯誤'}`);
            }
          }}
        />
      )}

      {/* 案場詳情內點選預計協力廠商進料紀錄穿透檢視 */}
      {drillingVendor && (
        <ProjectVendorInboundModal
          isOpen={Boolean(drillingVendor)}
          project={drillingVendor.project}
          partnerId={drillingVendor.partnerId}
          partnerName={drillingVendor.partnerName}
          workScope={drillingVendor.workScope}
          estimatedAmount={drillingVendor.estimatedAmount}
          zIndexClass="z-[1000015]"
          onClose={() => setDrillingVendor(null)}
        />
      )}
    </>,
    document.body
  );
};
