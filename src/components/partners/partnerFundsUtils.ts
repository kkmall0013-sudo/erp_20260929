import {
  AccountReceivable,
  ArCollectionRecord,
  BankCheck,
  BusinessPartner,
  ModuleKey,
  PartnerChequeRecord,
  PaymentRecord,
  ProjectAdvanceReceipt,
} from '../../types/erp';

export interface PartnerFundsAccess {
  canReadAp: boolean;
  canReadAr: boolean;
  canReadChecks: boolean;
  canViewPartnerFunds: boolean;
  canEditFinance: boolean;
}

/**
 * 統一判斷「商業夥伴／聯絡明細 - 資金往來」之雙層權限：
 * 1. canViewPartnerFunds：須具備財務收支或票據任一模組之唯讀（含）以上權限才可看見；一般員工完全隱藏。
 * 2. canEditFinance：須具備任一財務收支模組之寫入／核准權限（會計、出納、老闆、超管）才顯示「前往財務收支處理」入口；
 *    純唯讀查帳／廠長人員僅可查閱，不提供跳轉財務異動入口。
 */
export function resolvePartnerFundsAccess(params: {
  isSuperadmin: boolean;
  isBoss: boolean;
  can: (moduleKey: ModuleKey, action: 'read' | 'write' | 'approve' | 'export') => boolean;
}): PartnerFundsAccess {
  const { isSuperadmin, isBoss, can } = params;
  const canReadAp = isSuperadmin || isBoss || can('FINANCE_AP', 'read');
  const canReadAr = isSuperadmin || isBoss || can('FINANCE_AR', 'read');
  const canReadChecks = isSuperadmin || isBoss || can('BANK_CHECKS', 'read');
  const canViewPartnerFunds = canReadAp || canReadAr || canReadChecks;

  const canEditFinance =
    isSuperadmin ||
    isBoss ||
    can('FINANCE_AP', 'write') ||
    can('FINANCE_AP', 'approve') ||
    can('FINANCE_AR', 'write') ||
    can('FINANCE_AR', 'approve') ||
    can('BANK_CHECKS', 'write') ||
    can('BANK_CHECKS', 'approve');

  return {
    canReadAp,
    canReadAr,
    canReadChecks,
    canViewPartnerFunds,
    canEditFinance,
  };
}

export type PartnerFundDirection = 'RECEIPT' | 'PAYMENT';
export type PartnerFundMethod = 'TT' | 'CHECK' | 'CASH';

export interface PartnerFundTransaction {
  id: string;
  partnerId: string;
  entityName: string;
  direction: PartnerFundDirection;
  method: PartnerFundMethod;
  date: string; // 交易日期／入帳日／到期日
  dueDate?: string; // 支票到期日
  amount: number;
  bankLabel: string;
  referenceNo: string; // 付款單號 / 請款單號 / 支票號碼
  statusLabel: string;
  statusTone: 'EMERALD' | 'AMBER' | 'ROSE' | 'SLATE' | 'BLUE';
  notes?: string;
  linkedBankCheck?: BankCheck;
}

export interface PartnerFundsSummary {
  transactions: PartnerFundTransaction[];
  totalReceivedCleared: number;
  totalPaidCleared: number;
  pendingReceivableChecks: number;
  pendingPayableChecks: number;
}

export function buildPartnerFundStatusMeta(
  chkStatus: BankCheck['status'],
  direction: PartnerFundDirection
): { label: string; tone: PartnerFundTransaction['statusTone'] } {
  switch (chkStatus) {
    case 'CLEARED':
      return {
        label: direction === 'RECEIPT' ? '支票已兌現入帳' : '支票已兌現扣款',
        tone: 'EMERALD',
      };
    case 'DEPOSITED':
      return { label: '支票已存入託收', tone: 'BLUE' };
    case 'BOUNCED':
      return { label: '退票跳票', tone: 'ROSE' };
    case 'VOIDED':
      return { label: '已作廢', tone: 'SLATE' };
    case 'ISSUED':
    default:
      return {
        label: direction === 'RECEIPT' ? '收票未到期 (託收中)' : '開票未到期 (待兌現)',
        tone: 'AMBER',
      };
  }
}

export function mapBankCheckToPartnerChequeRecord(
  chk: BankCheck,
  partnerId: string
): PartnerChequeRecord {
  const dir: PartnerChequeRecord['direction'] =
    chk.type === 'RECEIVABLE' ? 'RECEIPT' : 'PAYMENT';
  const mappedStatus: PartnerChequeRecord['status'] =
    chk.status === 'CLEARED'
      ? 'CLEARED'
      : chk.status === 'DEPOSITED'
      ? 'DEPOSITED'
      : chk.status === 'BOUNCED'
      ? 'BOUNCED'
      : chk.status === 'VOIDED'
      ? 'VOIDED'
      : dir === 'RECEIPT'
      ? 'RECEIVED'
      : 'ISSUED';

  return {
    id: chk.id,
    partnerId,
    direction: dir,
    bankCode: chk.bankCode || '',
    bankName: chk.bankName || chk.drawerBank || '',
    branchName: chk.branchName || '',
    accountNumber: chk.accountNumber || '',
    checkNumber: chk.checkNumber,
    issueDate: chk.issueDate,
    dueDate: chk.dueDate,
    amount: chk.amount,
    payeeName: chk.payeeName || (dir === 'RECEIPT' ? '本公司' : chk.counterpartyName),
    isCrossed: chk.isCrossed,
    isNonNegotiable: Boolean(chk.isNonNegotiable ?? true),
    chequeFiles: chk.chequeFiles || [],
    status: mappedStatus,
    notes: chk.notes || chk.voidReason,
    createdAt: chk.issueDate,
    updatedAt: chk.actualClearanceDate || chk.dueDate,
  };
}

/**
 * 依據財務收支模組正式單據，彙整每位商業夥伴（或整個關聯體系）的唯讀資金往來總覽
 * 單一來源 (SSoT)：僅讀取 fin_payment_records, fin_ar_collections, fin_project_advances, bank_checks
 */
export function computePartnerFundsMap(params: {
  partners: BusinessPartner[];
  payments: PaymentRecord[];
  arList: AccountReceivable[];
  arCollections: ArCollectionRecord[];
  projectAdvances: ProjectAdvanceReceipt[];
  bankChecks: BankCheck[];
  access?: {
    includeAp?: boolean;
    includeAr?: boolean;
    includeChecks?: boolean;
  };
}): Map<string, PartnerFundTransaction[]> {
  const { partners, payments, arList, arCollections, projectAdvances, bankChecks } = params;
  const includeAp = params.access?.includeAp ?? true;
  const includeAr = params.access?.includeAr ?? true;
  const includeChecks = params.access?.includeChecks ?? true;

  const map = new Map<string, PartnerFundTransaction[]>();
  if (!includeAp && !includeAr && !includeChecks) return map;

  const pushTx = (partnerId: string, tx: PartnerFundTransaction) => {
    if (!partnerId) return;
    const list = map.get(partnerId) || [];
    list.push(tx);
    map.set(partnerId, list);
  };

  const partnerNameMap = new Map<string, string>();
  const partnerById = new Map<string, BusinessPartner>();
  const partnerByExactName = new Map<string, string>();
  partners.forEach(p => {
    partnerNameMap.set(p.id, p.name);
    partnerById.set(p.id, p);
    if (p.name) partnerByExactName.set(p.name.trim(), p.id);
  });

  const checkByPaymentId = new Map<string, BankCheck>();
  bankChecks.forEach(chk => {
    if (chk.paymentId) checkByPaymentId.set(chk.paymentId, chk);
  });

  const arById = new Map<string, AccountReceivable>();
  arList.forEach(ar => arById.set(ar.id, ar));

  const seenCheckIds = new Set<string>();

  // 1. 應付付款單 (匯款 / 開票 / 現金)
  if (includeAp || includeChecks) {
    payments.forEach(pay => {
      const resolvedPartnerId =
        pay.partnerId || (pay.partnerName ? partnerByExactName.get(pay.partnerName.trim()) || '' : '');
      if (!resolvedPartnerId || !partnerById.has(resolvedPartnerId)) return;

      const linkedCheck =
        pay.paymentMethod === 'CHECK' ? checkByPaymentId.get(pay.id) : undefined;
      if (linkedCheck) seenCheckIds.add(linkedCheck.id);

      const method: PartnerFundMethod =
        pay.paymentMethod === 'CHECK' ? 'CHECK' : pay.paymentMethod === 'CASH' ? 'CASH' : 'TT';

      let statusLabel = pay.status === 'VOIDED' ? '已作廢' : method === 'CASH' ? '已現金支付' : '已匯出放款';
      let statusTone: PartnerFundTransaction['statusTone'] =
        pay.status === 'VOIDED' ? 'SLATE' : 'EMERALD';

      if (linkedCheck) {
        const meta = buildPartnerFundStatusMeta(linkedCheck.status, 'PAYMENT');
        statusLabel = meta.label;
        statusTone = meta.tone;
      }

      const apNumbers = (pay.lineItems || [])
        .map(l => l.sourceNumber)
        .filter(Boolean)
        .join(', ');

      pushTx(resolvedPartnerId, {
        id: `FUND-PAY-${pay.id}`,
        partnerId: resolvedPartnerId,
        entityName: partnerNameMap.get(resolvedPartnerId) || pay.partnerName || '',
        direction: 'PAYMENT',
        method,
        date: pay.postingDate || pay.documentDate,
        dueDate: linkedCheck?.dueDate,
        amount: Number(pay.totalAmount || 0),
        bankLabel:
          linkedCheck
            ? [linkedCheck.bankName, linkedCheck.branchName].filter(Boolean).join(' ')
            : pay.bankAccountName || (method === 'CASH' ? '公司現金櫃檯' : '公司銀行戶'),
        referenceNo: linkedCheck ? `${linkedCheck.checkNumber} (${pay.paymentNo})` : pay.paymentNo,
        statusLabel,
        statusTone,
        notes: [apNumbers ? `對帳單：${apNumbers}` : '', pay.notes || ''].filter(Boolean).join(' · '),
        linkedBankCheck: linkedCheck,
      });
    });
  }

  // 2. 應收收款單 (業主匯款 / 收票 / 現金)
  if (includeAr || includeChecks) {
    arCollections.forEach(col => {
      const ar = arById.get(col.arId);
      if (!ar) return;
      const resolvedPartnerId =
        ar.customerId && partnerById.has(ar.customerId)
          ? ar.customerId
          : partnerByExactName.get((ar.customerName || '').trim()) || '';
      if (!resolvedPartnerId) return;

      const linkedCheck =
        col.collectionMethod === 'CHECK' ? checkByPaymentId.get(col.id) : undefined;
      if (linkedCheck) seenCheckIds.add(linkedCheck.id);

      const method: PartnerFundMethod =
        col.collectionMethod === 'CHECK' ? 'CHECK' : col.collectionMethod === 'CASH' ? 'CASH' : 'TT';

      let statusLabel =
        col.status === 'VOIDED'
          ? '已作廢'
          : col.status === 'BOUNCED'
          ? '退票跳票'
          : col.status === 'PENDING_CLEARANCE'
          ? '支票待兌現'
          : method === 'CASH'
          ? '已收現金入庫'
          : '已收款入帳';
      let statusTone: PartnerFundTransaction['statusTone'] =
        col.status === 'VOIDED'
          ? 'SLATE'
          : col.status === 'BOUNCED'
          ? 'ROSE'
          : col.status === 'PENDING_CLEARANCE'
          ? 'AMBER'
          : 'EMERALD';

      if (linkedCheck) {
        const meta = buildPartnerFundStatusMeta(linkedCheck.status, 'RECEIPT');
        statusLabel = meta.label;
        statusTone = meta.tone;
      }

      const bankStr =
        linkedCheck
          ? [linkedCheck.bankName, linkedCheck.branchName].filter(Boolean).join(' ')
          : [col.drawerBank, col.drawerBranch].filter(Boolean).join(' ') ||
            col.bankAccountName ||
            (method === 'CASH' ? '現金櫃檯' : '公司收款戶');

      pushTx(resolvedPartnerId, {
        id: `FUND-ARC-${col.id}`,
        partnerId: resolvedPartnerId,
        entityName: partnerNameMap.get(resolvedPartnerId) || ar.customerName || '',
        direction: 'RECEIPT',
        method,
        date: col.receivedDate,
        dueDate: linkedCheck?.dueDate || col.checkDueDate,
        amount: Number(col.netReceivedAmount || col.amount || 0),
        bankLabel: bankStr,
        referenceNo: linkedCheck
          ? `${linkedCheck.checkNumber} (${ar.arNumber})`
          : col.arNumber || ar.arNumber,
        statusLabel,
        statusTone,
        notes: [ar.projectName || '', col.notes || ''].filter(Boolean).join(' · '),
        linkedBankCheck: linkedCheck,
      });
    });

    // 3. 案場貸款／預收款直入
    projectAdvances.forEach(adv => {
      const resolvedPartnerId =
        adv.customerId && partnerById.has(adv.customerId)
          ? adv.customerId
          : partnerByExactName.get((adv.customerName || '').trim()) || '';
      if (!resolvedPartnerId) return;

      const method: PartnerFundMethod =
        adv.collectionMethod === 'CHECK' ? 'CHECK' : adv.collectionMethod === 'CASH' ? 'CASH' : 'TT';

      pushTx(resolvedPartnerId, {
        id: `FUND-ADV-${adv.id}`,
        partnerId: resolvedPartnerId,
        entityName: partnerNameMap.get(resolvedPartnerId) || adv.customerName || '',
        direction: 'RECEIPT',
        method,
        date: adv.receivedDate,
        amount: Number(adv.amount || 0),
        bankLabel: adv.bankAccountName || (method === 'CASH' ? '現金' : '收款戶'),
        referenceNo: adv.sourceCheckNumber || adv.id,
        statusLabel: '案場預收 / 貸款入帳',
        statusTone: 'BLUE',
        notes: [adv.projectName || '', adv.notes || ''].filter(Boolean).join(' · '),
      });
    });
  }

  // 4. 票據雷達中獨立存在（無 paymentId 關聯到上面兩項）之支票紀錄
  bankChecks.forEach(chk => {
    if (seenCheckIds.has(chk.id)) return;
    const dir: PartnerFundDirection = chk.type === 'RECEIVABLE' ? 'RECEIPT' : 'PAYMENT';
    if (dir === 'PAYMENT' && !includeAp && !includeChecks) return;
    if (dir === 'RECEIPT' && !includeAr && !includeChecks) return;

    let resolvedPartnerId = '';
    if (chk.reconciledArId) {
      const ar = arById.get(chk.reconciledArId);
      if (ar?.customerId && partnerById.has(ar.customerId)) resolvedPartnerId = ar.customerId;
    }
    if (!resolvedPartnerId && chk.counterpartyName) {
      const cleanName = chk.counterpartyName.trim();
      resolvedPartnerId = partnerByExactName.get(cleanName) || '';
      if (!resolvedPartnerId) {
        const fuzzy = partners.find(
          p => p.name.includes(cleanName) || cleanName.includes(p.name)
        );
        if (fuzzy) resolvedPartnerId = fuzzy.id;
      }
    }
    if (!resolvedPartnerId) return;

    const meta = buildPartnerFundStatusMeta(chk.status, dir);

    pushTx(resolvedPartnerId, {
      id: `FUND-CHK-${chk.id}`,
      partnerId: resolvedPartnerId,
      entityName: partnerNameMap.get(resolvedPartnerId) || chk.counterpartyName,
      direction: dir,
      method: 'CHECK',
      date: chk.issueDate || chk.dueDate,
      dueDate: chk.dueDate,
      amount: Number(chk.amount || 0),
      bankLabel: [chk.bankName, chk.branchName].filter(Boolean).join(' '),
      referenceNo: chk.checkNumber,
      statusLabel: meta.label,
      statusTone: meta.tone,
      notes: chk.notes || chk.voidReason,
      linkedBankCheck: chk,
    });
  });

  // 依日期新到舊排序
  map.forEach((list, k) => {
    list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    map.set(k, list);
  });

  return map;
}

export function summarizePartnerFunds(transactions: PartnerFundTransaction[]): PartnerFundsSummary {
  let totalReceivedCleared = 0;
  let totalPaidCleared = 0;
  let pendingReceivableChecks = 0;
  let pendingPayableChecks = 0;

  transactions.forEach(tx => {
    if (tx.statusTone === 'SLATE' || tx.statusTone === 'ROSE') return; // 作廢／退票不計入有效往來
    if (tx.method === 'CHECK' && tx.linkedBankCheck?.status !== 'CLEARED') {
      if (tx.direction === 'RECEIPT') pendingReceivableChecks += tx.amount;
      else pendingPayableChecks += tx.amount;
    } else if (tx.statusTone === 'AMBER') {
      if (tx.direction === 'RECEIPT') pendingReceivableChecks += tx.amount;
      else pendingPayableChecks += tx.amount;
    } else {
      if (tx.direction === 'RECEIPT') totalReceivedCleared += tx.amount;
      else totalPaidCleared += tx.amount;
    }
  });

  return {
    transactions,
    totalReceivedCleared,
    totalPaidCleared,
    pendingReceivableChecks,
    pendingPayableChecks,
  };
}
