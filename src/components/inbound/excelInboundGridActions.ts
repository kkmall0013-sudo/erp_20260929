import {
  BusinessPartner,
  InboundReceipt,
  InboundReceiptItem,
  Project,
} from '../../types/erp';
import { InternalAsset } from '../../utils/internalAssetStore';
import {
  ExcelGridRow,
  InboundSpeedDraft,
  groupExcelGridRowsForPosting,
  resolveSiteOrAsset,
  validateVendorName,
} from './excelInboundEngine';
import {
  createInboundReceipt,
  deleteInboundReceipt,
  getNextAutoDeliveryNoteNumber,
  postInboundReceipt,
  updateInboundReceipt,
} from '../../db/sqlite';

export type FillDownField = 'deliveryNoteNumber' | 'siteInputName' | 'vendorInputName' | 'receivedDate';
export type FillDownMode = 'ALL_BELOW' | 'BLANKS_BELOW';

/**
 * 仿 Excel 向下填滿（複製指定儲存格數值與檢驗快照到下方所有列或空白列）
 */
export function fillDownColumnValues(
  rows: ExcelGridRow[],
  startIndex: number,
  field: FillDownField,
  mode: FillDownMode
): { nextRows: ExcelGridRow[]; filledCount: number } {
  if (startIndex < 0 || startIndex >= rows.length) {
    return { nextRows: rows, filledCount: 0 };
  }
  const source = rows[startIndex];
  let filledCount = 0;

  const nextRows = rows.map((row, idx) => {
    if (idx <= startIndex) return row;

    const currentVal = String(row[field] || '').trim();
    if (mode === 'BLANKS_BELOW' && currentVal !== '') {
      return row;
    }

    filledCount += 1;
    if (field === 'siteInputName') {
      return {
        ...row,
        siteInputName: source.siteInputName,
        matchedProjectId: source.matchedProjectId,
        projectCodeSnapshot: source.projectCodeSnapshot,
        projectStatus: source.projectStatus,
      };
    }
    if (field === 'vendorInputName') {
      return {
        ...row,
        vendorInputName: source.vendorInputName,
        matchedVendorId: source.matchedVendorId,
        vendorStatus: source.vendorStatus,
      };
    }
    if (field === 'deliveryNoteNumber') {
      return { ...row, deliveryNoteNumber: source.deliveryNoteNumber };
    }
    return { ...row, receivedDate: source.receivedDate };
  });

  return { nextRows, filledCount };
}

export function resolveGridRowMasterIds(
  row: ExcelGridRow,
  projects: Project[],
  vendors: BusinessPartner[],
  internalAssets: InternalAsset[]
): {
  finalProjectId: string;
  finalProjectName: string;
  finalProjectCode?: string;
  finalVendorId: string;
  finalVendorName: string;
} {
  let finalProjectId = row.matchedProjectId;
  let finalProjectName = row.siteInputName.trim();
  let finalProjectCode = row.projectCodeSnapshot;

  if (row.projectStatus === 'INTERNAL_ASSET' || !finalProjectId) {
    const resolved = resolveSiteOrAsset(row.siteInputName, projects, internalAssets, row.projectCodeSnapshot);
    if (resolved.status === 'INTERNAL_ASSET') {
      finalProjectId = 'PRJ-INTERNAL';
      finalProjectName = resolved.finalName || row.siteInputName.trim() || '廠內自用';
      finalProjectCode = resolved.finalCode || 'INTERNAL';
    } else if (resolved.status === 'MATCHED' && resolved.matchedProjectId) {
      finalProjectId = resolved.matchedProjectId;
      finalProjectName = resolved.finalName;
      finalProjectCode = resolved.finalCode;
    } else {
      finalProjectId = 'PRJ-INTERNAL';
      finalProjectName = row.siteInputName.trim() || '廠內自用';
      finalProjectCode = resolved.finalCode || 'INTERNAL';
    }
  }

  let finalVendorId = row.matchedVendorId;
  let finalVendorName = row.vendorInputName.trim();
  if (!finalVendorId && row.vendorInputName.trim()) {
    const venCheck = validateVendorName(row.vendorInputName, vendors);
    if (venCheck.status === 'MATCHED' && venCheck.matchedVen) {
      finalVendorId = venCheck.matchedVen.id;
      finalVendorName = venCheck.matchedVen.name;
    }
  }

  return {
    finalProjectId: finalProjectId || 'PRJ-INTERNAL',
    finalProjectName,
    finalProjectCode,
    finalVendorId: finalVendorId || 'UNMATCHED-VENDOR',
    finalVendorName,
  };
}

export interface GridCommitValidationResult {
  missingVendorRows: { seq: number; vendorInputName: string; status: 'NEW' | 'AMBIGUOUS' }[];
  missingSiteRows: { seq: number }[];
  unmatchedSiteGroups: { siteName: string; count: number; seqs: number[] }[];
}

/**
 * 正式過帳前防呆檢核：
 * 1) 廠商空白或未建檔不得靜默歸入既有廠商
 * 2) 案場空白不得靜默歸入廠內自用
 * 3) 未對應專案代碼/名稱之新案場，需由使用者確認批量對齊、建檔或明確同意暫列廠內自用
 */
export function validateGridRowsForCommit(validRows: ExcelGridRow[]): GridCommitValidationResult {
  const missingVendorRows: GridCommitValidationResult['missingVendorRows'] = [];
  const missingSiteRows: GridCommitValidationResult['missingSiteRows'] = [];
  const unmatchedSiteMap = new Map<string, { siteName: string; count: number; seqs: number[] }>();

  for (const r of validRows) {
    if (!r.vendorInputName.trim() || r.vendorStatus !== 'MATCHED' || !r.matchedVendorId) {
      missingVendorRows.push({
        seq: r.seq,
        vendorInputName: r.vendorInputName.trim() || '（未填寫廠商）',
        status: r.vendorInputName.trim() ? 'NEW' : 'AMBIGUOUS',
      });
    }

    if (r.projectStatus === 'AMBIGUOUS' || !r.siteInputName.trim()) {
      missingSiteRows.push({ seq: r.seq });
    } else if (r.projectStatus === 'NEW') {
      const display = r.siteInputName.trim();
      const key = display.toLowerCase();
      const existing = unmatchedSiteMap.get(key);
      if (existing) {
        existing.count += 1;
        existing.seqs.push(r.seq);
      } else {
        unmatchedSiteMap.set(key, { siteName: display, count: 1, seqs: [r.seq] });
      }
    }
  }

  return {
    missingVendorRows,
    missingSiteRows,
    unmatchedSiteGroups: Array.from(unmatchedSiteMap.values()),
  };
}

export function buildReceiptItemsFromGridRows(
  rows: ExcelGridRow[],
  projects: Project[],
  vendors: BusinessPartner[],
  internalAssets: InternalAsset[],
  idPrefix: string
): Partial<InboundReceiptItem>[] {
  return rows.map((r, idx) => {
    const resolved = resolveGridRowMasterIds(r, projects, vendors, internalAssets);
    const qty = Number(r.quantity) || 0;
    const unitPrice = Number(r.unitPrice) || 0;
    const isPartnerDirect = r.billingOwnership === 'PARTNER_DIRECT';

    return {
      id: `${idPrefix}-${Date.now()}-${idx + 1}`,
      itemName: r.itemName || '現場材料',
      spec: r.spec || '',
      unit: r.unit || '式',
      quantity: qty,
      unitPrice,
      lineTotal: qty * unitPrice,
      notes: r.notes || '',
      projectId: resolved.finalProjectId,
      projectNameSnapshot: resolved.finalProjectName,
      projectCodeSnapshot: resolved.finalProjectCode,
      billingOwnership: isPartnerDirect ? 'PARTNER_DIRECT' : 'SELF',
      directPayPartnerId: isPartnerDirect ? r.directPayPartnerId : undefined,
      directPayPartnerNameSnapshot: isPartnerDirect ? r.directPayPartnerName : undefined,
    };
  });
}

export function mapReceiptToExcelRows(
  dr: InboundReceipt,
  defaultDate: string,
  projects: Project[],
  internalAssets: InternalAsset[]
): ExcelGridRow[] {
  const drItems = dr.items || [];
  if (drItems.length === 0) return [];

  return drItems.map((it, idx) => {
    const effPid = it.projectId || dr.projectId;
    const effName = it.projectNameSnapshot || dr.projectNameSnapshot || '';
    const effCode = it.projectCodeSnapshot || dr.projectCodeSnapshot;
    const resolved = resolveSiteOrAsset(effName, projects, internalAssets, effCode);

    const projectStatus: ExcelGridRow['projectStatus'] =
      effPid === 'PRJ-INTERNAL' || resolved.status === 'INTERNAL_ASSET'
        ? 'INTERNAL_ASSET'
        : effPid || resolved.status === 'MATCHED'
        ? 'MATCHED'
        : 'AMBIGUOUS';

    return {
      id: `row-${dr.id}-${it.id || idx}`,
      seq: idx + 1,
      receivedDate: dr.receivedDate || defaultDate,
      vendorInputName: dr.vendorNameSnapshot || '',
      matchedVendorId: dr.vendorId,
      vendorStatus: dr.vendorId ? 'MATCHED' : 'AMBIGUOUS',
      siteInputName: resolved.finalName || effName,
      matchedProjectId: effPid || resolved.matchedProjectId,
      projectCodeSnapshot: effCode || resolved.finalCode,
      projectStatus,
      itemName: it.itemName,
      spec: it.spec || '',
      unit: it.unit || '包',
      quantity: Number(it.quantity) || 1,
      unitPrice: Number(it.unitPrice) || 0,
      deliveryNoteNumber: dr.deliveryNoteNumber || '',
      orderNumber: dr.orderNumber,
      splitGroupTag: dr.splitGroupTag || '',
      billingOwnership: it.billingOwnership === 'PARTNER_DIRECT' ? 'PARTNER_DIRECT' : 'SELF',
      directPayPartnerId: it.directPayPartnerId,
      directPayPartnerName: it.directPayPartnerNameSnapshot,
      notes: it.notes || dr.notes || '',
    };
  });
}

export function saveGridAsDraftToDb(params: {
  gridRows: ExcelGridRow[];
  validRows: ExcelGridRow[];
  defaultDate: string;
  defaultCompanyId: string;
  currentUserFullName: string;
  activeDraftId: string | null;
  activeDraftTitle: string;
  customTitle?: string;
  drafts: InboundSpeedDraft[];
  projects: Project[];
  vendors: BusinessPartner[];
  internalAssets: InternalAsset[];
}): { updatedDraft: InboundSpeedDraft; dbReceiptId: string } {
  const {
    gridRows,
    validRows,
    defaultDate,
    defaultCompanyId,
    currentUserFullName,
    activeDraftId,
    activeDraftTitle,
    customTitle,
    drafts,
    projects,
    vendors,
    internalAssets,
  } = params;

  const now = new Date();
  const timeStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const firstRow = validRows[0];
  const prjName = firstRow.siteInputName.trim() || '未定案場';
  const venName = firstRow.vendorInputName.trim() || '未定廠商';
  const total = validRows.reduce((sum, r) => sum + (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0), 0);

  const draftId = activeDraftId || `draft-${Date.now()}`;
  const existingDraft = drafts.find(d => d.id === draftId);
  const draftTitle = customTitle || activeDraftTitle || `草稿 ${drafts.length + 1}：${prjName} · ${venName}`;

  let dbReceiptId = existingDraft?.dbReceiptId || (draftId.startsWith('INB-') ? draftId : undefined);
  const { finalProjectId, finalProjectName, finalProjectCode, finalVendorId, finalVendorName } =
    resolveGridRowMasterIds(firstRow, projects, vendors, internalAssets);

  const receiptItems = buildReceiptItemsFromGridRows(validRows, projects, vendors, internalAssets, 'it-draft');
  const resolvedCompanyId = defaultCompanyId || 'UNASSIGNED';

  const payload = {
    companyId: resolvedCompanyId,
    projectId: finalProjectId,
    projectNameSnapshot: finalProjectName,
    projectCodeSnapshot: finalProjectCode,
    vendorId: finalVendorId,
    vendorNameSnapshot: finalVendorName,
    deliveryNoteNumber: (firstRow.deliveryNoteNumber || '').trim(),
    orderNumber: firstRow.orderNumber || undefined,
    receivedDate: firstRow.receivedDate || defaultDate,
    totalAmount: total,
    status: 'DRAFT' as const,
    notes: `[極速打單草稿] ${draftTitle}`,
  };

  if (dbReceiptId) {
    try {
      updateInboundReceipt(dbReceiptId, payload, receiptItems);
    } catch {
      const created = createInboundReceipt(
        { ...payload, receivedBy: currentUserFullName, billingStatus: 'PENDING_BILLING' },
        receiptItems
      );
      dbReceiptId = created.id;
    }
  } else {
    const created = createInboundReceipt(
      { ...payload, receivedBy: currentUserFullName, billingStatus: 'PENDING_BILLING' },
      receiptItems
    );
    dbReceiptId = created.id;
  }

  const updatedDraft: InboundSpeedDraft = {
    id: draftId,
    title: draftTitle,
    createdAt: existingDraft?.createdAt || timeStr,
    updatedAt: timeStr,
    defaultDate,
    companyId: resolvedCompanyId,
    rows: gridRows,
    totalAmount: total,
    itemCount: validRows.length,
    primaryProjectName: prjName,
    primaryVendorName: venName,
    dbReceiptId,
  };

  return { updatedDraft, dbReceiptId };
}

export function commitGridRowsToReceipts(params: {
  validRows: ExcelGridRow[];
  defaultDate: string;
  defaultCompanyId: string;
  currentUserFullName: string;
  autoPostDirectly: boolean;
  existingDbId?: string;
  projects: Project[];
  vendors: BusinessPartner[];
  internalAssets: InternalAsset[];
}): { createdCount: number; autoGeneratedDnCount: number } {
  const {
    validRows,
    defaultDate,
    defaultCompanyId,
    currentUserFullName,
    autoPostDirectly,
    existingDbId,
    projects,
    vendors,
    internalAssets,
  } = params;

  const groupedList = groupExcelGridRowsForPosting(validRows);
  const resolvedCompanyId = defaultCompanyId || 'UNASSIGNED';
  const targetStatus = autoPostDirectly ? ('POSTED' as const) : ('DRAFT' as const);
  let createdCount = 0;
  let autoGeneratedDnCount = 0;

  if (existingDbId && groupedList.length === 1) {
    const { rows } = groupedList[0];
    const firstRow = rows[0];
    const { finalProjectId, finalProjectName, finalProjectCode, finalVendorId, finalVendorName } =
      resolveGridRowMasterIds(firstRow, projects, vendors, internalAssets);
    const receiptItems = buildReceiptItemsFromGridRows(rows, projects, vendors, internalAssets, 'it');
    const groupTotal = receiptItems.reduce((acc, it) => acc + (Number(it.lineTotal) || 0), 0);

    let dn = (firstRow.deliveryNoteNumber || '').trim();
    if (!dn && targetStatus === 'POSTED') {
      dn = getNextAutoDeliveryNoteNumber();
      autoGeneratedDnCount += 1;
    }

    updateInboundReceipt(
      existingDbId,
      {
        companyId: resolvedCompanyId,
        projectId: finalProjectId,
        projectNameSnapshot: finalProjectName,
        projectCodeSnapshot: finalProjectCode,
        vendorId: finalVendorId,
        vendorNameSnapshot: finalVendorName,
        deliveryNoteNumber: dn,
        orderNumber: firstRow.orderNumber || undefined,
        receivedDate: firstRow.receivedDate || defaultDate,
        receivedBy: currentUserFullName,
        totalAmount: groupTotal,
        status: targetStatus,
        billingStatus: 'PENDING_BILLING',
        notes: firstRow.notes.trim(),
      },
      receiptItems
    );
    if (targetStatus === 'POSTED') {
      postInboundReceipt(existingDbId);
    }
    return { createdCount: 1, autoGeneratedDnCount };
  }

  if (existingDbId) {
    try {
      deleteInboundReceipt(existingDbId);
    } catch (e) {
      console.warn('清理原草稿記錄失敗:', e);
    }
  }

  for (const { rows } of groupedList) {
    const firstRow = rows[0];
    const { finalProjectId, finalProjectName, finalProjectCode, finalVendorId, finalVendorName } =
      resolveGridRowMasterIds(firstRow, projects, vendors, internalAssets);
    const receiptItems = buildReceiptItemsFromGridRows(rows, projects, vendors, internalAssets, 'it');
    const groupTotal = receiptItems.reduce((acc, it) => acc + (Number(it.lineTotal) || 0), 0);

    let dn = (firstRow.deliveryNoteNumber || '').trim();
    if (!dn && targetStatus === 'POSTED') {
      dn = getNextAutoDeliveryNoteNumber();
      autoGeneratedDnCount += 1;
    }

    createInboundReceipt(
      {
        companyId: resolvedCompanyId,
        projectId: finalProjectId,
        projectNameSnapshot: finalProjectName,
        projectCodeSnapshot: finalProjectCode,
        vendorId: finalVendorId,
        vendorNameSnapshot: finalVendorName,
        deliveryNoteNumber: dn,
        orderNumber: firstRow.orderNumber || undefined,
        receivedDate: firstRow.receivedDate || defaultDate,
        receivedBy: currentUserFullName,
        totalAmount: groupTotal,
        status: targetStatus,
        billingStatus: 'PENDING_BILLING',
        notes: firstRow.notes.trim(),
      },
      receiptItems
    );
    createdCount += 1;
  }

  return { createdCount, autoGeneratedDnCount };
}
