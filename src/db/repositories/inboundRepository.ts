import type {
  InboundBillingStatus,
  InboundReceipt,
  InboundReceiptItem,
  InboundReceiptStatus
} from '../../types/erp';
import {
  getDbInstance,
  notifyListeners,
  saveDatabaseSnapshot
} from '../core/dbContext';
import { ensureDatabaseIntegrity } from '../core/dbIntegrity';
import { logAudit } from './auditRepository';
import {
  applyInboundItemsProjectCostDelta,
  computeReceiptBillingAmounts,
  getNextAutoDeliveryNoteNumber,
  insertInboundReceiptItems,
  resolveReceiptItemsAndHeaderProjectSummary
} from './inboundCostAndAutoHelper';
import { getNextDocumentNumber } from './sequenceRepository';

// ============================================================================
// 🚚 現場進貨簽收模組 (Inbound Goods Management - 直入案場成本 A 模式)
// ============================================================================

export function getAllInboundReceipts(filters?: {
  companyId?: string;
  projectId?: string;
  vendorId?: string;
  status?: string;
  billingStatus?: string;
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
}): InboundReceipt[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return [];
  ensureDatabaseIntegrity(dbInstance);

  let query = filters?.onlyDeleted
    ? `SELECT * FROM inbound_receipts WHERE isDeleted = 1`
    : filters?.includeDeleted
    ? `SELECT * FROM inbound_receipts WHERE 1=1`
    : `SELECT * FROM inbound_receipts WHERE isDeleted = 0`;

  if (filters?.companyId) {
    query += ` AND companyId = '${filters.companyId}'`;
  }
  if (filters?.vendorId) {
    query += ` AND vendorId = '${filters.vendorId}'`;
  }
  if (filters?.status) {
    query += ` AND status = '${filters.status}'`;
  }
  if (filters?.billingStatus) {
    query += ` AND billingStatus = '${filters.billingStatus}'`;
  }

  query += ` ORDER BY receivedDate DESC, receiptNumber DESC;`;

  const res = dbInstance.exec(query);
  if (!res.length || !res[0].values.length) return [];

  const cols = res[0].columns;
  const colIdx = (name: string) => cols.indexOf(name);
  const idx = {
    id: colIdx('id'),
    receiptNumber: colIdx('receiptNumber'),
    companyId: colIdx('companyId'),
    projectId: colIdx('projectId'),
    projectNameSnapshot: colIdx('projectNameSnapshot'),
    projectCodeSnapshot: colIdx('projectCodeSnapshot'),
    vendorId: colIdx('vendorId'),
    vendorNameSnapshot: colIdx('vendorNameSnapshot'),
    vendorTaxIdSnapshot: colIdx('vendorTaxIdSnapshot'),
    deliveryNoteNumber: colIdx('deliveryNoteNumber'),
    orderNumber: colIdx('orderNumber'),
    receivedDate: colIdx('receivedDate'),
    receivedBy: colIdx('receivedBy'),
    totalAmount: colIdx('totalAmount'),
    billingStatus: colIdx('billingStatus'),
    reconciliationId: colIdx('reconciliationId'),
    reconciliationNumber: colIdx('reconciliationNumber'),
    purchaseOrderId: colIdx('purchaseOrderId'),
    parentReceiptId: colIdx('parentReceiptId'),
    parentReceiptNumber: colIdx('parentReceiptNumber'),
    splitGroupTag: colIdx('splitGroupTag'),
    status: colIdx('status'),
    attachmentFileId: colIdx('attachmentFileId'),
    attachmentFileName: colIdx('attachmentFileName'),
    notes: colIdx('notes'),
    isDeleted: colIdx('isDeleted'),
    version: colIdx('version'),
    createdAt: colIdx('createdAt'),
    updatedAt: colIdx('updatedAt'),
  };

  const receipts: InboundReceipt[] = res[0].values.map(row => ({
    id: String(row[idx.id !== -1 ? idx.id : 0]),
    receiptNumber: String(row[idx.receiptNumber !== -1 ? idx.receiptNumber : 1]),
    companyId: String(row[idx.companyId !== -1 ? idx.companyId : 2]),
    projectId: String(row[idx.projectId !== -1 ? idx.projectId : 3]),
    projectNameSnapshot: idx.projectNameSnapshot !== -1 && row[idx.projectNameSnapshot] ? String(row[idx.projectNameSnapshot]) : undefined,
    projectCodeSnapshot: idx.projectCodeSnapshot !== -1 && row[idx.projectCodeSnapshot] ? String(row[idx.projectCodeSnapshot]) : undefined,
    vendorId: String(row[idx.vendorId !== -1 ? idx.vendorId : 5]),
    vendorNameSnapshot: idx.vendorNameSnapshot !== -1 && row[idx.vendorNameSnapshot] ? String(row[idx.vendorNameSnapshot]) : undefined,
    vendorTaxIdSnapshot: idx.vendorTaxIdSnapshot !== -1 && row[idx.vendorTaxIdSnapshot] ? String(row[idx.vendorTaxIdSnapshot]) : undefined,
    deliveryNoteNumber: idx.deliveryNoteNumber !== -1 && row[idx.deliveryNoteNumber] ? String(row[idx.deliveryNoteNumber]) : '',
    orderNumber: idx.orderNumber !== -1 && row[idx.orderNumber] ? String(row[idx.orderNumber]) : undefined,
    receivedDate: idx.receivedDate !== -1 && row[idx.receivedDate] ? String(row[idx.receivedDate]) : '',
    receivedBy: idx.receivedBy !== -1 && row[idx.receivedBy] ? String(row[idx.receivedBy]) : '',
    totalAmount: Number(idx.totalAmount !== -1 ? row[idx.totalAmount] : 0),
    billingStatus: ((idx.billingStatus !== -1 && row[idx.billingStatus]) || 'PENDING_BILLING') as InboundBillingStatus,
    reconciliationId: idx.reconciliationId !== -1 && row[idx.reconciliationId] ? String(row[idx.reconciliationId]) : undefined,
    reconciliationNumber: idx.reconciliationNumber !== -1 && row[idx.reconciliationNumber] ? String(row[idx.reconciliationNumber]) : undefined,
    purchaseOrderId: idx.purchaseOrderId !== -1 && row[idx.purchaseOrderId] ? String(row[idx.purchaseOrderId]) : undefined,
    parentReceiptId: idx.parentReceiptId !== -1 && row[idx.parentReceiptId] ? String(row[idx.parentReceiptId]) : undefined,
    parentReceiptNumber: idx.parentReceiptNumber !== -1 && row[idx.parentReceiptNumber] ? String(row[idx.parentReceiptNumber]) : undefined,
    splitGroupTag: idx.splitGroupTag !== -1 && row[idx.splitGroupTag] ? String(row[idx.splitGroupTag]) : undefined,
    status: ((idx.status !== -1 && row[idx.status]) || 'DRAFT') as InboundReceiptStatus,
    attachmentFileId: idx.attachmentFileId !== -1 && row[idx.attachmentFileId] ? String(row[idx.attachmentFileId]) : undefined,
    attachmentFileName: idx.attachmentFileName !== -1 && row[idx.attachmentFileName] ? String(row[idx.attachmentFileName]) : undefined,
    notes: idx.notes !== -1 && row[idx.notes] ? String(row[idx.notes]) : undefined,
    isDeleted: idx.isDeleted !== -1 ? Boolean(row[idx.isDeleted]) : false,
    version: idx.version !== -1 ? Number(row[idx.version] || 1) : 1,
    createdAt: idx.createdAt !== -1 && row[idx.createdAt] ? String(row[idx.createdAt]) : '',
    updatedAt: idx.updatedAt !== -1 && row[idx.updatedAt] ? String(row[idx.updatedAt]) : '',
    items: [],
  }));

  for (const r of receipts) {
    r.items = getInboundReceiptItems(r.id);
  }

  if (filters?.projectId) {
    const pid = filters.projectId;
    return receipts.filter(
      r => r.projectId === pid || (r.items || []).some(it => it.projectId === pid)
    );
  }

  return receipts;
}

export function getInboundReceiptItems(receiptId: string): InboundReceiptItem[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return [];
  const res = dbInstance.exec(
    `SELECT id, receiptId, itemCode, itemName, spec, unit, quantity, unitPrice, lineTotal, notes,
            projectId, projectNameSnapshot, projectCodeSnapshot,
            billingOwnership, directPayPartnerId, directPayPartnerNameSnapshot
     FROM inbound_receipt_items
     WHERE receiptId = ?
     ORDER BY id ASC;`,
    [receiptId]
  );
  if (!res.length || !res[0].values.length) return [];

  return res[0].values.map(row => ({
    id: String(row[0]),
    receiptId: String(row[1]),
    itemCode: row[2] ? String(row[2]) : undefined,
    itemName: String(row[3] || ''),
    spec: row[4] ? String(row[4]) : undefined,
    unit: String(row[5] || '式'),
    quantity: Number(row[6] || 0),
    unitPrice: Number(row[7] || 0),
    lineTotal: Number(row[8] || 0),
    notes: row[9] ? String(row[9]) : undefined,
    projectId: row[10] ? String(row[10]) : undefined,
    projectNameSnapshot: row[11] ? String(row[11]) : undefined,
    projectCodeSnapshot: row[12] ? String(row[12]) : undefined,
    billingOwnership: row[13] === 'PARTNER_DIRECT' ? 'PARTNER_DIRECT' : 'SELF',
    directPayPartnerId: row[14] ? String(row[14]) : undefined,
    directPayPartnerNameSnapshot: row[15] ? String(row[15]) : undefined,
  }));
}

export function getInboundReceiptById(id: string): InboundReceipt | null {
  const dbInstance = getDbInstance();
  if (!dbInstance) return null;
  const receipts = getAllInboundReceipts({ includeDeleted: true });
  return receipts.find(r => r.id === id) || null;
}

export function createInboundReceipt(
  data: Partial<InboundReceipt>,
  items: Partial<InboundReceiptItem>[] = []
): InboundReceipt {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未就緒');
  ensureDatabaseIntegrity(dbInstance);

  const now = new Date().toISOString();
  const id = data.id || `INB-REC-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const receivedDate = data.receivedDate || now.slice(0, 10);
  const status: InboundReceiptStatus = data.status || 'DRAFT';
  const billingStatus: InboundBillingStatus = data.billingStatus || 'PENDING_BILLING';

  let receiptNumber = data.receiptNumber;
  if (!receiptNumber || receiptNumber.trim() === '') {
    receiptNumber = status === 'POSTED'
      ? getNextDocumentNumber('INB', receivedDate)
      : `TEMP-${Date.now().toString().slice(-6)}`;
  }

  let deliveryNoteNumber = (data.deliveryNoteNumber || '').trim();
  if (status === 'POSTED' && !deliveryNoteNumber) {
    deliveryNoteNumber = getNextAutoDeliveryNoteNumber(undefined, dbInstance);
  }

  let vendorNameSnapshot = data.vendorNameSnapshot;
  let vendorTaxIdSnapshot = data.vendorTaxIdSnapshot;
  if ((!vendorNameSnapshot || !vendorTaxIdSnapshot) && data.vendorId) {
    const bpRes = dbInstance.exec(`SELECT name, taxId FROM business_partners WHERE id = ?;`, [data.vendorId]);
    if (bpRes.length && bpRes[0].values.length) {
      vendorNameSnapshot = vendorNameSnapshot || String(bpRes[0].values[0][0]);
      vendorTaxIdSnapshot = vendorTaxIdSnapshot || String(bpRes[0].values[0][1]);
    }
  }

  let totalAmount = 0;
  const rawItems: InboundReceiptItem[] = items.map((it, idx) => {
    const qty = Number(it.quantity || 0);
    const price = Number(it.unitPrice || 0);
    const lineTotal = Number(it.lineTotal !== undefined ? it.lineTotal : (qty * price));
    totalAmount += lineTotal;
    return {
      id: it.id || `INBI-${Date.now()}-${idx + 1}`,
      receiptId: id,
      itemCode: it.itemCode || '',
      itemName: it.itemName || '未命名材料',
      spec: it.spec || '',
      unit: it.unit || '式',
      quantity: qty,
      unitPrice: price,
      lineTotal,
      notes: it.notes || '',
      projectId: it.projectId,
      projectNameSnapshot: it.projectNameSnapshot,
      projectCodeSnapshot: it.projectCodeSnapshot,
      billingOwnership: it.billingOwnership === 'PARTNER_DIRECT' ? 'PARTNER_DIRECT' : 'SELF',
      directPayPartnerId: it.directPayPartnerId,
      directPayPartnerNameSnapshot: it.directPayPartnerNameSnapshot,
    };
  });

  const {
    resolvedItems,
    primaryProjectId,
    projectNameSnapshot,
    projectCodeSnapshot,
  } = resolveReceiptItemsAndHeaderProjectSummary(
    dbInstance,
    rawItems,
    data.projectId || '',
    data.projectNameSnapshot,
    data.projectCodeSnapshot
  );

  dbInstance.run(
    `INSERT INTO inbound_receipts (
      id, receiptNumber, companyId, projectId, projectNameSnapshot, projectCodeSnapshot,
      vendorId, vendorNameSnapshot, vendorTaxIdSnapshot, deliveryNoteNumber, orderNumber,
      receivedDate, receivedBy, totalAmount, billingStatus,
      reconciliationId, reconciliationNumber, purchaseOrderId,
      parentReceiptId, parentReceiptNumber, splitGroupTag,
      status, attachmentFileId, attachmentFileName, notes,
      isDeleted, version, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?);`,
    [
      id,
      receiptNumber,
      data.companyId || 'UNASSIGNED',
      primaryProjectId,
      projectNameSnapshot,
      projectCodeSnapshot,
      data.vendorId || '',
      vendorNameSnapshot || '',
      vendorTaxIdSnapshot || '',
      deliveryNoteNumber,
      data.orderNumber || null,
      receivedDate,
      data.receivedBy || '點收人',
      totalAmount,
      billingStatus,
      data.reconciliationId || null,
      data.reconciliationNumber || null,
      data.purchaseOrderId || null,
      data.parentReceiptId || null,
      data.parentReceiptNumber || null,
      data.splitGroupTag?.trim() || null,
      status,
      data.attachmentFileId || null,
      data.attachmentFileName || null,
      data.notes || null,
      now,
      now,
    ]
  );

  insertInboundReceiptItems(dbInstance, id, resolvedItems);

  if (status === 'POSTED') {
    applyInboundItemsProjectCostDelta(dbInstance, resolvedItems, primaryProjectId, 1, now);
  }

  saveDatabaseSnapshot();
  notifyListeners();

  return {
    id,
    receiptNumber,
    companyId: data.companyId || 'UNASSIGNED',
    projectId: primaryProjectId,
    projectNameSnapshot,
    projectCodeSnapshot,
    vendorId: data.vendorId || '',
    vendorNameSnapshot,
    vendorTaxIdSnapshot,
    deliveryNoteNumber,
    orderNumber: data.orderNumber,
    receivedDate,
    receivedBy: data.receivedBy || '點收人',
    totalAmount,
    billingStatus,
    reconciliationId: data.reconciliationId,
    reconciliationNumber: data.reconciliationNumber,
    purchaseOrderId: data.purchaseOrderId,
    parentReceiptId: data.parentReceiptId,
    parentReceiptNumber: data.parentReceiptNumber,
    splitGroupTag: data.splitGroupTag?.trim() || undefined,
    status,
    attachmentFileId: data.attachmentFileId,
    attachmentFileName: data.attachmentFileName,
    notes: data.notes,
    isDeleted: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
    items: resolvedItems,
  };
}

export function updateInboundReceipt(
  id: string,
  data: Partial<InboundReceipt>,
  items?: Partial<InboundReceiptItem>[]
): InboundReceipt {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未就緒');
  ensureDatabaseIntegrity(dbInstance);

  const existing = getInboundReceiptById(id);
  if (!existing) throw new Error(`找不到進貨簽收單: ${id}`);
  if (existing.billingStatus === 'BILLED') {
    throw new Error('該進貨簽收單已納入會計對帳單請款，依法鎖定禁止修改');
  }

  const now = new Date().toISOString();
  const newVersion = (existing.version || 1) + 1;
  const nextStatus = (data.status || existing.status) as InboundReceiptStatus;

  if (existing.status === 'POSTED') {
    applyInboundItemsProjectCostDelta(dbInstance, existing.items || [], existing.projectId, -1, now);
  }

  const headerProjectIdInput = data.projectId !== undefined ? data.projectId : existing.projectId;
  const headerProjectNameInput = data.projectNameSnapshot !== undefined ? data.projectNameSnapshot : existing.projectNameSnapshot;
  const headerProjectCodeInput = data.projectCodeSnapshot !== undefined ? data.projectCodeSnapshot : existing.projectCodeSnapshot;

  let totalAmount = existing.totalAmount;
  let finalItems: InboundReceiptItem[] = existing.items || [];
  let primaryProjectId = headerProjectIdInput;
  let finalProjectName = headerProjectNameInput || '';
  let finalProjectCode = headerProjectCodeInput || '';

  if (items && items.length > 0) {
    dbInstance.run(`DELETE FROM inbound_receipt_items WHERE receiptId = ?;`, [id]);
    totalAmount = 0;
    const rawItems: InboundReceiptItem[] = items.map((it, idx) => {
      const qty = Number(it.quantity || 0);
      const price = Number(it.unitPrice || 0);
      const lineTotal = Number(it.lineTotal !== undefined ? it.lineTotal : (qty * price));
      totalAmount += lineTotal;
      return {
        id: it.id || `INBI-${Date.now()}-${idx + 1}`,
        receiptId: id,
        itemCode: it.itemCode || '',
        itemName: it.itemName || '材料',
        spec: it.spec || '',
        unit: it.unit || '式',
        quantity: qty,
        unitPrice: price,
        lineTotal,
        notes: it.notes || '',
        projectId: it.projectId,
        projectNameSnapshot: it.projectNameSnapshot,
        projectCodeSnapshot: it.projectCodeSnapshot,
        billingOwnership: it.billingOwnership === 'PARTNER_DIRECT' ? 'PARTNER_DIRECT' : 'SELF',
        directPayPartnerId: it.directPayPartnerId,
        directPayPartnerNameSnapshot: it.directPayPartnerNameSnapshot,
      };
    });

    const summary = resolveReceiptItemsAndHeaderProjectSummary(
      dbInstance,
      rawItems,
      headerProjectIdInput,
      headerProjectNameInput,
      headerProjectCodeInput
    );
    finalItems = summary.resolvedItems;
    primaryProjectId = summary.primaryProjectId;
    finalProjectName = summary.projectNameSnapshot;
    finalProjectCode = summary.projectCodeSnapshot;
    insertInboundReceiptItems(dbInstance, id, finalItems);
  } else if (data.projectId !== undefined) {
    const summary = resolveReceiptItemsAndHeaderProjectSummary(
      dbInstance,
      finalItems,
      headerProjectIdInput,
      headerProjectNameInput,
      headerProjectCodeInput
    );
    primaryProjectId = summary.primaryProjectId;
    finalProjectName = summary.projectNameSnapshot;
    finalProjectCode = summary.projectCodeSnapshot;
  }

  let effectiveDn = data.deliveryNoteNumber !== undefined
    ? data.deliveryNoteNumber.trim()
    : (existing.deliveryNoteNumber || '').trim();
  if (nextStatus === 'POSTED' && !effectiveDn) {
    effectiveDn = getNextAutoDeliveryNoteNumber(undefined, dbInstance);
  }

  const updates: string[] = [
    `version = ${newVersion}`,
    `updatedAt = '${now}'`,
    `totalAmount = ${totalAmount}`,
    `projectId = '${primaryProjectId.replace(/'/g, "''")}'`,
    `projectNameSnapshot = '${finalProjectName.replace(/'/g, "''")}'`,
    `projectCodeSnapshot = '${finalProjectCode.replace(/'/g, "''")}'`,
    `deliveryNoteNumber = '${effectiveDn.replace(/'/g, "''")}'`,
  ];

  if (data.companyId !== undefined) updates.push(`companyId = '${data.companyId.replace(/'/g, "''")}'`);
  if (data.orderNumber !== undefined) updates.push(`orderNumber = ${data.orderNumber ? `'${data.orderNumber.replace(/'/g, "''")}'` : 'NULL'}`);
  if (data.receivedDate !== undefined) updates.push(`receivedDate = '${data.receivedDate}'`);
  if (data.receivedBy !== undefined) updates.push(`receivedBy = '${data.receivedBy.replace(/'/g, "''")}'`);
  if (data.notes !== undefined) updates.push(`notes = '${(data.notes || '').replace(/'/g, "''")}'`);
  if (data.status !== undefined) updates.push(`status = '${data.status}'`);
  if (data.purchaseOrderId !== undefined) updates.push(`purchaseOrderId = ${data.purchaseOrderId ? `'${data.purchaseOrderId}'` : 'NULL'}`);
  if (data.attachmentFileId !== undefined) updates.push(`attachmentFileId = ${data.attachmentFileId ? `'${data.attachmentFileId}'` : 'NULL'}`);
  if (data.attachmentFileName !== undefined) updates.push(`attachmentFileName = ${data.attachmentFileName ? `'${data.attachmentFileName.replace(/'/g, "''")}'` : 'NULL'}`);

  if (data.vendorId !== undefined) {
    updates.push(`vendorId = '${data.vendorId}'`);
    const venRes = dbInstance.exec(`SELECT name, taxId FROM business_partners WHERE id = ? AND isDeleted = 0;`, [data.vendorId]);
    if (venRes.length && venRes[0].values.length) {
      const venName = String(venRes[0].values[0][0] || '');
      const venTax = String(venRes[0].values[0][1] || '');
      updates.push(`vendorNameSnapshot = '${venName.replace(/'/g, "''")}'`);
      updates.push(`vendorTaxIdSnapshot = '${venTax.replace(/'/g, "''")}'`);
    }
  }

  dbInstance.run(`UPDATE inbound_receipts SET ${updates.join(', ')} WHERE id = '${id}';`);

  if (nextStatus === 'POSTED') {
    applyInboundItemsProjectCostDelta(dbInstance, finalItems, primaryProjectId, 1, now);
  }

  saveDatabaseSnapshot();
  notifyListeners();

  return getInboundReceiptById(id)!;
}

export function postInboundReceipt(id: string): InboundReceipt {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未就緒');
  const existing = getInboundReceiptById(id);
  if (!existing) throw new Error(`找不到進貨簽收單: ${id}`);

  let receiptNumber = existing.receiptNumber;
  if (receiptNumber.startsWith('TEMP-') || !receiptNumber) {
    receiptNumber = getNextDocumentNumber('INB', existing.receivedDate);
  }

  let deliveryNoteNumber = (existing.deliveryNoteNumber || '').trim();
  if (!deliveryNoteNumber) {
    deliveryNoteNumber = getNextAutoDeliveryNoteNumber(undefined, dbInstance);
  }

  const now = new Date().toISOString();
  const alreadyPosted = existing.status === 'POSTED';

  dbInstance.run(
    `UPDATE inbound_receipts
     SET status = 'POSTED',
         billingStatus = 'PENDING_BILLING',
         receiptNumber = ?,
         deliveryNoteNumber = ?,
         updatedAt = ?
     WHERE id = ?;`,
    [receiptNumber, deliveryNoteNumber, now, id]
  );

  if (!alreadyPosted) {
    applyInboundItemsProjectCostDelta(dbInstance, existing.items || [], existing.projectId, 1, now);
  }

  saveDatabaseSnapshot();
  notifyListeners();

  return getInboundReceiptById(id)!;
}

export function voidInboundReceipt(id: string, notes?: string): InboundReceipt {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未就緒');
  const existing = getInboundReceiptById(id);
  if (!existing) throw new Error(`找不到進貨簽收單: ${id}`);

  if (existing.billingStatus === 'BILLED') {
    throw new Error('此進貨單已由會計完成請款對帳，禁止逕行作廢；須先由會計取消對帳');
  }

  const now = new Date().toISOString();
  const updatedNotes = notes ? `${existing.notes || ''} [作廢原因: ${notes}]` : existing.notes;

  dbInstance.run(
    `UPDATE inbound_receipts SET status = 'VOIDED', notes = ?, updatedAt = ? WHERE id = ?;`,
    [updatedNotes || null, now, id]
  );

  if (existing.status === 'POSTED') {
    applyInboundItemsProjectCostDelta(dbInstance, existing.items || [], existing.projectId, -1, now);
  }

  saveDatabaseSnapshot();
  notifyListeners();

  return getInboundReceiptById(id)!;
}

export function splitInboundReceiptByItems(
  receiptId: string,
  itemIdsToSplit: string[],
  options?: {
    operatorName?: string;
    splitTag?: string;
    companyId?: string;
    notes?: string;
  }
): { parentReceipt: InboundReceipt; childReceipt: InboundReceipt } {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未就緒');
  ensureDatabaseIntegrity(dbInstance);

  const existing = getInboundReceiptById(receiptId);
  if (!existing) throw new Error(`找不到進貨簽收單: ${receiptId}`);
  if (existing.status === 'VOIDED') throw new Error('已作廢之進貨單不可進行拆單');
  if (existing.billingStatus !== 'PENDING_BILLING') {
    throw new Error('該進貨單已納入會計對帳請款，禁止拆單；請先作廢或解除對帳後再執行');
  }

  const allItems = existing.items || [];
  if (allItems.length < 2) {
    throw new Error('進貨明細須至少包含 2 筆以上材料項目才能拆出獨立子單');
  }

  const splitIdSet = new Set(itemIdsToSplit);
  const selectedItems = allItems.filter(it => splitIdSet.has(it.id));
  const remainingItems = allItems.filter(it => !splitIdSet.has(it.id));

  if (selectedItems.length === 0) throw new Error('請至少勾選 1 筆要拆出獨立請款的進貨明細');
  if (remainingItems.length === 0) throw new Error('不可將全部明細都拆出，母單須至少保留 1 筆明細');

  let seq = 1;
  let childNumber = `${existing.receiptNumber}-${seq}`;
  while (true) {
    const dupCheck = dbInstance.exec(`SELECT id FROM inbound_receipts WHERE receiptNumber = ?;`, [childNumber]);
    if (!dupCheck.length || !dupCheck[0].values.length) break;
    seq++;
    childNumber = `${existing.receiptNumber}-${seq}`;
  }

  const now = new Date().toISOString();
  const childId = `INB-REC-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const childTotal = selectedItems.reduce((s, it) => s + Number(it.lineTotal || 0), 0);
  const parentRemainingTotal = remainingItems.reduce((s, it) => s + Number(it.lineTotal || 0), 0);

  const childProj = resolveReceiptItemsAndHeaderProjectSummary(dbInstance, selectedItems, existing.projectId, existing.projectNameSnapshot, existing.projectCodeSnapshot);
  const parentProj = resolveReceiptItemsAndHeaderProjectSummary(dbInstance, remainingItems, existing.projectId, existing.projectNameSnapshot, existing.projectCodeSnapshot);

  const splitTag = options?.splitTag?.trim() || undefined;
  const childCompanyId = options?.companyId || existing.companyId || 'UNASSIGNED';
  const childNotes = [
    options?.notes?.trim(),
    splitTag ? `[${splitTag}]` : '',
    `自母單 ${existing.receiptNumber} 拆出`,
  ]
    .filter(Boolean)
    .join(' · ');

  dbInstance.run(
    `INSERT INTO inbound_receipts (
      id, receiptNumber, companyId, projectId, projectNameSnapshot, projectCodeSnapshot,
      vendorId, vendorNameSnapshot, vendorTaxIdSnapshot, deliveryNoteNumber, orderNumber,
      receivedDate, receivedBy, totalAmount, billingStatus,
      reconciliationId, reconciliationNumber, purchaseOrderId,
      parentReceiptId, parentReceiptNumber, splitGroupTag,
      status, attachmentFileId, attachmentFileName, notes,
      isDeleted, version, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_BILLING', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?);`,
    [
      childId,
      childNumber,
      childCompanyId,
      childProj.primaryProjectId,
      childProj.projectNameSnapshot,
      childProj.projectCodeSnapshot,
      existing.vendorId,
      existing.vendorNameSnapshot || '',
      existing.vendorTaxIdSnapshot || '',
      existing.deliveryNoteNumber || '',
      existing.orderNumber || null,
      existing.receivedDate,
      existing.receivedBy || '點收人',
      childTotal,
      existing.purchaseOrderId || null,
      existing.id,
      existing.receiptNumber,
      splitTag || null,
      existing.status,
      existing.attachmentFileId || null,
      existing.attachmentFileName || null,
      childNotes || null,
      now,
      now,
    ]
  );

  for (const item of selectedItems) {
    dbInstance.run(
      `UPDATE inbound_receipt_items SET receiptId = ? WHERE id = ? AND receiptId = ?;`,
      [childId, item.id, existing.id]
    );
  }

  dbInstance.run(
    `UPDATE inbound_receipts
     SET totalAmount = ?, projectId = ?, projectNameSnapshot = ?, projectCodeSnapshot = ?, version = version + 1, updatedAt = ?
     WHERE id = ?;`,
    [parentRemainingTotal, parentProj.primaryProjectId, parentProj.projectNameSnapshot, parentProj.projectCodeSnapshot, now, existing.id]
  );

  const operatorName = options?.operatorName || '系統操作員';
  logAudit(
    dbInstance,
    operatorName,
    '進貨明細拆單',
    '現場進貨簽收單',
    existing.receiptNumber,
    {
      '母單單號': existing.receiptNumber,
      '原明細筆數': `${allItems.length} 筆`,
      '原未稅總額': `NT$ ${existing.totalAmount.toLocaleString()}`,
    },
    {
      '拆出子單號': childNumber,
      '子單筆數／金額': `${selectedItems.length} 筆 / NT$ ${childTotal.toLocaleString()}`,
      '母單剩餘筆數／金額': `${remainingItems.length} 筆 / NT$ ${parentRemainingTotal.toLocaleString()}`,
      '分組標籤': splitTag || '未指定',
      '案場成本變化': 'NT$ 0 (總額守恆不重複計入)',
    }
  );

  saveDatabaseSnapshot();
  notifyListeners();

  return {
    parentReceipt: getInboundReceiptById(existing.id)!,
    childReceipt: getInboundReceiptById(childId)!,
  };
}

export function deleteInboundReceipt(
  id: string,
  operatorName: string = '系統操作員',
  reason: string = '現場日常管理刪除'
): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance) return false;
  const existing = getInboundReceiptById(id);
  if (!existing) return false;

  if (existing.status === 'POSTED' || existing.billingStatus === 'BILLED') {
    throw new Error('已過帳或已對帳之進貨單據禁止物理刪除，請使用「作廢」功能');
  }

  const now = new Date().toISOString();
  dbInstance.run(`UPDATE inbound_receipts SET isDeleted = 1, updatedAt = '${now}' WHERE id = '${id}';`);
  logAudit(dbInstance, operatorName, '軟刪除', '現場進貨簽收單', id, {
    '單據編號': existing.receiptNumber,
    '廠商送貨單號': existing.deliveryNoteNumber,
    '進貨廠商': existing.vendorNameSnapshot,
    '總金額': existing.totalAmount,
    '原狀態': '正常有效'
  }, {
    '刪除狀態': '已軟刪除 (一般用戶與Admin均隱蔽，Superadmin 可在救援中心檢視並救回)',
    '刪除人': operatorName,
    '刪除原因': reason,
    '刪除時間': now
  });
  saveDatabaseSnapshot();
  notifyListeners();
  return true;
}

export function restoreInboundReceipt(id: string, operatorName: string = 'Superadmin'): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance) return false;
  const res = dbInstance.exec(`SELECT receiptNumber, vendorNameSnapshot FROM inbound_receipts WHERE id = '${id}';`);
  const receiptNumber = res[0]?.values[0]?.[0] ? String(res[0].values[0][0]) : id;
  const vendorName = res[0]?.values[0]?.[1] ? String(res[0].values[0][1]) : '';
  const now = new Date().toISOString();
  dbInstance.run(`UPDATE inbound_receipts SET isDeleted = 0, updatedAt = '${now}' WHERE id = '${id}';`);
  logAudit(dbInstance, operatorName, '救援還原', '現場進貨簽收單', id, {
    '單據編號': receiptNumber,
    '刪除狀態': '已軟刪除'
  }, {
    '單據編號': receiptNumber,
    '廠商': vendorName,
    '刪除狀態': '已救援還原服役 (所有同仁立即可見)',
    '救援人': operatorName,
    '救援時間': now
  });
  saveDatabaseSnapshot();
  notifyListeners();
  return true;
}

export function purgeInboundReceipt(id: string, operatorName: string = 'Superadmin'): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance) return false;
  const res = dbInstance.exec(`SELECT receiptNumber FROM inbound_receipts WHERE id = '${id}';`);
  const receiptNumber = res[0]?.values[0]?.[0] ? String(res[0].values[0][0]) : id;
  const now = new Date().toISOString();
  dbInstance.run(`DELETE FROM inbound_receipt_items WHERE receiptId = '${id}';`);
  dbInstance.run(`DELETE FROM inbound_receipts WHERE id = '${id}';`);
  logAudit(dbInstance, operatorName, '永久抹除', '現場進貨簽收單', id, {
    '單據編號': receiptNumber,
    '狀態': '已軟刪除'
  }, {
    '狀態': '已自資料庫永久抹除物理清除',
    '執行人': operatorName,
    '抹除時間': now
  });
  saveDatabaseSnapshot();
  notifyListeners();
  return true;
}

export function getDeletedInboundReceipts(): InboundReceipt[] {
  return getAllInboundReceipts({ onlyDeleted: true });
}

export interface VendorPoolSummary {
  vendorId: string;
  vendorName: string;
  vendorTaxId: string;
  pendingCount: number;
  pendingTotalAmount: number;
  billedCount: number;
  billedTotalAmount: number;
  earliestDate: string;
  latestDate: string;
}

export function getVendorLedgerPoolSummary(companyId?: string): VendorPoolSummary[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return [];
  ensureDatabaseIntegrity(dbInstance);

  const receipts = getAllInboundReceipts({ companyId });
  const poolMap = new Map<string, VendorPoolSummary>();

  for (const r of receipts) {
    if (r.status === 'VOIDED') continue;
    const { selfPayableAmount } = computeReceiptBillingAmounts(r);
    if (selfPayableAmount <= 0) continue;

    let item = poolMap.get(r.vendorId);
    if (!item) {
      item = {
        vendorId: r.vendorId,
        vendorName: r.vendorNameSnapshot || '廠商',
        vendorTaxId: r.vendorTaxIdSnapshot || '',
        pendingCount: 0,
        pendingTotalAmount: 0,
        billedCount: 0,
        billedTotalAmount: 0,
        earliestDate: r.receivedDate,
        latestDate: r.receivedDate,
      };
      poolMap.set(r.vendorId, item);
    }

    if (r.billingStatus === 'PENDING_BILLING' && r.status === 'POSTED') {
      item.pendingCount++;
      item.pendingTotalAmount += selfPayableAmount;
    } else if (r.billingStatus === 'BILLED') {
      item.billedCount++;
      item.billedTotalAmount += selfPayableAmount;
    }

    if (r.receivedDate < item.earliestDate) item.earliestDate = r.receivedDate;
    if (r.receivedDate > item.latestDate) item.latestDate = r.receivedDate;
  }

  return Array.from(poolMap.values()).sort((a, b) => b.pendingTotalAmount - a.pendingTotalAmount);
}
