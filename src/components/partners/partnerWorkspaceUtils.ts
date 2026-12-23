import { BusinessPartner, PartnerAddress, Project } from '../../types/erp';
import { exportCsvFile } from '../../utils/csvExport';
import { stripTaiwanPhoneForStorage } from '../../utils/phoneFormat';
import { parseTaiwanAddress, normalizeTaiwanCity, matchesTaiwanRegion } from '../../utils/taiwanPostalCodes';
import { MappedCategoryItem } from './tabs/PartnerBasicInfoTab';
import {
  COOPERATION_TIER_META,
  COOPERATION_TIER_RISK_RANK,
  COOPERATION_TIER_SORT_RANK
} from './partnerEvaluationUtils';

export type PartnerTabKey = 'ACTIVE_CLIENTS' | 'CLIENTS' | 'VENDORS';
export type VendorSortMode = 'CATEGORY' | 'CODE' | 'FAVORITE_SCORE' | 'ISSUES';

export interface CategoryPastelTheme {
  rowClass: string;
  cardClass: string;
  badgeClass: string;
  selectedBadgeClass: string;
}

export const CATEGORY_PASTEL_THEMES: CategoryPastelTheme[] = [
  {
    rowClass: 'bg-sky-50/70 hover:bg-sky-100/55 border-l-4 border-l-sky-300',
    cardClass: 'bg-sky-50/60 border-sky-200/90 hover:border-sky-300',
    badgeClass: 'bg-sky-100/90 hover:bg-sky-200/80 text-sky-900 border border-sky-200',
    selectedBadgeClass: 'bg-sky-700 text-white border border-sky-700'
  },
  {
    rowClass: 'bg-amber-50/65 hover:bg-amber-100/50 border-l-4 border-l-amber-300',
    cardClass: 'bg-amber-50/55 border-amber-200/90 hover:border-amber-300',
    badgeClass: 'bg-amber-100/90 hover:bg-amber-200/80 text-amber-900 border border-amber-200',
    selectedBadgeClass: 'bg-amber-700 text-white border border-amber-700'
  },
  {
    rowClass: 'bg-emerald-50/65 hover:bg-emerald-100/45 border-l-4 border-l-emerald-300',
    cardClass: 'bg-emerald-50/55 border-emerald-200/90 hover:border-emerald-300',
    badgeClass: 'bg-emerald-100/90 hover:bg-emerald-200/80 text-emerald-900 border border-emerald-200',
    selectedBadgeClass: 'bg-emerald-700 text-white border border-emerald-700'
  },
  {
    rowClass: 'bg-violet-50/60 hover:bg-violet-100/45 border-l-4 border-l-violet-300',
    cardClass: 'bg-violet-50/50 border-violet-200/90 hover:border-violet-300',
    badgeClass: 'bg-violet-100/90 hover:bg-violet-200/80 text-violet-900 border border-violet-200',
    selectedBadgeClass: 'bg-violet-700 text-white border border-violet-700'
  },
  {
    rowClass: 'bg-orange-50/65 hover:bg-orange-100/45 border-l-4 border-l-orange-300',
    cardClass: 'bg-orange-50/55 border-orange-200/90 hover:border-orange-300',
    badgeClass: 'bg-orange-100/90 hover:bg-orange-200/80 text-orange-900 border border-orange-200',
    selectedBadgeClass: 'bg-orange-700 text-white border border-orange-700'
  },
  {
    rowClass: 'bg-teal-50/65 hover:bg-teal-100/45 border-l-4 border-l-teal-300',
    cardClass: 'bg-teal-50/55 border-teal-200/90 hover:border-teal-300',
    badgeClass: 'bg-teal-100/90 hover:bg-teal-200/80 text-teal-900 border border-teal-200',
    selectedBadgeClass: 'bg-teal-700 text-white border border-teal-700'
  },
  {
    rowClass: 'bg-indigo-50/60 hover:bg-indigo-100/45 border-l-4 border-l-indigo-300',
    cardClass: 'bg-indigo-50/50 border-indigo-200/90 hover:border-indigo-300',
    badgeClass: 'bg-indigo-100/90 hover:bg-indigo-200/80 text-indigo-900 border border-indigo-200',
    selectedBadgeClass: 'bg-indigo-700 text-white border border-indigo-700'
  },
  {
    rowClass: 'bg-slate-100/75 hover:bg-slate-200/55 border-l-4 border-l-slate-300',
    cardClass: 'bg-slate-100/65 border-slate-300/80 hover:border-slate-400',
    badgeClass: 'bg-slate-200/85 hover:bg-slate-300/80 text-slate-800 border border-slate-300',
    selectedBadgeClass: 'bg-slate-700 text-white border border-slate-700'
  }
];

export const UNIFORM_TAG_BADGE_CLASS =
  'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200';
export const UNIFORM_TAG_SELECTED_CLASS =
  'bg-slate-800 text-white border border-slate-800';

export function getPartnerPrimaryCategory(p: BusinessPartner): string {
  const primarySc = p.serviceCategories?.find(s => s.isPrimary) || p.serviceCategories?.[0];
  return (
    primarySc?.main?.trim() ||
    p.categoryMain?.trim() ||
    p.serviceCategoryMain?.trim() ||
    p.categoryTags?.[0]?.trim() ||
    '未分類'
  );
}

export function getPartnerPrimarySubCategory(p: BusinessPartner): string {
  const primarySc = p.serviceCategories?.find(s => s.isPrimary) || p.serviceCategories?.[0];
  return (
    primarySc?.sub?.trim() ||
    p.categorySub?.trim() ||
    p.serviceCategorySub?.trim() ||
    ''
  );
}

export function getVendorKindMeta(vendorKind?: BusinessPartner['vendorKind']): {
  label: string;
  shortLabel: string;
  badgeClass: string;
} {
  if (vendorKind === 'INDIVIDUAL_LABOR') {
    return {
      label: '協力人員（點工/零工）',
      shortLabel: '點工',
      badgeClass: 'bg-sky-50 text-sky-800 border border-sky-200'
    };
  }
  if (vendorKind === 'CREW_TEAM') {
    return {
      label: '工班（班頭）',
      shortLabel: '工班',
      badgeClass: 'bg-teal-50 text-teal-800 border border-teal-200'
    };
  }
  return {
    label: '公司行號',
    shortLabel: '公司',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200'
  };
}

export function sortPartnersForDisplay(
  list: BusinessPartner[],
  sortMode: VendorSortMode,
  categoryTree: MappedCategoryItem[],
  majorIssueCountMap?: Map<string, number>
): BusinessPartner[] {
  if (sortMode === 'CODE') {
    return [...list].sort((a, b) => a.bpCode.localeCompare(b.bpCode, 'zh-Hant'));
  }

  if (sortMode === 'FAVORITE_SCORE') {
    return [...list].sort((a, b) => {
      const suspA = a.status === 'SUSPENDED' ? 1 : 0;
      const suspB = b.status === 'SUSPENDED' ? 1 : 0;
      if (suspA !== suspB) return suspA - suspB;
      const favA = a.isFavorite ? 0 : 1;
      const favB = b.isFavorite ? 0 : 1;
      if (favA !== favB) return favA - favB;
      const tierA = COOPERATION_TIER_SORT_RANK[a.cooperationTier || 'STANDARD'] ?? 1;
      const tierB = COOPERATION_TIER_SORT_RANK[b.cooperationTier || 'STANDARD'] ?? 1;
      if (tierA !== tierB) return tierA - tierB;
      const scoreDiff = (b.currentScore ?? 85) - (a.currentScore ?? 85);
      if (scoreDiff !== 0) return scoreDiff;
      return a.name.localeCompare(b.name, 'zh-Hant');
    });
  }

  if (sortMode === 'ISSUES') {
    return [...list].sort((a, b) => {
      const tierA = COOPERATION_TIER_RISK_RANK[a.cooperationTier || 'STANDARD'] ?? 3;
      const tierB = COOPERATION_TIER_RISK_RANK[b.cooperationTier || 'STANDARD'] ?? 3;
      if (tierA !== tierB) return tierA - tierB;
      const riskA = a.isHighRisk ? 0 : 1;
      const riskB = b.isHighRisk ? 0 : 1;
      if (riskA !== riskB) return riskA - riskB;
      const majorA = majorIssueCountMap?.get(a.id) || 0;
      const majorB = majorIssueCountMap?.get(b.id) || 0;
      if (majorA !== majorB) return majorB - majorA;
      const scoreDiff = (a.currentScore ?? 85) - (b.currentScore ?? 85);
      if (scoreDiff !== 0) return scoreDiff;
      return a.name.localeCompare(b.name, 'zh-Hant');
    });
  }

  const categoryOrderMap = new Map<string, number>();
  categoryTree.forEach((cat, idx) => {
    categoryOrderMap.set(cat.mainCategory, idx);
  });

  // 計算各主要業務分類內的同體系群組錨點（確保同一體系多行號緊鄰排在一起）
  const groupAnchorByCat = new Map<string, string>();
  for (const p of list) {
    if (!p.partnerGroupId) continue;
    const cat = getPartnerPrimaryCategory(p);
    const key = `${cat}::${p.partnerGroupId}`;
    const curMin = groupAnchorByCat.get(key);
    if (!curMin || p.bpCode.localeCompare(curMin) < 0) {
      groupAnchorByCat.set(key, p.bpCode);
    }
  }

  return [...list].sort((a, b) => {
    const catA = getPartnerPrimaryCategory(a);
    const catB = getPartnerPrimaryCategory(b);
    if (catA !== catB) {
      if (catA === '未分類') return 1;
      if (catB === '未分類') return -1;
      const ordA = categoryOrderMap.get(catA);
      const ordB = categoryOrderMap.get(catB);
      if (ordA !== undefined && ordB !== undefined) return ordA - ordB;
      if (ordA !== undefined) return -1;
      if (ordB !== undefined) return 1;
      return catA.localeCompare(catB, 'zh-Hant');
    }

    const anchorA = a.partnerGroupId
      ? groupAnchorByCat.get(`${catA}::${a.partnerGroupId}`) || a.bpCode
      : a.bpCode;
    const anchorB = b.partnerGroupId
      ? groupAnchorByCat.get(`${catB}::${b.partnerGroupId}`) || b.bpCode
      : b.bpCode;

    if (anchorA !== anchorB) {
      return anchorA.localeCompare(anchorB);
    }
    const gA = a.partnerGroupId || '';
    const gB = b.partnerGroupId || '';
    if (gA !== gB) return gA.localeCompare(gB);
    return a.bpCode.localeCompare(b.bpCode);
  });
}

export function buildCategoryColorMap(
  sortedPartners: BusinessPartner[]
): Map<string, CategoryPastelTheme> {
  const map = new Map<string, CategoryPastelTheme>();
  let visualIndex = 0;
  for (const p of sortedPartners) {
    const cat = getPartnerPrimaryCategory(p);
    if (!map.has(cat)) {
      map.set(cat, CATEGORY_PASTEL_THEMES[visualIndex % CATEGORY_PASTEL_THEMES.length]);
      visualIndex += 1;
    }
  }
  return map;
}

export interface PartnerProjectSummary {
  ongoingProjects: Project[];
  closedProjects: Project[];
}

export function getProjectStatusMeta(status: Project['status']): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'ACTIVE':
      return { label: '施工中', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'PLANNING':
      return { label: '規劃中', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    case 'COMPLETED':
      return { label: '已完工待結算', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'LOCKED':
    default:
      return { label: '已結算', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
}

export function getPartnerGroupMembers(
  partner: BusinessPartner | null | undefined,
  allPartners: BusinessPartner[]
): BusinessPartner[] {
  if (!partner) return [];
  if (!partner.partnerGroupId) return [partner];
  const members = allPartners.filter(
    p => !p.isDeleted && p.partnerGroupId === partner.partnerGroupId
  );
  if (members.length === 0) return [partner];
  return members.sort((a, b) => {
    if (a.id === partner.id) return -1;
    if (b.id === partner.id) return 1;
    return a.bpCode.localeCompare(b.bpCode);
  });
}

export function buildSisterPartnerCloneDraft(
  source: BusinessPartner,
  groupId: string,
  groupName: string
): BusinessPartner {
  const ts = Date.now().toString().slice(-6);
  const newId = `BP-${ts}`;
  const isCustOnly = Boolean(source.isCustomer && !source.isVendor);
  const newCode = isCustOnly
    ? `CUST-${ts.slice(-4)}`
    : `VEND-${ts.slice(-4)}`;

  return {
    ...source,
    id: newId,
    bpCode: newCode,
    name: '',
    taxId: '',
    entityType: 'CORPORATION',
    isIndividual: false,
    partnerGroupId: groupId,
    partnerGroupName: groupName,
    bankName: source.bankName || '臺灣銀行',
    bankCode: source.bankCode || '004',
    branchCode: source.branchCode || '',
    branchName: source.branchName || '',
    bankAccount: '',
    bankAccountName: '',
    addresses: (source.addresses || [])
      .filter(a => !a.isDeleted && !a.isHistorical)
      .map((a, idx) => ({
        ...a,
        id: `PADDR-${ts}-${idx + 1}`,
        partnerId: newId
      })),
    contacts: (source.contacts || [])
      .filter(c => !c.isDeleted)
      .map((c, idx) => ({
        ...c,
        id: `PCON-${ts}-${idx + 1}`,
        partnerId: newId
      })),
    bankAccounts: [
      {
        id: `BACC-${ts}-1`,
        bpId: newId,
        bankCode: source.bankCode || '004',
        bankName: source.bankName || '臺灣銀行',
        branchCode: source.branchCode || '',
        branchName: source.branchName || '',
        accountNumber: '',
        accountName: '',
        isPrimary: true,
        passbookFiles: [],
        isDeleted: false
      }
    ],
    chequeRecords: [],
    businessCards: [],
    version: 1,
    createdAt: undefined,
    updatedAt: undefined
  };
}

export function buildPartnerProjectMap(
  partners: BusinessPartner[],
  projects: Project[]
): Map<string, PartnerProjectSummary> {
  const map = new Map<string, PartnerProjectSummary>();
  for (const p of partners) {
    map.set(p.id, { ongoingProjects: [], closedProjects: [] });
  }

  const taxIdLookup = new Map<string, BusinessPartner>();
  const nameLookup = new Map<string, BusinessPartner>();

  // 優先對應具備業主身分者
  const sortedPartners = [...partners].sort((a, b) => Number(Boolean(b.isCustomer)) - Number(Boolean(a.isCustomer)));
  for (const partner of sortedPartners) {
    const cleanTax = partner.taxId?.trim();
    if (cleanTax && !taxIdLookup.has(cleanTax)) {
      taxIdLookup.set(cleanTax, partner);
    }
    const cleanName = partner.name?.trim().toLowerCase();
    if (cleanName && !nameLookup.has(cleanName)) {
      nameLookup.set(cleanName, partner);
    }
  }

  for (const proj of projects) {
    if (proj.isDeleted || proj.id === 'PRJ-INTERNAL' || proj.projectCode === 'PRJ-INTERNAL') {
      continue;
    }
    const cleanProjTax = proj.ownerTaxId?.trim();
    const cleanProjName = proj.ownerName?.trim().toLowerCase();
    const matched =
      (cleanProjTax ? taxIdLookup.get(cleanProjTax) : undefined) ||
      (cleanProjName ? nameLookup.get(cleanProjName) : undefined);

    if (!matched) continue;
    const entry = map.get(matched.id);
    if (!entry) continue;

    // 未結算 (PLANNING / ACTIVE / COMPLETED) 皆視為進行中尚未結案，唯有 LOCKED 才算結案
    if (proj.status === 'LOCKED') {
      entry.closedProjects.push(proj);
    } else {
      entry.ongoingProjects.push(proj);
    }
  }

  return map;
}

export interface PartnerFilterCriteria {
  activeTab: PartnerTabKey;
  selectedMainCategory: string;
  selectedSubCategory: string;
  selectedCity: string;
  selectedDistrict: string;
  hasChequeFilter: 'ALL' | 'HAS' | 'NONE';
  searchTerm: string;
  partnerProjectMap?: Map<string, PartnerProjectSummary>;
}

export function filterBusinessPartners(
  partners: BusinessPartner[],
  criteria: PartnerFilterCriteria
): BusinessPartner[] {
  const {
    activeTab,
    selectedMainCategory,
    selectedSubCategory,
    selectedCity,
    selectedDistrict,
    hasChequeFilter,
    searchTerm,
    partnerProjectMap
  } = criteria;

  return partners.filter(p => {
    if (activeTab === 'ACTIVE_CLIENTS') {
      const ongoingCount = partnerProjectMap?.get(p.id)?.ongoingProjects.length || 0;
      if (ongoingCount === 0) return false;
    }
    if (activeTab === 'CLIENTS' && !p.isCustomer) return false;
    if (activeTab === 'VENDORS' && !p.isVendor) return false;

    if (selectedMainCategory !== 'ALL') {
      const hasMain =
        (p.categoryTags || []).includes(selectedMainCategory) ||
        p.categoryMain === selectedMainCategory ||
        p.serviceCategoryMain === selectedMainCategory ||
        (p.serviceCategories || []).some(c => c.main === selectedMainCategory);
      if (!hasMain) return false;
    }

    if (selectedSubCategory !== 'ALL') {
      const hasSub =
        p.categorySub === selectedSubCategory ||
        p.serviceCategorySub === selectedSubCategory ||
        (p.serviceCategories || []).some(c => c.sub === selectedSubCategory);
      if (!hasSub) return false;
    }

    if (selectedCity !== 'ALL') {
      const matchCity =
        matchesTaiwanRegion(p.address, selectedCity) ||
        (p.addresses || []).some(
          a =>
            matchesTaiwanRegion(a.city, selectedCity, true) ||
            matchesTaiwanRegion(a.fullAddress, selectedCity)
        );
      if (!matchCity) return false;
    }

    if (selectedDistrict !== 'ALL') {
      const matchDist =
        matchesTaiwanRegion(p.address, selectedDistrict) ||
        (p.addresses || []).some(
          a =>
            matchesTaiwanRegion(a.district, selectedDistrict, true) ||
            matchesTaiwanRegion(a.fullAddress, selectedDistrict)
        );
      if (!matchDist) return false;
    }

    if (hasChequeFilter === 'HAS' && (!p.chequeRecords || p.chequeRecords.length === 0)) {
      return false;
    }
    if (hasChequeFilter === 'NONE' && p.chequeRecords && p.chequeRecords.length > 0) {
      return false;
    }

    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      const qDigits = stripTaiwanPhoneForStorage(searchTerm.trim());
      const hitPhone = (raw?: string) => {
        if (!raw) return false;
        if (raw.toLowerCase().includes(q)) return true;
        return Boolean(qDigits && stripTaiwanPhoneForStorage(raw).includes(qDigits));
      };
      const hit =
        p.bpCode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.taxId.toLowerCase().includes(q) ||
        p.contactPerson.toLowerCase().includes(q) ||
        hitPhone(p.phone) ||
        hitPhone(p.fax) ||
        p.address.toLowerCase().includes(q) ||
        matchesTaiwanRegion(p.address, q) ||
        (p.addresses || []).some(
          a =>
            (a.label || '').toLowerCase().includes(q) ||
            (a.contactPerson || '').toLowerCase().includes(q) ||
            (a.notes || '').toLowerCase().includes(q) ||
            hitPhone(a.phone) ||
            hitPhone(a.fax) ||
            (a.fullAddress || '').toLowerCase().includes(q) ||
            (a.postalCode || '').toLowerCase().includes(q) ||
            matchesTaiwanRegion(a.fullAddress, q) ||
            matchesTaiwanRegion(a.city, q) ||
            matchesTaiwanRegion(a.district, q)
        ) ||
        (p.contacts || []).some(
          c =>
            c.name.toLowerCase().includes(q) ||
            (c.branchLabel || '').toLowerCase().includes(q) ||
            (c.notes || '').toLowerCase().includes(q) ||
            hitPhone(c.phone) ||
            hitPhone(c.mobile)
        ) ||
        (p.representative || '').toLowerCase().includes(q) ||
        (p.bankCode || '').toLowerCase().includes(q) ||
        (p.bankName || '').toLowerCase().includes(q) ||
        (p.branchCode || '').toLowerCase().includes(q) ||
        (p.branchName || '').toLowerCase().includes(q) ||
        `${p.bankCode || ''}${p.branchCode || ''}`.toLowerCase().includes(q) ||
        (p.bankAccounts || []).some(
          b =>
            (b.bankCode || '').toLowerCase().includes(q) ||
            (b.bankName || '').toLowerCase().includes(q) ||
            (b.branchCode || '').toLowerCase().includes(q) ||
            (b.branchName || '').toLowerCase().includes(q) ||
            `${b.bankCode || ''}${b.branchCode || ''}`.toLowerCase().includes(q) ||
            (b.accountNumber || '').toLowerCase().includes(q)
        ) ||
        (p.categoryTags || []).some(t => t.toLowerCase().includes(q)) ||
        (p.categoryMain || '').toLowerCase().includes(q) ||
        (p.serviceCategoryMain || '').toLowerCase().includes(q) ||
        (p.categorySub || '').toLowerCase().includes(q) ||
        (p.serviceCategorySub || '').toLowerCase().includes(q) ||
        (p.businessItems || '').toLowerCase().includes(q) ||
        (p.archiveReason || '').toLowerCase().includes(q) ||
        (p.serviceCategories || []).some(
          c => c.main.toLowerCase().includes(q) || c.sub.toLowerCase().includes(q)
        ) ||
        (p.chequeRecords || []).some(
          chk =>
            chk.checkNumber.toLowerCase().includes(q) ||
            (chk.notes || '').toLowerCase().includes(q) ||
            chk.bankName.toLowerCase().includes(q)
        ) ||
        (p.businessCards || []).some(
          card =>
            card.name.toLowerCase().includes(q) ||
            (card.title || '').toLowerCase().includes(q) ||
            (card.notes || '').toLowerCase().includes(q)
        );
      if (!hit) return false;
    }

    return true;
  });
}

export function buildNewPartnerDraft(
  activeTab: PartnerTabKey,
  clientsCount: number,
  vendorsCount: number,
  categoryTree: MappedCategoryItem[]
): BusinessPartner {
  const isClientMode = activeTab === 'ACTIVE_CLIENTS' || activeTab === 'CLIENTS';
  const newId = `BP-${Date.now().toString().slice(-6)}`;
  const newCode = isClientMode
    ? `CUST-${(clientsCount + 1).toString().padStart(4, '0')}`
    : `VEND-${(vendorsCount + 1).toString().padStart(4, '0')}`;
  const defaultVendorCategory = categoryTree[0]?.mainCategory || '鋼鐵';
  const defaultVendorSub = categoryTree[0]?.subCategories?.[0] || '';

  return {
    id: newId,
    bpCode: newCode,
    name: '',
    taxId: '',
    entityType: isClientMode ? 'NATURAL_PERSON' : 'CORPORATION',
    vendorKind: !isClientMode ? 'COMPANY' : undefined,
    isIndividual: isClientMode,
    type: isClientMode ? 'CUSTOMER' : 'VENDOR',
    isCustomer: isClientMode,
    isVendor: !isClientMode,
    categoryMain: !isClientMode ? defaultVendorCategory : undefined,
    categorySub: !isClientMode ? defaultVendorSub : '',
    categoryTags: !isClientMode ? [defaultVendorCategory] : [],
    serviceCategoryMain: !isClientMode ? defaultVendorCategory : '',
    serviceCategorySub: !isClientMode ? defaultVendorSub : '',
    serviceCategories: !isClientMode
      ? [{ id: `CAT-${Date.now()}-1`, main: defaultVendorCategory, sub: defaultVendorSub, isPrimary: true }]
      : [],
    businessItems: '',
    archiveReason: '',
    successorPartnerId: '',
    predecessorPartnerId: '',
    representative: '',
    contactPerson: '',
    phone: '',
    fax: '',
    email: '',
    address: '',
    bankName: '臺灣銀行',
    bankCode: '004',
    branchCode: '',
    branchName: '',
    bankAccount: '',
    bankAccountName: '',
    preferredPaymentMethod: 'UNSPECIFIED',
    bankFeePayer: 'COMPANY',
    hasInvoice: true,
    paymentTermsDays: 30,
    isHighRisk: false,
    isFavorite: false,
    cooperationTier: 'STANDARD',
    fitTags: [],
    scoreBase: 85,
    currentScore: 85,
    status: 'ACTIVE',
    companyId: 'COMP-01',
    isDeleted: false,
    version: 1,
    addresses: [
      {
        id: `PADDR-${Date.now()}-1`,
        partnerId: newId,
        addressType: 'COMMUNICATION',
        label: '主要營業地址',
        postalCode: '',
        city: '',
        district: '',
        streetAddress: '',
        fullAddress: '',
        isDeleted: false
      }
    ],
    contacts: [
      {
        id: `PCON-${Date.now()}-1`,
        partnerId: newId,
        contactType: 'PRIMARY',
        name: '',
        title: '業務聯絡人',
        phone: '',
        mobile: '',
        extension: '',
        email: '',
        notes: '',
        isDeleted: false
      }
    ],
    bankAccounts: [
      {
        id: `BACC-${Date.now()}-1`,
        bpId: newId,
        bankCode: '004',
        bankName: '臺灣銀行',
        branchCode: '',
        branchName: '',
        accountNumber: '',
        accountName: '',
        isPrimary: true,
        passbookFiles: [],
        isDeleted: false
      }
    ],
    chequeRecords: [],
    businessCards: []
  };
}

function normalizeAddressRecord(a: PartnerAddress, partnerId: string): PartnerAddress {
  const hasStruct = Boolean(a.postalCode || a.city || a.district || a.streetAddress !== undefined);
  if (hasStruct || !a.fullAddress?.trim()) {
    return {
      ...a,
      partnerId: a.partnerId || partnerId,
      postalCode: a.postalCode || '',
      city: a.city ? normalizeTaiwanCity(a.city) : '',
      district: a.district || '',
      streetAddress: a.streetAddress ?? '',
      fullAddress: a.fullAddress || '',
      isHistorical: Boolean(a.isHistorical),
      archivedAt: a.archivedAt,
      archiveNote: a.archiveNote
    };
  }
  const parsed = parseTaiwanAddress(a.fullAddress);
  const city = parsed.city ? normalizeTaiwanCity(parsed.city) : '';
  return {
    ...a,
    partnerId: a.partnerId || partnerId,
    postalCode: parsed.postalCode || '',
    city,
    district: parsed.district || '',
    streetAddress: parsed.remaining !== undefined ? parsed.remaining : (parsed.city ? '' : a.fullAddress),
    fullAddress: a.fullAddress,
    isHistorical: Boolean(a.isHistorical),
    archivedAt: a.archivedAt,
    archiveNote: a.archiveNote
  };
}

export function normalizePartnerForEditor(p: BusinessPartner): BusinessPartner {
  const fallbackParsed = (!p.addresses || p.addresses.length === 0) && p.address?.trim()
    ? parseTaiwanAddress(p.address)
    : {};
  const fallbackCity = fallbackParsed.city ? normalizeTaiwanCity(fallbackParsed.city) : '';
  const primaryBank = p.bankAccounts?.[0];
  const resolvedMain = p.categoryMain || p.serviceCategoryMain || '';
  const resolvedSub = p.categorySub || p.serviceCategorySub || '';
  const rawSc = p.serviceCategories && p.serviceCategories.length > 0
    ? p.serviceCategories
    : resolvedMain
    ? [{ id: `CAT-${Date.now()}-1`, main: resolvedMain, sub: resolvedSub, isPrimary: true }]
    : [];
  const hasPrimarySc = rawSc.some(s => s.isPrimary);
  const normalizedServiceCategories = rawSc.map((s, idx) => ({
    ...s,
    isPrimary: hasPrimarySc ? Boolean(s.isPrimary) : idx === 0
  }));

  return {
    ...p,
    fax: p.fax || '',
    vendorKind:
      p.vendorKind ||
      (p.isVendor
        ? p.entityType === 'NATURAL_PERSON' || p.isIndividual
          ? 'INDIVIDUAL_LABOR'
          : 'COMPANY'
        : undefined),
    businessItems: p.businessItems || '',
    archiveReason: p.archiveReason || '',
    successorPartnerId: p.successorPartnerId || '',
    predecessorPartnerId: p.predecessorPartnerId || '',
    branchCode: p.branchCode || primaryBank?.branchCode || '',
    branchName: p.branchName || primaryBank?.branchName || '',
    preferredPaymentMethod: p.preferredPaymentMethod || 'UNSPECIFIED',
    serviceCategories: normalizedServiceCategories,
    addresses:
      p.addresses && p.addresses.length > 0
        ? p.addresses.map(a => normalizeAddressRecord(a, p.id))
        : [
            {
              id: `PADDR-${Date.now()}-1`,
              partnerId: p.id,
              addressType: 'COMMUNICATION',
              label: '通訊地址',
              postalCode: fallbackParsed.postalCode || '',
              city: fallbackCity,
              district: fallbackParsed.district || '',
              streetAddress:
                fallbackParsed.remaining !== undefined
                  ? fallbackParsed.remaining
                  : fallbackCity
                  ? ''
                  : p.address || '',
              fullAddress: p.address || '',
              isDeleted: false
            }
          ],
    contacts:
      p.contacts && p.contacts.length > 0
        ? p.contacts
        : [
            {
              id: `PCON-${Date.now()}-1`,
              partnerId: p.id,
              contactType: 'PRIMARY',
              name: p.contactPerson || '',
              title: '主要聯絡人',
              phone: p.phone || '',
              mobile: '',
              extension: '',
              email: p.email || '',
              isDeleted: false
            }
          ],
    bankAccounts:
      p.bankAccounts && p.bankAccounts.length > 0
        ? p.bankAccounts
        : [
            {
              id: `BACC-${Date.now()}-1`,
              bpId: p.id,
              bankCode: p.bankCode || '004',
              bankName: p.bankName || '臺灣銀行',
              branchCode: p.branchCode || '',
              branchName: p.branchName || '',
              accountNumber: p.bankAccount || '',
              accountName: p.bankAccountName || p.name,
              isPrimary: true,
              passbookFiles: [],
              isDeleted: false
            }
          ],
    chequeRecords: p.chequeRecords || [],
    businessCards: p.businessCards || []
  };
}

export function exportPartnersToCsv(
  partnersList: BusinessPartner[],
  activeTab: PartnerTabKey
): void {
  const headers = [
    '夥伴代碼',
    '全銜/姓名',
    '業務型態',
    '合作型態',
    '實體性質',
    '是否為個人',
    '統一編號/身分證',
    '主要聯絡人',
    '聯絡電話',
    '電子信箱',
    '通訊地址',
    '第一階專業大類',
    '第二階專業子類',
    '營業項目/供應產品明細',
    '營運狀態/封存註記',
    '銀行代碼(3碼)',
    '金融機構名稱',
    '分行代碼(4碼)',
    '分行名稱',
    '匯款7碼代號',
    '銀行帳號',
    '帳戶戶名',
    '付款天數',
    '常用廠商',
    '合作分級',
    '目前分數',
    '適用情境標籤',
    '高風險管制',
    '風險原因'
  ];

  const rows = partnersList.map(p => {
    const typeLabel =
      p.type === 'CUSTOMER' ? '業主客戶' : p.type === 'BOTH' ? '雙重身分(業主暨廠商)' : '合作廠商';
    const vendorKindLabel = p.isVendor ? getVendorKindMeta(p.vendorKind).label : '';
    const entityLabel =
      p.isIndividual || p.entityType === 'NATURAL_PERSON' ? '自然人' : '公司法人';
    const primaryAddr =
      p.addresses?.find(a => !a.isHistorical)?.fullAddress ||
      p.addresses?.[0]?.fullAddress ||
      p.address ||
      '';
    const primaryContact = p.contacts?.[0]?.name || p.contactPerson || '';
    const primaryPhone = p.contacts?.[0]?.phone || p.contacts?.[0]?.mobile || p.phone || '';
    const primaryBank = p.bankAccounts?.[0];
    const bankCode = primaryBank?.bankCode || p.bankCode || '';
    const bankName = primaryBank?.bankName || p.bankName || '';
    const branchCode = primaryBank?.branchCode || p.branchCode || '';
    const branchName = primaryBank?.branchName || p.branchName || '';
    const sevenDigitCode = bankCode && branchCode ? `\t${bankCode}${branchCode}` : '';
    const primaryMain = getPartnerPrimaryCategory(p);
    const primarySub = getPartnerPrimarySubCategory(p);
    const statusLabel = p.status === 'SUSPENDED' ? (p.archiveReason || '已停業封存') : '正常往來';

    return [
      p.bpCode,
      p.name || '',
      typeLabel,
      vendorKindLabel,
      entityLabel,
      p.isIndividual ? '是' : '否',
      p.taxId || '',
      primaryContact,
      primaryPhone,
      p.email || '',
      primaryAddr,
      primaryMain === '未分類' ? '' : primaryMain,
      primarySub,
      p.businessItems || '',
      statusLabel,
      bankCode ? `\t${bankCode}` : '',
      bankName,
      branchCode ? `\t${branchCode}` : '',
      branchName,
      sevenDigitCode,
      (primaryBank?.accountNumber || p.bankAccount) ? `\t${primaryBank?.accountNumber || p.bankAccount}` : '',
      primaryBank?.accountName || p.bankAccountName || p.name,
      p.paymentTermsDays === -1 ? '未指定' : (p.paymentTermsDays ?? 30),
      p.isFavorite ? '是' : '否',
      COOPERATION_TIER_META[p.cooperationTier || 'STANDARD']?.label || COOPERATION_TIER_META.STANDARD.label,
      p.currentScore ?? 85,
      (p.fitTags || []).join('、'),
      p.isHighRisk ? '是' : '否',
      p.riskReason || ''
    ];
  });

  const tabName =
    activeTab === 'ACTIVE_CLIENTS'
      ? '進行中案場業主名冊'
      : activeTab === 'CLIENTS'
      ? '業主客戶名冊'
      : '聯絡明細名冊';
  exportCsvFile({
    filename: `${tabName}_匯出_${new Date().toISOString().slice(0, 10)}.csv`,
    headers,
    rows
  });
}
