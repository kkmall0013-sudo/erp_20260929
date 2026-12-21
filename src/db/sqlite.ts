// SQLite 資料庫聚合入口（M09 模組化拆分後的統一向後相容 Barrel Facade）
import type { CashFlowMetrics } from '../types/erp';
import { getCommandCenterSnapshot } from './repositories/commandCenterRepository';

export * from './core/dbContext';
export * from './core/dbConstants';
export * from './core/schemaCore';
export * from './core/schemaOperations';
export * from './core/dbIntegrity';
export * from './core/dbIntegrityUsersAndFinance';
export * from './core/dbSeed';
export * from './core/tiantaoEntitiesPreset';
export * from './core/tiantaoPartnersPreset';
export * from './core/dbInit';

export * from './repositories/auditRepository';
export * from './repositories/postalCatalogRepository';
export * from './repositories/companyRepository';
export * from './repositories/sequenceRepository';
export * from './repositories/configAndRegulationRepository';
export * from './repositories/projectCatalogRepository';
export * from './repositories/projectRepository';
export * from './repositories/partnerRepository';
export * from './repositories/partnerSubRecordsRepository';
export * from './repositories/partnerEvaluationRepository';
export * from './repositories/inboundCostAndAutoHelper';
export * from './repositories/inboundRepository';
export * from './repositories/quotationAndPoRepository';
export * from './repositories/subcontractRepository';
export * from './repositories/subcontractValuationRepository';
export * from './repositories/commandCenterRepository';
export * from './repositories/invoiceAndTaxRepository';
export * from './repositories/apPartnerDirectCostHelper';
export * from './repositories/apReconciliationRepository';
export * from './repositories/paymentAndCheckRepository';
export * from './repositories/arRepository';
export * from './repositories/treasuryPoolRepository';
export * from './repositories/rbacGroupRepository';
export * from './repositories/rbacUserRepository';
export * from './repositories/rbacUserLifecycleRepository';
export * from './repositories/archiveAndBackupRepository';
export * from './repositories/vaultRepository';

// 取得營運戰情室財務指標 (即時聚合 SQLite 數據，不含未授權私帳)
export function getCashFlowMetrics(includeBossPrivate: boolean = false): CashFlowMetrics {
  const snap = getCommandCenterSnapshot({
    companyScope: 'ALL',
    viewMode: 'MANAGEMENT',
    includeBossPrivate,
  });

  const currentBankBalance = snap.bankLiquidityTotal + (includeBossPrivate ? snap.bossPrivateTotal : 0);
  const projectedAR = snap.arOpenTotal;
  const projectedAP = snap.apOpenTotal;
  const unclearedChecks = snap.unclearedPayableChecks;
  const estimatedVAT = Math.max(0, Math.round((projectedAR - projectedAP) * 0.05));
  const recurringExpenses = 0; // 已完全改以實質 AP 與未兌支票精算
  const projectedNetCash =
    currentBankBalance +
    projectedAR +
    snap.unclearedReceivableChecks -
    projectedAP -
    unclearedChecks -
    estimatedVAT;

  return {
    currentBankBalance,
    projectedAR,
    projectedAP,
    unclearedChecks,
    estimatedVAT,
    recurringExpenses,
    projectedNetCash,
    pendingChangeOrdersAmount: snap.pendingCoTotal,
  };
}
