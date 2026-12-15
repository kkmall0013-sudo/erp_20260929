// 報價預算、採購訂購、現場進貨簽收、分包發包與工程估驗型別定義

export type QuotationPricingMode = 'HEADER_DISCOUNT' | 'UNIT_PRICE_ADJUSTMENT' | 'SHADOW_ALLOCATION';

export interface Quotation {
  id: string;
  quoteNumber: string;
  projectId: string;
  customerId: string;
  customerName: string;
  companyId: string;
  currency: string;
  pricingMode?: QuotationPricingMode; // 🛡️ 三軌並行議價模式：表頭折讓 / 單價微調 / 影子均攤備註
  customDiscountText?: string; // 軌道三專用自訂協議文字 (例如：「經雙方協議同意以 150,000 承製」)
  agreedTotalAmount?: number; // 軌道三約定成交總價
  netAmount: number;
  taxAmount: number;
  totalAmount: number;
  discountAmount: number;
  currentRevision: string;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REJECTED' | 'SUPERSEDED' | 'CONVERTED';
  validityDate: string;
  parentQuotationId?: string; // 歷史血緣追蹤 (Rule 4.1 深拷貝版本鏈)
  isDeleted: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuotationRevision {
  id: string;
  quotationId: string;
  revisionCode: string; // REV-A, REV-B, V_FINAL
  pricingMode?: QuotationPricingMode;
  netAmount: number;
  taxAmount: number;
  totalAmount: number;
  discountAmount?: number;
  isWinning: boolean;
  lostReason?: string;
  createdAt: string;
}

export interface QuotationItem {
  id: string;
  quotationId: string;
  revisionCode: string;
  itemType: 'NORMAL' | 'DEDUCTION'; // 憲法規範：粉紅扣款折讓 (DEDUCTION 嚴格存正數)
  itemName: string;
  spec: string;
  quantity: number;
  unit: string;
  unitPrice: number; // 對外報價單價 (最多 2 位小數)
  lineTotal: number; // 明細小計
  estimatedUnitCost?: number; // 預估單位成本
  effectiveUnitPrice?: number; // 歸一化影子有效單價 (折讓後有效退款基準，防止追加減溢退)
  isAwarded?: boolean; // 🛡️ 部分得標開關 (Rule 4.1，V_FINAL 決選版未得標不刪除)
  lostReason?: string; // 失標原因 (如：業主預算不足砍項、非關鍵次要項目等)
  remark?: string;
}

export interface QuotationBillingMilestone {
  id: string;
  quotationId: string;
  stageIndex: number;
  stageName: string;
  percentage: number; // 請款比例總和為 100
  estimatedDate?: string;
  amount: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  companyId: string;
  projectId: string;
  vendorId: string;
  currency: string;
  netAmount: number;
  taxAmount: number;
  totalAmount: number;
  discountAmount: number;
  retentionDeductionAmount: number;
  postedTaxRate: number;
  counterpartyNameSnapshot: string;
  counterpartyTaxIdSnapshot: string;
  projectNameSnapshot: string;
  isPrepaidDeduction: boolean;
  prepaidDeductionAmount: number;
  status: 'DRAFT' | 'APPROVED' | 'POSTED' | 'VOIDED';
  isDeleted: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderItem {
  id: string;
  purchaseOrderId: string;
  itemCode: string;
  itemName: string;
  spec: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

// 現場進貨簽收模組 (Inbound Goods Management - 直入案場成本 A 模式)
export type InboundReceiptStatus = 'DRAFT' | 'POSTED' | 'VOIDED';
export type InboundBillingStatus = 'PENDING_BILLING' | 'BILLED';

export interface InboundReceipt {
  id: string;
  receiptNumber: string; // INB-202610-0001
  companyId: string; // 所屬開票／營運法人 ID（尚未確定可為 'UNASSIGNED'，由會計對帳確認後回填）
  projectId: string; // A 模式：直入案場成本
  projectNameSnapshot?: string;
  projectCodeSnapshot?: string;
  vendorId: string; // 供應商夥伴 ID
  vendorNameSnapshot?: string;
  vendorTaxIdSnapshot?: string;
  deliveryNoteNumber: string; // 廠商送貨單號 / 現場簽收單號 (選填)
  orderNumber?: string; // 訂貨單號 / 採購單號 (選填，不強制要求輸入)
  receivedDate: string; // 簽收日期 YYYY-MM-DD
  receivedBy: string; // 現場點收同仁姓名
  totalAmount: number; // 未稅合計金額（明細小計加總）
  billingStatus: InboundBillingStatus; // PENDING_BILLING | BILLED
  reconciliationId?: string; // 會計對帳單勾稽外鍵錨點 (未請款為空)
  reconciliationNumber?: string; // 對帳單號快照
  purchaseOrderId?: string; // 預留未來採購單關聯
  parentReceiptId?: string; // 拆單來源母單 ID (明細層拆單血緣)
  parentReceiptNumber?: string; // 拆單來源母單號快照 (如 INB-202612-0004)
  splitGroupTag?: string; // @deprecated 保留歷史資料庫相容欄位；新流程拆單改填寫備註與選填開票公司
  status: InboundReceiptStatus; // DRAFT | POSTED | VOIDED
  attachmentFileId?: string; // 現場紙本簽收單照片/PDF附件 ID
  attachmentFileName?: string;
  notes?: string;
  isDeleted: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  items?: InboundReceiptItem[];
}

export type InboundItemBillingOwnership = 'SELF' | 'PARTNER_DIRECT';

export interface InboundReceiptItem {
  id: string;
  receiptId: string;
  itemCode?: string;
  itemName: string;
  spec?: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  notes?: string;
  projectId?: string; // 明細級歸屬案場 ID（方案二：一張送貨單可涵蓋多案場；留空回退至單頭 projectId）
  projectNameSnapshot?: string;
  projectCodeSnapshot?: string;
  billingOwnership?: InboundItemBillingOwnership; // SELF=我方進貨成本與應付（預設） / PARTNER_DIRECT=協力廠商直付備查（不入我帳與案場成本）
  directPayPartnerId?: string; // 協力廠商直付對象 ID
  directPayPartnerNameSnapshot?: string; // 協力廠商直付對象名稱快照
}

export type SubcontractType = 'LUMP_SUM' | 'UNIT_PRICE';
export type SubcontractRetentionMethod = 'MANUAL' | 'PER_PERIOD' | 'NONE';

export interface Subcontract {
  id: string;
  contractCode: string;
  projectId: string;
  subcontractorId: string;
  companyId: string;
  subcontractorName: string;
  projectName: string;
  contractName: string;
  contractType?: SubcontractType;
  isTaxExclusive?: boolean; // true=開立5%營業稅發票 / false=免稅工班(鎖死0稅額)
  originalAmount?: number; // 簽約原始總價 (啟用後封印唯讀)
  totalAmount: number; // 目前合約天花板總價 = 原始 + 已核准加項 - 已核准減項
  retentionRate: number; // e.g. 10 (%)
  retentionMethod?: SubcontractRetentionMethod;
  prepaidAmount: number;
  prepaidRemaining: number;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'CLOSED' | 'TERMINATED';
  notes?: string;
  isDeleted?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SubcontractChangeOrder {
  id: string;
  subcontractId: string;
  coNumber: string;
  itemType: 'NORMAL' | 'DEDUCTION'; // 加項 vs 追減扣項 (正數存儲，粉紅視覺)
  amount: number;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdBy?: string;
  createdAt: string;
  approvedAt?: string;
  isDeleted?: boolean;
}

export type ValuationStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PENDING_OVERRIDE'
  | 'APPROVED'
  | 'POSTED'
  | 'VOIDED';

export interface Valuation {
  id: string;
  valuationNumber: string;
  subcontractId: string;
  projectId: string;
  subcontractorId: string;
  companyId: string;
  periodIndex: number; // 第幾期估驗
  periodName: string;
  billingPeriod?: string; // YYYY-MM
  cumulativeProgressPct: number;
  previousCumulativeAmount?: number; // 歷次已核准累計金額快照
  grossAmount: number; // 本期請款毛額 (加項 - 明細粉紅扣款)
  retentionDeductionAmount: number; // 本期保留款/押款扣減 (手動彈性)
  prepaidDeductionAmount: number; // 本期預付款抵扣
  otherDeductionAmount: number; // 本期其他扣款合計 (正數存儲)
  netPayableAmount: number; // 扣減後未稅計稅基準 (稅前淨額)
  taxAmount: number; // 5% 營業稅額 (非含稅工班鎖 0)
  totalAmount: number; // 實付含稅總額
  isFinalPeriod?: boolean; // 是否為最後一期結案請款 (Hard Gate 強制結清)
  isTaxExclusive?: boolean; // 是否開立發票計 5% 稅
  taxRate?: number; // 稅率 (預設 0.05)
  overrideReason?: string; // 超額例外放行核准理由
  apId?: string; // 拋轉 AP 憑單主鍵
  reconciliationId?: string; // 連動 AP 出納對帳單 ID
  approvedBy?: string;
  paymentStatus?: 'UNPAID' | 'OPEN' | 'PARTIAL' | 'PAID';
  status: ValuationStatus;
  counterpartyNameSnapshot: string;
  projectNameSnapshot: string;
  isDeleted: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ValuationItem {
  id: string;
  valuationId: string;
  itemType: 'NORMAL' | 'DEDUCTION'; // 粉紅扣款
  itemName: string;
  unit: string;
  contractQuantity: number;
  contractUnitPrice: number;
  previousQty: number;
  currentQty: number;
  currentAmount: number;
  remark?: string;
}
