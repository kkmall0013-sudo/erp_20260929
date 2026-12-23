export interface StagingMasterRow {
  importKey: string;
  groupCode: string;
  origSeq: string;
  name: string;
  aliasOrNote: string;
  roleAction: 'NEW_CUSTOMER' | 'UPGRADE_BOTH';
  overlapMatchType: '' | 'TAX_EXACT' | 'NAME_ONLY';
  existingBpCode: string;
  existingPartnerId: string;
  existingVendorName: string;
  entityType: 'COMPANY' | 'NATURAL_PERSON';
  taxId: string;
  taxIdStatus: 'OK' | 'MISSING_COMPANY_TAX' | 'NATURAL_PERSON_EXEMPT' | 'CHECK_FORMAT';
  representative: string;
  contactPersonSummary: string;
  companyPhone: string;
  companyFax: string;
  email: string;
  zipCode: string;
  primaryAddress: string;
  businessStatus: 'ACTIVE' | 'CHECK_STATUS';
  notes: string;
  reviewFlag: string;
  // 官方商工登記查詢欄位（獨立欄位，絕不覆蓋原始資料）
  registryStatus:
    | 'MATCHED_BY_TAX'
    | 'MATCHED_BY_NAME'
    | 'INFERRED_BY_ADDRESS_OR_REP'
    | 'AMBIGUOUS'
    | 'NOT_FOUND'
    | 'SKIPPED_NATURAL_PERSON';
  registryCompanyName: string;
  registryTaxId: string;
  registryRepresentative: string;
  registryBusinessStatus: string;
  registryAddress: string;
  registryCapital: string;
  registrySource: string;
  registryNote: string;
  // 完整保留原始 CSV 欄位（原封不動、絕不覆蓋）
  rawSeq: string;
  rawCompanyName: string;
  rawTaxId: string;
  rawRepresentative: string;
  rawRepMobile: string;
  rawContactPerson: string;
  rawContactMobile: string;
  rawPhone1: string;
  rawPhone2: string;
  rawFax: string;
  rawZip: string;
  rawAddress: string;
}

export interface StagingAddressRow {
  importKey: string;
  companyName: string;
  branchLabel: string;
  addressType: string;
  postalCode: string;
  fullAddress: string;
  phone: string;
  fax: string;
  notes: string;
}

export interface StagingContactRow {
  importKey: string;
  companyName: string;
  name: string;
  roleType: string;
  title: string;
  branchLabel: string;
  mobile: string;
  phone: string;
  extension: string;
  email: string;
  notes: string;
}

export interface StagingReviewRow {
  origSeq: string;
  importKey: string;
  category: string;
  companyName: string;
  detail: string;
  suggestion: string;
  rawSnippet: string;
}

export interface CustomerStagingPayload {
  generatedAt: string;
  enrichedAt?: string;
  sourceFile: string;
  rawRowCount: number;
  summary: {
    masterCount: number;
    newCustomerCount: number;
    upgradeBothCount: number;
    vendorOverlapExactCount: number;
    vendorOverlapNameOnlyCount: number;
    companyCount: number;
    naturalPersonCount: number;
    groupCount: number;
    addressCount: number;
    contactCount: number;
    reviewCount: number;
    missingCompanyTaxCount: number;
    registryMatchedByTaxCount: number;
    registryMatchedByNameCount: number;
    registryInferredCount: number;
    registryAmbiguousCount: number;
    registryNotFoundCount: number;
  };
  masters: StagingMasterRow[];
  addresses: StagingAddressRow[];
  contacts: StagingContactRow[];
  reviews: StagingReviewRow[];
}
