import type { Subcontract, SubcontractChangeOrder } from '../../types/erp';
import {
  formatLocalDateIso,
  getDbInstance,
  notifyListeners,
  saveDatabaseSnapshot
} from '../core/dbContext';
import { recordAuditLog } from './auditRepository';
import { getNextDocumentNumber } from './sequenceRepository';

function sqlStr(val?: string | null): string {
  if (val === undefined || val === null) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

// -------------------------------------------------------------
// 1. 下包合約主檔 CRUD 與變更單天花板重算
// -------------------------------------------------------------

export function getAllSubcontracts(): Subcontract[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return [];
  const res = dbInstance.exec(`
    SELECT id, contractCode, projectId, subcontractorId, companyId,
           subcontractorName, projectName, contractName,
           COALESCE(contractType, 'LUMP_SUM'),
           COALESCE(isTaxExclusive, 1),
           COALESCE(NULLIF(originalAmount, 0), totalAmount),
           totalAmount, retentionRate,
           COALESCE(retentionMethod, 'MANUAL'),
           prepaidAmount, prepaidRemaining,
           startDate, endDate, status, notes,
           COALESCE(isDeleted, 0), createdAt, updatedAt
    FROM subcontracts
    WHERE COALESCE(isDeleted, 0) = 0
    ORDER BY contractCode DESC;
  `);
  if (!res.length) return [];
  return res[0].values.map(v => ({
    id: String(v[0]),
    contractCode: String(v[1]),
    projectId: String(v[2]),
    subcontractorId: String(v[3]),
    companyId: String(v[4]),
    subcontractorName: String(v[5]),
    projectName: String(v[6]),
    contractName: String(v[7]),
    contractType: (v[8] === 'UNIT_PRICE' ? 'UNIT_PRICE' : 'LUMP_SUM') as Subcontract['contractType'],
    isTaxExclusive: Boolean(Number(v[9])),
    originalAmount: Number(v[10] || 0),
    totalAmount: Number(v[11] || 0),
    retentionRate: Number(v[12] || 10),
    retentionMethod: (v[13] || 'MANUAL') as Subcontract['retentionMethod'],
    prepaidAmount: Number(v[14] || 0),
    prepaidRemaining: Number(v[15] || 0),
    startDate: String(v[16] || ''),
    endDate: String(v[17] || ''),
    status: (v[18] || 'ACTIVE') as Subcontract['status'],
    notes: v[19] ? String(v[19]) : undefined,
    isDeleted: Boolean(v[20]),
    createdAt: v[21] ? String(v[21]) : undefined,
    updatedAt: v[22] ? String(v[22]) : undefined,
  }));
}

export function createSubcontract(
  data: {
    projectId: string;
    projectName: string;
    subcontractorId: string;
    subcontractorName: string;
    companyId: string;
    contractName: string;
    contractType: Subcontract['contractType'];
    isTaxExclusive: boolean;
    originalAmount: number;
    retentionRate: number;
    retentionMethod: Subcontract['retentionMethod'];
    prepaidAmount: number;
    startDate: string;
    endDate: string;
    notes?: string;
  },
  operatorName: string = '系統操作員'
): Subcontract {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const origAmt = Math.max(0, Math.round(Number(data.originalAmount || 0)));
  const prepaid = Math.max(0, Math.round(Number(data.prepaidAmount || 0)));
  if (!data.projectId || !data.subcontractorId || !data.contractName.trim()) {
    throw new Error('請完整填寫案場、協力商與發包合約名稱');
  }
  if (origAmt <= 0) {
    throw new Error('合約原始總金額必須大於 0');
  }

  const id = `SUB-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const contractCode = getNextDocumentNumber('SC', data.startDate || undefined);
  const now = new Date().toISOString();

  dbInstance.run(`
    INSERT INTO subcontracts (
      id, contractCode, projectId, subcontractorId, companyId,
      subcontractorName, projectName, contractName,
      contractType, isTaxExclusive, originalAmount, totalAmount,
      retentionRate, retentionMethod, prepaidAmount, prepaidRemaining,
      startDate, endDate, status, notes, isDeleted, createdAt, updatedAt
    ) VALUES (
      ${sqlStr(id)}, ${sqlStr(contractCode)}, ${sqlStr(data.projectId)}, ${sqlStr(data.subcontractorId)}, ${sqlStr(data.companyId)},
      ${sqlStr(data.subcontractorName)}, ${sqlStr(data.projectName)}, ${sqlStr(data.contractName.trim())},
      ${sqlStr(data.contractType || 'LUMP_SUM')}, ${data.isTaxExclusive ? 1 : 0}, ${origAmt}, ${origAmt},
      ${Number(data.retentionRate || 0)}, ${sqlStr(data.retentionMethod || 'MANUAL')}, ${prepaid}, ${prepaid},
      ${sqlStr(data.startDate)}, ${sqlStr(data.endDate)}, 'ACTIVE', ${sqlStr(data.notes || null)}, 0, ${sqlStr(now)}, ${sqlStr(now)}
    );
  `);

  try {
    dbInstance.run(
      `UPDATE projects SET committedCost = COALESCE(committedCost, 0) + ?, updatedAt = ? WHERE id = ?;`,
      [origAmt, now, data.projectId]
    );
  } catch (_) {}

  recordAuditLog(operatorName, '建立下包發包合約', '合約與下包估驗計價', contractCode, {
    合約編號: contractCode,
    合約名稱: data.contractName.trim(),
    承攬工程行: data.subcontractorName,
    案場名稱: data.projectName,
    計稅方式: data.isTaxExclusive ? '含5%營業稅發票' : '免稅工班 (鎖定0稅額)',
    簽約原始總價: `NT$ ${origAmt.toLocaleString()}`,
    預付款額度: `NT$ ${prepaid.toLocaleString()}`,
  });

  saveDatabaseSnapshot();
  notifyListeners();
  return getAllSubcontracts().find(s => s.id === id)!;
}

export function updateSubcontract(
  subcontractId: string,
  patch: {
    contractName?: string;
    isTaxExclusive?: boolean;
    retentionRate?: number;
    retentionMethod?: Subcontract['retentionMethod'];
    startDate?: string;
    endDate?: string;
    status?: Subcontract['status'];
    notes?: string;
  },
  operatorName: string = '系統操作員'
): Subcontract {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const current = getAllSubcontracts().find(s => s.id === subcontractId);
  if (!current) throw new Error('找不到該筆發包合約');

  // 原始總價於啟用後封印，金額變動須走變更單
  const now = new Date().toISOString();
  const nextName = patch.contractName?.trim() || current.contractName;
  const nextTaxEx = patch.isTaxExclusive !== undefined ? patch.isTaxExclusive : current.isTaxExclusive !== false;
  const nextRetRate = patch.retentionRate !== undefined ? Number(patch.retentionRate) : current.retentionRate;
  const nextRetMethod = patch.retentionMethod || current.retentionMethod || 'MANUAL';
  const nextStart = patch.startDate !== undefined ? patch.startDate : current.startDate;
  const nextEnd = patch.endDate !== undefined ? patch.endDate : current.endDate;
  const nextStatus = patch.status || current.status;
  const nextNotes = patch.notes !== undefined ? patch.notes : current.notes;

  dbInstance.run(`
    UPDATE subcontracts
    SET contractName = ${sqlStr(nextName)},
        isTaxExclusive = ${nextTaxEx ? 1 : 0},
        retentionRate = ${nextRetRate},
        retentionMethod = ${sqlStr(nextRetMethod)},
        startDate = ${sqlStr(nextStart)},
        endDate = ${sqlStr(nextEnd)},
        status = ${sqlStr(nextStatus)},
        notes = ${sqlStr(nextNotes || null)},
        updatedAt = ${sqlStr(now)}
    WHERE id = ${sqlStr(subcontractId)};
  `);

  recordAuditLog(operatorName, '更新發包合約條件', '合約與下包估驗計價', current.contractCode, {
    合約編號: current.contractCode,
    合約名稱: nextName,
    狀態: nextStatus,
    發票稅制: nextTaxEx ? '應稅5%' : '免稅工班',
  });

  saveDatabaseSnapshot();
  notifyListeners();
  return getAllSubcontracts().find(s => s.id === subcontractId)!;
}

// -------------------------------------------------------------
// 2. 分包追加減變更單 (Subcontract Change Orders) 與天花板重算
// -------------------------------------------------------------

export function getAllSubcontractChangeOrders(): SubcontractChangeOrder[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return [];
  try {
    const res = dbInstance.exec(`
      SELECT id, subcontractId, coNumber, itemType, amount, reason, status,
             createdBy, createdAt, approvedAt, COALESCE(isDeleted, 0)
      FROM subcontract_change_orders
      WHERE COALESCE(isDeleted, 0) = 0
      ORDER BY createdAt DESC, coNumber DESC;
    `);
    if (!res.length) return [];
    return res[0].values.map(v => ({
      id: String(v[0]),
      subcontractId: String(v[1]),
      coNumber: String(v[2]),
      itemType: v[3] === 'DEDUCTION' ? 'DEDUCTION' : 'NORMAL',
      amount: Math.abs(Number(v[4] || 0)),
      reason: String(v[5] || ''),
      status: (v[6] || 'PENDING') as SubcontractChangeOrder['status'],
      createdBy: v[7] ? String(v[7]) : undefined,
      createdAt: String(v[8] || ''),
      approvedAt: v[9] ? String(v[9]) : undefined,
      isDeleted: Boolean(v[10]),
    }));
  } catch (_) {
    return [];
  }
}

export function getChangeOrdersBySubcontract(subcontractId: string): SubcontractChangeOrder[] {
  return getAllSubcontractChangeOrders().filter(co => co.subcontractId === subcontractId);
}

function syncSubcontractCeilingFromCos(subcontractId: string): number {
  const dbInstance = getDbInstance();
  if (!dbInstance) return 0;
  const subRes = dbInstance.exec(
    `SELECT COALESCE(NULLIF(originalAmount, 0), totalAmount), totalAmount, projectId FROM subcontracts WHERE id = ?;`,
    [subcontractId]
  );
  if (!subRes.length || !subRes[0].values.length) return 0;
  const orig = Number(subRes[0].values[0][0] || 0);
  const oldTotal = Number(subRes[0].values[0][1] || 0);
  const projectId = String(subRes[0].values[0][2] || '');

  const cos = getChangeOrdersBySubcontract(subcontractId).filter(c => c.status === 'APPROVED');
  const addSum = cos.filter(c => c.itemType === 'NORMAL').reduce((s, c) => s + Math.round(c.amount), 0);
  const deductSum = cos.filter(c => c.itemType === 'DEDUCTION').reduce((s, c) => s + Math.round(c.amount), 0);
  const newCeiling = Math.max(0, orig + addSum - deductSum);
  const now = new Date().toISOString();

  dbInstance.run(`UPDATE subcontracts SET totalAmount = ?, updatedAt = ? WHERE id = ?;`, [newCeiling, now, subcontractId]);

  const diff = newCeiling - oldTotal;
  if (diff !== 0 && projectId) {
    try {
      dbInstance.run(
        `UPDATE projects SET committedCost = MAX(0, COALESCE(committedCost, 0) + ?), updatedAt = ? WHERE id = ?;`,
        [diff, now, projectId]
      );
    } catch (_) {}
  }
  return newCeiling;
}

export function createSubcontractChangeOrder(
  data: {
    subcontractId: string;
    itemType: 'NORMAL' | 'DEDUCTION';
    amount: number;
    reason: string;
    autoApprove?: boolean;
  },
  operatorName: string = '系統操作員'
): SubcontractChangeOrder {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const sub = getAllSubcontracts().find(s => s.id === data.subcontractId);
  if (!sub) throw new Error('找不到指定發包合約');
  const cleanAmt = Math.abs(Math.round(Number(data.amount || 0)));
  if (cleanAmt <= 0) throw new Error('變更單金額必須大於 0（減項亦請輸入正數）');
  if (!data.reason.trim()) throw new Error('請填寫追加減變更原因');

  const id = `CO-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const coNumber = getNextDocumentNumber('CO');
  const now = formatLocalDateIso();
  const status: SubcontractChangeOrder['status'] = data.autoApprove ? 'APPROVED' : 'PENDING';
  const approvedAt = data.autoApprove ? now : null;

  dbInstance.run(`
    INSERT INTO subcontract_change_orders (
      id, subcontractId, coNumber, itemType, amount, reason, status, createdBy, createdAt, approvedAt, isDeleted
    ) VALUES (
      ${sqlStr(id)}, ${sqlStr(data.subcontractId)}, ${sqlStr(coNumber)}, ${sqlStr(data.itemType)},
      ${cleanAmt}, ${sqlStr(data.reason.trim())}, ${sqlStr(status)}, ${sqlStr(operatorName)},
      ${sqlStr(now)}, ${sqlStr(approvedAt)}, 0
    );
  `);

  if (data.autoApprove) {
    syncSubcontractCeilingFromCos(data.subcontractId);
  }

  recordAuditLog(operatorName, data.autoApprove ? '開立並核准合約變更單' : '送審合約變更單', '合約與下包估驗計價', coNumber, {
    變更單號: coNumber,
    合約編號: sub.contractCode,
    變更類別: data.itemType === 'DEDUCTION' ? '粉紅追減 (-)' : '追加工程 (+)',
    變更金額: `NT$ ${cleanAmt.toLocaleString()}`,
    原因說明: data.reason.trim(),
  });

  saveDatabaseSnapshot();
  notifyListeners();
  return getAllSubcontractChangeOrders().find(c => c.id === id)!;
}

export function approveSubcontractChangeOrder(
  coId: string,
  operatorName: string = '系統主管'
): number {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const co = getAllSubcontractChangeOrders().find(c => c.id === coId);
  if (!co) throw new Error('找不到該變更單');
  if (co.status === 'APPROVED') return syncSubcontractCeilingFromCos(co.subcontractId);

  const now = formatLocalDateIso();
  dbInstance.run(`UPDATE subcontract_change_orders SET status = 'APPROVED', approvedAt = ? WHERE id = ?;`, [now, coId]);
  const newCeiling = syncSubcontractCeilingFromCos(co.subcontractId);

  recordAuditLog(operatorName, '核准合約追加減變更單', '合約與下包估驗計價', co.coNumber, {
    變更單號: co.coNumber,
    類型: co.itemType === 'DEDUCTION' ? '追減扣項' : '追加項目',
    金額: `NT$ ${co.amount.toLocaleString()}`,
    最新合約天花板: `NT$ ${newCeiling.toLocaleString()}`,
  });

  saveDatabaseSnapshot();
  notifyListeners();
  return newCeiling;
}

export function rejectSubcontractChangeOrder(coId: string, operatorName: string = '系統主管'): void {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const co = getAllSubcontractChangeOrders().find(c => c.id === coId);
  if (!co) throw new Error('找不到該變更單');
  if (co.status === 'APPROVED') throw new Error('已核准計入合約天花板之變更單無法直接駁回');

  dbInstance.run(`UPDATE subcontract_change_orders SET status = 'REJECTED' WHERE id = ?;`, [coId]);
  recordAuditLog(operatorName, '駁回合約變更單', '合約與下包估驗計價', co.coNumber, {
    變更單號: co.coNumber,
    原因: co.reason,
  });

  saveDatabaseSnapshot();
  notifyListeners();
}
