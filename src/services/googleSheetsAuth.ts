import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  type User
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CustomerStagingPayload, StagingMasterRow } from '../types/customerStaging';

export const SHEETS_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SHEETS_SCOPES) {
  provider.addScope(scope);
}

// Strict in-memory token cache (never stored in localStorage / sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export function initSheetsAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInForGoogleSheets(): Promise<{
  user: User;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('未能取得 Google 授權存取憑證，請確認已允許試算表權限。');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getSheetsAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogleSheets(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export class SheetsApiAuthError extends Error {
  constructor(message = 'Google 登入授權已失效，請重新登入後再試。') {
    super(message);
    this.name = 'SheetsApiAuthError';
  }
}

export interface CreatedSpreadsheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
}

const SHEET_TABS = [
  '00_清理總覽與說明',
  '01_業主主檔',
  '02_多廠區與地址明細',
  '03_聯絡人與業務窗口',
  '04_重疊與待確認清單',
  '05_問題項目逐一審查'
] as const;

export type HighlightColor = 'YELLOW' | 'GREEN' | 'ORANGE' | 'RED';

const YELLOW_BG = { red: 1, green: 0.949, blue: 0.651 }; // #FFF2A6 (direct MOEA lookup)
const GREEN_BG = { red: 0.776, green: 0.965, blue: 0.835 }; // #C6F6D5 (reverse-inferred by address/rep)
const ORANGE_BG = { red: 1, green: 0.929, blue: 0.835 }; // #FFEDD5 (address mismatch / medium audit)
const RED_BG = { red: 0.996, green: 0.886, blue: 0.886 }; // #FEE2E2 (high priority audit)

function normCmp(s: string): string {
  return (s || '')
    .replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\(股\)公司|（股）公司/g, '股份有限公司')
    .replace(/臺/g, '台')
    .replace(/[\s()（）\-_.,，、。]/g, '')
    .trim();
}

export interface MasterDisplayMeta {
  effectiveTaxId: string;
  taxStatusLabel: string;
  taxChanged: boolean;
  taxIsCorrection: boolean;
  effectiveRep: string;
  repChanged: boolean;
  nameDiff: boolean;
  hasRegistryAddress: boolean;
  hasRegistryStatus: boolean;
  hasRegistryCapital: boolean;
  isInferred: boolean;
}

export function getMasterDisplayMeta(m: StagingMasterRow): MasterDisplayMeta {
  const rawTaxDigits = (m.taxId || '').replace(/\D/g, '');
  const hasRegTax = /^\d{8}$/.test(m.registryTaxId || '');
  const hasRawTax = rawTaxDigits.length === 8;

  const rawTaxLooksLikeMobile = /09\d{2}[-\s]?\d{3}[-\s]?\d{3}/.test(m.rawTaxId || '');
  const taxIsCorrection = hasRegTax && hasRawTax && m.registryTaxId !== rawTaxDigits;
  const taxIsFilled = hasRegTax && !hasRawTax;
  const taxChanged = taxIsCorrection || taxIsFilled;
  const effectiveTaxId = hasRegTax ? m.registryTaxId : m.taxId;

  const isInferred = m.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP';
  let taxStatusLabel = '格式待確認';
  if (isInferred && hasRegTax) taxStatusLabel = '依住址/負責人反推(綠底)';
  else if (taxIsCorrection && rawTaxLooksLikeMobile) taxStatusLabel = '依經濟部補填(原欄誤填手機)';
  else if (taxIsCorrection) taxStatusLabel = `依經濟部更正(原:${rawTaxDigits})`;
  else if (taxIsFilled) taxStatusLabel = '依經濟部補填';
  else if (m.taxIdStatus === 'OK') taxStatusLabel = '原表一致';
  else if (m.taxIdStatus === 'NATURAL_PERSON_EXEMPT') taxStatusLabel = '自然人免填';
  else if (m.taxIdStatus === 'MISSING_COMPANY_TAX') taxStatusLabel = '原表缺統編';

  const hasRegRep = Boolean((m.registryRepresentative || '').trim());
  const repChanged =
    hasRegRep && normCmp(m.registryRepresentative) !== normCmp(m.representative || '');
  const effectiveRep = hasRegRep ? m.registryRepresentative : m.representative;

  const hasRegName = Boolean((m.registryCompanyName || '').trim());
  const nameDiff = hasRegName && normCmp(m.registryCompanyName) !== normCmp(m.name || '');

  return {
    effectiveTaxId,
    taxStatusLabel,
    taxChanged,
    taxIsCorrection,
    effectiveRep,
    repChanged,
    nameDiff,
    hasRegistryAddress: Boolean((m.registryAddress || '').trim()),
    hasRegistryStatus: Boolean((m.registryBusinessStatus || '').trim()),
    hasRegistryCapital: Boolean((m.registryCapital || '').trim()),
    isInferred
  };
}

export interface ColorHighlightRange {
  sheetIndex: number; // 0-based index in tabValues
  colIndex: number; // 0-based
  startRow: number; // 0-based inclusive
  endRow: number; // 0-based exclusive
  color: HighlightColor;
}

function mergeColorCoords(
  sheetIndex: number,
  coords: Map<number, number[]>,
  color: HighlightColor
): ColorHighlightRange[] {
  const ranges: ColorHighlightRange[] = [];
  for (const [colIndex, rows] of coords.entries()) {
    if (rows.length === 0) continue;
    const sorted = [...new Set(rows)].sort((a, b) => a - b);
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        ranges.push({ sheetIndex, colIndex, startRow: start, endRow: prev + 1, color });
        start = sorted[i];
        prev = sorted[i];
      }
    }
    ranges.push({ sheetIndex, colIndex, startRow: start, endRow: prev + 1, color });
  }
  return ranges;
}

export function getAddressTypeMeta(addressType: string): { label: string; priority: string } {
  switch (addressType) {
    case 'CONTACT':
      return { label: '聯絡通訊住址', priority: '優先聯絡' };
    case 'REGISTERED':
      return { label: '公司登記住址(輔助)', priority: '輔助核對' };
    case 'FACTORY':
      return { label: '廠區/倉庫', priority: '廠區據點' };
    case 'BILLING':
      return { label: '帳單/稅籍/發票', priority: '帳務地址' };
    case 'SITE':
      return { label: '工地據點', priority: '工地現場' };
    case 'HISTORICAL':
      return { label: '舊址封存', priority: '歷史封存' };
    default:
      return { label: '其他聯絡據點', priority: '聯絡據點' };
  }
}

export type AddressComparisonStatus =
  | 'SAME'
  | 'FORMAT_DIFF'
  | 'DIFFERENT'
  | 'ONLY_CONTACT'
  | 'ONLY_REGISTERED'
  | 'NEITHER';

export interface AddressComparisonMeta {
  status: AddressComparisonStatus;
  label: string;
  note: string;
  isDifferent: boolean;
}

const CN_NUM_MAP: Record<string, string> = {
  一: '1',
  二: '2',
  三: '3',
  四: '4',
  五: '5',
  六: '6',
  七: '7',
  八: '8',
  九: '9'
};

const TW_COUNTIES =
  /^(臺北市|新北市|桃園市|臺中市|臺南市|高雄市|基隆市|新竹市|嘉義市|新竹縣|苗栗縣|彰化縣|南投縣|雲林縣|嘉義縣|屏東縣|宜蘭縣|花蓮縣|臺東縣|澎湖縣|金門縣|連江縣)/;

function exactNormAddress(s: string): string {
  return (s || '')
    .trim()
    .replace(/^\d{3,6}\s*/, '')
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/台/g, '臺')
    .replace(/[\s,，、。\-－（）()]/g, '')
    .toLowerCase();
}

function formatNormAddress(s: string): string {
  let out = (s || '')
    .trim()
    .replace(/^\d{3,6}\s*/, '')
    .replace(/（.*?）|\(.*?\)/g, '')
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/台/g, '臺')
    .replace(/(\d+)\s*之\s*(\d+)/g, '$1_$2')
    .replace(/(\d+)\s*[-－]\s*(\d+)/g, '$1_$2')
    .replace(/[-－]?(工廠|工場|廠區|辦公室|總公司)$/g, '')
    .replace(/[一二三四五六七八九](?=[段街巷弄路樓])/g, ch => CN_NUM_MAP[ch] || ch)
    .replace(/[\s,，、。\-－（）()]/g, '')
    .toLowerCase();
  // Remove optional 里 / 鄰 inside Taiwan administrative prefix so road & number remain strict
  out = out.replace(/([^\d市縣區鄉鎮]{1,4}里)?(\d+鄰)?(?=\D+?[路街道巷弄]|\d)/g, (match, li, lin) => {
    if (!li && !lin) return match;
    return '';
  });
  return out;
}

function stripCountyIfOmitted(a: string, b: string): [string, string] {
  const aHas = TW_COUNTIES.test(a);
  const bHas = TW_COUNTIES.test(b);
  if (aHas && !bHas) {
    const rest = a.replace(TW_COUNTIES, '');
    if (/^[^市縣區鄉鎮]{1,3}[市區鄉鎮]/.test(rest)) return [rest, b];
  }
  if (!aHas && bHas) {
    const rest = b.replace(TW_COUNTIES, '');
    if (/^[^市縣區鄉鎮]{1,3}[市區鄉鎮]/.test(rest)) return [a, rest];
  }
  return [a, b];
}

export function getAddressComparisonMeta(
  m: Pick<StagingMasterRow, 'primaryAddress' | 'registryAddress' | 'entityType'>
): AddressComparisonMeta {
  const contact = (m.primaryAddress || '').trim();
  const reg = (m.registryAddress || '').trim();

  if (!contact && !reg) {
    return {
      status: 'NEITHER',
      label: m.entityType === 'NATURAL_PERSON' ? '自然人無登記住址' : '皆空白',
      note:
        m.entityType === 'NATURAL_PERSON'
          ? '自然人原表無地址且免查商工登記'
          : '原表聯絡通訊住址與公司登記住址皆空白',
      isDifferent: false
    };
  }
  if (contact && !reg) {
    return {
      status: 'ONLY_CONTACT',
      label: m.entityType === 'NATURAL_PERSON' ? '僅有聯絡通訊住址(自然人)' : '僅有聯絡通訊住址',
      note:
        m.entityType === 'NATURAL_PERSON'
          ? '原表聯絡通訊住址（自然人免查商工登記）'
          : '僅有原表聯絡通訊住址（尚無公司登記住址）',
      isDifferent: false
    };
  }
  if (!contact && reg) {
    return {
      status: 'ONLY_REGISTERED',
      label: '僅有公司登記住址',
      note: '缺原表聯絡通訊住址，僅有公司登記住址（輔助核對，請補問聯絡地址）',
      isDifferent: false
    };
  }
  if (exactNormAddress(contact) === exactNormAddress(reg)) {
    return {
      status: 'SAME',
      label: '住址相同',
      note: '聯絡通訊住址與公司登記住址相同（仍分別保存）',
      isDifferent: false
    };
  }
  const [fa, fb] = stripCountyIfOmitted(formatNormAddress(contact), formatNormAddress(reg));
  if (fa && fb && fa === fb) {
    return {
      status: 'FORMAT_DIFF',
      label: '僅格式/里鄰差異',
      note: '僅里鄰、台/臺、國字數字、縣市簡寫或括號備註差異，兩筆仍分開登記',
      isDifferent: false
    };
  }
  return {
    status: 'DIFFERENT',
    label: '住址不同',
    note: '住址不同！聯絡通訊住址（優先聯絡）與公司登記住址（輔助核對）已分開登記',
    isDifferent: true
  };
}

export interface AuditIssueRow {
  auditKey: string;
  priority: '高：必須確認' | '中：建議複核' | '低：提醒確認';
  priorityRank: 1 | 2 | 3;
  tags: string[];
  tagsLabel: string;
  importKey: string;
  groupCode: string;
  origSeq: string;
  name: string;
  taxCompare: string;
  repCompare: string;
  primaryAddress: string;
  registryAddress: string;
  addrStatusLabel: string;
  addrIsDifferent: boolean;
  registryStatus: StagingMasterRow['registryStatus'];
  registryStatusLabel: string;
  registryBusinessStatus: string;
  detail: string;
  suggestion: string;
  reviewStatus: string;
  addrDecision: string;
  reviewNote: string;
}

const ABNORMAL_STATUS_RE = /解散|廢止|撤銷|停業|歇業/;

function formatRegistryStatusLabel(status: string): string {
  switch (status) {
    case 'MATCHED_BY_TAX':
      return '已查得(原統編)';
    case 'MATCHED_BY_NAME':
      return '已查得(網站補查)';
    case 'INFERRED_BY_ADDRESS_OR_REP':
      return '反推推測(住址/負責人)';
    case 'AMBIGUOUS':
      return '待確認(同名或差異)';
    case 'SKIPPED_NATURAL_PERSON':
      return '自然人免查';
    default:
      return '查無公開登記';
  }
}

export function buildAuditIssueRows(payload: CustomerStagingPayload): AuditIssueRow[] {
  const reviewsByKey = new Map<string, typeof payload.reviews>();
  for (const rv of payload.reviews) {
    const arr = reviewsByKey.get(rv.importKey) || [];
    arr.push(rv);
    reviewsByKey.set(rv.importKey, arr);
  }

  const items: Omit<AuditIssueRow, 'auditKey'>[] = [];

  for (const m of payload.masters) {
    const meta = getMasterDisplayMeta(m);
    const addrCmp = getAddressComparisonMeta(m);
    const rvs = reviewsByKey.get(m.importKey) || [];

    const highTags: string[] = [];
    const medTags: string[] = [];
    const lowTags: string[] = [];
    const details: string[] = [];
    const suggestions: string[] = [];

    if (m.registryBusinessStatus && ABNORMAL_STATUS_RE.test(m.registryBusinessStatus)) {
      highTags.push(`營業異常(${m.registryBusinessStatus})`);
      details.push(`經濟部登記現況為「${m.registryBusinessStatus}」`);
      suggestions.push('確認是否仍持續往來或改為停用/封存');
    }

    const rawTaxDigits = (m.taxId || '').replace(/\D/g, '');
    const hasRegTax = /^\d{8}$/.test(m.registryTaxId || '');
    const taxMismatch =
      hasRegTax && Boolean((m.taxId || '').trim()) && m.registryTaxId !== rawTaxDigits;
    if (taxMismatch) {
      const looksMobile = /09\d{2}[-\s]?\d{3}[-\s]?\d{3}/.test(m.rawTaxId || '');
      highTags.push(looksMobile ? '原統編欄誤填手機' : '統編有誤/差異');
      details.push(
        looksMobile
          ? `原統編欄「${m.rawTaxId}」實為手機號碼，經濟部登記統編為 ${m.registryTaxId}`
          : `原表統編「${m.rawTaxId}」與登記統編「${m.registryTaxId}」不同`
      );
      suggestions.push('核對後確認採登記統編，並保留原值備查');
    }

    if (m.registryStatus === 'AMBIGUOUS') {
      highTags.push('同名多筆/差異');
      details.push(m.registryNote || '查詢出現多筆同名或縣市/負責人差異');
      suggestions.push('人工指定正確公司與統編');
    }

    if (m.registryStatus === 'NOT_FOUND') {
      highTags.push('查無公開登記');
      details.push(m.registryNote || '經濟部商工登記查無公開資料');
      suggestions.push('確認是否為農會、公所、宮廟、免登記小店或需補統編');
    }

    if (m.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP') {
      highTags.push('反推推測(請複核)');
      details.push(m.registryNote || '係由原住址或負責人反推推測之企業登記資料');
      suggestions.push('逐一核對推測企業全銜、統編與登記住址是否正確');
    }

    if (m.roleAction === 'UPGRADE_BOTH') {
      highTags.push(`既有廠商重疊(${m.existingBpCode || '雙重身分'})`);
      details.push(`與既有合作廠商「${m.existingVendorName}」統編完全相符`);
      suggestions.push('確認匯入時合併升級為「廠商＋客戶」雙重身分');
    }

    if (m.businessStatus === 'CHECK_STATUS') {
      highTags.push('主檔狀態待確認');
      if (m.notes) details.push(m.notes);
      suggestions.push('確認是否更名或狀態異常');
    }

    if (m.entityType === 'COMPANY' && !(hasRegTax || (m.taxId || '').trim())) {
      medTags.push('仍缺統一編號');
      details.push('公司/機構類型目前尚無統一編號');
      suggestions.push('向業務確認是否補登統編');
    }

    if (
      m.entityType === 'COMPANY' &&
      ['MATCHED_BY_TAX', 'MATCHED_BY_NAME', 'INFERRED_BY_ADDRESS_OR_REP'].includes(
        m.registryStatus
      ) &&
      !(m.registryAddress || '').trim()
    ) {
      medTags.push('缺登記住址');
      details.push('已查得商工登記但缺少登記住址欄位');
      suggestions.push('手動補查登記住址或維持僅存聯絡通訊住址');
    }

    if (m.entityType === 'COMPANY' && addrCmp.status === 'ONLY_REGISTERED') {
      medTags.push('缺聯絡通訊住址');
      details.push('原表無聯絡通訊住址，僅有經濟部登記住址');
      suggestions.push('確認寄件或實際聯絡地址，勿直接假設登記址可聯絡');
    }

    for (const rv of rvs) {
      if (rv.category === '欄位雜訊/特殊備註') {
        if (!medTags.includes('欄位雜訊/特殊備註')) medTags.push('欄位雜訊/特殊備註');
        details.push(rv.detail);
        if (rv.suggestion) suggestions.push(rv.suggestion);
      } else if (rv.category === '同公司分列/重複提醒') {
        if (!medTags.includes('同公司分列/重複')) medTags.push('同公司分列/重複');
        details.push(rv.detail);
        if (rv.suggestion) suggestions.push(rv.suggestion);
      } else if (rv.category === '資料極簡/缺聯絡方式') {
        if (!medTags.includes('缺聯絡方式')) medTags.push('缺聯絡方式');
        details.push(rv.detail);
        if (rv.suggestion) suggestions.push(rv.suggestion);
      }
    }

    const repDiff =
      Boolean((m.representative || '').trim()) &&
      Boolean((m.registryRepresentative || '').trim()) &&
      normCmp(m.representative) !== normCmp(m.registryRepresentative);
    if (repDiff) {
      lowTags.push('負責人不同');
      details.push(
        `原表負責人「${m.representative}」與登記負責人「${m.registryRepresentative}」不同`
      );
      suggestions.push('確認是否曾變更負責人或原欄誤填聯絡人');
    }

    if (meta.nameDiff) {
      lowTags.push('名稱差異');
      details.push(`原表名稱「${m.name}」與登記全銜「${m.registryCompanyName}」不同`);
      suggestions.push('確認是否保留常用簡稱並記錄登記全銜');
    }

    const allTags = [...highTags, ...medTags, ...lowTags];
    if (allTags.length === 0) continue;

    if (addrCmp.isDifferent) {
      allTags.push('住址不同');
      details.push(addrCmp.note);
    }

    const priorityRank: 1 | 2 | 3 = highTags.length > 0 ? 1 : medTags.length > 0 ? 2 : 3;
    const priority =
      priorityRank === 1 ? '高：必須確認' : priorityRank === 2 ? '中：建議複核' : '低：提醒確認';

    const taxCompare =
      taxMismatch || (hasRegTax && !rawTaxDigits)
        ? `原：${m.rawTaxId || '(空白)'} → 登：${m.registryTaxId}`
        : m.registryTaxId || m.taxId || '';

    const repCompare = repDiff
      ? `原：${m.representative} → 登：${m.registryRepresentative}`
      : m.registryRepresentative || m.representative || '';

    const uniqueDetails = [...new Set(details.filter(Boolean))];
    const uniqueSuggestions = [...new Set(suggestions.filter(Boolean))];

    items.push({
      priority,
      priorityRank,
      tags: allTags,
      tagsLabel: allTags.join('｜'),
      importKey: m.importKey,
      groupCode: m.groupCode,
      origSeq: m.origSeq,
      name: m.name,
      taxCompare,
      repCompare,
      primaryAddress: m.primaryAddress,
      registryAddress: m.registryAddress,
      addrStatusLabel: addrCmp.label,
      addrIsDifferent: addrCmp.isDifferent,
      registryStatus: m.registryStatus,
      registryStatusLabel: formatRegistryStatusLabel(m.registryStatus),
      registryBusinessStatus: m.registryBusinessStatus,
      detail: uniqueDetails.join('；'),
      suggestion: uniqueSuggestions.join('；') || '確認資料正確即可匯入',
      reviewStatus: '待審查',
      addrDecision: addrCmp.isDifferent ? '兩筆皆保留(通訊優先)' : '',
      reviewNote: ''
    });
  }

  items.sort((a, b) => {
    if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
    const seqA = Number(String(a.origSeq).replace(/\D/g, '')) || 9999;
    const seqB = Number(String(b.origSeq).replace(/\D/g, '')) || 9999;
    if (seqA !== seqB) return seqA - seqB;
    return a.importKey.localeCompare(b.importKey);
  });

  return items.map((item, idx) => ({
    ...item,
    auditKey: `AUDIT-${String(idx + 1).padStart(3, '0')}`
  }));
}

export function buildStagingSheetValues(payload: CustomerStagingPayload) {
  const s = payload.summary;
  const pureCompanyCustomerCount = payload.masters.filter(
    m => m.roleAction === 'NEW_CUSTOMER' && m.entityType === 'COMPANY'
  ).length;
  const contactAddrCount = payload.addresses.filter(a => a.addressType === 'CONTACT').length;
  const regAddrCount = payload.addresses.filter(a => a.addressType === 'REGISTERED').length;
  const masterAddrCmp = new Map(payload.masters.map(m => [m.importKey, getAddressComparisonMeta(m)]));
  const diffAddrCount = payload.masters.filter(
    m => masterAddrCmp.get(m.importKey)?.status === 'DIFFERENT'
  ).length;
  const formatDiffAddrCount = payload.masters.filter(
    m => masterAddrCmp.get(m.importKey)?.status === 'FORMAT_DIFF'
  ).length;
  const sameAddrCount = payload.masters.filter(
    m => masterAddrCmp.get(m.importKey)?.status === 'SAME'
  ).length;

  const auditItems = buildAuditIssueRows(payload);
  const auditHighCount = auditItems.filter(a => a.priorityRank === 1).length;
  const auditMedCount = auditItems.filter(a => a.priorityRank === 2).length;
  const auditLowCount = auditItems.filter(a => a.priorityRank === 3).length;

  const overviewValues: string[][] = [
    ['項目', '數值 / 說明'],
    ['黃色背景標記說明', '「01_業主主檔」、「02_多廠區與地址明細」與「05_問題項目逐一審查」黃底欄位，代表「直接依經濟部商工登記網站查得並填入／更正」之資料；右側原始 Excel 12 欄維持白底絕不覆蓋。'],
    ['綠色背景標記說明', '「01_業主主檔」、「02_多廠區與地址明細」與「05_問題項目逐一審查」綠底欄位，代表「由原表住址／負責人反推推測」之企業登記輔助資料（請人工複核）。'],
    ['橘色背景標記說明', '「住址比對狀態／註記」橘底欄位代表「聯絡通訊住址 ≠ 公司登記住址」（兩筆已分開獨立登記，請分別保留）；亦標示「05_問題項目逐一審查」中優先級資料。'],
    ['紅色背景標記說明', '「05_問題項目逐一審查」紅底「高：必須確認」代表營業異常、統編誤植/有誤、同名多筆、查無登記、反推推測或既有廠商重疊，建議優先逐筆確認。'],
    ['資料來源', payload.sourceFile],
    ['清洗產生時間', payload.generatedAt],
    ['商工登記補查時間', payload.enrichedAt || '尚未執行'],
    ['原始資料列數', String(payload.rawRowCount)],
    ['清洗後業主主檔總數（拆分後）', String(s.masterCount)],
    ['純業主－非我方合作廠商（合計）', String(s.newCustomerCount)],
    ['　└ 其中：純業主（公司/行號/機構，非我方合作廠商）', String(pureCompanyCustomerCount)],
    ['　└ 其中：純業主（自然人）', String(s.naturalPersonCount)],
    ['與我方既有 576 合作廠商重疊（升級雙重身分）', String(s.upgradeBothCount)],
    ['　└ 統一編號完全相符驗證', String(s.vendorOverlapExactCount)],
    ['　└ 僅名稱相符（尚待核對）', String(s.vendorOverlapNameOnlyCount)],
    ['一列多家拆分之同集團組數（CG-xxx）', String(s.groupCount)],
    ['拆分後多廠區與地址筆數', String(s.addressCount)],
    ['　└ 聯絡通訊住址（原表可實際聯絡到人）', String(contactAddrCount)],
    ['　└ 公司登記住址(輔助)（經濟部登記僅供核對）', String(regAddrCount)],
    ['　└ 住址不同（橘底註記，兩筆皆分開登記）', String(diffAddrCount)],
    ['　└ 僅格式/里鄰差異（兩筆仍分開登記）', String(formatDiffAddrCount)],
    ['　└ 住址相同', String(sameAddrCount)],
    ['拆分後聯絡人／業務窗口筆數', String(s.contactCount)],
    ['原表公司缺統一編號筆數', String(s.missingCompanyTaxCount)],
    ['經濟部商工登記查詢結果（針對 360 家公司/機構）', ''],
    ['　└ 依原統編查得登記資料', String(s.registryMatchedByTaxCount)],
    ['　└ 依公司名稱/網站複查查得登記資料（黃底標記）', String(s.registryMatchedByNameCount)],
    ['　└ 由原住址／負責人反推推測（綠底標記）', String(s.registryInferredCount)],
    ['　└ 同名多筆或縣市/負責人差異（待人工確認）', String(s.registryAmbiguousCount)],
    ['　└ 查無公開登記（農會/公所/宮廟/機構或無同名）', String(s.registryNotFoundCount)],
    ['待人工確認清單總筆數（04_重疊與待確認清單）', String(s.reviewCount)],
    ['問題項目逐一審查總筆數（05_問題項目逐一審查，一公司一列）', String(auditItems.length)],
    ['　└ 高：必須確認（紅底）', String(auditHighCount)],
    ['　└ 中：建議複核（橘底）', String(auditMedCount)],
    ['　└ 低：提醒確認', String(auditLowCount)],
    ['', ''],
    ['重要原則與欄位說明', '說明'],
    ['1. 純業主與我方合作廠商嚴格區分', '業主本身雖為公司／工廠／營造廠，但並非我方合作廠商；僅經比對與我方既有 576 家廠商相符者，才標記為「與既有合作廠商重疊（升級雙重身分）」。'],
    ['2. 四色標記原則', '黃底＝經濟部直接查得；綠底＝住址/負責人反推推測；橘底＝住址不同註記／中優先級審查；紅底＝高優先級必須確認。'],
    ['3. 絕不覆蓋原始資料', '工作表 01_業主主檔 同時並排「工作欄位」、「商工登記查詢欄位」與「原始_* 12 欄原封不動內容」，右側原始資料永不上色覆蓋。'],
    ['4. 嚴格區分並註記「聯絡通訊住址」與「公司登記住址(輔助)」', `原表資料皆為實際可聯絡到人之「聯絡通訊住址」（優先聯絡，白底保留）；「公司登記住址(輔助)」僅作核對輔助用。目前 ${diffAddrCount} 家公司實質不同、${formatDiffAddrCount} 家僅格式/里鄰差異，皆已分開登記並加上「住址比對註記」。`],
    ['5. 新增「05_問題項目逐一審查」分頁', '將所有營業異常、統編誤植、同名多筆、查無登記、反推推測、廠商重疊、缺統編/缺地址、雜訊與負責人/全銜差異彙整為一公司一列，內建「審查狀態」與「住址處理確認」下拉選單方便逐筆審閱。'],
    ['6. 電話與統編純文字保留', '所有統編、郵遞區號、市話與手機以 RAW 文字寫入，避免開頭 0 消失；缺區碼市話已依縣市自動補齊。']
  ];

  const masterHeaders = [
    '匯入代碼', // 0
    '集團代碼', // 1
    '原Excel項次', // 2
    '業主名稱', // 3
    '別稱/附註', // 4
    '身分分類與匯入動作', // 5
    '重疊比對方式', // 6
    '既有合作廠商代碼', // 7
    '既有合作廠商名稱', // 8
    '實體型態', // 9
    '統一編號/身分證', // 10 (yellow if filled/corrected from MOEA)
    '統編來源/狀態', // 11 (yellow if filled/corrected from MOEA)
    '負責人', // 12 (yellow if filled/corrected from MOEA)
    '聯絡人', // 13
    '公司代表號', // 14
    '公司傳真', // 15
    '電子信箱', // 16
    '郵遞區號', // 17
    '聯絡通訊住址', // 18 (原表實際可聯絡地址，白底不覆蓋)
    '公司登記住址(輔助)', // 19 (yellow/green when filled from MOEA, auxiliary only)
    '住址比對狀態', // 20 (orange when DIFFERENT)
    '住址比對註記', // 21 (orange when DIFFERENT)
    '商工查詢狀態', // 22 (yellow when matched by name/website, green when inferred)
    '登記公司全銜', // 23 (yellow/green when differs from raw name)
    '登記統一編號', // 24 (yellow/green when newly filled or corrected)
    '登記負責人', // 25 (yellow/green when differs/filled)
    '登記現況', // 26 (yellow/green when filled from MOEA)
    '登記資本額', // 27 (yellow/green when filled from MOEA)
    '登記資料來源', // 28
    '登記查詢備註', // 29
    '狀態提醒', // 30
    '待確認標記', // 31
    '主檔備註', // 32
    // 完整保留原始 CSV 12 欄（原封不動、永不上色）
    '原始_項次', // 33
    '原始_公司名稱',
    '原始_統一編號',
    '原始_負責人',
    '原始_負責人行動',
    '原始_聯絡人',
    '原始_聯絡人行動',
    '原始_電話1',
    '原始_電話2',
    '原始_傳真',
    '原始_郵遞區號',
    '原始_地址' // 44
  ];

  const masterYellowCols = new Map<number, number[]>();
  const masterGreenCols = new Map<number, number[]>();
  const masterOrangeCols = new Map<number, number[]>();
  const markColor = (color: HighlightColor, colIdx: number, dataRowIdx: number) => {
    const map =
      color === 'GREEN'
        ? masterGreenCols
        : color === 'ORANGE'
        ? masterOrangeCols
        : masterYellowCols;
    const arr = map.get(colIdx) || [];
    arr.push(dataRowIdx + 1); // +1 to skip header row
    map.set(colIdx, arr);
  };

  const masterRows = payload.masters.map((m, rowIdx) => {
    const meta = getMasterDisplayMeta(m);
    const addrCmp = masterAddrCmp.get(m.importKey) || getAddressComparisonMeta(m);
    const c: HighlightColor = meta.isInferred ? 'GREEN' : 'YELLOW';

    if (meta.taxChanged) {
      markColor(c, 10, rowIdx);
      markColor(c, 11, rowIdx);
      markColor(c, 24, rowIdx);
    }
    if (meta.repChanged) {
      markColor(c, 12, rowIdx);
      markColor(c, 25, rowIdx);
    }
    if (meta.hasRegistryAddress) markColor(c, 19, rowIdx);
    if (addrCmp.isDifferent) {
      markColor('ORANGE', 20, rowIdx);
      markColor('ORANGE', 21, rowIdx);
    }
    if (m.registryStatus === 'MATCHED_BY_NAME' || meta.isInferred) markColor(c, 22, rowIdx);
    if (meta.nameDiff) markColor(c, 23, rowIdx);
    if (meta.hasRegistryStatus) markColor(c, 26, rowIdx);
    if (meta.hasRegistryCapital) markColor(c, 27, rowIdx);

    return [
      m.importKey,
      m.groupCode,
      m.origSeq,
      m.name,
      m.aliasOrNote,
      m.roleAction === 'UPGRADE_BOTH'
        ? '與既有合作廠商重疊（升級雙重身分）'
        : '純業主（非我方合作廠商）',
      m.overlapMatchType === 'TAX_EXACT'
        ? '統編完全相符'
        : m.overlapMatchType === 'NAME_ONLY'
        ? '僅名稱相符(待核對)'
        : '',
      m.existingBpCode,
      m.existingVendorName,
      m.entityType === 'COMPANY' ? '公司/機構' : '自然人',
      meta.effectiveTaxId,
      meta.taxStatusLabel,
      meta.effectiveRep,
      m.contactPersonSummary,
      m.companyPhone,
      m.companyFax,
      m.email,
      m.zipCode,
      m.primaryAddress,
      m.registryAddress,
      addrCmp.label,
      addrCmp.note,
      formatRegistryStatusLabel(m.registryStatus),
      m.registryCompanyName,
      m.registryTaxId,
      m.registryRepresentative,
      m.registryBusinessStatus,
      m.registryCapital,
      m.registrySource,
      m.registryNote,
      m.businessStatus === 'CHECK_STATUS' ? '需確認更名/狀態' : '正常',
      m.reviewFlag,
      m.notes,
      m.rawSeq,
      m.rawCompanyName,
      m.rawTaxId,
      m.rawRepresentative,
      m.rawRepMobile,
      m.rawContactPerson,
      m.rawContactMobile,
      m.rawPhone1,
      m.rawPhone2,
      m.rawFax,
      m.rawZip,
      m.rawAddress
    ];
  });

  const masterByKey = new Map(payload.masters.map(m => [m.importKey, m]));
  const addressHeaders = [
    '匯入代碼', // 0
    '業主名稱', // 1
    '據點名稱', // 2
    '地址類型', // 3
    '用途優先序', // 4
    '住址比對註記', // 5
    '郵遞區號', // 6
    '完整地址', // 7
    '專屬電話', // 8
    '專屬傳真', // 9
    '備註' // 10
  ];

  const addressYellowCols = new Map<number, number[]>();
  const addressGreenCols = new Map<number, number[]>();
  const addressOrangeCols = new Map<number, number[]>();
  const pushCell = (map: Map<number, number[]>, colIdx: number, rowIdx: number) => {
    const arr = map.get(colIdx) || [];
    arr.push(rowIdx + 1); // +1 to skip header row
    map.set(colIdx, arr);
  };

  const addressRows = payload.addresses.map((a, rowIdx) => {
    const addrMeta = getAddressTypeMeta(a.addressType);
    const master = masterByKey.get(a.importKey);
    const addrCmp = master ? masterAddrCmp.get(master.importKey) || getAddressComparisonMeta(master) : null;
    const cmpLabel = addrCmp
      ? addrCmp.isDifferent
        ? '住址不同（通訊與登記分開登記）'
        : addrCmp.label
      : '';

    if (a.addressType === 'REGISTERED') {
      const targetMap =
        master?.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP'
          ? addressGreenCols
          : addressYellowCols;
      for (let colIdx = 0; colIdx < addressHeaders.length; colIdx++) {
        if (colIdx === 5 && addrCmp?.isDifferent) continue;
        pushCell(targetMap, colIdx, rowIdx);
      }
    }
    if (addrCmp?.isDifferent) {
      pushCell(addressOrangeCols, 5, rowIdx);
    }

    return [
      a.importKey,
      a.companyName,
      a.branchLabel,
      addrMeta.label,
      addrMeta.priority,
      cmpLabel,
      a.postalCode,
      a.fullAddress,
      a.phone,
      a.fax,
      a.notes
    ];
  });

  const auditHeaders = [
    '審查序號', // 0
    '優先等級', // 1
    '問題類別彙整', // 2
    '匯入代碼', // 3
    '集團代碼', // 4
    '原Excel項次', // 5
    '業主名稱', // 6
    '原表統編 / 登記統編', // 7
    '原表負責人 / 登記負責人', // 8
    '聯絡通訊住址', // 9
    '公司登記住址(輔助)', // 10
    '住址比對狀態', // 11
    '商工查詢狀態', // 12
    '登記現況', // 13
    '問題說明與查證依據', // 14
    '建議處理方式', // 15
    '審查狀態', // 16
    '住址處理確認', // 17
    '審查備註' // 18
  ];

  const auditYellowCols = new Map<number, number[]>();
  const auditGreenCols = new Map<number, number[]>();
  const auditOrangeCols = new Map<number, number[]>();
  const auditRedCols = new Map<number, number[]>();

  const auditRows = auditItems.map((it, rowIdx) => {
    if (it.priorityRank === 1) pushCell(auditRedCols, 1, rowIdx);
    else if (it.priorityRank === 2) pushCell(auditOrangeCols, 1, rowIdx);

    if (it.registryAddress) {
      pushCell(
        it.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP' ? auditGreenCols : auditYellowCols,
        10,
        rowIdx
      );
    }
    if (it.addrIsDifferent) pushCell(auditOrangeCols, 11, rowIdx);
    if (it.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP') pushCell(auditGreenCols, 12, rowIdx);
    else if (it.registryStatus === 'MATCHED_BY_NAME') pushCell(auditYellowCols, 12, rowIdx);

    return [
      it.auditKey,
      it.priority,
      it.tagsLabel,
      it.importKey,
      it.groupCode,
      it.origSeq,
      it.name,
      it.taxCompare,
      it.repCompare,
      it.primaryAddress,
      it.registryAddress,
      it.addrStatusLabel,
      it.registryStatusLabel,
      it.registryBusinessStatus,
      it.detail,
      it.suggestion,
      it.reviewStatus,
      it.addrDecision,
      it.reviewNote
    ];
  });

  const colorHighlights: ColorHighlightRange[] = [
    // Legend rows in 00_清理總覽與說明: row 1=yellow, row 2=green, row 3=orange, row 4=red
    { sheetIndex: 0, colIndex: 0, startRow: 1, endRow: 2, color: 'YELLOW' },
    { sheetIndex: 0, colIndex: 1, startRow: 1, endRow: 2, color: 'YELLOW' },
    { sheetIndex: 0, colIndex: 0, startRow: 2, endRow: 3, color: 'GREEN' },
    { sheetIndex: 0, colIndex: 1, startRow: 2, endRow: 3, color: 'GREEN' },
    { sheetIndex: 0, colIndex: 0, startRow: 3, endRow: 4, color: 'ORANGE' },
    { sheetIndex: 0, colIndex: 1, startRow: 3, endRow: 4, color: 'ORANGE' },
    { sheetIndex: 0, colIndex: 0, startRow: 4, endRow: 5, color: 'RED' },
    { sheetIndex: 0, colIndex: 1, startRow: 4, endRow: 5, color: 'RED' },
    ...mergeColorCoords(1, masterYellowCols, 'YELLOW'),
    ...mergeColorCoords(1, masterGreenCols, 'GREEN'),
    ...mergeColorCoords(1, masterOrangeCols, 'ORANGE'),
    ...mergeColorCoords(2, addressYellowCols, 'YELLOW'),
    ...mergeColorCoords(2, addressGreenCols, 'GREEN'),
    ...mergeColorCoords(2, addressOrangeCols, 'ORANGE'),
    ...mergeColorCoords(5, auditYellowCols, 'YELLOW'),
    ...mergeColorCoords(5, auditGreenCols, 'GREEN'),
    ...mergeColorCoords(5, auditOrangeCols, 'ORANGE'),
    ...mergeColorCoords(5, auditRedCols, 'RED')
  ];

  const contactHeaders = [
    '匯入代碼',
    '業主名稱',
    '姓名',
    '角色分類',
    '職稱',
    '所屬廠區',
    '手機',
    '市話',
    '分機',
    '電子信箱',
    '聯絡備註'
  ];

  const contactRows = payload.contacts.map(c => [
    c.importKey,
    c.companyName,
    c.name,
    c.roleType === 'SALES'
      ? '業務'
      : c.roleType === 'FINANCE'
      ? '會計/帳務'
      : c.roleType === 'ENGINEERING'
      ? '工務/廠長/工程'
      : c.roleType === 'OTHER'
      ? '其他/親屬/代書'
      : '主要窗口',
    c.title,
    c.branchLabel,
    c.mobile,
    c.phone,
    c.extension,
    c.email,
    c.notes
  ]);

  const reviewHeaders = [
    '原Excel項次',
    '匯入代碼',
    '提醒類別',
    '對象名稱',
    '問題說明',
    '建議處理方式',
    '原始資料摘要'
  ];

  const reviewRows = payload.reviews.map(rv => [
    rv.origSeq,
    rv.importKey,
    rv.category,
    rv.companyName,
    rv.detail,
    rv.suggestion,
    rv.rawSnippet
  ]);

  return {
    tabValues: [
      { title: SHEET_TABS[0], values: overviewValues },
      { title: SHEET_TABS[1], values: [masterHeaders, ...masterRows] },
      { title: SHEET_TABS[2], values: [addressHeaders, ...addressRows] },
      { title: SHEET_TABS[3], values: [contactHeaders, ...contactRows] },
      { title: SHEET_TABS[4], values: [reviewHeaders, ...reviewRows] },
      { title: SHEET_TABS[5], values: [auditHeaders, ...auditRows] }
    ],
    colorHighlights,
    auditRowCount: auditItems.length
  };
}

export async function createCustomerStagingSpreadsheet(
  accessToken: string,
  title: string,
  payload: CustomerStagingPayload
): Promise<CreatedSpreadsheetResult> {
  const { tabValues, colorHighlights, auditRowCount } = buildStagingSheetValues(payload);

  // 1. Create spreadsheet with 6 tabs and frozen header rows
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      properties: {
        title,
        locale: 'zh_TW'
      },
      sheets: tabValues.map((tab, idx) => ({
        properties: {
          sheetId: idx + 1,
          title: tab.title,
          index: idx,
          gridProperties: {
            rowCount: Math.max(tab.values.length + 20, 50),
            columnCount: Math.max((tab.values[0]?.length || 1) + 2, 10),
            frozenRowCount: idx === 0 ? 0 : 1
          }
        }
      }))
    })
  });

  if (createRes.status === 401) {
    cachedAccessToken = null;
    throw new SheetsApiAuthError();
  }
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`建立 Google 試算表失敗 (${createRes.status})：${errText}`);
  }

  const created = await createRes.json();
  const spreadsheetId: string = created.spreadsheetId;
  const spreadsheetUrl: string = created.spreadsheetUrl;

  // 2. Write all sheet values as RAW strings to preserve leading zeros
  const batchValuesRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: tabValues.map(tab => ({
          range: `'${tab.title}'!A1`,
          values: tab.values
        }))
      })
    }
  );

  if (batchValuesRes.status === 401) {
    cachedAccessToken = null;
    throw new SheetsApiAuthError();
  }
  if (!batchValuesRes.ok) {
    const errText = await batchValuesRes.text();
    throw new Error(`寫入試算表資料失敗 (${batchValuesRes.status})：${errText}`);
  }

  // 3. Apply clean header styling & basic filters
  const formatRequests = tabValues.flatMap((tab, idx) => {
    const sheetId = idx + 1;
    const colCount = tab.values[0]?.length || 1;
    const reqs: Record<string, unknown>[] = [
      {
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: colCount
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.118, green: 0.161, blue: 0.231 },
              textFormat: {
                foregroundColor: { red: 1, green: 1, blue: 1 },
                bold: true,
                fontSize: 10
              },
              verticalAlignment: 'MIDDLE',
              wrapStrategy: 'WRAP'
            }
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment,wrapStrategy)'
        }
      },
      {
        autoResizeDimensions: {
          dimensions: {
            sheetId,
            dimension: 'COLUMNS',
            startIndex: 0,
            endIndex: colCount
          }
        }
      }
    ];
    if (idx > 0) {
      reqs.push({
        setBasicFilter: {
          filter: {
            range: {
              sheetId,
              startRowIndex: 0,
              endRowIndex: tab.values.length,
              startColumnIndex: 0,
              endColumnIndex: colCount
            }
          }
        }
      });
    }
    return reqs;
  });

  // Add interactive review dropdowns on 05_問題項目逐一審查 (sheetId = 6)
  if (auditRowCount > 0) {
    formatRequests.push(
      {
        setDataValidation: {
          range: {
            sheetId: 6,
            startRowIndex: 1,
            endRowIndex: auditRowCount + 1,
            startColumnIndex: 16,
            endColumnIndex: 17
          },
          rule: {
            condition: {
              type: 'ONE_OF_LIST',
              values: [
                { userEnteredValue: '待審查' },
                { userEnteredValue: '確認無誤' },
                { userEnteredValue: '需修改' },
                { userEnteredValue: '暫緩保留' },
                { userEnteredValue: '排除不匯入' }
              ]
            },
            showCustomUi: true,
            strict: false
          }
        }
      },
      {
        setDataValidation: {
          range: {
            sheetId: 6,
            startRowIndex: 1,
            endRowIndex: auditRowCount + 1,
            startColumnIndex: 17,
            endColumnIndex: 18
          },
          rule: {
            condition: {
              type: 'ONE_OF_LIST',
              values: [
                { userEnteredValue: '兩筆皆保留(通訊優先)' },
                { userEnteredValue: '改以登記住址為主' },
                { userEnteredValue: '僅留通訊住址' },
                { userEnteredValue: '待現場確認' }
              ]
            },
            showCustomUi: true,
            strict: false
          }
        }
      }
    );
  }

  // Apply yellow (direct MOEA), green (reverse-inferred), orange (address diff / medium), red (high priority) background highlights
  const getBgColor = (color: HighlightColor) => {
    switch (color) {
      case 'GREEN':
        return GREEN_BG;
      case 'ORANGE':
        return ORANGE_BG;
      case 'RED':
        return RED_BG;
      default:
        return YELLOW_BG;
    }
  };

  const colorRequests: Record<string, unknown>[] = colorHighlights.map(h => ({
    repeatCell: {
      range: {
        sheetId: h.sheetIndex + 1,
        startRowIndex: h.startRow,
        endRowIndex: h.endRow,
        startColumnIndex: h.colIndex,
        endColumnIndex: h.colIndex + 1
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: getBgColor(h.color)
        }
      },
      fields: 'userEnteredFormat.backgroundColor'
    }
  }));

  const formatRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ requests: formatRequests })
    }
  );
  if (formatRes.status === 401) {
    cachedAccessToken = null;
    throw new SheetsApiAuthError();
  }
  if (!formatRes.ok) {
    const errText = await formatRes.text();
    throw new Error(`套用試算表版面格式失敗 (${formatRes.status})：${errText}`);
  }

  const CHUNK_SIZE = 400;
  for (let i = 0; i < colorRequests.length; i += CHUNK_SIZE) {
    const chunk = colorRequests.slice(i, i + CHUNK_SIZE);
    const colorRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ requests: chunk })
      }
    );
    if (colorRes.status === 401) {
      cachedAccessToken = null;
      throw new SheetsApiAuthError();
    }
    if (!colorRes.ok) {
      const errText = await colorRes.text();
      throw new Error(`套用底色標記格式失敗 (${colorRes.status})：${errText}`);
    }
  }

  return { spreadsheetId, spreadsheetUrl, title };
}
