import {
  AccountsPayableReconciliation,
  InboundReceipt,
  PaymentRecord,
  Subcontract
} from '../../types/erp';
import {
  computeReceiptBillingAmounts,
  getAllApReconciliations,
  getAllInboundReceipts,
  getAllPaymentRecords,
  getAllSubcontracts
} from '../../db/sqlite';

export interface VendorReceiptTrace {
  receipt: InboundReceipt;
  partnerName?: string;
  reconciliation?: AccountsPayableReconciliation;
  linkedPayment?: PaymentRecord;
  linkedPayments?: PaymentRecord[];
  isPaid: boolean;
  isPartiallyPaid?: boolean;
}

export interface PartnerMonthlyActivity {
  month: string; // YYYY-MM
  receipts: VendorReceiptTrace[];
  receiptCount: number;
  postedCount: number;
  draftCount: number;
  projectNames: string[];
  involvedPartnerNames: string[];
  inboundTotalAmount: number;
  reconciledInboundAmount: number;
  paidInboundAmount: number;
  unpaidInboundAmount: number;
  reconciliations: AccountsPayableReconciliation[];
  payments: PaymentRecord[];
  monthlyPaidOutTotal: number;
}

export interface VendorActivityBundle {
  months: PartnerMonthlyActivity[];
  activeSubcontracts: Subcontract[];
}

export function buildVendorActivityBundle(
  partnerIdsInput: string | string[],
  partnerNameMap?: Map<string, string>
): VendorActivityBundle {
  const partnerIds = Array.from(
    new Set(
      (Array.isArray(partnerIdsInput) ? partnerIdsInput : [partnerIdsInput]).filter(Boolean)
    )
  );
  const idSet = new Set(partnerIds);

  const allReceipts = getAllInboundReceipts({}).filter(
    r => idSet.has(r.vendorId) && !r.isDeleted && r.status !== 'VOIDED'
  );
  const allRecons = getAllApReconciliations().filter(
    r => idSet.has(r.vendorId) && !r.isDeleted && r.status !== 'VOIDED'
  );
  const allPayments = getAllPaymentRecords().filter(
    p => Boolean(p.partnerId && idSet.has(p.partnerId)) && !p.isDeleted && p.status !== 'VOIDED'
  );
  const activeSubcontracts = getAllSubcontracts().filter(
    s => idSet.has(s.subcontractorId) && s.status === 'ACTIVE'
  );

  // 建立對帳單 ID -> 對帳單 與 付款單 對照
  const reconById = new Map<string, AccountsPayableReconciliation>();
  for (const rec of allRecons) {
    reconById.set(rec.id, rec);
  }

  const paymentsByReconId = new Map<string, PaymentRecord[]>();
  for (const pay of allPayments) {
    if (pay.status !== 'POSTED' || pay.isReversal) continue;
    for (const li of pay.lineItems || []) {
      if (!li.sourceId) continue;
      const list = paymentsByReconId.get(li.sourceId);
      if (list) {
        if (!list.some(p => p.id === pay.id)) list.push(pay);
      } else {
        paymentsByReconId.set(li.sourceId, [pay]);
      }
    }
  }

  const monthBuckets = new Map<string, PartnerMonthlyActivity>();

  const ensureBucket = (monthKey: string): PartnerMonthlyActivity => {
    const existing = monthBuckets.get(monthKey);
    if (existing) return existing;
    const created: PartnerMonthlyActivity = {
      month: monthKey,
      receipts: [],
      receiptCount: 0,
      postedCount: 0,
      draftCount: 0,
      projectNames: [],
      involvedPartnerNames: [],
      inboundTotalAmount: 0,
      reconciledInboundAmount: 0,
      paidInboundAmount: 0,
      unpaidInboundAmount: 0,
      reconciliations: [],
      payments: [],
      monthlyPaidOutTotal: 0
    };
    monthBuckets.set(monthKey, created);
    return created;
  };

  const trackPartnerName = (bucket: PartnerMonthlyActivity, pId?: string, fallbackName?: string) => {
    const resolved = (pId && partnerNameMap?.get(pId)) || fallbackName;
    if (resolved && !bucket.involvedPartnerNames.includes(resolved)) {
      bucket.involvedPartnerNames.push(resolved);
    }
    return resolved;
  };

  for (const r of allReceipts) {
    const monthKey = (r.receivedDate || r.createdAt || '').slice(0, 7);
    if (!monthKey || monthKey.length < 7) continue;
    const bucket = ensureBucket(monthKey);

    const recon = r.reconciliationId ? reconById.get(r.reconciliationId) : undefined;
    const linkedPays = recon ? (paymentsByReconId.get(recon.id) || []) : [];
    const linkedPay = linkedPays[0];
    const isPaid = recon?.status === 'PAID' || (linkedPays.length > 0 && (!recon?.invoiceSplits?.length || recon.invoiceSplits.every(s => s.status === 'PAID' || s.status === 'VOIDED')));
    const isPartiallyPaid = !isPaid && linkedPays.length > 0;
    const entityName = trackPartnerName(bucket, r.vendorId, r.vendorNameSnapshot);

    bucket.receipts.push({
      receipt: r,
      partnerName: entityName,
      reconciliation: recon,
      linkedPayment: linkedPay,
      linkedPayments: linkedPays,
      isPaid,
      isPartiallyPaid
    });
    bucket.receiptCount += 1;
    if (r.status === 'POSTED') bucket.postedCount += 1;
    else if (r.status === 'DRAFT') bucket.draftCount += 1;

    const itemProjLabels = (r.items || [])
      .map(it => it.projectNameSnapshot || it.projectCodeSnapshot)
      .filter((n): n is string => Boolean(n && n !== '跨多案場／項目明細分別指定'));
    const fallbackProjLabel = r.projectNameSnapshot || r.projectCodeSnapshot;
    const labelsToAdd = itemProjLabels.length > 0 ? itemProjLabels : fallbackProjLabel ? [fallbackProjLabel] : [];
    for (const lbl of labelsToAdd) {
      if (lbl && !bucket.projectNames.includes(lbl)) {
        bucket.projectNames.push(lbl);
      }
    }

    const amt = computeReceiptBillingAmounts(r).selfPayableAmount;
    bucket.inboundTotalAmount += amt;
    if (r.billingStatus === 'BILLED' || Boolean(recon)) {
      bucket.reconciledInboundAmount += amt;
    }
    if (isPaid) {
      bucket.paidInboundAmount += amt;
    } else {
      bucket.unpaidInboundAmount += amt;
    }
  }

  for (const rec of allRecons) {
    const monthKey = (rec.billingPeriod || rec.createdAt || '').slice(0, 7);
    if (!monthKey || monthKey.length < 7) continue;
    const bucket = ensureBucket(monthKey);
    trackPartnerName(bucket, rec.vendorId, rec.vendorName);
    bucket.reconciliations.push(rec);
  }

  for (const pay of allPayments) {
    const monthKey = (pay.postingDate || pay.documentDate || '').slice(0, 7);
    if (!monthKey || monthKey.length < 7) continue;
    const bucket = ensureBucket(monthKey);
    trackPartnerName(bucket, pay.partnerId, pay.partnerName);
    bucket.payments.push(pay);
    if (pay.status === 'POSTED') {
      const signed = pay.isReversal ? -Number(pay.totalAmount || 0) : Number(pay.totalAmount || 0);
      bucket.monthlyPaidOutTotal += signed;
    }
  }

  const months = Array.from(monthBuckets.values()).sort((a, b) => b.month.localeCompare(a.month));
  return { months, activeSubcontracts };
}

export function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) return monthKey;
  const year = parts[0];
  const mon = Number(parts[1]);
  return `${year} 年 ${mon} 月`;
}
