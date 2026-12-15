import type { Valuation, ValuationItem, ValuationStatus } from '../../types/erp';
import {
  formatLocalDateIso,
  getDbInstance,
  notifyListeners,
  saveDatabaseSnapshot
} from '../core/dbContext';
import { recordAuditLog } from './auditRepository';
import { getNextDocumentNumber } from './sequenceRepository';
import { getAllSubcontracts, getChangeOrdersBySubcontract } from './subcontractRepository';

export interface SubcontractWaterfallSummary {
  subcontractId: string;
  originalAmount: number;
  approvedAddTotal: number;
  approvedDeductTotal: number;
  pendingCoCount: number;
  pendingCoNetAmount: number;
  contractCeiling: number; // 原始 + 已核准加項 - 已核准追減
  previousApprovedGross: number; // 歷次已核准/已過帳累計請款毛額
  remainingCeiling: number; // 尚未請領餘額
  cumulativeRetentionHeld: number; // 累計已扣留保留款
  prepaidAmount: number;
  prepaidRemaining: number;
  progressPct: number;
}

function sqlStr(val?: string | null): string {
  if (val === undefined || val === null) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

// -------------------------------------------------------------
// 估驗請款瀑布算術引擎、過帳 AP 與作廢回滾
// -------------------------------------------------------------

export function getAllValuations(): Valuation[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return [];
  const res = dbInstance.exec(`
    SELECT id, valuationNumber, subcontractId, projectId, subcontractorId, companyId,
           periodIndex, periodName, cumulativeProgressPct, grossAmount,
           retentionDeductionAmount, prepaidDeductionAmount, otherDeductionAmount,
           netPayableAmount, taxAmount, totalAmount, status,
           counterpartyNameSnapshot, projectNameSnapshot, isDeleted, version, createdAt, updatedAt,
           billingPeriod, COALESCE(previousCumulativeAmount, 0),
           COALESCE(isFinalPeriod, 0), COALESCE(isTaxExclusive, 1),
           COALESCE(taxRate, 0.05), overrideReason, apId, reconciliationId, approvedBy
    FROM valuations
    WHERE isDeleted = 0
    ORDER BY valuationNumber DESC, periodIndex DESC;
  `);
  if (!res.length) return [];

  // 解析關聯 AP / 對帳單付款狀態（唯讀聯集）
  const recPayMap = new Map<string, 'OPEN' | 'PAID'>();
  try {
    const recRes = dbInstance.exec(`SELECT id, status FROM ap_reconciliations WHERE isDeleted = 0 AND status != 'VOIDED';`);
    if (recRes.length) {
      for (const r of recRes[0].values) {
        recPayMap.set(String(r[0]), String(r[1]) === 'PAID' ? 'PAID' : 'OPEN');
      }
    }
  } catch (_) {}

  const apPayMap = new Map<string, 'OPEN' | 'PARTIAL' | 'PAID'>();
  try {
    const apRes = dbInstance.exec(`SELECT sourceId, status FROM accounts_payable WHERE sourceTable = 'VALUATION' AND status != 'VOIDED';`);
    if (apRes.length) {
      for (const r of apRes[0].values) {
        const st = String(r[1]);
        apPayMap.set(String(r[0]), st === 'PAID' ? 'PAID' : st === 'PARTIAL' ? 'PARTIAL' : 'OPEN');
      }
    }
  } catch (_) {}

  return res[0].values.map(v => {
    const id = String(v[0]);
    const recId = v[30] ? String(v[30]) : undefined;
    const status = v[16] as ValuationStatus;
    let paymentStatus: Valuation['paymentStatus'] = 'UNPAID';
    if (status === 'POSTED') {
      if (recId && recPayMap.has(recId)) {
        paymentStatus = recPayMap.get(recId);
      } else if (apPayMap.has(id)) {
        paymentStatus = apPayMap.get(id);
      } else {
        paymentStatus = 'OPEN';
      }
    }

    return {
      id,
      valuationNumber: String(v[1]),
      subcontractId: String(v[2]),
      projectId: String(v[3]),
      subcontractorId: String(v[4]),
      companyId: String(v[5]),
      periodIndex: Number(v[6]),
      periodName: String(v[7]),
      cumulativeProgressPct: Number(v[8] || 0),
      grossAmount: Number(v[9] || 0),
      retentionDeductionAmount: Number(v[10] || 0),
      prepaidDeductionAmount: Number(v[11] || 0),
      otherDeductionAmount: Number(v[12] || 0),
      netPayableAmount: Number(v[13] || 0),
      taxAmount: Number(v[14] || 0),
      totalAmount: Number(v[15] || 0),
      status,
      counterpartyNameSnapshot: String(v[17] || ''),
      projectNameSnapshot: String(v[18] || ''),
      isDeleted: Boolean(v[19]),
      version: Number(v[20] || 1),
      createdAt: String(v[21] || ''),
      updatedAt: String(v[22] || ''),
      billingPeriod: v[23] ? String(v[23]) : undefined,
      previousCumulativeAmount: Number(v[24] || 0),
      isFinalPeriod: Boolean(Number(v[25] || 0)),
      isTaxExclusive: Boolean(Number(v[26] ?? 1)),
      taxRate: Number(v[27] ?? 0.05),
      overrideReason: v[28] ? String(v[28]) : undefined,
      apId: v[29] ? String(v[29]) : undefined,
      reconciliationId: recId,
      approvedBy: v[31] ? String(v[31]) : undefined,
      paymentStatus,
    };
  });
}

export function getValuationItems(valuationId: string): ValuationItem[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return [];
  const res = dbInstance.exec(
    `SELECT id, valuationId, itemType, itemName, unit, contractQuantity, contractUnitPrice, previousQty, currentQty, currentAmount, remark
     FROM valuation_items WHERE valuationId = ?;`,
    [valuationId]
  );
  if (!res.length) return [];
  return res[0].values.map(v => ({
    id: String(v[0]),
    valuationId: String(v[1]),
    itemType: v[2] === 'DEDUCTION' ? 'DEDUCTION' : 'NORMAL',
    itemName: String(v[3]),
    unit: String(v[4] || '式'),
    contractQuantity: Number(v[5] || 0),
    contractUnitPrice: Number(v[6] || 0),
    previousQty: Number(v[7] || 0),
    currentQty: Number(v[8] || 0),
    currentAmount: Math.abs(Number(v[9] || 0)),
    remark: v[10] ? String(v[10]) : '',
  }));
}

export function computeSubcontractWaterfallSummary(
  subcontractId: string,
  excludeValuationId?: string
): SubcontractWaterfallSummary {
  const sub = getAllSubcontracts().find(s => s.id === subcontractId);
  if (!sub) {
    return {
      subcontractId,
      originalAmount: 0,
      approvedAddTotal: 0,
      approvedDeductTotal: 0,
      pendingCoCount: 0,
      pendingCoNetAmount: 0,
      contractCeiling: 0,
      previousApprovedGross: 0,
      remainingCeiling: 0,
      cumulativeRetentionHeld: 0,
      prepaidAmount: 0,
      prepaidRemaining: 0,
      progressPct: 0,
    };
  }

  const cos = getChangeOrdersBySubcontract(subcontractId);
  const approvedAddTotal = cos.filter(c => c.status === 'APPROVED' && c.itemType === 'NORMAL').reduce((s, c) => s + Math.round(c.amount), 0);
  const approvedDeductTotal = cos.filter(c => c.status === 'APPROVED' && c.itemType === 'DEDUCTION').reduce((s, c) => s + Math.round(c.amount), 0);
  const pendingCos = cos.filter(c => c.status === 'PENDING');
  const pendingCoNetAmount = pendingCos.reduce((s, c) => s + (c.itemType === 'DEDUCTION' ? -c.amount : c.amount), 0);

  const orig = Math.round(sub.originalAmount ?? sub.totalAmount);
  const contractCeiling = Math.max(0, orig + approvedAddTotal - approvedDeductTotal);

  const settledValuations = getAllValuations().filter(
    v =>
      v.subcontractId === subcontractId &&
      v.id !== excludeValuationId &&
      ['SUBMITTED', 'PENDING_OVERRIDE', 'APPROVED', 'POSTED'].includes(v.status)
  );
  const previousApprovedGross = settledValuations.reduce((s, v) => s + Math.round(v.grossAmount), 0);
  const cumulativeRetentionHeld = settledValuations.reduce((s, v) => s + Math.round(v.retentionDeductionAmount), 0);
  const remainingCeiling = Math.max(0, contractCeiling - previousApprovedGross);
  const progressPct = contractCeiling > 0 ? Math.min(100, Number(((previousApprovedGross / contractCeiling) * 100).toFixed(2))) : 0;

  return {
    subcontractId,
    originalAmount: orig,
    approvedAddTotal,
    approvedDeductTotal,
    pendingCoCount: pendingCos.length,
    pendingCoNetAmount,
    contractCeiling,
    previousApprovedGross,
    remainingCeiling,
    cumulativeRetentionHeld,
    prepaidAmount: sub.prepaidAmount,
    prepaidRemaining: sub.prepaidRemaining,
    progressPct,
  };
}

export function calculateValuationMath(params: {
  grossAmount: number;
  retentionDeductionAmount: number;
  prepaidDeductionAmount: number;
  itemDeductionAmount: number;
  extraOtherDeduction?: number;
  isTaxExclusive: boolean;
  taxRate?: number;
}) {
  const gross = Math.max(0, Math.round(params.grossAmount || 0));
  const retention = Math.max(0, Math.round(params.retentionDeductionAmount || 0));
  const prepaid = Math.max(0, Math.round(params.prepaidDeductionAmount || 0));
  const otherDeduction = Math.max(
    0,
    Math.round((params.itemDeductionAmount || 0) + (params.extraOtherDeduction || 0))
  );
  const netPayableAmount = Math.max(0, gross - retention - prepaid - otherDeduction);
  const taxRate = params.taxRate ?? 0.05;
  const taxAmount = params.isTaxExclusive ? Math.round(netPayableAmount * taxRate) : 0;
  const totalAmount = Math.round(netPayableAmount + taxAmount);

  return {
    grossAmount: gross,
    retentionDeductionAmount: retention,
    prepaidDeductionAmount: prepaid,
    otherDeductionAmount: otherDeduction,
    netPayableAmount,
    taxAmount,
    totalAmount,
  };
}

export function saveValuation(
  input: {
    id?: string;
    subcontractId: string;
    periodName: string;
    billingPeriod?: string;
    grossAmount: number;
    retentionDeductionAmount: number;
    prepaidDeductionAmount: number;
    extraOtherDeduction?: number;
    isFinalPeriod: boolean;
    isTaxExclusive: boolean;
    taxRate?: number;
    submitMode: 'DRAFT' | 'SUBMIT';
    overrideReason?: string;
    items: Omit<ValuationItem, 'id' | 'valuationId'>[];
  },
  operatorName: string = '系統操作員'
): Valuation {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');

  const sub = getAllSubcontracts().find(s => s.id === input.subcontractId);
  if (!sub) throw new Error('找不到對應之下包合約');
  if (sub.status === 'TERMINATED') throw new Error('該發包合約已終止，無法建立或編輯估驗請款');

  const waterfall = computeSubcontractWaterfallSummary(sub.id, input.id);
  const items = input.items || [];
  const itemNormalSum = items.filter(i => i.itemType !== 'DEDUCTION').reduce((s, i) => s + Math.round(i.currentAmount), 0);
  const itemDeductSum = items.filter(i => i.itemType === 'DEDUCTION').reduce((s, i) => s + Math.round(i.currentAmount), 0);

  let effectiveGross = itemNormalSum > 0 ? itemNormalSum : Math.round(input.grossAmount || 0);
  if (input.isFinalPeriod) {
    // Rule 6.3 最後一期硬鎖防呆：強制鎖定為合約尚未請領餘額，杜絕超領或留尾數
    if (waterfall.remainingCeiling <= 0) {
      throw new Error('合約已無尚未請領餘額，無法建立「最後一期結案請款」');
    }
    effectiveGross = waterfall.remainingCeiling;
  }

  if (effectiveGross <= 0 && !input.isFinalPeriod) {
    throw new Error('本期估驗請款毛額必須大於 0');
  }

  const clampedPrepaid = Math.min(sub.prepaidRemaining, Math.max(0, Math.round(input.prepaidDeductionAmount || 0)));
  const math = calculateValuationMath({
    grossAmount: effectiveGross,
    retentionDeductionAmount: input.retentionDeductionAmount,
    prepaidDeductionAmount: clampedPrepaid,
    itemDeductionAmount: itemDeductSum,
    extraOtherDeduction: input.extraOtherDeduction,
    isTaxExclusive: input.isTaxExclusive,
    taxRate: input.taxRate ?? 0.05,
  });

  const cumulativeAfter = waterfall.previousApprovedGross + math.grossAmount;
  const exceedsCeiling = !input.isFinalPeriod && cumulativeAfter > waterfall.contractCeiling;
  const cumulativePct =
    waterfall.contractCeiling > 0
      ? Number(((cumulativeAfter / waterfall.contractCeiling) * 100).toFixed(2))
      : 0;

  let nextStatus: ValuationStatus = 'DRAFT';
  if (input.submitMode === 'SUBMIT') {
    nextStatus = exceedsCeiling ? 'PENDING_OVERRIDE' : 'SUBMITTED';
  }

  const now = new Date().toISOString();
  const existing = input.id ? getAllValuations().find(v => v.id === input.id) : undefined;
  if (existing && (existing.status === 'POSTED' || existing.status === 'VOIDED')) {
    throw new Error('已過帳立帳或作廢之估驗單禁止直接修改');
  }

  const id = existing?.id || `VAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const valuationNumber = existing?.valuationNumber || getNextDocumentNumber('VL');
  const existingOnSub = getAllValuations().filter(v => v.subcontractId === sub.id && v.id !== id);
  const periodIndex = existing?.periodIndex || (existingOnSub.reduce((m, v) => Math.max(m, v.periodIndex), 0) + 1);
  const billingPeriod = input.billingPeriod || formatLocalDateIso().slice(0, 7);

  if (existing) {
    dbInstance.run(`
      UPDATE valuations
      SET periodName = ${sqlStr(input.periodName.trim() || `第 ${periodIndex} 期估驗`)},
          billingPeriod = ${sqlStr(billingPeriod)},
          cumulativeProgressPct = ${cumulativePct},
          previousCumulativeAmount = ${waterfall.previousApprovedGross},
          grossAmount = ${math.grossAmount},
          retentionDeductionAmount = ${math.retentionDeductionAmount},
          prepaidDeductionAmount = ${math.prepaidDeductionAmount},
          otherDeductionAmount = ${math.otherDeductionAmount},
          netPayableAmount = ${math.netPayableAmount},
          taxAmount = ${math.taxAmount},
          totalAmount = ${math.totalAmount},
          isFinalPeriod = ${input.isFinalPeriod ? 1 : 0},
          isTaxExclusive = ${input.isTaxExclusive ? 1 : 0},
          taxRate = ${input.taxRate ?? 0.05},
          overrideReason = ${sqlStr(input.overrideReason || null)},
          status = ${sqlStr(nextStatus)},
          version = version + 1,
          updatedAt = ${sqlStr(now)}
      WHERE id = ${sqlStr(id)};
    `);
  } else {
    dbInstance.run(`
      INSERT INTO valuations (
        id, valuationNumber, subcontractId, projectId, subcontractorId, companyId,
        periodIndex, periodName, billingPeriod, cumulativeProgressPct, previousCumulativeAmount,
        grossAmount, retentionDeductionAmount, prepaidDeductionAmount, otherDeductionAmount,
        netPayableAmount, taxAmount, totalAmount,
        isFinalPeriod, isTaxExclusive, taxRate, overrideReason,
        status, counterpartyNameSnapshot, projectNameSnapshot,
        isDeleted, version, createdAt, updatedAt
      ) VALUES (
        ${sqlStr(id)}, ${sqlStr(valuationNumber)}, ${sqlStr(sub.id)}, ${sqlStr(sub.projectId)}, ${sqlStr(sub.subcontractorId)}, ${sqlStr(sub.companyId)},
        ${periodIndex}, ${sqlStr(input.periodName.trim() || `第 ${periodIndex} 期估驗`)}, ${sqlStr(billingPeriod)},
        ${cumulativePct}, ${waterfall.previousApprovedGross},
        ${math.grossAmount}, ${math.retentionDeductionAmount}, ${math.prepaidDeductionAmount}, ${math.otherDeductionAmount},
        ${math.netPayableAmount}, ${math.taxAmount}, ${math.totalAmount},
        ${input.isFinalPeriod ? 1 : 0}, ${input.isTaxExclusive ? 1 : 0}, ${input.taxRate ?? 0.05}, ${sqlStr(input.overrideReason || null)},
        ${sqlStr(nextStatus)}, ${sqlStr(sub.subcontractorName)}, ${sqlStr(sub.projectName)},
        0, 1, ${sqlStr(now)}, ${sqlStr(now)}
      );
    `);
  }

  dbInstance.run(`DELETE FROM valuation_items WHERE valuationId = ?;`, [id]);
  for (const item of items) {
    const itId = `VIT-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const amt = Math.abs(Math.round(item.currentAmount || 0));
    dbInstance.run(`
      INSERT INTO valuation_items (
        id, valuationId, itemType, itemName, unit,
        contractQuantity, contractUnitPrice, previousQty, currentQty, currentAmount, remark
      ) VALUES (
        ${sqlStr(itId)}, ${sqlStr(id)}, ${sqlStr(item.itemType === 'DEDUCTION' ? 'DEDUCTION' : 'NORMAL')},
        ${sqlStr(item.itemName.trim() || '工程計價工項')}, ${sqlStr(item.unit || '式')},
        ${Number(item.contractQuantity || 1)}, ${Number(item.contractUnitPrice || amt)},
        ${Number(item.previousQty || 0)}, ${Number(item.currentQty || 1)}, ${amt}, ${sqlStr(item.remark || '')}
      );
    `);
  }

  recordAuditLog(
    operatorName,
    nextStatus === 'PENDING_OVERRIDE' ? '送審估驗單 (觸發超額特簽)' : input.submitMode === 'SUBMIT' ? '送審估驗單' : '暫存估驗草稿',
    '合約與下包估驗計價',
    valuationNumber,
    {
      估驗單號: valuationNumber,
      合約編號: sub.contractCode,
      期別: `第 ${periodIndex} 期${input.isFinalPeriod ? ' [最後一期結案]' : ''}`,
      本期毛額: `NT$ ${math.grossAmount.toLocaleString()}`,
      扣保留款: `NT$ ${math.retentionDeductionAmount.toLocaleString()}`,
      抵預付款: `NT$ ${math.prepaidDeductionAmount.toLocaleString()}`,
      實付含稅: `NT$ ${math.totalAmount.toLocaleString()}`,
      單況: nextStatus,
    }
  );

  saveDatabaseSnapshot();
  notifyListeners();
  return getAllValuations().find(v => v.id === id)!;
}

export function approveValuation(
  valuationId: string,
  operatorName: string = '系統主管',
  overrideReason?: string
): Valuation {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const val = getAllValuations().find(v => v.id === valuationId);
  if (!val) throw new Error('找不到該筆估驗單');
  if (!['DRAFT', 'SUBMITTED', 'PENDING_OVERRIDE'].includes(val.status)) {
    throw new Error(`估驗單目前狀態為 ${val.status}，無法執行核准`);
  }
  if (val.status === 'PENDING_OVERRIDE' && !overrideReason?.trim() && !val.overrideReason?.trim()) {
    throw new Error('該筆估驗單已超過合約天花板上限，特簽核准必須填寫核准理由！');
  }

  const now = new Date().toISOString();
  const cleanReason = overrideReason?.trim() || val.overrideReason || null;
  dbInstance.run(`
    UPDATE valuations
    SET status = 'APPROVED',
        approvedBy = ${sqlStr(operatorName)},
        overrideReason = ${sqlStr(cleanReason)},
        version = version + 1,
        updatedAt = ${sqlStr(now)}
    WHERE id = ${sqlStr(valuationId)};
  `);

  recordAuditLog(operatorName, val.status === 'PENDING_OVERRIDE' ? '特簽例外核准估驗單' : '核准估驗單', '合約與下包估驗計價', val.valuationNumber, {
    估驗單號: val.valuationNumber,
    承攬商: val.counterpartyNameSnapshot,
    實付含稅: `NT$ ${val.totalAmount.toLocaleString()}`,
    ...(cleanReason ? { 特簽核准理由: cleanReason } : {}),
  });

  saveDatabaseSnapshot();
  notifyListeners();
  return getAllValuations().find(v => v.id === valuationId)!;
}

export function postValuationToAp(
  valuationId: string,
  invoiceNumber: string | undefined,
  paymentDueDate: string,
  operatorName: string = '系統操作員'
): Valuation {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const val = getAllValuations().find(v => v.id === valuationId);
  if (!val) throw new Error('找不到該筆估驗單');
  if (val.status === 'POSTED') throw new Error('該估驗單已完成過帳立帳，禁止重複過帳');
  if (val.status === 'VOIDED') throw new Error('已作廢之估驗單禁止過帳');
  if (val.status === 'PENDING_OVERRIDE') throw new Error('超額特簽單須先由主管核准才可過帳');

  const sub = getAllSubcontracts().find(s => s.id === val.subcontractId);
  if (!sub) throw new Error('找不到關聯分包合約');
  if (val.prepaidDeductionAmount > sub.prepaidRemaining) {
    throw new Error(`抵扣預付款 (${val.prepaidDeductionAmount.toLocaleString()}) 超過合約剩餘預付餘額 (${sub.prepaidRemaining.toLocaleString()})`);
  }

  const now = new Date().toISOString();
  const due = paymentDueDate || formatLocalDateIso();
  const recId = `REC-VAL-${val.id}`;
  const recNumber = `REC-${val.valuationNumber}`;
  const apId = `AP-VAL-${val.id}`;
  const apNumber = getNextDocumentNumber('AP');
  const cleanInv = invoiceNumber?.trim() || null;
  const hasInv = val.isTaxExclusive !== false && val.taxAmount > 0;

  // 1. 扣減合約預付款餘額；若為最後一期則封閉合約
  const nextPrepaidRemaining = Math.max(0, sub.prepaidRemaining - val.prepaidDeductionAmount);
  const nextSubStatus = val.isFinalPeriod ? 'CLOSED' : sub.status;
  dbInstance.run(
    `UPDATE subcontracts SET prepaidRemaining = ?, status = ?, updatedAt = ? WHERE id = ?;`,
    [nextPrepaidRemaining, nextSubStatus, now, sub.id]
  );

  // 2. 更新案場實際投入成本 (本期認列實質施工成本 = 毛額 - 扣款項目，含押保留款與沖預付之淨施工值)
  const recognizedCost = Math.max(0, Math.round(val.grossAmount - val.otherDeductionAmount));
  if (recognizedCost > 0 && val.projectId) {
    try {
      dbInstance.run(
        `UPDATE projects SET actualCost = COALESCE(actualCost, 0) + ?, updatedAt = ? WHERE id = ?;`,
        [recognizedCost, now, val.projectId]
      );
    } catch (_) {}
  }

  // 3. 建立對應 AP 出納對帳憑證 (讓出納模組「待放款清冊」可直接支付支票/電匯) 與 accounts_payable 錨點
  const billingPeriod = val.billingPeriod || now.slice(0, 7);
  dbInstance.run(`
    INSERT OR REPLACE INTO ap_reconciliations (
      id, reconciliationNumber, companyId, vendorId, vendorName, billingPeriod,
      inboundTotalAmount, discountAmount, taxType, taxAmount, netPayableAmount,
      invoiceNumber, hasInvoice, paymentDueDate, status, reconciledBy, approvedBy,
      notes, receiptIds, isDeleted, version, createdAt, updatedAt,
      designatedPaymentMethod, paymentTermNotes, isBossAdvance
    ) VALUES (
      ${sqlStr(recId)}, ${sqlStr(recNumber)}, ${sqlStr(val.companyId)}, ${sqlStr(val.subcontractorId)}, ${sqlStr(val.counterpartyNameSnapshot)},
      ${sqlStr(billingPeriod)}, ${val.netPayableAmount}, 0, ${sqlStr(hasInv ? 'TAX_EXCLUSIVE' : 'TAX_EXEMPT')},
      ${val.taxAmount}, ${val.totalAmount}, ${sqlStr(cleanInv || (hasInv ? 'PENDING_NEXT' : 'NONE'))},
      ${hasInv ? 1 : 0}, ${sqlStr(due)}, 'APPROVED', ${sqlStr(operatorName)}, ${sqlStr(val.approvedBy || operatorName)},
      ${sqlStr(`[下包估驗立帳] ${val.valuationNumber} · ${val.projectNameSnapshot} · ${val.periodName}`)},
      '[]', 0, 1, ${sqlStr(now)}, ${sqlStr(now)},
      'CHECK', ${sqlStr(`合約 ${sub.contractCode} · 保留款扣 ${val.retentionDeductionAmount.toLocaleString()} · 預付扣 ${val.prepaidDeductionAmount.toLocaleString()}`)}, 0
    );
  `);

  dbInstance.run(`DELETE FROM ap_reconciliation_splits WHERE reconciliationId = ?;`, [recId]);
  dbInstance.run(`
    INSERT INTO ap_reconciliation_splits (
      id, reconciliationId, seqIndex, splitMode, buyerCompanyId,
      hasInvoice, invoiceNumber, invoiceDate, taxType, netAmount, taxAmount, totalAmount,
      isBossAdvance, status, notes, createdAt, updatedAt
    ) VALUES (
      ${sqlStr(`APS-VAL-${val.id}`)}, ${sqlStr(recId)}, 1, ${sqlStr(hasInv ? 'INVOICE' : 'NO_INVOICE_CASH')},
      ${sqlStr(val.companyId)}, ${hasInv ? 1 : 0}, ${sqlStr(cleanInv)}, ${sqlStr(due)},
      ${sqlStr(hasInv ? 'TAX_EXCLUSIVE' : 'TAX_EXEMPT')}, ${val.netPayableAmount}, ${val.taxAmount}, ${val.totalAmount},
      0, 'APPROVED', ${sqlStr(`估驗單 ${val.valuationNumber}`)}, ${sqlStr(now)}, ${sqlStr(now)}
    );
  `);

  dbInstance.run(`
    INSERT OR REPLACE INTO accounts_payable (
      id, apNumber, sourceTable, sourceId, companyId, vendorId, vendorName,
      originalAmount, appliedAmount, remainingAmount, dueDate, invoiceNumber,
      taxReportingCompanyId, status, createdAt
    ) VALUES (
      ${sqlStr(apId)}, ${sqlStr(apNumber)}, 'VALUATION', ${sqlStr(recId)},
      ${sqlStr(val.companyId)}, ${sqlStr(val.subcontractorId)}, ${sqlStr(val.counterpartyNameSnapshot)},
      ${val.totalAmount}, 0, ${val.totalAmount}, ${sqlStr(due)}, ${sqlStr(cleanInv)},
      ${sqlStr(val.companyId)}, 'OPEN', ${sqlStr(now)}
    );
  `);

  dbInstance.run(`
    UPDATE valuations
    SET status = 'POSTED',
        apId = ${sqlStr(apId)},
        reconciliationId = ${sqlStr(recId)},
        approvedBy = COALESCE(approvedBy, ${sqlStr(operatorName)}),
        version = version + 1,
        updatedAt = ${sqlStr(now)}
    WHERE id = ${sqlStr(val.id)};
  `);

  recordAuditLog(operatorName, '估驗單過帳拋轉應付帳款', '合約與下包估驗計價', val.valuationNumber, {
    估驗單號: val.valuationNumber,
    應付傳票: apNumber,
    出納對帳單: recNumber,
    認列案場成本: `NT$ ${recognizedCost.toLocaleString()}`,
    實付含稅應付: `NT$ ${val.totalAmount.toLocaleString()}`,
    合約狀態: nextSubStatus,
  });

  saveDatabaseSnapshot();
  notifyListeners();
  return getAllValuations().find(v => v.id === val.id)!;
}

export function voidValuation(
  valuationId: string,
  reason: string,
  operatorName: string = '系統操作員'
): void {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const val = getAllValuations().find(v => v.id === valuationId);
  if (!val) throw new Error('找不到該筆估驗單');
  if (val.status === 'VOIDED') return;
  if (!reason.trim()) throw new Error('作廢估驗單必須填寫作廢原因');

  if (val.reconciliationId) {
    const recRes = dbInstance.exec(`SELECT status FROM ap_reconciliations WHERE id = ?;`, [val.reconciliationId]);
    if (recRes.length && recRes[0].values.length && String(recRes[0].values[0][0]) === 'PAID') {
      throw new Error('該估驗單對應之應付帳款已由出納放款結清！請先至財務收支作廢付款單後再行沖銷。');
    }
  }
  const seedApCheck = dbInstance.exec(
    `SELECT status, appliedAmount FROM accounts_payable WHERE sourceId IN (?, ?) AND status != 'VOIDED';`,
    [val.id, val.reconciliationId || '']
  );
  if (seedApCheck.length && seedApCheck[0].values.length) {
    const st = String(seedApCheck[0].values[0][0]);
    const applied = Number(seedApCheck[0].values[0][1] || 0);
    if (st === 'PAID' || applied > 0) {
      throw new Error('該估驗單已有部分或全額出金付款紀錄，禁止直接作廢！');
    }
  }

  const now = new Date().toISOString();
  if (val.status === 'POSTED') {
    const sub = getAllSubcontracts().find(s => s.id === val.subcontractId);
    if (sub) {
      dbInstance.run(
        `UPDATE subcontracts
         SET prepaidRemaining = MIN(prepaidAmount, COALESCE(prepaidRemaining, 0) + ?),
             status = CASE WHEN ? = 1 AND status = 'CLOSED' THEN 'ACTIVE' ELSE status END,
             updatedAt = ?
         WHERE id = ?;`,
        [val.prepaidDeductionAmount, val.isFinalPeriod ? 1 : 0, now, sub.id]
      );
    }

    const recognizedCost = Math.max(0, Math.round(val.grossAmount - val.otherDeductionAmount));
    if (recognizedCost > 0 && val.projectId) {
      try {
        dbInstance.run(
          `UPDATE projects SET actualCost = MAX(0, COALESCE(actualCost, 0) - ?), updatedAt = ? WHERE id = ?;`,
          [recognizedCost, now, val.projectId]
        );
      } catch (_) {}
    }

    if (val.reconciliationId) {
      dbInstance.run(
        `UPDATE ap_reconciliations SET status = 'VOIDED', notes = COALESCE(notes, '') || ' [估驗作廢沖銷]', updatedAt = ? WHERE id = ?;`,
        [now, val.reconciliationId]
      );
      dbInstance.run(`UPDATE ap_reconciliation_splits SET status = 'VOIDED', updatedAt = ? WHERE reconciliationId = ?;`, [now, val.reconciliationId]);
    }
    dbInstance.run(
      `UPDATE accounts_payable SET status = 'VOIDED' WHERE sourceId IN (?, ?);`,
      [val.id, val.reconciliationId || '']
    );
  }

  dbInstance.run(`
    UPDATE valuations
    SET status = 'VOIDED',
        overrideReason = ${sqlStr(`作廢原因: ${reason.trim()}`)},
        version = version + 1,
        updatedAt = ${sqlStr(now)}
    WHERE id = ${sqlStr(val.id)};
  `);

  recordAuditLog(operatorName, '作廢沖銷估驗單', '合約與下包估驗計價', val.valuationNumber, {
    估驗單號: val.valuationNumber,
    原狀態: val.status,
    作廢原因: reason.trim(),
    回滾預付抵扣: `NT$ ${val.prepaidDeductionAmount.toLocaleString()}`,
  });

  saveDatabaseSnapshot();
  notifyListeners();
}
