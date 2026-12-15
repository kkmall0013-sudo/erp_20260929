import type { Database } from 'sql.js';
import type { ApReconciliationInvoiceSplit, ReconciliationStatus } from '../../types/erp';
import { getInboundItemEffectiveProjectId } from './inboundCostAndAutoHelper';

function escapeSql(val: string): string {
  return String(val || '').replace(/'/g, "''");
}

// 統計應付對帳拆帳列中之我方實付與協力直付轉出金額
export function summarizeApSplitTotals(splits: ApReconciliationInvoiceSplit[]): {
  selfNetTotal: number;
  selfTaxTotal: number;
  selfGrandTotal: number;
  partnerDirectNetTotal: number;
  partnerDirectCount: number;
  selfSplitCount: number;
} {
  let selfNetTotal = 0;
  let selfTaxTotal = 0;
  let selfGrandTotal = 0;
  let partnerDirectNetTotal = 0;
  let partnerDirectCount = 0;
  let selfSplitCount = 0;

  for (const sp of splits) {
    if (sp.status === 'VOIDED') continue;
    if (sp.splitMode === 'PARTNER_DIRECT') {
      partnerDirectNetTotal += Math.max(0, Number(sp.netAmount || 0));
      partnerDirectCount++;
    } else {
      selfNetTotal += Math.max(0, Number(sp.netAmount || 0));
      selfTaxTotal += sp.hasInvoice ? Math.max(0, Number(sp.taxAmount || 0)) : 0;
      selfGrandTotal += Math.max(0, Number(sp.totalAmount || 0));
      selfSplitCount++;
    }
  }

  return {
    selfNetTotal,
    selfTaxTotal,
    selfGrandTotal,
    partnerDirectNetTotal,
    partnerDirectCount,
    selfSplitCount,
  };
}

// 回沖並重算應付對帳單「協力廠商直付（PARTNER_DIRECT）」對案場 actualCost 的扣減
// - 若對帳單狀態為 APPROVED 或 PAID 且含有 PARTNER_DIRECT 拆帳列：按關聯進貨單之我方項目案場比例扣除 actualCost，並記錄於 partnerDirectCostAdjustmentsJson
// - 若狀態為 DRAFT / RETURNED / VOIDED，或直付列已被移除：完整回補先前已扣減之案場金額
export function syncApPartnerDirectProjectCosts(
  db: Database,
  recId: string,
  status: ReconciliationStatus,
  receiptIds: string[],
  splits: ApReconciliationInvoiceSplit[],
  now: string
): string | undefined {
  // 1. 先還原之前已套用過的扣減（確保冪等且不漂移）
  try {
    const prevRes = db.exec(
      `SELECT partnerDirectCostAdjustmentsJson FROM ap_reconciliations WHERE id = ?;`,
      [recId]
    );
    const prevRaw = prevRes.length && prevRes[0].values.length && prevRes[0].values[0][0]
      ? String(prevRes[0].values[0][0])
      : '';
    if (prevRaw) {
      const prevMap = JSON.parse(prevRaw) as Record<string, number>;
      for (const [pid, amt] of Object.entries(prevMap)) {
        const val = Number(amt || 0);
        if (pid && val > 0) {
          db.run(
            `UPDATE projects SET actualCost = actualCost + ${val}, updatedAt = '${escapeSql(now)}' WHERE id = '${escapeSql(pid)}' AND isDeleted = 0;`
          );
        }
      }
    }
  } catch (_) {}

  const shouldApply = status === 'APPROVED' || status === 'PAID';
  const partnerDirectNetTotal = splits
    .filter(sp => sp.status !== 'VOIDED' && sp.splitMode === 'PARTNER_DIRECT')
    .reduce((sum, sp) => sum + Math.max(0, Number(sp.netAmount || 0)), 0);

  if (!shouldApply || partnerDirectNetTotal <= 0 || receiptIds.length === 0) {
    try {
      db.run(`UPDATE ap_reconciliations SET partnerDirectCostAdjustmentsJson = NULL WHERE id = ?;`, [recId]);
    } catch (_) {}
    return undefined;
  }

  // 2. 統計關聯進貨單中「非協力直付（我方項目）且有明確案場」的金額分佈
  const selfProjectTotals = new Map<string, number>();
  let totalSelfProjectAmount = 0;

  for (const rid of receiptIds) {
    const rRes = db.exec(
      `SELECT projectId, totalAmount FROM inbound_receipts WHERE id = ? AND isDeleted = 0 AND status = 'POSTED';`,
      [rid]
    );
    if (!rRes.length || !rRes[0].values.length) continue;
    const headerPid = String(rRes[0].values[0][0] || '').trim();
    const headerTotal = Number(rRes[0].values[0][1] || 0);

    const itRes = db.exec(
      `SELECT projectId, lineTotal, billingOwnership FROM inbound_receipt_items WHERE receiptId = ?;`,
      [rid]
    );
    if (itRes.length && itRes[0].values.length) {
      for (const row of itRes[0].values) {
        const ownership = row[2] ? String(row[2]) : 'SELF';
        if (ownership === 'PARTNER_DIRECT') continue;
        const pid = getInboundItemEffectiveProjectId(
          { projectId: row[0] ? String(row[0]) : undefined },
          headerPid
        );
        if (!pid || pid === 'PRJ-INTERNAL') continue;
        const lineAmt = Math.max(0, Number(row[1] || 0));
        if (lineAmt <= 0) continue;
        selfProjectTotals.set(pid, (selfProjectTotals.get(pid) || 0) + lineAmt);
        totalSelfProjectAmount += lineAmt;
      }
    } else if (headerPid && headerPid !== 'PRJ-INTERNAL' && headerTotal > 0) {
      selfProjectTotals.set(headerPid, (selfProjectTotals.get(headerPid) || 0) + headerTotal);
      totalSelfProjectAmount += headerTotal;
    }
  }

  if (totalSelfProjectAmount <= 0 || selfProjectTotals.size === 0) {
    try {
      db.run(`UPDATE ap_reconciliations SET partnerDirectCostAdjustmentsJson = NULL WHERE id = ?;`, [recId]);
    } catch (_) {}
    return undefined;
  }

  // 3. 按比例計算各案場應扣減之協力廠商直付金額（最高不超過各案場可扣上限）
  const effectiveDeductTarget = Math.min(partnerDirectNetTotal, totalSelfProjectAmount);
  const adjustments: Record<string, number> = {};
  const entries = Array.from(selfProjectTotals.entries());
  let allocated = 0;

  entries.forEach(([pid, amt], idx) => {
    let share = idx === entries.length - 1
      ? Math.max(0, effectiveDeductTarget - allocated)
      : Math.round((effectiveDeductTarget * amt) / totalSelfProjectAmount);
    share = Math.min(amt, share);
    if (share > 0) {
      adjustments[pid] = share;
      allocated += share;
    }
  });

  // 4. 扣減案場 actualCost 並記錄調整快照
  for (const [pid, amt] of Object.entries(adjustments)) {
    db.run(
      `UPDATE projects SET actualCost = MAX(0, actualCost - ${amt}), updatedAt = '${escapeSql(now)}' WHERE id = '${escapeSql(pid)}' AND isDeleted = 0;`
    );
  }

  const adjJson = Object.keys(adjustments).length > 0 ? JSON.stringify(adjustments) : undefined;
  try {
    db.run(
      `UPDATE ap_reconciliations SET partnerDirectCostAdjustmentsJson = ? WHERE id = ?;`,
      [adjJson || null, recId]
    );
  } catch (_) {}
  return adjJson;
}
