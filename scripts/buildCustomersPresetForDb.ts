import fs from 'node:fs';
import path from 'node:path';
import type { CustomerStagingPayload, StagingMasterRow } from '../src/types/customerStaging';
import { buildAuditIssueRows } from '../src/services/googleSheetsAuth';
import {
  normalizeTaiwanCity,
  normalizeTaiwanDistrict,
  parseTaiwanAddress
} from '../src/utils/taiwanPostalCodes';
import { stripTaiwanPhoneForStorage } from '../src/utils/phoneFormat';

const stagingPath = path.resolve(process.cwd(), 'src/data/customerImportStaging.json');
const vendorsPath = path.resolve(process.cwd(), 'src/db/core/tiantaoPartnersData.json');
const outPath = path.resolve(process.cwd(), 'src/db/core/tiantaoCustomersData.json');

const staging = JSON.parse(fs.readFileSync(stagingPath, 'utf8')) as CustomerStagingPayload;
const vendors = JSON.parse(fs.readFileSync(vendorsPath, 'utf8')) as Array<{
  id: string;
  bpCode: string;
  name: string;
  taxId: string;
}>;

const vendorByCode = new Map(vendors.map(v => [v.bpCode, v]));
const vendorById = new Map(vendors.map(v => [v.id, v]));

// 1. Build deduplicated list of existing cooperative vendors to upgrade to BOTH (isCustomer = 1, isVendor = 1)
const upgradeMap = new Map<
  string,
  {
    vendorId: string;
    bpCode: string;
    vendorName: string;
    vendorTaxId: string;
    matchedImportKeys: string[];
    matchedCustomerNames: string[];
  }
>();

for (const m of staging.masters) {
  if (m.roleAction !== 'UPGRADE_BOTH') continue;
  const v = vendorByCode.get(m.existingBpCode) || vendorById.get(m.existingPartnerId);
  if (!v) {
    throw new Error(`找不到重疊的合作廠商: ${m.importKey} -> ${m.existingBpCode} (${m.existingPartnerId})`);
  }
  const existing = upgradeMap.get(v.id);
  if (existing) {
    existing.matchedImportKeys.push(m.importKey);
    existing.matchedCustomerNames.push(m.name);
  } else {
    upgradeMap.set(v.id, {
      vendorId: v.id,
      bpCode: v.bpCode,
      vendorName: v.name,
      vendorTaxId: v.taxId,
      matchedImportKeys: [m.importKey],
      matchedCustomerNames: [m.name]
    });
  }
}

const upgradeVendorTargets = Array.from(upgradeMap.values());

// 2. Identify questionable records ("有疑問的全部按照原始資料輸入")
const auditItems = buildAuditIssueRows(staging);
const auditKeySet = new Set(auditItems.map(a => a.importKey));

const addressesByKey = new Map<string, typeof staging.addresses>();
for (const a of staging.addresses) {
  const arr = addressesByKey.get(a.importKey) || [];
  arr.push(a);
  addressesByKey.set(a.importKey, arr);
}

const contactsByKey = new Map<string, typeof staging.contacts>();
for (const c of staging.contacts) {
  const arr = contactsByKey.get(c.importKey) || [];
  arr.push(c);
  contactsByKey.set(c.importKey, arr);
}

// Group names for CG-xxx split sibling companies
const groupMembers = new Map<string, string[]>();
for (const m of staging.masters) {
  if (!m.groupCode) continue;
  const arr = groupMembers.get(m.groupCode) || [];
  arr.push(m.name);
  groupMembers.set(m.groupCode, arr);
}

function mapAddressType(
  rawType: string
): 'COMMUNICATION' | 'REGISTERED' | 'FACTORY' | 'SITE_OFFICE' | 'OTHER' {
  switch (rawType) {
    case 'CONTACT':
    case 'OFFICE':
      return 'COMMUNICATION';
    case 'REGISTERED':
      return 'REGISTERED';
    case 'FACTORY':
      return 'FACTORY';
    case 'SITE':
      return 'SITE_OFFICE';
    default:
      return 'OTHER';
  }
}

function mapContactType(
  rawType: string
): 'PRIMARY' | 'FINANCE' | 'ENGINEERING' | 'SALES' | 'PURCHASE' | 'OTHER' {
  switch (rawType) {
    case 'FINANCE':
      return 'FINANCE';
    case 'ENGINEERING':
      return 'ENGINEERING';
    case 'SALES':
      return 'SALES';
    case 'OTHER':
      return 'OTHER';
    default:
      return 'PRIMARY';
  }
}

function buildParsedAddress(
  fullAddress: string,
  postalHint: string
): {
  postalCode: string;
  city: string;
  district: string;
  streetAddress: string;
} {
  const parsed = fullAddress ? parseTaiwanAddress(fullAddress) : {};
  return {
    postalCode: (postalHint || parsed.postalCode || '').trim(),
    city: normalizeTaiwanCity(parsed.city || ''),
    district: normalizeTaiwanDistrict(parsed.district || ''),
    streetAddress: (parsed.remaining || '').trim()
  };
}

function pickRawTaxAndOwnerId(m: StagingMasterRow): {
  taxId: string;
  ownerIdNumber: string | null;
  rawTaxNote: string;
} {
  const rawTax = (m.rawTaxId || '').trim();
  const isMobileNoise = /09\d{2}[-\s]?\d{3}[-\s]?\d{3}/.test(rawTax);

  // Special case: raw column holds both 8-digit tax ID and 10-char personal ID (e.g. CUST-367)
  const idMatch = rawTax.match(/[A-Z][1289]\d{8}/i);
  const taxMatch = rawTax.match(/\b(\d{4}[-\s]?\d{4})\b/);
  if (!isMobileNoise && taxMatch && idMatch) {
    return {
      taxId: taxMatch[1].replace(/\D/g, ''),
      ownerIdNumber: idMatch[0].toUpperCase(),
      rawTaxNote: `原表統編欄：${rawTax}`
    };
  }
  if (isMobileNoise) {
    return {
      taxId: '',
      ownerIdNumber: null,
      rawTaxNote: `原表統編欄備註：${rawTax}`
    };
  }
  // Natural person ID mistakenly placed in taxId
  if (m.entityType === 'NATURAL_PERSON' && /^[A-Z][1289]\d{8}$/i.test(m.taxId || '')) {
    return {
      taxId: '',
      ownerIdNumber: m.taxId.toUpperCase(),
      rawTaxNote: ''
    };
  }
  const nonTaxNote = rawTax && !m.taxId ? `原表統編欄備註：${rawTax}` : '';
  return {
    taxId: (m.taxId || '').trim(),
    ownerIdNumber: null,
    rawTaxNote: nonTaxNote
  };
}

let originalRawCount = 0;
let verifiedMoeaCount = 0;
let totalAddresses = 0;
let totalContacts = 0;

const newCustomers = staging.masters
  .filter(m => m.roleAction === 'NEW_CUSTOMER')
  .map(m => {
    const isQuestionable = auditKeySet.has(m.importKey);
    if (isQuestionable) originalRawCount++;
    else verifiedMoeaCount++;

    const rawParsed = pickRawTaxAndOwnerId(m);
    const hasVerifiedRegTax =
      !isQuestionable &&
      m.entityType === 'COMPANY' &&
      (m.registryStatus === 'MATCHED_BY_TAX' || m.registryStatus === 'MATCHED_BY_NAME') &&
      /^\d{8}$/.test(m.registryTaxId || '');

    const taxId = isQuestionable
      ? rawParsed.taxId
      : rawParsed.taxId || (hasVerifiedRegTax ? m.registryTaxId : '');

    const representative = isQuestionable
      ? (m.representative || '').trim()
      : (m.representative || m.registryRepresentative || '').trim();

    const rawContacts = contactsByKey.get(m.importKey) || [];
    const contacts = rawContacts
      .filter(c => (c.name || '').trim())
      .map(c => ({
        contactType: mapContactType(c.roleType),
        name: c.name.trim(),
        title: (c.title || '').trim(),
        branchLabel: (c.branchLabel || '').trim(),
        phone: stripTaiwanPhoneForStorage(c.phone || ''),
        mobile: stripTaiwanPhoneForStorage(c.mobile || ''),
        extension: (c.extension || '').trim(),
        email: (c.email || '').trim(),
        notes: (c.notes || '').trim()
      }));
    totalContacts += contacts.length;

    // Prioritize dedicated sales/contact window over representative name
    const nonRepContact = contacts.find(
      c => c.title !== '負責人' && c.name && c.name !== representative
    );
    const primaryContactPerson =
      nonRepContact?.name || contacts[0]?.name || (m.representative || '').trim() || '';

    const rawAddrs = addressesByKey.get(m.importKey) || [];
    const filteredAddrs = isQuestionable
      ? rawAddrs.filter(a => a.addressType !== 'REGISTERED')
      : rawAddrs;

    const seenAddr = new Set<string>();
    const addresses = filteredAddrs
      .filter(a => (a.fullAddress || '').trim())
      .filter(a => {
        const key = `${a.addressType}|${a.fullAddress.replace(/\s+/g, '')}`;
        if (seenAddr.has(key)) return false;
        seenAddr.add(key);
        return true;
      })
      .map(a => {
        const parsed = buildParsedAddress(a.fullAddress, a.postalCode || '');
        const mappedType = mapAddressType(a.addressType);
        const label =
          a.addressType === 'REGISTERED'
            ? '公司登記住址(輔助)'
            : a.branchLabel || (a.addressType === 'CONTACT' ? '聯絡通訊住址' : '主要通訊地址');
        return {
          addressType: mappedType,
          label,
          postalCode: parsed.postalCode,
          city: parsed.city,
          district: parsed.district,
          streetAddress: parsed.streetAddress,
          fullAddress: a.fullAddress.trim(),
          phone: stripTaiwanPhoneForStorage(a.phone || ''),
          fax: stripTaiwanPhoneForStorage(a.fax || ''),
          contactPerson: '',
          notes: (a.notes || '').trim(),
          isHistorical: a.addressType === 'HISTORICAL'
        };
      });
    totalAddresses += addresses.length;

    const noteParts: string[] = [];
    if (m.aliasOrNote) noteParts.push(m.aliasOrNote);
    if (rawParsed.rawTaxNote) noteParts.push(rawParsed.rawTaxNote);
    if (m.notes) noteParts.push(m.notes);
    if (isQuestionable) noteParts.push('匯入模式：依原始資料保留輸入');
    const businessItems = noteParts.join('；');

    const groupNames = m.groupCode ? groupMembers.get(m.groupCode) || [] : [];
    const partnerGroupId = m.groupCode ? `PG-CUST-${m.groupCode}` : null;
    const partnerGroupName = m.groupCode
      ? `${groupNames.slice(0, 2).join('／')}${groupNames.length > 2 ? ` 等${groupNames.length}家` : ''} 集團`
      : null;

    return {
      id: `BP-TT-${m.importKey}`,
      bpCode: m.importKey,
      origSeq: m.origSeq,
      dataMode: isQuestionable ? 'ORIGINAL_RAW' : 'VERIFIED_MOEA',
      name: m.name.trim(),
      taxId,
      ownerIdNumber: rawParsed.ownerIdNumber,
      entityType: m.entityType === 'NATURAL_PERSON' ? 'NATURAL_PERSON' : 'CORPORATION',
      isIndividual: m.entityType === 'NATURAL_PERSON',
      partnerGroupId,
      partnerGroupName,
      representative,
      contactPerson: primaryContactPerson,
      phone: stripTaiwanPhoneForStorage(m.companyPhone || ''),
      fax: stripTaiwanPhoneForStorage(m.companyFax || ''),
      email: (m.email || '').trim(),
      address: (m.primaryAddress || '').trim(),
      businessItems: businessItems || null,
      addresses,
      contacts
    };
  });

const output = {
  generatedAt: new Date().toISOString(),
  sourceFile: staging.sourceFile,
  summary: {
    upgradeVendorCount: upgradeVendorTargets.length,
    upgradeMatchedStagingRows: upgradeVendorTargets.reduce(
      (sum, u) => sum + u.matchedImportKeys.length,
      0
    ),
    newCustomerCount: newCustomers.length,
    originalRawCount,
    verifiedMoeaCount,
    totalAddresses,
    totalContacts
  },
  upgradeVendorTargets,
  newCustomers
};

fs.writeFileSync(outPath, JSON.stringify(output, null, 2) + '\n', 'utf8');
console.log('Generated', outPath);
console.log(JSON.stringify(output.summary, null, 2));
