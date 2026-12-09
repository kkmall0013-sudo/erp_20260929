import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Building2,
  FolderGit2,
  Phone,
  Mail,
  MapPin,
  Users2,
  Landmark,
  Receipt,
  Contact,
  FolderLock,
  Edit,
  AlertTriangle,
  CheckCircle2,
  HardHat,
  FileText,
  Calendar,
  ChevronRight,
  ChevronDown,
  PackageCheck,
  Briefcase,
  Link2,
  Layers,
  Search,
  ArrowUpRight,
  Wallet,
  Lock
} from 'lucide-react';
import {
  BusinessPartner,
  PartnerAddress,
  PartnerChequeRecord,
  PartnerContact,
  Project,
  SystemFile
} from '../../types/erp';
import { formatTaiwanPhoneInput } from '../../utils/phoneFormat';
import { BRANCH_TYPE_LABELS } from './tabs/PartnerAddressesContactsTab';
import { useAuth } from '../../context/AuthContext';
import {
  getAllBusinessPartners,
  getAllCompanies,
  getAppConfigMap,
  getProjectById,
  getProjectSiteByProjectId,
  getSystemFilesByTarget,
  subscribeToDatabase,
  updateProjectRecord
} from '../../db/sqlite';
import { validateTaiwanTaxId, validateTaiwanNationalId } from '../../utils/taiwanValidation';
import { MediaPreviewItem } from '../widgets/MediaPreviewLightbox';
import {
  getPartnerGroupMembers,
  getProjectStatusMeta,
  PartnerProjectSummary
} from './partnerWorkspaceUtils';
import {
  buildVendorActivityBundle,
  formatMonthLabel,
  PartnerMonthlyActivity
} from './partnerActivityUtils';
import {
  mapBankCheckToPartnerChequeRecord,
  PartnerFundTransaction,
  resolvePartnerFundsAccess
} from './partnerFundsUtils';
import { PartnerMonthlyDetailModal } from './PartnerMonthlyDetailModal';
import { ProjectDetailModal } from '../projects/ProjectDetailModal';
import { ProjectEditorModal } from '../projects/ProjectEditorModal';
import { ProjectVendorInboundModal } from '../projects/ProjectVendorInboundModal';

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

  if (!isOpen || !partner) return null;

  // 若為同體系群組且開啟合併檢視，整合所有姊妹公司名下案場與支票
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
  const historicalAddresses = (partner.addresses || []).filter(a => Boolean(a.isHistorical) && !a.isDeleted);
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
  }> = shouldMergeGroup
    ? groupMembers.flatMap(m => {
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
      })
    : (() => {
        const branchById = new Map((partner.addresses || []).map(a => [a.id, a]));
        return (partner.contacts || [])
          .filter(c => !c.isDeleted)
          .map(con => ({
            con,
            entityName: partner.name,
            resolvedBranchName:
              (con.addressId ? branchById.get(con.addressId)?.label : undefined) ||
              con.branchLabel ||
              undefined
          }));
      })();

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
  const showSection5 = canViewChecks || canViewVault || cards.length > 0;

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
                  {partner.isHighRisk && (
                    <span className="text-[11px] px-2 py-0.5 rounded font-bold bg-red-500 text-white flex items-center gap-1 shrink-0">
                      <AlertTriangle className="w-3 h-3" />
                      <span>高風險</span>
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {isPerson ? '自然人 / 個人' : '公司法人'} ·{' '}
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
            {/* 高風險警示原因（營運與工務皆應可見風險警訊） */}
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

            {/* 0. 同體系／多統編關聯企業並列面板 */}
            {hasSisterGroup && (
              <section className="bg-purple-50/60 rounded-xl border border-purple-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link2 className="w-4 h-4 text-purple-700 shrink-0" />
                    <h4 className="font-bold text-purple-950 text-xs">
                      同體系／多統編關聯公司（共 {groupMembers.length} 家並列）
                    </h4>
                    {partner.partnerGroupName && (
                      <span className="text-[11px] px-2 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-300 font-bold">
                        {partner.partnerGroupName}
                      </span>
                    )}
                  </div>

                  <div className="inline-flex items-center rounded-lg bg-white border border-purple-200 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setMergeGroupData(true)}
                      className={`px-2.5 py-1 rounded-md font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                        shouldMergeGroup
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-600 hover:bg-purple-50'
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      <span>合併全部體系往來</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMergeGroupData(false)}
                      className={`px-2.5 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                        !shouldMergeGroup
                          ? 'bg-purple-600 text-white'
                          : 'text-slate-600 hover:bg-purple-50'
                      }`}
                    >
                      僅看本家公司
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {groupMembers.map(mem => {
                    const isCurrent = mem.id === partner.id;
                    return (
                      <div
                        key={mem.id}
                        className={`p-3 rounded-xl border flex flex-col justify-between gap-2 transition-all ${
                          isCurrent
                            ? 'bg-white border-purple-400 ring-1 ring-purple-300'
                            : 'bg-white/80 border-purple-200 hover:border-purple-400'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900 text-xs">{mem.name}</span>
                              {isCurrent && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-600 text-white font-bold">
                                  目前檢視
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                              {mem.bpCode} · 統編：{mem.taxId || '未填寫'}
                            </div>
                          </div>

                          {!isCurrent && onSwitchPartner && (
                            <button
                              type="button"
                              onClick={() => onSwitchPartner(mem)}
                              className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-600 text-purple-800 hover:text-white border border-purple-200 text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                            >
                              切換檢視 →
                            </button>
                          )}
                        </div>

                        <div className="space-y-1 text-[11px] text-slate-500 pt-1.5 border-t border-slate-100">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span>
                              窗口：{mem.contactPerson || mem.representative || '-'}
                              {mem.phone ? ` · ${formatTaiwanPhoneInput(mem.phone)}` : ''}
                              {mem.fax ? ` · 傳真 ${formatTaiwanPhoneInput(mem.fax)}` : ''}
                            </span>
                            {canViewFinanceTerms && mem.bankAccount && (
                              <span className="font-mono text-slate-600">
                                {mem.bankName} ({mem.bankAccount.slice(-5)})
                              </span>
                            )}
                          </div>
                          {(mem.address || (mem.addresses || []).some(a => !a.isHistorical && !a.isDeleted)) && (
                            <div className="text-[10px] text-slate-500 truncate">
                              📍 {mem.address || mem.addresses?.find(a => !a.isHistorical && !a.isDeleted)?.fullAddress}
                              {(() => {
                                const bCount = (mem.addresses || []).filter(
                                  a => !a.isHistorical && !a.isDeleted
                                ).length;
                                return bCount > 1 ? ` （共 ${bCount} 處廠區據點）` : '';
                              })()}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 1. 關聯案場進度 (具 PROJECTS:read 權限可點擊穿透並直接編修案場後跳回) */}
            {(hasCustomerMember || ongoingProjectsWithOwner.length > 0 || closedProjectsWithOwner.length > 0) && (
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                    <FolderGit2 className="w-4 h-4 text-indigo-600" />
                    <span>
                      {shouldMergeGroup ? '關聯工程案場狀態（同體系合併）' : '關聯工程案場狀態'}
                    </span>
                  </h4>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold border border-indigo-200">
                      進行中尚未結案：{ongoingProjectsWithOwner.length} 案
                    </span>
                    {closedProjectsWithOwner.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold border border-slate-200">
                        已結算：{closedProjectsWithOwner.length} 案
                      </span>
                    )}
                  </div>
                </div>

                {ongoingProjectsWithOwner.length === 0 && closedProjectsWithOwner.length === 0 ? (
                  <div className="p-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-slate-400">
                    目前尚無關聯案場紀錄
                  </div>
                ) : (
                  <div className="space-y-2">
                    {ongoingProjectsWithOwner.map(({ project: proj, ownerEntityName }) => {
                      const meta = getProjectStatusMeta(proj.status);
                      const canReadProj = isSuperadmin || isBoss || can('PROJECTS', 'read', proj.companyId);

                      const content = (
                        <>
                          <div className="min-w-0 space-y-0.5 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-[10px] px-2 py-0.5 rounded border font-bold ${meta.badgeClass}`}>
                                {meta.label}
                              </span>
                              {shouldMergeGroup && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold">
                                  {ownerEntityName}
                                </span>
                              )}
                              <span className="font-mono text-[11px] text-slate-500">{proj.projectCode}</span>
                              <span className="font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                                {proj.name}
                              </span>
                            </div>
                            {(proj.buildingType || proj.workScope) && (
                              <div className="text-[11px] text-slate-500">
                                {[proj.buildingType, proj.workScope].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right font-mono tabular-nums">
                              {canViewProjectMoney && (
                                <div className="font-bold text-slate-800">
                                  NT$ {Number(proj.contractAmount || 0).toLocaleString()}
                                </div>
                              )}
                              {(proj.startDate || proj.endDate) && (
                                <div className="text-[10px] text-slate-400">
                                  {proj.startDate || '-'} ~ {proj.endDate || '-'}
                                </div>
                              )}
                            </div>
                            {canReadProj && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-indigo-600 bg-white px-2 py-1 rounded-lg border border-indigo-200 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                                <span>檢視案場</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>
                        </>
                      );

                      return canReadProj ? (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => setDrillProjectId(proj.id)}
                          className="w-full text-left p-3 rounded-lg bg-indigo-50/40 hover:bg-indigo-50 border border-indigo-200/80 hover:border-indigo-400 flex flex-wrap items-center justify-between gap-2 transition-all cursor-pointer group"
                          title="點擊直接開啟案場詳情"
                        >
                          {content}
                        </button>
                      ) : (
                        <div
                          key={proj.id}
                          className="p-3 rounded-lg bg-indigo-50/20 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                        >
                          {content}
                        </div>
                      );
                    })}

                    {closedProjectsWithOwner.map(({ project: proj, ownerEntityName }) => {
                      const meta = getProjectStatusMeta(proj.status);
                      const canReadProj = isSuperadmin || isBoss || can('PROJECTS', 'read', proj.companyId);

                      const content = (
                        <>
                          <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
                            <span className={`text-[10px] px-2 py-0.5 rounded border font-bold ${meta.badgeClass}`}>
                              {meta.label}
                            </span>
                            {shouldMergeGroup && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold">
                                {ownerEntityName}
                              </span>
                            )}
                            <span className="font-mono text-[11px] text-slate-400">{proj.projectCode}</span>
                            <span className="font-semibold text-slate-700 group-hover:text-indigo-700 transition-colors">
                              {proj.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            {canViewProjectMoney && (
                              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                                NT$ {Number(proj.contractAmount || 0).toLocaleString()}
                              </span>
                            )}
                            {canReadProj && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-600 group-hover:text-indigo-700">
                                <span>檢視</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>
                        </>
                      );

                      return canReadProj ? (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => setDrillProjectId(proj.id)}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 hover:bg-indigo-50/50 border border-slate-200 hover:border-indigo-300 flex flex-wrap items-center justify-between gap-2 text-slate-600 transition-all cursor-pointer group"
                          title="點擊直接開啟案場詳情"
                        >
                          {content}
                        </button>
                      ) : (
                        <div
                          key={proj.id}
                          className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-slate-600"
                        >
                          {content}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* 2. 基本聯絡與帳務摘要 */}
            <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
              <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                <Building2 className="w-4 h-4 text-indigo-600" />
                <span>{canViewFinanceTerms ? '基本聯絡與帳務摘要' : '基本聯絡摘要'}</span>
              </h4>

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
                  <div className="text-[10px] text-slate-400 font-bold mb-0.5">負責人 / 主要窗口</div>
                  <div className="font-bold text-slate-800">
                    {partner.representative || partner.contactPerson || '未填寫'}
                    {partner.representative && partner.contactPerson && partner.representative !== partner.contactPerson && (
                      <span className="text-[11px] font-normal text-slate-500 ml-1.5">
                        (窗口: {partner.contactPerson})
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80">
                  <div className="text-[10px] text-slate-400 font-bold mb-0.5">主要聯絡電話</div>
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
                  <div className="text-[10px] text-slate-400 font-bold mb-0.5">
                    主要公司／聯絡住址
                  </div>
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
                        <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                          {partner.preferredPaymentMethod === 'CHECK'
                            ? '💳 支票'
                            : partner.preferredPaymentMethod === 'CASH'
                            ? '💵 現金'
                            : '🏦 匯款轉帳'}
                        </span>
                        {(partner.preferredPaymentMethod || 'TRANSFER') === 'TRANSFER' && partner.isVendor && (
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
                      <div className="font-mono font-bold text-slate-800">
                        {partner.isHighRisk ? (
                          <span className="text-red-600">高風險管制</span>
                        ) : (
                          <span>{partner.currentScore || 85} 分 · 正常往來</span>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {partner.isVendor && (tags.length > 0 || partner.categorySub || partner.serviceCategorySub) && (
                <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-500 mr-1">廠商專長分類：</span>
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
                </div>
              )}
            </section>

            {/* 3. 多廠區與據點地址 + 聯絡人名冊 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                    <MapPin className="w-4 h-4 text-indigo-600" />
                    <span>
                      {shouldMergeGroup ? '體系多廠區與據點地址' : '廠區與據點地址'} ({branchEntityList.length})
                    </span>
                  </h4>
                </div>

                {branchEntityList.length >= 3 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={branchSearch}
                      onChange={e => setBranchSearch(e.target.value)}
                      placeholder="篩選廠區名稱、行號、縣市或電話..."
                      className="w-full pl-8 pr-2.5 py-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                )}

                {branchEntityList.length > 0 ? (
                  <div className="space-y-2 max-h-[320px] overflow-y-auto pr-0.5">
                    {filteredBranchEntities.map(({ addr, entityName }, idx) => (
                      <div
                        key={`${entityName}-${addr.id || idx}`}
                        className={`p-2.5 rounded-lg border space-y-1 ${
                          addr.addressType === 'FACTORY'
                            ? 'bg-amber-50/40 border-amber-200/80'
                            : 'bg-slate-50 border-slate-200/80'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {shouldMergeGroup && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200">
                              {entityName}
                            </span>
                          )}
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">
                            {addr.label || BRANCH_TYPE_LABELS[addr.addressType] || `據點 #${idx + 1}`}
                          </span>
                          {addr.addressType === 'FACTORY' && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                              廠區 / 加工廠
                            </span>
                          )}
                          {addr.postalCode && (
                            <span className="font-mono text-[10px] text-slate-500">[{addr.postalCode}]</span>
                          )}
                        </div>
                        <div className="text-slate-800 font-medium break-words">
                          {addr.fullAddress ||
                            `${addr.city || ''}${addr.district || ''}${addr.streetAddress || ''}` ||
                            '未填寫詳細地址'}
                        </div>
                        {(addr.phone || addr.fax || addr.contactPerson || addr.notes) && (
                          <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-1 border-t border-slate-200/60">
                            {addr.contactPerson && <span>駐廠：{addr.contactPerson}</span>}
                            {addr.phone && (
                              <span className="font-mono">電話：{formatTaiwanPhoneInput(addr.phone)}</span>
                            )}
                            {addr.fax && (
                              <span className="font-mono">傳真：{formatTaiwanPhoneInput(addr.fax)}</span>
                            )}
                            {addr.notes && <span className="text-amber-800">註：{addr.notes}</span>}
                          </div>
                        )}
                      </div>
                    ))}
                    {filteredBranchEntities.length === 0 && (
                      <div className="p-3 text-center text-[11px] text-slate-400 border border-dashed border-slate-200 rounded-lg">
                        查無符合條件的廠區／據點
                      </div>
                    )}
                    {historicalAddresses.length > 0 && (
                      <div className="text-[11px] text-slate-400 pt-1">
                        另有 {historicalAddresses.length} 筆已封存歷史舊址（可於編輯器內檢視）
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-700">
                    {partner.address || '未登記地址'}
                  </div>
                )}
              </section>

              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-2xs">
                <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                  <Users2 className="w-4 h-4 text-indigo-600" />
                  <span>
                    {shouldMergeGroup ? '體系聯絡人名冊' : '聯絡人名冊'} ({contactEntityList.length})
                  </span>
                </h4>
                {contactEntityList.length > 0 ? (
                  <div className="space-y-2 max-h-[320px] overflow-y-auto pr-0.5">
                    {contactEntityList.map(({ con, entityName, resolvedBranchName }, idx) => (
                      <div
                        key={`${entityName}-${con.id || idx}`}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                              {shouldMergeGroup && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold">
                                  {entityName}
                                </span>
                              )}
                              <span>{con.name || '未命名聯絡人'}</span>
                              {con.title && (
                                <span className="text-[11px] font-normal text-slate-500">· {con.title}</span>
                              )}
                              {resolvedBranchName && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                                  📍 {resolvedBranchName}
                                </span>
                              )}
                            </div>
                            {con.email && <div className="text-[11px] text-slate-500 mt-0.5">{con.email}</div>}
                          </div>
                          <div className="text-right font-mono text-[11px] text-slate-700 shrink-0">
                            {con.mobile && <div>{formatTaiwanPhoneInput(con.mobile)}</div>}
                            {con.phone && (
                              <div className="text-slate-500">
                                {formatTaiwanPhoneInput(con.phone)}
                                {con.extension ? ` #${con.extension}` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                        {con.notes && (
                          <div className="text-[11px] text-amber-900 bg-amber-50/75 border border-amber-200/70 rounded px-2 py-0.5">
                            備註：{con.notes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-slate-400">
                    尚無額外聯絡人窗口
                  </div>
                )}
              </section>
            </div>

            {/* 4. 廠商金融帳戶 (僅具備財務/出納權限才顯示，工務完全屏蔽) */}
            {partner.isVendor && canViewFinanceTerms && (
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
                        <div key={acc.id || idx} className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-bold text-slate-800">
                              {bCode}{brCode ? `-${brCode}` : ''} {acc.bankName} {brName}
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
                          <div className="font-mono font-bold text-slate-900">{acc.accountNumber || '未填帳號'}</div>
                          {acc.accountName && <div className="text-[11px] text-slate-500">戶名：{acc.accountName}</div>}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-600 flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800">
                      {partner.bankCode}{partner.branchCode ? `-${partner.branchCode}` : ''} {partner.bankName} {partner.branchName || ''}
                    </span>
                    {partner.bankCode && partner.branchCode && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono font-bold">
                        匯款7碼：{partner.bankCode}{partner.branchCode}
                      </span>
                    )}
                    <span>· 帳號：{partner.bankAccount || '未填寫'}</span>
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
                {canViewSubcontracts && vendorActivity.activeSubcontracts.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-amber-50/50 border border-amber-200/80 flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 shrink-0">
                      <Briefcase className="w-3.5 h-3.5 text-amber-600" />
                      <span>執行中發包合約 ({vendorActivity.activeSubcontracts.length})：</span>
                    </span>
                    {vendorActivity.activeSubcontracts.map(sub => (
                      <span
                        key={sub.id}
                        className="text-[11px] px-2 py-0.5 rounded bg-white border border-amber-200 text-slate-800 font-medium"
                      >
                        <span className="font-mono text-amber-800 font-bold mr-1">{sub.contractCode}</span>
                        <span>{sub.contractName}</span>
                        {sub.projectName && (
                          <span className="text-slate-400 ml-1">({sub.projectName})</span>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                {vendorActivity.months.length === 0 ? (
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
                          onClick={() => setSelectedMonthActivity(m)}
                          className="w-full text-left p-3 rounded-xl bg-slate-50/80 hover:bg-amber-50/60 border border-slate-200 hover:border-amber-300 flex flex-wrap items-center justify-between gap-2.5 transition-all cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-800 group-hover:border-amber-300">
                              <Calendar className="w-3.5 h-3.5 text-amber-600" />
                              <span>{monthLabel}</span>
                            </span>

                            {shouldMergeGroup && m.involvedPartnerNames.map(pName => (
                              <span
                                key={pName}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold"
                              >
                                {pName}
                              </span>
                            ))}

                            {canViewInbound && (
                              <span className="text-[11px] text-slate-600 font-medium">
                                進料 <strong className="font-mono text-slate-900">{m.receiptCount}</strong> 筆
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
                                付款紀錄 <strong className="font-mono text-slate-900">{m.payments.length}</strong> 筆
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

                    {vendorActivity.months.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setShowAllMonths(prev => !prev)}
                        className="w-full py-2 rounded-lg border border-dashed border-slate-300 text-slate-600 hover:bg-slate-50 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      >
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform ${showAllMonths ? 'rotate-180' : ''}`}
                        />
                        <span>
                          {showAllMonths
                            ? '收合顯示近期 6 個月'
                            : `展開全部 ${vendorActivity.months.length} 個往來月份`}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* 5. 支票、名片與金庫附件摘要（支票與金庫依權限嚴格控管） */}
            {showSection5 && (
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
                    <Wallet className="w-4 h-4 text-indigo-600" />
                    <span>
                      {canViewChecks && canViewVault
                        ? '資金往來（唯讀）、名片與無紙化金庫'
                        : canViewChecks
                        ? '資金往來（唯讀）與名片資料'
                        : canViewVault
                        ? '名片與無紙化金庫'
                        : '聯絡名片'}
                    </span>
                  </h4>
                  <div className="flex items-center gap-2 text-[11px] flex-wrap">
                    {canViewChecks && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                        資金往來 {fundsWithEntity.length} 筆
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                      名片 {cards.length} 張
                    </span>
                    {canViewVault && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                        金庫附件 {vaultFiles.length} 份
                      </span>
                    )}
                    {canViewChecks && effectiveCanNavigateToFinance && onNavigateToFinance ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigateToFinance();
                        }}
                        className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-0.5 cursor-pointer"
                        title="具財務收支編修權限之會計／出納專用快捷入口"
                      >
                        <span>前往財務收支處理</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    ) : canViewChecks ? (
                      <span
                        className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-bold inline-flex items-center gap-1"
                        title="僅具財務唯讀查帳權限，不可進入財務收支編輯異動"
                      >
                        <Lock className="w-3 h-3 text-slate-500" />
                        <span>唯讀查帳模式</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                {canViewChecks && fundsWithEntity.length > 0 && (
                  <div className="space-y-1.5">
                    {fundsWithEntity.slice(0, 6).map(tx => (
                      <div
                        key={tx.id}
                        onClick={() => {
                          if (tx.linkedBankCheck && onSelectChequeDetail) {
                            onSelectChequeDetail(
                              mapBankCheckToPartnerChequeRecord(tx.linkedBankCheck, tx.partnerId)
                            );
                          }
                        }}
                        className={`w-full p-2.5 rounded-lg bg-indigo-50/40 border border-indigo-200/70 flex items-center justify-between gap-3 text-left transition-colors ${
                          tx.linkedBankCheck && onSelectChequeDetail
                            ? 'hover:bg-indigo-50 cursor-pointer'
                            : ''
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          {shouldMergeGroup && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold">
                              {tx.entityName}
                            </span>
                          )}
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                              tx.direction === 'RECEIPT'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {tx.direction === 'RECEIPT' ? '收款' : '付款'}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-700 font-bold">
                            {tx.method === 'CHECK' ? '支票' : tx.method === 'CASH' ? '現金' : '匯款'}
                          </span>
                          <span className="font-mono font-bold text-indigo-700">{tx.referenceNo}</span>
                          <span className="text-slate-600">{tx.bankLabel}</span>
                          <span className="text-[11px] text-slate-400">
                            {tx.dueDate ? `到期 ${tx.dueDate}` : tx.date}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-semibold">
                            {tx.statusLabel}
                          </span>
                        </div>
                        <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                          NT$ {Number(tx.amount || 0).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {cards.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {cards.map(card => {
                      const frontUrl = card.cardFrontUrl || card.cardBackUrl;
                      const frontIsPdf = card.cardFrontUrl
                        ? card.cardFileType === 'PDF' || card.cardFrontUrl.startsWith('data:application/pdf')
                        : Boolean(card.cardBackUrl?.startsWith('data:application/pdf'));
                      const hasBothSides = Boolean(card.cardFrontUrl && card.cardBackUrl);

                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => {
                            if (frontUrl && onOpenLightbox) {
                              onOpenLightbox({
                                url: frontUrl,
                                title: `名片：${partner.name} - ${card.name}`,
                                isPdf: frontIsPdf,
                                backUrl: card.cardFrontUrl ? card.cardBackUrl : undefined,
                                backIsPdf: Boolean(card.cardBackUrl?.startsWith('data:application/pdf'))
                              });
                            }
                          }}
                          className="px-3 py-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          {frontUrl && !frontIsPdf ? (
                            <div className="w-11 h-7 rounded overflow-hidden border border-slate-300 relative shrink-0 bg-white">
                              <img src={frontUrl} alt={card.name} className="w-full h-full object-cover" />
                              {hasBothSides && (
                                <span className="absolute bottom-0 right-0 px-0.5 bg-slate-900/75 text-white text-[8px] font-bold leading-tight">
                                  正反
                                </span>
                              )}
                            </div>
                          ) : (
                            <Contact className="w-4 h-4 text-indigo-600 shrink-0" />
                          )}
                          <div>
                            <div className="font-bold text-slate-800 flex items-center gap-1.5">
                              <span>{card.name}</span>
                              {hasBothSides && frontIsPdf && (
                                <span className="text-[9px] px-1 py-0.2 rounded bg-indigo-100 text-indigo-700 font-bold">
                                  正反兩面
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              {[card.title, formatTaiwanPhoneInput(card.mobile || card.phone || '')]
                                .filter(Boolean)
                                .join(' · ') || '點擊預覽'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {canViewVault && vaultFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {vaultFiles.slice(0, 6).map(file => {
                      const canPreview = Boolean(file.fileData && onOpenLightbox);
                      const isPdf =
                        file.mimeType.includes('pdf') ||
                        file.fileName.toLowerCase().endsWith('.pdf') ||
                        Boolean(file.fileData?.startsWith('data:application/pdf'));

                      return (
                        <button
                          key={file.id}
                          type="button"
                          disabled={!canPreview}
                          onClick={() => {
                            if (!file.fileData || !onOpenLightbox) return;
                            onOpenLightbox({
                              url: file.fileData,
                              title: file.originalName || file.fileName,
                              isPdf,
                              sizeBytes: file.fileSizeBytes,
                              uploadedAt: file.uploadTime
                            });
                          }}
                          title={canPreview ? '點擊預覽金庫檔案' : '舊版索引資料（未含實體檔案內容）'}
                          className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 text-[11px] text-slate-700 ${
                            canPreview
                              ? 'bg-slate-50 hover:bg-indigo-50 border-slate-200 hover:border-indigo-300 cursor-pointer'
                              : 'bg-slate-50 border-slate-200 opacity-75 cursor-default'
                          }`}
                        >
                          <FolderLock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[180px]">{file.fileName}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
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

      {/* 業主關聯案場穿透檢視視窗（疊層於夥伴視窗之上，支援直接修改資料並返回） */}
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

      {/* 從穿透檢視案場點選「修改資料」開啟案場編輯器（儲存或關閉後自動回到案場詳情與業主視窗） */}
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
