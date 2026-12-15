import type {
  AgingBucketSummary,
  BottleneckAlertItem,
  CashRadarBucket,
  CommandCenterSnapshot,
  DashboardSummaryStats,
  ProjectProfitHealthRow
} from '../../types/erp';
import { formatLocalDateIso, getDbInstance } from '../core/dbContext';
import { getAllAccountsPayable, getAllApReconciliations } from './apReconciliationRepository';
import { getAllAccountsReceivable } from './arRepository';
import { getAllCompanies, getAllCompanyBankAccounts } from './companyRepository';
import { getAllInboundReceipts } from './inboundRepository';
import { getAllBusinessPartners } from './partnerRepository';
import { getAllBankChecks } from './paymentAndCheckRepository';
import { getAllProjects } from './projectRepository';
import { getAllSubcontractChangeOrders, getAllSubcontracts } from './subcontractRepository';
import { getAllValuations } from './subcontractValuationRepository';
import { getAllProjectAdvances, getAllSuspenseReceipts } from './treasuryPoolRepository';
import { computeReceiptBillingAmounts } from './inboundCostAndAutoHelper';

function daysBetweenYmd(fromYmd: string, toYmd: string): number {
  const d1 = new Date(`${fromYmd.slice(0, 10)}T00:00:00`);
  const d2 = new Date(`${toYmd.slice(0, 10)}T00:00:00`);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return 0;
  return Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
}

function isBossPrivateBank(b: { isVirtualAccount?: boolean; companyId: string }): boolean {
  return Boolean(b.isVirtualAccount) || b.companyId === 'BOSS-01';
}

function scopeMatches(entityCompanyId: string | undefined, companyScope: string): boolean {
  if (!companyScope || companyScope === 'ALL' || companyScope === 'GRP-01') return true;
  return entityCompanyId === companyScope;
}

// ============================================================================
// Phase 10 營運戰情指揮中心 (100% 唯讀 BI 聚合運算引擎)
// ============================================================================
export function getCommandCenterSnapshot(options: {
  companyScope: string;
  viewMode: 'MANAGEMENT' | 'TAX';
  includeBossPrivate: boolean;
}): CommandCenterSnapshot {
  const { companyScope, viewMode, includeBossPrivate } = options;
  const today = formatLocalDateIso();

  const companies = getAllCompanies();
  const bossCompanyIds = new Set(companies.filter(c => c.entityType === 'PERSONAL').map(c => c.id));
  bossCompanyIds.add('BOSS-01');

  const bankAccounts = getAllCompanyBankAccounts().filter(b => b.status === 'ACTIVE');
  const visibleBanks = bankAccounts.filter(b => {
    const isBossAcc = isBossPrivateBank(b) || bossCompanyIds.has(b.companyId);
    if (isBossAcc && !includeBossPrivate) return false;
    return isBossAcc ? includeBossPrivate && (companyScope === 'ALL' || companyScope === 'GRP-01' || companyScope === b.companyId) : scopeMatches(b.companyId, companyScope);
  });

  const bankLiquidityTotal = visibleBanks
    .filter(b => !isBossPrivateBank(b) && !bossCompanyIds.has(b.companyId))
    .reduce((s, b) => s + Number(b.currentBalance || 0), 0);
  const bossPrivateTotal = includeBossPrivate
    ? visibleBanks
        .filter(b => isBossPrivateBank(b) || bossCompanyIds.has(b.companyId))
        .reduce((s, b) => s + Number(b.currentBalance || 0), 0)
    : 0;

  // 軟隔離專案預收款／銀行先撥款 (須在資金雷達以警戒線標註，不可當無負擔自由資金)
  const advances = getAllProjectAdvances().filter(a => scopeMatches(a.companyId, companyScope));
  const softIsolatedAdvancesTotal = advances.reduce((s, a) => s + Number(a.amount || 0), 0);

  const suspenses = getAllSuspenseReceipts().filter(s => !s.isAllocated && scopeMatches(s.companyId, companyScope));
  const suspensePoolTotal = suspenses.reduce((s, x) => s + Number(x.remainingAmount ?? x.amount ?? 0), 0);

  // AR 應收帳款 (排除 VOIDED/COLLECTED；TAX 視角僅納入有發票單據)
  const allArs = getAllAccountsReceivable().filter(
    ar =>
      (ar.status === 'OPEN' || ar.status === 'PARTIAL') &&
      scopeMatches(ar.companyId, companyScope) &&
      (viewMode === 'MANAGEMENT' || ar.hasInvoice !== false)
  );
  const arOpenTotal = allArs.reduce((s, ar) => s + Number(ar.remainingAmount || 0), 0);

  // AP 應付帳款（去重聯集：以 ap_reconciliations APPROVED 為主 + 尚未歸屬於 ap_reconciliations 的 accounts_payable）
  const approvedRecs = getAllApReconciliations().filter(
    r =>
      r.status === 'APPROVED' &&
      !r.isDeleted &&
      (viewMode === 'MANAGEMENT' || r.hasInvoice !== false)
  );

  interface ApDueEntry {
    id: string;
    label: string;
    dueDate: string;
    amount: number;
    companyId: string;
  }
  const apEntries: ApDueEntry[] = [];
  const recIdSet = new Set<string>();
  for (const r of approvedRecs) {
    recIdSet.add(r.id);
    const activeSplits = (r.invoiceSplits || []).filter(s => s.status !== 'VOIDED');
    const payableSplits = activeSplits.filter(s => s.splitMode !== 'PARTNER_DIRECT' && s.status === 'APPROVED');
    if (activeSplits.length > 0) {
      for (const sp of payableSplits) {
        if (!scopeMatches(sp.buyerCompanyId, companyScope)) continue;
        if (viewMode === 'TAX' && !sp.hasInvoice) continue;
        apEntries.push({
          id: sp.id,
          label: `${r.vendorName || r.vendorId} (${r.reconciliationNumber})`,
          dueDate: r.paymentDueDate || today,
          amount: Number(sp.totalAmount || 0),
          companyId: sp.buyerCompanyId,
        });
      }
    } else if (scopeMatches(r.companyId, companyScope) && Number(r.netPayableAmount || 0) > 0) {
      apEntries.push({
        id: r.id,
        label: `${r.vendorName || r.vendorId} (${r.reconciliationNumber})`,
        dueDate: r.paymentDueDate || today,
        amount: Number(r.netPayableAmount || 0),
        companyId: r.companyId,
      });
    }
  }

  const standaloneAps = getAllAccountsPayable().filter(
    ap =>
      (ap.status === 'OPEN' || ap.status === 'PARTIAL') &&
      !recIdSet.has(ap.sourceId) &&
      scopeMatches(ap.companyId, companyScope) &&
      (viewMode === 'MANAGEMENT' || Boolean(ap.invoiceNumber))
  );
  for (const ap of standaloneAps) {
    apEntries.push({
      id: ap.id,
      label: `${ap.vendorName} (${ap.apNumber})`,
      dueDate: ap.dueDate || today,
      amount: Number(ap.remainingAmount || 0),
      companyId: ap.companyId,
    });
  }
  const apOpenTotal = apEntries.reduce((s, e) => s + e.amount, 0);

  // 未兌現支票 (黃燈 ISSUED / DEPOSITED)
  const checks = getAllBankChecks().filter(c => scopeMatches(c.companyId, companyScope));
  const issuedPayableChecks = checks.filter(c => c.type === 'PAYABLE' && c.status === 'ISSUED');
  const issuedReceivableChecks = checks.filter(c => c.type === 'RECEIVABLE' && (c.status === 'ISSUED' || c.status === 'DEPOSITED'));
  const unclearedPayableChecks = issuedPayableChecks.reduce((s, c) => s + Number(c.amount || 0), 0);
  const unclearedReceivableChecks = issuedReceivableChecks.reduce((s, c) => s + Number(c.amount || 0), 0);

  // 進貨暫估未請款 (GR/IR：POSTED 且 PENDING_BILLING)
  const inboundReceipts = getAllInboundReceipts().filter(
    r => !r.isDeleted && r.status === 'POSTED' && scopeMatches(r.companyId === 'UNASSIGNED' && companyScope !== 'ALL' ? companyScope : r.companyId, companyScope)
  );
  const unbilledInbounds = inboundReceipts.filter(r => r.billingStatus === 'PENDING_BILLING');
  const grIrUnbilledTotal = unbilledInbounds.reduce((s, r) => s + computeReceiptBillingAmounts(r).selfPayableAmount, 0);

  // 分包與估驗
  const subcontracts = getAllSubcontracts().filter(s => scopeMatches(s.companyId, companyScope));
  const valuations = getAllValuations().filter(v => v.status !== 'VOIDED' && scopeMatches(v.companyId, companyScope));
  const changeOrders = getAllSubcontractChangeOrders().filter(co => co.status === 'PENDING');
  const subIdsInScope = new Set(subcontracts.map(s => s.id));
  const pendingCoTotal = changeOrders
    .filter(co => subIdsInScope.has(co.subcontractId))
    .reduce((s, co) => s + (co.itemType === 'DEDUCTION' ? -co.amount : co.amount), 0);

  const retentionHeldTotal = valuations
    .filter(v => v.status === 'APPROVED' || v.status === 'POSTED')
    .reduce((s, v) => s + Number(v.retentionDeductionAmount || 0), 0);

  // 90 天資金雷達 Bucket (逾期 + 0~15 + 16~30 + 31~60 + 61~90)
  const bucketDefs: { key: CashRadarBucket['key']; label: string; min: number; max: number }[] = [
    { key: 'OVERDUE', label: '已到期 / 逾期', min: -99999, max: -1 },
    { key: '0_15', label: '未來 0–15 天', min: 0, max: 15 },
    { key: '16_30', label: '未來 16–30 天', min: 16, max: 30 },
    { key: '31_60', label: '未來 31–60 天', min: 31, max: 60 },
    { key: '61_90', label: '未來 61–90 天', min: 61, max: 90 },
  ];

  const baseLiquidity = bankLiquidityTotal + bossPrivateTotal;
  let runningBalance = baseLiquidity;
  const radarBuckets: CashRadarBucket[] = bucketDefs.map(def => {
    const inRange = (ymd?: string) => {
      const diff = daysBetweenYmd(today, ymd || today);
      return diff >= def.min && diff <= def.max;
    };
    const arInflow =
      allArs.filter(ar => inRange(ar.dueDate)).reduce((s, ar) => s + Number(ar.remainingAmount || 0), 0) +
      issuedReceivableChecks.filter(c => inRange(c.expectedClearanceDate || c.dueDate)).reduce((s, c) => s + Number(c.amount || 0), 0);
    const apOutflow = apEntries.filter(a => inRange(a.dueDate)).reduce((s, a) => s + a.amount, 0);
    const checkOutflow = issuedPayableChecks
      .filter(c => inRange(c.expectedClearanceDate || c.dueDate))
      .reduce((s, c) => s + Number(c.amount || 0), 0);
    const netDelta = arInflow - apOutflow - checkOutflow;
    runningBalance += netDelta;
    return {
      key: def.key,
      label: def.label,
      arInflow,
      apOutflow,
      checkOutflow,
      netDelta,
      projectedEndBalance: runningBalance,
    };
  });

  // 案場獲利、執行率與 GR/IR 暫估追蹤表
  const projects = getAllProjects().filter(p => !p.isDeleted && scopeMatches(p.companyId, companyScope));
  const projectHealthRows: ProjectProfitHealthRow[] = projects.map(p => {
    const pSubs = subcontracts.filter(s => s.projectId === p.id && s.status !== 'TERMINATED');
    const subcontractCommitted = pSubs.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
    const pVals = valuations.filter(v => v.projectId === p.id && ['APPROVED', 'POSTED'].includes(v.status));
    const subcontractValuated = pVals.reduce((s, v) => s + Number(v.grossAmount || 0), 0);
    const subcontractRetentionHeld = pVals.reduce((s, v) => s + Number(v.retentionDeductionAmount || 0), 0);

    // 該案場之進貨暫估未請款金額 (支援明細級 projectId 分攤)
    let grIrUnbilledCost = 0;
    for (const r of unbilledInbounds) {
      const items = r.items || [];
      if (items.length > 0) {
        for (const it of items) {
          if (it.billingOwnership === 'PARTNER_DIRECT') continue;
          const effPrj = it.projectId || r.projectId;
          if (effPrj === p.id) grIrUnbilledCost += Math.round(Number(it.lineTotal || 0));
        }
      } else if (r.projectId === p.id) {
        grIrUnbilledCost += Number(r.totalAmount || 0);
      }
    }

    const pArs = getAllAccountsReceivable().filter(a => a.projectId === p.id && a.status !== 'VOIDED');
    const arBilledTotal = pArs.reduce((s, a) => s + Number(a.amount || 0), 0);
    const arCollectedTotal = pArs.reduce((s, a) => s + Number(a.appliedAmount || 0), 0);

    const pSubIds = new Set(pSubs.map(s => s.id));
    const pPendingCo = changeOrders
      .filter(co => pSubIds.has(co.subcontractId))
      .reduce((s, co) => s + (co.itemType === 'DEDUCTION' ? -co.amount : co.amount), 0);

    const contractAmt = Number(p.contractAmount || 0);
    const budgetAmt = Number(p.budgetAmount || 0);
    const actualCost = Number(p.actualCost || 0);
    const effectiveCost = actualCost + grIrUnbilledCost;
    // 防除零：合約為 0 時回傳 null，UI 顯示 0.00% 佔位符號
    const estimatedMarginPct =
      contractAmt > 0 ? Number((((contractAmt - effectiveCost) / contractAmt) * 100).toFixed(2)) : null;
    const costExecutionPct =
      budgetAmt > 0 ? Number(((effectiveCost / budgetAmt) * 100).toFixed(1)) : 0;

    return {
      projectId: p.id,
      projectCode: p.projectCode,
      projectName: p.name,
      companyId: p.companyId || 'COMP-01',
      status: p.status,
      contractAmount: contractAmt,
      budgetAmount: budgetAmt,
      committedCost: Math.max(Number(p.committedCost || 0), subcontractCommitted),
      actualCost,
      grIrUnbilledCost,
      subcontractCommitted,
      subcontractValuated,
      subcontractRetentionHeld,
      arBilledTotal,
      arCollectedTotal,
      pendingCoAmount: pPendingCo,
      estimatedMarginPct,
      costExecutionPct,
      isOverBudget: budgetAmt > 0 && effectiveCost > budgetAmt,
    };
  });

  // AR / AP 帳齡分析矩陣
  const agingDefs: { key: AgingBucketSummary['bucketKey']; label: string; minOverdue: number; maxOverdue: number }[] = [
    { key: 'CURRENT', label: '未逾期 (正常)', minOverdue: -99999, maxOverdue: 0 },
    { key: 'D1_30', label: '逾期 1–30 天', minOverdue: 1, maxOverdue: 30 },
    { key: 'D31_60', label: '逾期 31–60 天', minOverdue: 31, maxOverdue: 60 },
    { key: 'D61_90', label: '逾期 61–90 天', minOverdue: 61, maxOverdue: 90 },
    { key: 'D90_PLUS', label: '逾期 90+ 天', minOverdue: 91, maxOverdue: 99999 },
  ];

  const agingBuckets: AgingBucketSummary[] = agingDefs.map(def => {
    const matchOverdue = (dueYmd: string) => {
      const overdue = daysBetweenYmd(dueYmd || today, today);
      return overdue >= def.minOverdue && overdue <= def.maxOverdue;
    };
    const arMatches = allArs.filter(a => matchOverdue(a.dueDate));
    const apMatches = apEntries.filter(a => matchOverdue(a.dueDate));
    return {
      bucketKey: def.key,
      label: def.label,
      arAmount: arMatches.reduce((s, a) => s + Number(a.remainingAmount || 0), 0),
      arCount: arMatches.length,
      apAmount: apMatches.reduce((s, a) => s + a.amount, 0),
      apCount: apMatches.length,
    };
  });

  // 營運瓶頸與預警待辦中心
  const bottlenecks: BottleneckAlertItem[] = [];

  // 1) 超額特簽估驗單
  const overrideVals = valuations.filter(v => v.status === 'PENDING_OVERRIDE');
  for (const v of overrideVals) {
    bottlenecks.push({
      id: `BOT-VAL-OVR-${v.id}`,
      severity: 'HIGH',
      category: '超額特簽攔截',
      title: `估驗單 ${v.valuationNumber} 超出合約天花板待特簽`,
      detail: `${v.counterpartyNameSnapshot} · ${v.projectNameSnapshot} · ${v.periodName}`,
      amount: v.totalAmount,
      stalledDays: Math.max(0, daysBetweenYmd(v.createdAt || today, today)),
      targetNav: 'VALUATIONS',
      companyId: v.companyId,
    });
  }

  // 2) 待核准或待過帳估驗單
  const submittedVals = valuations.filter(v => v.status === 'SUBMITTED' || v.status === 'APPROVED');
  for (const v of submittedVals) {
    bottlenecks.push({
      id: `BOT-VAL-SUB-${v.id}`,
      severity: 'MEDIUM',
      category: v.status === 'APPROVED' ? '估驗待過帳應付' : '估驗待審核',
      title: `估驗單 ${v.valuationNumber} (${v.status === 'APPROVED' ? '已核准待拋轉AP' : '已送審待覆核'})`,
      detail: `${v.counterpartyNameSnapshot} · ${v.periodName}`,
      amount: v.totalAmount,
      stalledDays: Math.max(0, daysBetweenYmd(v.createdAt || today, today)),
      targetNav: 'VALUATIONS',
      companyId: v.companyId,
    });
  }

  // 3) 退票 / 跳票警訊
  const bouncedChecks = checks.filter(c => c.status === 'BOUNCED');
  for (const chk of bouncedChecks) {
    bottlenecks.push({
      id: `BOT-CHK-${chk.id}`,
      severity: 'HIGH',
      category: '退票／跳票處置',
      title: `支票 ${chk.checkNumber} 發生退票尚未換補結案`,
      detail: `${chk.counterpartyName} · ${chk.bankName} · ${chk.voidReason || '退票待處理'}`,
      amount: chk.amount,
      stalledDays: Math.max(0, daysBetweenYmd(chk.dueDate || today, today)),
      targetNav: 'FINANCE',
      companyId: chk.companyId,
    });
  }

  // 4) 未知款項暫收池未認領
  for (const susp of suspenses) {
    const rem = Number(susp.remainingAmount ?? susp.amount ?? 0);
    bottlenecks.push({
      id: `BOT-SUSP-${susp.id}`,
      severity: 'MEDIUM',
      category: '暫收待認領',
      title: `不明款項待會計認領歸屬 (${susp.receivedDate})`,
      detail: `${susp.payerInfo}`,
      amount: rem,
      stalledDays: Math.max(0, daysBetweenYmd(susp.receivedDate || today, today)),
      targetNav: 'FINANCE',
      companyId: susp.companyId,
    });
  }

  // 5) 進貨簽收逾時未請款對帳
  if (unbilledInbounds.length > 0) {
    const oldest = [...unbilledInbounds].sort((a, b) => a.receivedDate.localeCompare(b.receivedDate))[0];
    const maxDays = Math.max(0, daysBetweenYmd(oldest.receivedDate || today, today));
    bottlenecks.push({
      id: 'BOT-INB-UNBILLED',
      severity: maxDays > 30 ? 'HIGH' : 'INFO',
      category: 'GR/IR 暫估待對帳',
      title: `共 ${unbilledInbounds.length} 筆已簽收進貨單尚未入帳請款`,
      detail: `最早進料日期 ${oldest.receivedDate} (${oldest.vendorNameSnapshot || oldest.vendorId})`,
      amount: grIrUnbilledTotal,
      stalledDays: maxDays,
      targetNav: 'INBOUND',
    });
  }

  // 6) 高風險商業夥伴提示
  const highRiskPartners = getAllBusinessPartners().filter(p => p.isHighRisk && !p.isDeleted);
  for (const hp of highRiskPartners) {
    bottlenecks.push({
      id: `BOT-HRP-${hp.id}`,
      severity: 'MEDIUM',
      category: '高風險往來警戒',
      title: `高風險廠商：【${hp.name}】`,
      detail: hp.riskReason || '標記為高風險合作對象，發包/放款前須副總以上複核',
      amount: 0,
      targetNav: 'PARTNERS',
    });
  }

  const totalContractAmount = projectHealthRows.reduce((s, r) => s + r.contractAmount, 0);
  const totalBudgetAmount = projectHealthRows.reduce((s, r) => s + r.budgetAmount, 0);
  const totalRecognizedCost = projectHealthRows.reduce((s, r) => s + r.actualCost + r.grIrUnbilledCost, 0);
  const weightedMarginPct =
    totalContractAmount > 0 ? Number((((totalContractAmount - totalRecognizedCost) / totalContractAmount) * 100).toFixed(2)) : 0;

  return {
    generatedAt: new Date().toISOString(),
    companyScope,
    viewMode,
    includesBossPrivate: includeBossPrivate,
    bankLiquidityTotal,
    bossPrivateTotal,
    softIsolatedAdvancesTotal,
    netUsableLiquidity: Math.max(0, baseLiquidity - softIsolatedAdvancesTotal),
    suspensePoolTotal,
    arOpenTotal,
    apOpenTotal,
    unclearedPayableChecks,
    unclearedReceivableChecks,
    grIrUnbilledTotal,
    pendingCoTotal,
    retentionHeldTotal,
    projectedNetCash90d: baseLiquidity + arOpenTotal + unclearedReceivableChecks - apOpenTotal - unclearedPayableChecks,
    totalContractAmount,
    totalBudgetAmount,
    totalRecognizedCost,
    weightedMarginPct,
    radarBuckets,
    projectHealthRows,
    agingBuckets,
    bottlenecks,
  };
}

// ============================================================================
// 即時營運儀表板摘要 (取代 DashboardOverviewWidgets 硬編碼假數據)
// ============================================================================
export function getDashboardSummaryStats(options: {
  companyScope: string;
  includeBossPrivate: boolean;
}): DashboardSummaryStats {
  const snapshot = getCommandCenterSnapshot({
    companyScope: options.companyScope,
    viewMode: 'MANAGEMENT',
    includeBossPrivate: options.includeBossPrivate,
  });

  const projects = getAllProjects().filter(p => !p.isDeleted && scopeMatches(p.companyId, options.companyScope));
  const inbounds = getAllInboundReceipts().filter(
    r => !r.isDeleted && r.status === 'POSTED' && r.billingStatus === 'PENDING_BILLING' && scopeMatches(r.companyId === 'UNASSIGNED' ? options.companyScope : r.companyId, options.companyScope)
  );
  const valuations = getAllValuations().filter(
    v => ['SUBMITTED', 'PENDING_OVERRIDE', 'APPROVED'].includes(v.status) && scopeMatches(v.companyId, options.companyScope)
  );
  const activeSubs = getAllSubcontracts().filter(
    s => s.status === 'ACTIVE' && scopeMatches(s.companyId, options.companyScope)
  );
  const allArs = getAllAccountsReceivable().filter(
    a => (a.status === 'OPEN' || a.status === 'PARTIAL') && scopeMatches(a.companyId, options.companyScope)
  );

  // 待付款 AP 筆數
  const approvedRecs = getAllApReconciliations().filter(r => r.status === 'APPROVED' && !r.isDeleted && scopeMatches(r.companyId, options.companyScope));
  const recIds = new Set(approvedRecs.map(r => r.id));
  const standaloneAps = getAllAccountsPayable().filter(
    a => (a.status === 'OPEN' || a.status === 'PARTIAL') && !recIds.has(a.sourceId) && scopeMatches(a.companyId, options.companyScope)
  );

  const projectProgressBars = snapshot.projectHealthRows.slice(0, 6).map(r => ({
    id: r.projectId,
    projectCode: r.projectCode,
    name: r.projectName,
    budgetAmount: r.budgetAmount,
    actualCost: r.actualCost + r.grIrUnbilledCost,
    executionPct: r.costExecutionPct,
  }));

  const dbInstance = getDbInstance();
  const recentAuditItems: DashboardSummaryStats['recentAuditItems'] = [];
  if (dbInstance) {
    try {
      const logRes = dbInstance.exec(
        `SELECT id, userName, action, targetTable, targetId, createdAt FROM audit_logs ORDER BY createdAt DESC LIMIT 5;`
      );
      if (logRes.length && logRes[0].values.length) {
        for (const row of logRes[0].values) {
          recentAuditItems.push({
            id: String(row[0]),
            userName: String(row[1]),
            action: String(row[2]),
            targetTable: String(row[3]),
            targetId: String(row[4]),
            createdAt: String(row[5]),
          });
        }
      }
    } catch (_) {}
  }

  return {
    activeProjectsCount: projects.filter(p => p.status === 'ACTIVE').length,
    totalProjectsCount: projects.length,
    totalContractAmount: snapshot.totalContractAmount,
    totalBudgetAmount: snapshot.totalBudgetAmount,
    totalActualCost: snapshot.totalRecognizedCost,
    pendingInboundCount: inbounds.length,
    pendingInboundAmount: snapshot.grIrUnbilledTotal,
    pendingValuationsCount: valuations.length,
    pendingValuationsAmount: valuations.reduce((s, v) => s + Number(v.totalAmount || 0), 0),
    pendingApCount: approvedRecs.length + standaloneAps.length,
    pendingApAmount: snapshot.apOpenTotal,
    openArCount: allArs.length,
    openArAmount: snapshot.arOpenTotal,
    realBankBalance: snapshot.bankLiquidityTotal,
    bossPrivateBalance: snapshot.bossPrivateTotal,
    unclearedChecksAmount: snapshot.unclearedPayableChecks,
    activeSubcontractsCount: activeSubs.length,
    projectProgressBars,
    recentAuditItems,
  };
}
