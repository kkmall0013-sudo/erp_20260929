import type { Database } from 'sql.js';
import type { InboundReceipt, InboundReceiptItem } from '../../types/procurementAndQuotations';
import { getDbInstance } from '../core/dbContext';

function escapeSqlText(val: string): string {
  return String(val || '').replace(/'/g, "''");
}

function getLocalYyyyMmDd(dateInput?: string | Date): string {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput.trim())) {
    return dateInput.trim().slice(0, 10).replace(/-/g, '');
  }
  const d = dateInput instanceof Date ? dateInput : new Date();
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

// 判斷送貨單號是否為系統自動編碼（SYS-AUTO-建檔年月日-流水號）
export function isAutoDeliveryNote(deliveryNoteNumber?: string | null): boolean {
  return Boolean((deliveryNoteNumber || '').trim().startsWith('SYS-AUTO-'));
}

// 產出系統自動送貨單號：SYS-AUTO-YYYYMMDD-0001（依建檔日期或指定日期起算，單調遞增不重複）
export function getNextAutoDeliveryNoteNumber(dateInput?: string | Date, db?: Database): string {
  const targetDb = db || getDbInstance();
  const ymd = getLocalYyyyMmDd(dateInput);
  const prefix = `SYS-AUTO-${ymd}`;

  if (!targetDb) {
    return `${prefix}-0001`;
  }

  let maxExisting = 0;
  try {
    const res = targetDb.exec(`
      SELECT deliveryNoteNumber
      FROM inbound_receipts
      WHERE deliveryNoteNumber LIKE '${prefix}-%';
    `);
    if (res.length && res[0].values.length) {
      for (const row of res[0].values) {
        const val = String(row[0] || '').trim();
        const suffix = val.slice(`${prefix}-`.length);
        const parsed = parseInt(suffix, 10);
        if (!isNaN(parsed) && parsed > maxExisting) {
          maxExisting = parsed;
        }
      }
    }
  } catch (_) {}

  let storedSeq = 0;
  try {
    const seqRes = targetDb.exec(`SELECT currentVal FROM document_sequences WHERE prefix = '${prefix}';`);
    if (seqRes.length && seqRes[0].values.length) {
      storedSeq = Number(seqRes[0].values[0][0] || 0);
    }
  } catch (_) {}

  let nextVal = Math.max(maxExisting, storedSeq) + 1;
  let candidate = `${prefix}-${String(nextVal).padStart(4, '0')}`;

  // 防碰撞巡檢
  let safety = 500;
  while (safety-- > 0) {
    const chk = targetDb.exec(`SELECT count(*) FROM inbound_receipts WHERE deliveryNoteNumber = '${escapeSqlText(candidate)}';`);
    const exists = chk.length && chk[0].values.length ? Number(chk[0].values[0][0] || 0) > 0 : false;
    if (!exists) break;
    nextVal++;
    candidate = `${prefix}-${String(nextVal).padStart(4, '0')}`;
  }

  const now = new Date().toISOString();
  try {
    targetDb.run(`
      INSERT INTO document_sequences (prefix, currentVal, updatedAt)
      VALUES ('${prefix}', ${nextVal}, '${now}')
      ON CONFLICT(prefix) DO UPDATE SET
        currentVal = MAX(currentVal, ${nextVal}),
        updatedAt = '${now}';
    `);
  } catch (_) {}

  return candidate;
}

// 取得進貨明細的有效歸屬案場 ID（優先明細自身 projectId，否則回退至單頭 projectId）
export function getInboundItemEffectiveProjectId(
  item: Partial<InboundReceiptItem>,
  fallbackProjectId?: string
): string {
  const itemPid = (item.projectId || '').trim();
  if (itemPid) return itemPid;
  return (fallbackProjectId || '').trim();
}

// 計算進貨單之我方應付金額 vs 協力廠商直付金額（代叫轉出不入我帳）
export function computeReceiptBillingAmounts(
  receipt: Pick<InboundReceipt, 'totalAmount' | 'items'>
): { selfPayableAmount: number; partnerDirectAmount: number; totalAmount: number } {
  const items = receipt.items || [];
  if (items.length === 0) {
    const tot = Number(receipt.totalAmount) || 0;
    return {
      selfPayableAmount: tot,
      partnerDirectAmount: 0,
      totalAmount: tot,
    };
  }
  let selfPayableAmount = 0;
  let partnerDirectAmount = 0;
  for (const it of items) {
    const lineAmt = Number(it.lineTotal) || 0;
    if (it.billingOwnership === 'PARTNER_DIRECT') {
      partnerDirectAmount += lineAmt;
    } else {
      selfPayableAmount += lineAmt;
    }
  }
  return {
    selfPayableAmount,
    partnerDirectAmount,
    totalAmount: selfPayableAmount + partnerDirectAmount,
  };
}

// 取得進貨單所有有效明細所涉之案場清單（保序去重）
export function getReceiptDistinctProjectIds(receipt: Pick<InboundReceipt, 'projectId' | 'items'>): string[] {
  const seen = new Set<string>();
  const items = receipt.items || [];
  for (const it of items) {
    const pid = getInboundItemEffectiveProjectId(it, receipt.projectId);
    if (pid) seen.add(pid);
  }
  if (seen.size === 0 && receipt.projectId) {
    seen.add(receipt.projectId);
  }
  return Array.from(seen);
}

// 依明細級歸屬加減案場 actualCost（僅計入 billingOwnership !== 'PARTNER_DIRECT' 且非廠內備品之明細）
export function applyInboundItemsProjectCostDelta(
  db: Database,
  items: InboundReceiptItem[],
  fallbackProjectId: string,
  sign: 1 | -1,
  now: string
): void {
  const deltaByProject = new Map<string, number>();
  for (const it of items) {
    if (it.billingOwnership === 'PARTNER_DIRECT') continue;
    const pid = getInboundItemEffectiveProjectId(it, fallbackProjectId);
    if (!pid || pid === 'PRJ-INTERNAL') continue;
    const amt = Number(it.lineTotal) || 0;
    if (amt === 0) continue;
    deltaByProject.set(pid, (deltaByProject.get(pid) || 0) + amt);
  }

  deltaByProject.forEach((amt, pid) => {
    const delta = sign * amt;
    if (delta === 0) return;
    db.run(`
      UPDATE projects
      SET actualCost = MAX(0, actualCost + ${delta}), updatedAt = '${escapeSqlText(now)}'
      WHERE id = '${escapeSqlText(pid)}' AND isDeleted = 0;
    `);
  });
}

// 批次寫入進貨明細（含明細級案場與協力廠商直付欄位）
export function insertInboundReceiptItems(
  db: Database,
  receiptId: string,
  items: InboundReceiptItem[]
): void {
  for (const item of items) {
    db.run(
      `INSERT INTO inbound_receipt_items (
        id, receiptId, itemCode, itemName, spec, unit, quantity, unitPrice, lineTotal, notes,
        projectId, projectNameSnapshot, projectCodeSnapshot,
        billingOwnership, directPayPartnerId, directPayPartnerNameSnapshot
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        item.id,
        receiptId,
        item.itemCode || '',
        item.itemName || '未命名材料',
        item.spec || '',
        item.unit || '式',
        Number(item.quantity || 0),
        Number(item.unitPrice || 0),
        Number(item.lineTotal || 0),
        item.notes || '',
        item.projectId || null,
        item.projectNameSnapshot || null,
        item.projectCodeSnapshot || null,
        item.billingOwnership === 'PARTNER_DIRECT' ? 'PARTNER_DIRECT' : 'SELF',
        item.billingOwnership === 'PARTNER_DIRECT' ? (item.directPayPartnerId || null) : null,
        item.billingOwnership === 'PARTNER_DIRECT' ? (item.directPayPartnerNameSnapshot || null) : null,
      ]
    );
  }
}

// 解析單筆進貨單明細的案場快照，並決定單頭代表案場摘要（支援一單多案場）
export function resolveReceiptItemsAndHeaderProjectSummary(
  db: Database,
  items: InboundReceiptItem[],
  headerProjectId: string,
  headerProjectName?: string,
  headerProjectCode?: string
): {
  resolvedItems: InboundReceiptItem[];
  primaryProjectId: string;
  projectNameSnapshot: string;
  projectCodeSnapshot: string;
} {
  const projectLookup = new Map<string, { name: string; code: string }>();
  try {
    const pRes = db.exec(`SELECT id, name, projectCode FROM projects WHERE isDeleted = 0;`);
    if (pRes.length && pRes[0].values.length) {
      for (const r of pRes[0].values) {
        projectLookup.set(String(r[0]), {
          name: String(r[1] || ''),
          code: String(r[2] || ''),
        });
      }
    }
  } catch (_) {}

  const partnerLookup = new Map<string, string>();
  try {
    const bpRes = db.exec(`SELECT id, name FROM business_partners WHERE isDeleted = 0;`);
    if (bpRes.length && bpRes[0].values.length) {
      for (const r of bpRes[0].values) {
        partnerLookup.set(String(r[0]), String(r[1] || ''));
      }
    }
  } catch (_) {}

  const resolvedItems: InboundReceiptItem[] = items.map(it => {
    const effPid = getInboundItemEffectiveProjectId(it, headerProjectId);
    const meta = effPid ? projectLookup.get(effPid) : undefined;
    const fallbackName = effPid === headerProjectId ? (headerProjectName || '') : '';
    const fallbackCode = effPid === headerProjectId ? (headerProjectCode || '') : '';
    const ownership = it.billingOwnership === 'PARTNER_DIRECT' ? 'PARTNER_DIRECT' : 'SELF';
    const dpId = ownership === 'PARTNER_DIRECT' ? (it.directPayPartnerId || undefined) : undefined;
    const dpName = ownership === 'PARTNER_DIRECT'
      ? (it.directPayPartnerNameSnapshot || (dpId ? partnerLookup.get(dpId) : undefined))
      : undefined;
    return {
      ...it,
      projectId: effPid || undefined,
      projectNameSnapshot: meta?.name || it.projectNameSnapshot || fallbackName || (effPid === 'PRJ-INTERNAL' ? '廠內庫存 / 公用備料' : undefined),
      projectCodeSnapshot: meta?.code || it.projectCodeSnapshot || fallbackCode || (effPid === 'PRJ-INTERNAL' ? 'INTERNAL' : undefined),
      billingOwnership: ownership,
      directPayPartnerId: dpId,
      directPayPartnerNameSnapshot: dpName,
    };
  });

  const distinctPids = Array.from(
    new Set(resolvedItems.map(i => (i.projectId || '').trim()).filter(Boolean))
  );

  if (distinctPids.length === 0) {
    const hMeta = headerProjectId ? projectLookup.get(headerProjectId) : undefined;
    return {
      resolvedItems,
      primaryProjectId: headerProjectId,
      projectNameSnapshot: hMeta?.name || headerProjectName || (headerProjectId === 'PRJ-INTERNAL' ? '廠內庫存 / 公用備料' : ''),
      projectCodeSnapshot: hMeta?.code || headerProjectCode || (headerProjectId === 'PRJ-INTERNAL' ? 'INTERNAL' : ''),
    };
  }

  if (distinctPids.length === 1) {
    const pid = distinctPids[0];
    const meta = projectLookup.get(pid);
    const firstItem = resolvedItems.find(i => i.projectId === pid);
    return {
      resolvedItems,
      primaryProjectId: pid,
      projectNameSnapshot: meta?.name || firstItem?.projectNameSnapshot || headerProjectName || (pid === 'PRJ-INTERNAL' ? '廠內庫存 / 公用備料' : ''),
      projectCodeSnapshot: meta?.code || firstItem?.projectCodeSnapshot || headerProjectCode || (pid === 'PRJ-INTERNAL' ? 'INTERNAL' : ''),
    };
  }

  // 多案場：單頭記錄第一筆實質案場（若含正式案場則優先非 PRJ-INTERNAL）並加上多案場標記
  const primaryPid = distinctPids.find(p => p !== 'PRJ-INTERNAL') || distinctPids[0];
  const primaryMeta = projectLookup.get(primaryPid);
  const primaryItem = resolvedItems.find(i => i.projectId === primaryPid);
  const primaryName = primaryMeta?.name || primaryItem?.projectNameSnapshot || headerProjectName || primaryPid;
  const primaryCode = primaryMeta?.code || primaryItem?.projectCodeSnapshot || headerProjectCode || '';

  return {
    resolvedItems,
    primaryProjectId: primaryPid,
    projectNameSnapshot: `${primaryName} 等${distinctPids.length}案場`,
    projectCodeSnapshot: primaryCode,
  };
}
