import type { Database } from 'sql.js';
import type {
  AccountsPayableReconciliation,
  ApReconciliationInvoiceSplit,
  ApSplitMode,
  ReconciliationStatus
} from '../../types/erp';
import { syncDocumentInvoice } from './invoiceAndTaxRepository';

function mapSplitRow(r: unknown[]): ApReconciliationInvoiceSplit {
  const hasInv = Boolean(r[4]);
  const rawMode = r[18] ? String(r[18]) : (hasInv ? 'INVOICE' : 'NO_INVOICE_CASH');
  const splitMode: ApSplitMode =
    rawMode === 'PARTNER_DIRECT' || rawMode === 'NO_INVOICE_CASH' ? rawMode : 'INVOICE';

  return {
    id: String(r[0]),
    reconciliationId: String(r[1]),
    seqIndex: Number(r[2] || 1),
    buyerCompanyId: String(r[3]),
    hasInvoice: splitMode === 'PARTNER_DIRECT' ? false : hasInv,
    invoiceNumber: r[5] ? String(r[5]) : undefined,
    invoiceDate: r[6] ? String(r[6]) : undefined,
    taxType: (r[7] || 'TAX_EXCLUSIVE') as ApReconciliationInvoiceSplit['taxType'],
    netAmount: Number(r[8] || 0),
    taxAmount: Number(r[9] || 0),
    totalAmount: Number(r[10] || 0),
    isBossAdvance: Boolean(r[11]),
    status: (r[12] || 'APPROVED') as ReconciliationStatus,
    paymentId: r[13] ? String(r[13]) : undefined,
    disbursedAt: r[14] ? String(r[14]) : undefined,
    notes: r[15] ? String(r[15]) : undefined,
    createdAt: r[16] ? String(r[16]) : undefined,
    updatedAt: r[17] ? String(r[17]) : undefined,
    splitMode,
    directPayPartnerId: r[19] ? String(r[19]) : undefined,
    directPayPartnerName: r[20] ? String(r[20]) : undefined,
  };
}

export function loadSplitsByRecMap(db: Database): Map<string, ApReconciliationInvoiceSplit[]> {
  const map = new Map<string, ApReconciliationInvoiceSplit[]>();
  try {
    const res = db.exec(`
      SELECT id, reconciliationId, seqIndex, buyerCompanyId, hasInvoice,
             invoiceNumber, invoiceDate, taxType, netAmount, taxAmount, totalAmount,
             isBossAdvance, status, paymentId, disbursedAt, notes, createdAt, updatedAt,
             splitMode, directPayPartnerId, directPayPartnerName
      FROM ap_reconciliation_splits
      ORDER BY seqIndex ASC, id ASC;
    `);
    if (!res.length || !res[0].values.length) return map;
    for (const r of res[0].values) {
      const item = mapSplitRow(r);
      const arr = map.get(item.reconciliationId);
      if (arr) arr.push(item);
      else map.set(item.reconciliationId, [item]);
    }
  } catch (_) {
    // ap_reconciliation_splits 尚未建立或升級時忽略
  }
  return map;
}

export function getRecSplits(db: Database, reconciliationId: string): ApReconciliationInvoiceSplit[] {
  try {
    const res = db.exec(
      `SELECT id, reconciliationId, seqIndex, buyerCompanyId, hasInvoice,
              invoiceNumber, invoiceDate, taxType, netAmount, taxAmount, totalAmount,
              isBossAdvance, status, paymentId, disbursedAt, notes, createdAt, updatedAt,
              splitMode, directPayPartnerId, directPayPartnerName
       FROM ap_reconciliation_splits
       WHERE reconciliationId = ?
       ORDER BY seqIndex ASC, id ASC;`,
      [reconciliationId]
    );
    if (!res.length || !res[0].values.length) return [];
    return res[0].values.map(mapSplitRow);
  } catch (_) {
    return [];
  }
}

export function normalizeRecSplits(
  recId: string,
  data: {
    companyId: string;
    hasInvoice: boolean;
    invoiceNumber?: string;
    paymentDueDate: string;
    taxType: 'TAX_EXCLUSIVE' | 'TAX_INCLUSIVE' | 'TAX_EXEMPT';
    taxAmount: number;
    netPayableAmount: number;
    isBossAdvance?: boolean;
    status: ReconciliationStatus;
    invoiceSplits?: ApReconciliationInvoiceSplit[];
  },
  now: string
): ApReconciliationInvoiceSplit[] {
  if (data.invoiceSplits && data.invoiceSplits.length > 0) {
    return data.invoiceSplits.map((sp, idx) => {
      const inferredMode: ApSplitMode =
        sp.splitMode === 'PARTNER_DIRECT'
          ? 'PARTNER_DIRECT'
          : sp.splitMode === 'NO_INVOICE_CASH'
          ? 'NO_INVOICE_CASH'
          : sp.hasInvoice === false
          ? 'NO_INVOICE_CASH'
          : 'INVOICE';

      if (inferredMode === 'PARTNER_DIRECT') {
        const net = Math.max(0, Number(sp.netAmount || 0));
        return {
          id: sp.id || `APS-${Date.now()}-${idx + 1}-${Math.floor(Math.random() * 1000)}`,
          reconciliationId: recId,
          seqIndex: idx + 1,
          splitMode: 'PARTNER_DIRECT',
          buyerCompanyId: sp.buyerCompanyId || data.companyId,
          hasInvoice: false,
          invoiceNumber: undefined,
          invoiceDate: undefined,
          taxType: 'TAX_EXEMPT',
          netAmount: net,
          taxAmount: 0,
          totalAmount: 0, // 協力直付不計入我方實付總出金
          isBossAdvance: false,
          directPayPartnerId: sp.directPayPartnerId || undefined,
          directPayPartnerName: sp.directPayPartnerName?.trim() || undefined,
          status: sp.status && sp.status !== 'VOIDED' ? data.status : (sp.status || data.status),
          paymentId: undefined,
          disbursedAt: undefined,
          notes: sp.notes?.trim() || undefined,
          createdAt: sp.createdAt || now,
          updatedAt: now,
        };
      }

      const hasInv = inferredMode === 'INVOICE';
      const net = Math.max(0, Number(sp.netAmount || 0));
      const tax = hasInv ? Math.max(0, Number(sp.taxAmount || 0)) : 0;
      const total = Math.max(0, Number(sp.totalAmount ?? net + tax));
      return {
        id: sp.id || `APS-${Date.now()}-${idx + 1}-${Math.floor(Math.random() * 1000)}`,
        reconciliationId: recId,
        seqIndex: idx + 1,
        splitMode: inferredMode,
        buyerCompanyId: sp.buyerCompanyId || data.companyId,
        hasInvoice: hasInv,
        invoiceNumber: hasInv && sp.invoiceNumber ? sp.invoiceNumber.trim().toUpperCase() : undefined,
        invoiceDate: hasInv ? (sp.invoiceDate || data.paymentDueDate) : undefined,
        taxType: hasInv ? (sp.taxType || data.taxType || 'TAX_EXCLUSIVE') : 'TAX_EXEMPT',
        netAmount: net,
        taxAmount: tax,
        totalAmount: total,
        isBossAdvance: hasInv ? Boolean(sp.isBossAdvance) : false,
        directPayPartnerId: undefined,
        directPayPartnerName: undefined,
        status: sp.status && sp.status !== 'VOIDED' ? data.status : (sp.status || data.status),
        paymentId: sp.paymentId,
        disbursedAt: sp.disbursedAt,
        notes: sp.notes?.trim() || undefined,
        createdAt: sp.createdAt || now,
        updatedAt: now,
      };
    });
  }

  const net = Math.max(0, Number(data.netPayableAmount || 0) - Number(data.taxAmount || 0));
  const tax = data.hasInvoice ? Math.max(0, Number(data.taxAmount || 0)) : 0;
  return [
    {
      id: `APS-${recId}-1`,
      reconciliationId: recId,
      seqIndex: 1,
      splitMode: data.hasInvoice ? 'INVOICE' : 'NO_INVOICE_CASH',
      buyerCompanyId: data.companyId,
      hasInvoice: data.hasInvoice,
      invoiceNumber: data.hasInvoice && data.invoiceNumber ? data.invoiceNumber.trim().toUpperCase() : undefined,
      invoiceDate: data.hasInvoice ? data.paymentDueDate : undefined,
      taxType: data.hasInvoice ? data.taxType : 'TAX_EXEMPT',
      netAmount: net,
      taxAmount: tax,
      totalAmount: Number(data.netPayableAmount || 0),
      isBossAdvance: data.hasInvoice ? Boolean(data.isBossAdvance) : false,
      status: data.status,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function replaceSplitsForReconciliation(
  db: Database,
  recId: string,
  splits: ApReconciliationInvoiceSplit[],
  now: string
): void {
  db.run(`DELETE FROM ap_reconciliation_splits WHERE reconciliationId = ?;`, [recId]);
  for (let idx = 0; idx < splits.length; idx++) {
    const sp = splits[idx];
    const mode: ApSplitMode =
      sp.splitMode === 'PARTNER_DIRECT'
        ? 'PARTNER_DIRECT'
        : sp.splitMode === 'NO_INVOICE_CASH'
        ? 'NO_INVOICE_CASH'
        : sp.hasInvoice
        ? 'INVOICE'
        : 'NO_INVOICE_CASH';

    db.run(
      `INSERT INTO ap_reconciliation_splits (
        id, reconciliationId, seqIndex, splitMode, buyerCompanyId, hasInvoice,
        invoiceNumber, invoiceDate, taxType, netAmount, taxAmount, totalAmount,
        isBossAdvance, directPayPartnerId, directPayPartnerName,
        status, paymentId, disbursedAt, notes, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        sp.id || `APS-${recId}-${idx + 1}`,
        recId,
        idx + 1,
        mode,
        sp.buyerCompanyId,
        mode === 'INVOICE' ? 1 : 0,
        sp.invoiceNumber ? sp.invoiceNumber.trim().toUpperCase() : null,
        sp.invoiceDate || null,
        sp.taxType || 'TAX_EXCLUSIVE',
        Number(sp.netAmount || 0),
        Number(sp.taxAmount || 0),
        Number(sp.totalAmount || 0),
        sp.isBossAdvance ? 1 : 0,
        mode === 'PARTNER_DIRECT' ? (sp.directPayPartnerId || null) : null,
        mode === 'PARTNER_DIRECT' ? (sp.directPayPartnerName || null) : null,
        sp.status || 'APPROVED',
        sp.paymentId || null,
        sp.disbursedAt || null,
        sp.notes || null,
        sp.createdAt || now,
        now,
      ]
    );
  }
}

export function clearApInvoiceMappings(db: Database, recId: string, now: string): void {
  try {
    const linkedRes = db.exec(
      `SELECT DISTINCT invoiceId FROM fin_billing_invoice_mappings WHERE sourceDocumentType = 'AP' AND sourceDocumentId = ?;`,
      [recId]
    );
    const affectedInvoiceIds: string[] = linkedRes.length && linkedRes[0].values.length
      ? linkedRes[0].values.map(r => String(r[0]))
      : [];

    db.run(
      `DELETE FROM fin_billing_invoice_mappings WHERE sourceDocumentType = 'AP' AND sourceDocumentId = ?;`,
      [recId]
    );

    for (const invId of affectedInvoiceIds) {
      const refCheck = db.exec(
        `SELECT count(*) FROM fin_billing_invoice_mappings WHERE invoiceId = ?;`,
        [invId]
      );
      const refCount = refCheck.length && refCheck[0].values.length ? Number(refCheck[0].values[0][0] || 0) : 0;
      if (refCount === 0) {
        db.run(`UPDATE fin_invoices SET status = 'VOIDED', updatedAt = ? WHERE id = ?;`, [now, invId]);
      }
    }
  } catch (_) {}
}

export function syncSplitsInvoices(
  db: Database,
  recId: string,
  params: {
    vendorId: string;
    vendorName: string;
    defaultDate: string;
    splits: ApReconciliationInvoiceSplit[];
    now: string;
  }
): void {
  clearApInvoiceMappings(db, recId, params.now);
  for (const sp of params.splits) {
    if (sp.status === 'VOIDED' || sp.splitMode === 'PARTNER_DIRECT' || !sp.hasInvoice || !sp.invoiceNumber?.trim()) continue;
    try {
      syncDocumentInvoice(db, {
        invoiceType: 'INPUT',
        invoiceNumber: sp.invoiceNumber.trim(),
        invoiceDate: sp.invoiceDate || params.defaultDate,
        companyId: sp.buyerCompanyId,
        partnerId: params.vendorId,
        partnerName: params.vendorName,
        netAmount: sp.netAmount,
        taxAmount: sp.taxAmount,
        totalAmount: sp.totalAmount,
        notes: sp.notes,
        sourceDocumentType: 'AP',
        sourceDocumentId: recId,
      });
    } catch (_) {}
  }
}

export function summarizeRecCompanyIds(rec: AccountsPayableReconciliation): string[] {
  const splits = rec.invoiceSplits?.filter(sp => sp.status !== 'VOIDED' && sp.splitMode !== 'PARTNER_DIRECT') || [];
  if (splits.length === 0) return [rec.companyId];
  return Array.from(new Set(splits.map(sp => sp.buyerCompanyId)));
}
