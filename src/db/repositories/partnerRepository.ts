import type {
  BPBankAccount,
  BusinessPartner,
  PartnerAddress,
  PartnerBusinessCard,
  PartnerChequeRecord,
  PartnerContact
} from '../../types/erp';
import {
  normalizeTaiwanCity,
  normalizeTaiwanDistrict,
  parseTaiwanAddress
} from '../../utils/taiwanPostalCodes';
import { stripTaiwanPhoneForStorage } from '../../utils/phoneFormat';
import {
  getDbInstance,
  notifyListeners,
  saveDatabaseSnapshot
} from '../core/dbContext';
import { recordAuditLog } from './auditRepository';

// ⚡ 一鍵極速建立合作廠商 (直接同步寫入商業夥伴模組，杜絕 SQL 欄位報錯)
export function quickCreateVendor(
  name: string,
  companyId: string = 'COMP-01',
  phone?: string,
  taxId?: string,
  contactPerson?: string,
  address?: string,
  category?: string,
  addressParts?: { postalCode?: string; city?: string; district?: string; streetAddress?: string }
): BusinessPartner {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const now = new Date().toISOString();
  const id = `BP-VEND-${Date.now().toString().slice(-6)}`;
  const bpCode = `VEND-${Date.now().toString().slice(-4)}`;
  const cleanName = name.trim();
  const cleanTaxId = (taxId || '').trim();
  const cleanPhone = stripTaiwanPhoneForStorage(phone || '');
  const cleanContact = (contactPerson || '').trim();
  const cleanAddress = (address || '').trim();
  const cleanCategory = (category || '現場材料供料商').trim();

  const hasParts = Boolean(
    addressParts?.postalCode ||
      addressParts?.city ||
      addressParts?.district ||
      addressParts?.streetAddress
  );
  const parsed = !hasParts && cleanAddress ? parseTaiwanAddress(cleanAddress) : {};
  const postalCode = (addressParts?.postalCode ?? parsed.postalCode ?? '').trim();
  const city = normalizeTaiwanCity(addressParts?.city ?? parsed.city ?? '');
  const district = normalizeTaiwanDistrict(addressParts?.district ?? parsed.district ?? '');
  const streetAddress = (
    addressParts?.streetAddress !== undefined
      ? addressParts.streetAddress
      : parsed.remaining !== undefined
      ? parsed.remaining
      : city
      ? ''
      : cleanAddress
  ).trim();

  dbInstance.run(`
    INSERT INTO business_partners (
      id, bpCode, name, taxId, entityType, type, isCustomer, isVendor, convertedFromVendorId,
      serviceCategoryMain, serviceCategorySub, ownerIdNumber, representative, contactPerson,
      phone, email, address, bankName, bankCode, bankAccount, bankAccountName, bankFeePayer,
      hasInvoice, paymentTermsDays, isHighRisk, riskReason, currentScore, status, companyId,
      isDeleted, version, createdAt, updatedAt
    ) VALUES (
      '${id}',
      '${bpCode}',
      '${cleanName.replace(/'/g, "''")}',
      '${cleanTaxId.replace(/'/g, "''")}',
      'CORPORATION',
      'VENDOR',
      0,
      1,
      NULL,
      '${cleanCategory.replace(/'/g, "''")}',
      '材料建材',
      '',
      '${cleanName.replace(/'/g, "''")}',
      '${cleanContact.replace(/'/g, "''")}',
      '${cleanPhone.replace(/'/g, "''")}',
      '',
      '${cleanAddress.replace(/'/g, "''")}',
      '',
      '',
      '',
      '',
      'COMPANY',
      1,
      30,
      0,
      NULL,
      90,
      'ACTIVE',
      '${companyId}',
      0,
      1,
      '${now}',
      '${now}'
    );
  `);

  if (cleanAddress || postalCode || city || district || streetAddress) {
    dbInstance.run(`
      INSERT INTO partner_addresses (id, partnerId, addressType, label, postalCode, city, district, streetAddress, fullAddress, isDeleted)
      VALUES (
        'PADDR-${Date.now()}',
        '${id}',
        'COMMUNICATION',
        '主要通訊地址',
        ${postalCode ? `'${postalCode.replace(/'/g, "''")}'` : 'NULL'},
        ${city ? `'${city.replace(/'/g, "''")}'` : 'NULL'},
        ${district ? `'${district.replace(/'/g, "''")}'` : 'NULL'},
        ${streetAddress ? `'${streetAddress.replace(/'/g, "''")}'` : 'NULL'},
        '${cleanAddress.replace(/'/g, "''")}',
        0
      );
    `);
  }
  if (cleanContact || cleanPhone) {
    dbInstance.run(`
      INSERT INTO partner_contacts (id, partnerId, contactType, name, title, phone, mobile, extension, email, notes, isDeleted)
      VALUES ('PCON-${Date.now()}', '${id}', 'PRIMARY', '${(cleanContact || '業務聯絡人').replace(/'/g, "''")}', '業務窗口', '', '${cleanPhone.replace(/'/g, "''")}', '', '', '自現場進貨登記建立', 0);
    `);
  }

  saveDatabaseSnapshot();
  notifyListeners();
  return getAllBusinessPartners().find(b => b.id === id)!;
}

// 讀取所有商業夥伴（含地址、聯絡人、銀行帳戶、支票記錄子集合）
export function getAllBusinessPartners(): BusinessPartner[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return [];

  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN paymentMethodNotes TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN partnerGroupId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN partnerGroupName TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN fax TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN preferredPaymentMethod TEXT DEFAULT 'UNSPECIFIED';`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN branchCode TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN branchName TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN vendorKind TEXT DEFAULT 'COMPANY';`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN businessItems TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN archiveReason TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN successorPartnerId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN predecessorPartnerId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN isFavorite INTEGER DEFAULT 0;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN cooperationTier TEXT DEFAULT 'STANDARD';`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN fitTags TEXT DEFAULT '[]';`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN scoreBase REAL DEFAULT 85;`); } catch (_) {}

  const bpRes = dbInstance.exec(`
    SELECT 
      id, bpCode, name, taxId, entityType, type, isCustomer, isVendor, convertedFromVendorId,
      serviceCategoryMain, serviceCategorySub, ownerIdNumber, representative, contactPerson,
      phone, email, address, bankName, bankCode, bankAccount, bankAccountName, bankFeePayer,
      hasInvoice, paymentTermsDays, isHighRisk, riskReason, currentScore, status, companyId,
      isDeleted, version, createdAt, updatedAt, serviceCategories,
      isIndividual, categoryMain, categorySub, categoryTags, paymentMethodNotes,
      partnerGroupId, partnerGroupName, fax, preferredPaymentMethod, branchCode, branchName,
      vendorKind, businessItems, archiveReason, successorPartnerId, predecessorPartnerId,
      isFavorite, cooperationTier, fitTags, scoreBase
    FROM business_partners
    WHERE isDeleted = 0
    ORDER BY bpCode;
  `);

  if (!bpRes.length) return [];

  try { dbInstance.run(`ALTER TABLE partner_addresses ADD COLUMN phone TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_addresses ADD COLUMN fax TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_addresses ADD COLUMN contactPerson TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_addresses ADD COLUMN notes TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_contacts ADD COLUMN addressId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_contacts ADD COLUMN branchLabel TEXT;`); } catch (_) {}

  const addressesMap = new Map<string, PartnerAddress[]>();
  try {
    const addrRes = dbInstance.exec(`SELECT id, partnerId, addressType, label, fullAddress, isDeleted, postalCode, city, district, streetAddress, isHistorical, archivedAt, archiveNote, phone, fax, contactPerson, notes FROM partner_addresses WHERE isDeleted = 0;`);
    if (addrRes.length && addrRes[0].values) {
      for (const row of addrRes[0].values) {
        const pId = String(row[1]);
        const addr: PartnerAddress = {
          id: String(row[0]),
          partnerId: pId,
          addressType: (row[2] as PartnerAddress['addressType']) || 'COMMUNICATION',
          label: row[3] ? String(row[3]) : undefined,
          fullAddress: String(row[4] || ''),
          isDeleted: Boolean(row[5]),
          postalCode: row[6] ? String(row[6]) : undefined,
          city: row[7] ? String(row[7]) : undefined,
          district: row[8] ? String(row[8]) : undefined,
          streetAddress: row[9] ? String(row[9]) : undefined,
          isHistorical: Number(row[10]) === 1,
          archivedAt: row[11] ? String(row[11]) : undefined,
          archiveNote: row[12] ? String(row[12]) : undefined,
          phone: row[13] ? String(row[13]) : undefined,
          fax: row[14] ? String(row[14]) : undefined,
          contactPerson: row[15] ? String(row[15]) : undefined,
          notes: row[16] ? String(row[16]) : undefined
        };
        const list = addressesMap.get(pId) || [];
        list.push(addr);
        addressesMap.set(pId, list);
      }
    }
  } catch (e) {}

  const contactsMap = new Map<string, PartnerContact[]>();
  try {
    const conRes = dbInstance.exec(`SELECT id, partnerId, contactType, name, title, phone, mobile, extension, email, notes, isDeleted, addressId, branchLabel FROM partner_contacts WHERE isDeleted = 0;`);
    if (conRes.length && conRes[0].values) {
      for (const row of conRes[0].values) {
        const pId = String(row[1]);
        const con: PartnerContact = {
          id: String(row[0]),
          partnerId: pId,
          contactType: (row[2] as PartnerContact['contactType']) || 'PRIMARY',
          name: String(row[3] || ''),
          title: row[4] ? String(row[4]) : undefined,
          phone: row[5] ? String(row[5]) : undefined,
          mobile: row[6] ? String(row[6]) : undefined,
          extension: row[7] ? String(row[7]) : undefined,
          email: row[8] ? String(row[8]) : undefined,
          notes: row[9] ? String(row[9]) : undefined,
          isDeleted: Boolean(row[10]),
          addressId: row[11] ? String(row[11]) : undefined,
          branchLabel: row[12] ? String(row[12]) : undefined
        };
        const list = contactsMap.get(pId) || [];
        list.push(con);
        contactsMap.set(pId, list);
      }
    }
  } catch (e) {}

  const cardsMap = new Map<string, PartnerBusinessCard[]>();
  try {
    const cardRes = dbInstance.exec(`SELECT id, partnerId, name, title, companyName, phone, mobile, email, address, exchangeDate, cardFrontUrl, cardBackUrl, cardFileType, notes, createdAt FROM partner_business_cards ORDER BY createdAt DESC;`);
    if (cardRes.length && cardRes[0].values) {
      for (const row of cardRes[0].values) {
        const pId = String(row[1]);
        const card: PartnerBusinessCard = {
          id: String(row[0]),
          partnerId: pId,
          name: String(row[2] || ''),
          title: row[3] ? String(row[3]) : undefined,
          companyName: row[4] ? String(row[4]) : undefined,
          phone: row[5] ? String(row[5]) : undefined,
          mobile: row[6] ? String(row[6]) : undefined,
          email: row[7] ? String(row[7]) : undefined,
          address: row[8] ? String(row[8]) : undefined,
          exchangeDate: row[9] ? String(row[9]) : undefined,
          cardFrontUrl: row[10] ? String(row[10]) : undefined,
          cardBackUrl: row[11] ? String(row[11]) : undefined,
          cardFileType: (row[12] as any) || 'IMAGE',
          notes: row[13] ? String(row[13]) : undefined,
          createdAt: row[14] ? String(row[14]) : undefined
        };
        const list = cardsMap.get(pId) || [];
        list.push(card);
        cardsMap.set(pId, list);
      }
    }
  } catch (e) {}

  const banksMap = new Map<string, BPBankAccount[]>();
  try {
    const bnkRes = dbInstance.exec(`SELECT id, bpId, bankCode, bankName, branchCode, branchName, accountNumber, accountName, isPrimary, passbookFileId, passbookFileData, isDeleted, passbookFiles FROM bp_bank_accounts WHERE isDeleted = 0;`);
    if (bnkRes.length && bnkRes[0].values) {
      for (const row of bnkRes[0].values) {
        const pId = String(row[1]);
        let pFiles: any[] = [];
        try {
          if (row[12]) pFiles = JSON.parse(String(row[12]));
        } catch (e) {}
        const bnk: BPBankAccount = {
          id: String(row[0]),
          bpId: pId,
          bankCode: String(row[2] || ''),
          bankName: String(row[3] || ''),
          branchCode: row[4] ? String(row[4]) : undefined,
          branchName: row[5] ? String(row[5]) : undefined,
          accountNumber: String(row[6] || ''),
          accountName: String(row[7] || ''),
          isPrimary: Boolean(row[8]),
          passbookFileId: row[9] ? String(row[9]) : undefined,
          passbookFileData: row[10] ? String(row[10]) : undefined,
          isDeleted: Boolean(row[11]),
          passbookFiles: pFiles
        };
        const list = banksMap.get(pId) || [];
        list.push(bnk);
        banksMap.set(pId, list);
      }
    }
  } catch (e) {}

  const chequesMap = new Map<string, PartnerChequeRecord[]>();
  try {
    // 清理測試階段遺留於商業夥伴副表的舊支票髒資料，統一以財務收支模組正式帳務為準
    dbInstance.run(`DELETE FROM partner_cheque_records;`);
  } catch (e) {}

  return bpRes[0].values.map(v => {
    const id = String(v[0]);
    const bType = v[5] as BusinessPartner['type'];
    const isCust = v[6] !== null && v[6] !== undefined ? Boolean(v[6]) : (bType === 'CUSTOMER' || bType === 'BOTH');
    const isVend = v[7] !== null && v[7] !== undefined ? Boolean(v[7]) : (bType === 'VENDOR' || bType === 'SUBCONTRACTOR' || bType === 'BOTH');

    let parsedServiceCategories: any[] = [];
    try {
      if (v[33]) parsedServiceCategories = JSON.parse(String(v[33]));
    } catch (e) {}

    const primarySc = Array.isArray(parsedServiceCategories)
      ? (parsedServiceCategories.find((s: any) => s?.isPrimary) || parsedServiceCategories[0])
      : null;
    const resolvedCategoryMain =
      (v[35] ? String(v[35]) : '') ||
      (v[9] ? String(v[9]) : '') ||
      (primarySc?.main ? String(primarySc.main) : '');
    const resolvedCategorySub =
      (v[36] ? String(v[36]) : '') ||
      (v[10] ? String(v[10]) : '') ||
      (primarySc?.sub ? String(primarySc.sub) : '');

    return {
      id,
      bpCode: String(v[1]),
      name: String(v[2]),
      taxId: String(v[3]),
      entityType: (v[4] as BusinessPartner['entityType']) || 'CORPORATION',
      vendorKind: ((v[45] ? String(v[45]) : '') as BusinessPartner['vendorKind']) || 'COMPANY',
      isIndividual: v[34] !== null && v[34] !== undefined ? Boolean(v[34]) : ((v[4] as any) === 'NATURAL_PERSON'),
      type: bType,
      isCustomer: isCust,
      isVendor: isVend,
      convertedFromVendorId: v[8] ? String(v[8]) : undefined,
      partnerGroupId: v[39] ? String(v[39]) : undefined,
      partnerGroupName: v[40] ? String(v[40]) : undefined,
      serviceCategoryMain: resolvedCategoryMain || undefined,
      serviceCategorySub: resolvedCategorySub || undefined,
      categoryMain: resolvedCategoryMain || undefined,
      categorySub: resolvedCategorySub || undefined,
      categoryTags: (() => {
        let tags: string[] = [];
        if (v[37]) {
          try {
            const raw = JSON.parse(String(v[37]));
            if (Array.isArray(raw)) tags = raw.map(s => String(s).trim()).filter(Boolean);
          } catch (_) {}
        }
        if (Array.isArray(parsedServiceCategories)) {
          for (const sc of parsedServiceCategories) {
            const m = String(sc?.main || '').trim();
            if (m && !tags.includes(m)) tags.push(m);
          }
        }
        if (tags.length === 0 && resolvedCategoryMain) {
          tags = [resolvedCategoryMain];
        }
        return tags;
      })(),
      serviceCategories: parsedServiceCategories,
      businessItems: v[46] ? String(v[46]) : undefined,
      archiveReason: v[47] ? String(v[47]) : undefined,
      successorPartnerId: v[48] ? String(v[48]) : undefined,
      predecessorPartnerId: v[49] ? String(v[49]) : undefined,
      ownerIdNumber: v[11] ? String(v[11]) : undefined,
      representative: v[12] ? String(v[12]) : undefined,
      contactPerson: String(v[13] || ''),
      phone: String(v[14] || ''),
      fax: v[41] ? String(v[41]) : '',
      email: String(v[15] || ''),
      address: String(v[16] || ''),
      bankName: String(v[17] || ''),
      bankCode: String(v[18] || ''),
      branchCode: v[43] ? String(v[43]) : (banksMap.get(id)?.[0]?.branchCode || ''),
      branchName: v[44] ? String(v[44]) : (banksMap.get(id)?.[0]?.branchName || ''),
      bankAccount: String(v[19] || ''),
      bankAccountName: v[20] ? String(v[20]) : undefined,
      preferredPaymentMethod: ((v[42] ? String(v[42]) : 'UNSPECIFIED') as BusinessPartner['preferredPaymentMethod']),
      bankFeePayer: (v[21] as BusinessPartner['bankFeePayer']) || 'COMPANY',
      hasInvoice: v[22] !== null && v[22] !== undefined ? Boolean(Number(v[22])) : true,
      paymentTermsDays: v[23] !== null && v[23] !== undefined ? Number(v[23]) : 30,
      paymentMethodNotes: v[38] ? String(v[38]) : undefined,
      isHighRisk: Boolean(v[24]),
      riskReason: v[25] ? String(v[25]) : undefined,
      isFavorite: Boolean(Number(v[50] || 0)),
      cooperationTier: ((v[51] ? String(v[51]) : 'STANDARD') as BusinessPartner['cooperationTier']),
      fitTags: (() => {
        if (!v[52]) return [];
        try {
          const parsed = JSON.parse(String(v[52]));
          return Array.isArray(parsed) ? parsed.map(s => String(s).trim()).filter(Boolean) : [];
        } catch (_) {
          return [];
        }
      })(),
      scoreBase: v[53] !== null && v[53] !== undefined && Number.isFinite(Number(v[53])) ? Number(v[53]) : 85,
      currentScore: Number(v[26] ?? 85),
      status: (v[27] as BusinessPartner['status']) || 'ACTIVE',
      companyId: String(v[28] || 'COMP-01'),
      isDeleted: Boolean(v[29]),
      version: Number(v[30] || 1),
      createdAt: String(v[31] || '2026-01-01'),
      updatedAt: String(v[32] || '2026-01-01'),
      addresses: addressesMap.get(id) || [],
      contacts: contactsMap.get(id) || [],
      bankAccounts: banksMap.get(id) || [],
      chequeRecords: chequesMap.get(id) || [],
      businessCards: cardsMap.get(id) || []
    };
  });
}

// 根據 ID 讀取單一商業夥伴
export function getBusinessPartnerById(id: string): BusinessPartner | null {
  const all = getAllBusinessPartners();
  return all.find(b => b.id === id) || null;
}

// 儲存或更新商業夥伴 (包含子地址、聯絡人、銀行帳戶及審計日誌)
export function saveBusinessPartner(
  partner: BusinessPartner,
  operatorName: string = '系統管理員'
): BusinessPartner {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未就緒');

  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const isExisting = Boolean(partner.id && getBusinessPartnerById(partner.id));
  const targetId = partner.id || `BP-${Date.now().toString().slice(-6)}`;
  let targetCode = partner.bpCode || (partner.isCustomer ? `CUST-${Date.now().toString().slice(-4)}` : `VEND-${Date.now().toString().slice(-4)}`);

  if (!isExisting) {
    let codeCounter = 1;
    let candidateCode = targetCode;
    while (true) {
      try {
        const checkRes = dbInstance.exec(`SELECT id FROM business_partners WHERE bpCode = '${candidateCode.replace(/'/g, "''")}' AND id != '${targetId}';`);
        if (checkRes.length && checkRes[0].values && checkRes[0].values.length > 0) {
          candidateCode = `${targetCode}-${codeCounter}`;
          codeCounter++;
        } else {
          break;
        }
      } catch (_) {
        break;
      }
    }
    targetCode = candidateCode;
  }

  let determinedType: BusinessPartner['type'] = partner.type;
  if (partner.isCustomer && partner.isVendor) {
    determinedType = 'BOTH';
  } else if (partner.isCustomer) {
    determinedType = 'CUSTOMER';
  } else if (partner.isVendor) {
    determinedType = partner.type === 'SUBCONTRACTOR' ? 'SUBCONTRACTOR' : 'VENDOR';
  }

  const activeFirstAddr = partner.addresses?.find(a => !a.isHistorical) || partner.addresses?.[0];
  const primaryAddress = activeFirstAddr
    ? activeFirstAddr.fullAddress
    : partner.address || '';

  const primaryContact = partner.contactPerson?.trim()
    ? partner.contactPerson.trim()
    : partner.contacts && partner.contacts.length > 0
    ? partner.contacts[0].name
    : '';

  const rawPrimaryPhone = partner.phone?.trim()
    ? partner.phone.trim()
    : partner.contacts && partner.contacts.length > 0
    ? (partner.contacts[0].phone || partner.contacts[0].mobile || '')
    : '';
  const primaryPhone = stripTaiwanPhoneForStorage(rawPrimaryPhone);
  const cleanFax = stripTaiwanPhoneForStorage(partner.fax || '');

  const primaryBank = partner.bankAccounts && partner.bankAccounts.length > 0
    ? partner.bankAccounts[0]
    : null;

  const bankName = partner.bankName || primaryBank?.bankName || '';
  const bankCode = partner.bankCode || primaryBank?.bankCode || '';
  const branchCode = partner.branchCode || primaryBank?.branchCode || '';
  const branchName = partner.branchName || primaryBank?.branchName || '';
  const bankAccount = partner.bankAccount || primaryBank?.accountNumber || '';
  const bankAccountName = partner.bankAccountName || primaryBank?.accountName || partner.name;

  let normalizedServiceCats = Array.isArray(partner.serviceCategories)
    ? partner.serviceCategories
        .map((sc, idx) => ({
          id: sc.id || `SC-${idx + 1}`,
          main: String(sc.main || '').trim(),
          sub: String(sc.sub || '').trim(),
          isPrimary: Boolean(sc.isPrimary)
        }))
        .filter(sc => Boolean(sc.main))
    : [];

  if (normalizedServiceCats.length === 0 && (partner.categoryMain || partner.serviceCategoryMain)) {
    normalizedServiceCats = [{
      id: `SC-${Date.now().toString().slice(-5)}`,
      main: String(partner.categoryMain || partner.serviceCategoryMain || '').trim(),
      sub: String(partner.categorySub || partner.serviceCategorySub || '').trim(),
      isPrimary: true
    }];
  } else if (normalizedServiceCats.length > 0 && !normalizedServiceCats.some(s => s.isPrimary)) {
    normalizedServiceCats[0] = { ...normalizedServiceCats[0], isPrimary: true };
  }

  const primaryServiceCat = normalizedServiceCats.find(s => s.isPrimary) || normalizedServiceCats[0];
  const tagsToSave = Array.from(
    new Set([
      ...(primaryServiceCat ? [primaryServiceCat.main] : []),
      ...normalizedServiceCats.map(s => s.main),
      ...(Array.isArray(partner.categoryTags) ? partner.categoryTags.map(s => String(s).trim()).filter(Boolean) : [])
    ])
  );
  const primaryCategory = primaryServiceCat?.main || tagsToSave[0] || partner.categoryMain || partner.serviceCategoryMain || '';
  const primarySub = primaryServiceCat?.sub || partner.categorySub || partner.serviceCategorySub || '';
  const resolvedVendorKind = partner.vendorKind || 'COMPANY';

  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN paymentMethodNotes TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN partnerGroupId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN partnerGroupName TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN fax TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN preferredPaymentMethod TEXT DEFAULT 'UNSPECIFIED';`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN branchCode TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN branchName TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN vendorKind TEXT DEFAULT 'COMPANY';`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN businessItems TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN archiveReason TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN successorPartnerId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN predecessorPartnerId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN isFavorite INTEGER DEFAULT 0;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN cooperationTier TEXT DEFAULT 'STANDARD';`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN fitTags TEXT DEFAULT '[]';`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN scoreBase REAL DEFAULT 85;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_addresses ADD COLUMN phone TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_addresses ADD COLUMN fax TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_addresses ADD COLUMN contactPerson TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_addresses ADD COLUMN notes TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_contacts ADD COLUMN addressId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE partner_contacts ADD COLUMN branchLabel TEXT;`); } catch (_) {}

  const cleanFitTags = Array.from(
    new Set((partner.fitTags || []).map(t => String(t).trim()).filter(Boolean))
  );

  dbInstance.run(`
    INSERT INTO business_partners (
      id, bpCode, name, taxId, entityType, type, isCustomer, isVendor, convertedFromVendorId,
      partnerGroupId, partnerGroupName,
      serviceCategoryMain, serviceCategorySub, serviceCategories, ownerIdNumber, representative, contactPerson,
      phone, fax, email, address, bankName, bankCode, branchCode, branchName, bankAccount, bankAccountName, preferredPaymentMethod, bankFeePayer,
      hasInvoice, paymentTermsDays, paymentMethodNotes, isHighRisk, riskReason,
      isFavorite, cooperationTier, fitTags, scoreBase, currentScore, status, companyId,
      isDeleted, version, createdAt, updatedAt, isIndividual, vendorKind, categoryMain, categorySub, categoryTags,
      businessItems, archiveReason, successorPartnerId, predecessorPartnerId
    ) VALUES (
      '${targetId}',
      '${targetCode.replace(/'/g, "''")}',
      '${partner.name.replace(/'/g, "''")}',
      '${(partner.taxId || '').replace(/'/g, "''")}',
      '${partner.entityType || 'CORPORATION'}',
      '${determinedType}',
      ${partner.isCustomer ? 1 : 0},
      ${partner.isVendor ? 1 : 0},
      ${partner.convertedFromVendorId ? `'${partner.convertedFromVendorId.replace(/'/g, "''")}'` : 'NULL'},
      ${partner.partnerGroupId ? `'${partner.partnerGroupId.replace(/'/g, "''")}'` : 'NULL'},
      ${partner.partnerGroupName ? `'${partner.partnerGroupName.replace(/'/g, "''")}'` : 'NULL'},
      ${primaryCategory ? `'${primaryCategory.replace(/'/g, "''")}'` : 'NULL'},
      ${primarySub ? `'${primarySub.replace(/'/g, "''")}'` : 'NULL'},
      ${normalizedServiceCats.length > 0 ? `'${JSON.stringify(normalizedServiceCats).replace(/'/g, "''")}'` : 'NULL'},
      ${partner.ownerIdNumber ? `'${partner.ownerIdNumber.replace(/'/g, "''")}'` : 'NULL'},
      ${partner.representative ? `'${partner.representative.replace(/'/g, "''")}'` : 'NULL'},
      '${primaryContact.replace(/'/g, "''")}',
      '${primaryPhone.replace(/'/g, "''")}',
      ${cleanFax ? `'${cleanFax.replace(/'/g, "''")}'` : 'NULL'},
      '${(partner.email || '').replace(/'/g, "''")}',
      '${primaryAddress.replace(/'/g, "''")}',
      '${bankName.replace(/'/g, "''")}',
      '${bankCode.replace(/'/g, "''")}',
      ${branchCode ? `'${branchCode.replace(/'/g, "''")}'` : 'NULL'},
      ${branchName ? `'${branchName.replace(/'/g, "''")}'` : 'NULL'},
      '${bankAccount.replace(/'/g, "''")}',
      '${bankAccountName.replace(/'/g, "''")}',
      '${partner.preferredPaymentMethod || 'UNSPECIFIED'}',
      '${partner.bankFeePayer || 'COMPANY'}',
      ${partner.hasInvoice !== false ? 1 : 0},
      ${partner.paymentTermsDays ?? 30},
      ${partner.paymentMethodNotes ? `'${partner.paymentMethodNotes.replace(/'/g, "''")}'` : 'NULL'},
      ${partner.isHighRisk ? 1 : 0},
      ${partner.riskReason ? `'${partner.riskReason.replace(/'/g, "''")}'` : 'NULL'},
      ${partner.isFavorite ? 1 : 0},
      '${partner.cooperationTier || 'STANDARD'}',
      '${JSON.stringify(cleanFitTags).replace(/'/g, "''")}',
      ${partner.scoreBase ?? 85},
      ${partner.currentScore ?? 85},
      '${partner.status || 'ACTIVE'}',
      '${partner.companyId || 'COMP-01'}',
      0,
      ${(partner.version || 1) + 1},
      '${partner.createdAt || now}',
      '${now}',
      ${partner.isIndividual || partner.entityType === 'NATURAL_PERSON' ? 1 : 0},
      '${resolvedVendorKind}',
      ${primaryCategory ? `'${primaryCategory.replace(/'/g, "''")}'` : 'NULL'},
      ${primarySub ? `'${primarySub.replace(/'/g, "''")}'` : 'NULL'},
      '${JSON.stringify(tagsToSave).replace(/'/g, "''")}',
      ${partner.businessItems?.trim() ? `'${partner.businessItems.trim().replace(/'/g, "''")}'` : 'NULL'},
      ${partner.archiveReason?.trim() ? `'${partner.archiveReason.trim().replace(/'/g, "''")}'` : 'NULL'},
      ${partner.successorPartnerId?.trim() ? `'${partner.successorPartnerId.trim().replace(/'/g, "''")}'` : 'NULL'},
      ${partner.predecessorPartnerId?.trim() ? `'${partner.predecessorPartnerId.trim().replace(/'/g, "''")}'` : 'NULL'}
    )
    ON CONFLICT(id) DO UPDATE SET
      bpCode = excluded.bpCode,
      name = excluded.name,
      taxId = excluded.taxId,
      entityType = excluded.entityType,
      type = excluded.type,
      isCustomer = excluded.isCustomer,
      isVendor = excluded.isVendor,
      convertedFromVendorId = excluded.convertedFromVendorId,
      partnerGroupId = excluded.partnerGroupId,
      partnerGroupName = excluded.partnerGroupName,
      serviceCategoryMain = excluded.serviceCategoryMain,
      serviceCategorySub = excluded.serviceCategorySub,
      serviceCategories = excluded.serviceCategories,
      categoryMain = excluded.categoryMain,
      categorySub = excluded.categorySub,
      categoryTags = excluded.categoryTags,
      isIndividual = excluded.isIndividual,
      vendorKind = excluded.vendorKind,
      businessItems = excluded.businessItems,
      archiveReason = excluded.archiveReason,
      successorPartnerId = excluded.successorPartnerId,
      predecessorPartnerId = excluded.predecessorPartnerId,
      ownerIdNumber = excluded.ownerIdNumber,
      representative = excluded.representative,
      contactPerson = excluded.contactPerson,
      phone = excluded.phone,
      fax = excluded.fax,
      email = excluded.email,
      address = excluded.address,
      bankName = excluded.bankName,
      bankCode = excluded.bankCode,
      branchCode = excluded.branchCode,
      branchName = excluded.branchName,
      bankAccount = excluded.bankAccount,
      bankAccountName = excluded.bankAccountName,
      preferredPaymentMethod = excluded.preferredPaymentMethod,
      bankFeePayer = excluded.bankFeePayer,
      hasInvoice = excluded.hasInvoice,
      paymentTermsDays = excluded.paymentTermsDays,
      paymentMethodNotes = excluded.paymentMethodNotes,
      isHighRisk = excluded.isHighRisk,
      riskReason = excluded.riskReason,
      isFavorite = excluded.isFavorite,
      cooperationTier = excluded.cooperationTier,
      fitTags = excluded.fitTags,
      scoreBase = excluded.scoreBase,
      currentScore = excluded.currentScore,
      status = excluded.status,
      companyId = excluded.companyId,
      isDeleted = 0,
      version = business_partners.version + 1,
      updatedAt = '${now}';
  `);

  if (partner.addresses && partner.addresses.length > 0) {
    dbInstance.run(`DELETE FROM partner_addresses WHERE partnerId = '${targetId}';`);
    for (const a of partner.addresses) {
      if (
        !a.fullAddress?.trim() &&
        !a.postalCode?.trim() &&
        !a.city?.trim() &&
        !a.district?.trim() &&
        !a.streetAddress?.trim() &&
        !a.phone?.trim() &&
        !a.fax?.trim() &&
        !a.contactPerson?.trim()
      ) {
        continue;
      }
      const aId = a.id || `PADDR-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substring(2, 6)}`;
      const addrPhone = stripTaiwanPhoneForStorage(a.phone || '');
      const addrFax = stripTaiwanPhoneForStorage(a.fax || '');
      dbInstance.run(`
        INSERT INTO partner_addresses (id, partnerId, addressType, label, postalCode, city, district, streetAddress, fullAddress, phone, fax, contactPerson, notes, isHistorical, archivedAt, archiveNote, isDeleted)
        VALUES (
          '${aId}',
          '${targetId}',
          '${a.addressType || 'COMMUNICATION'}',
          ${a.label ? `'${a.label.replace(/'/g, "''")}'` : 'NULL'},
          ${a.postalCode ? `'${a.postalCode.replace(/'/g, "''")}'` : 'NULL'},
          ${a.city ? `'${a.city.replace(/'/g, "''")}'` : 'NULL'},
          ${a.district ? `'${a.district.replace(/'/g, "''")}'` : 'NULL'},
          ${a.streetAddress ? `'${a.streetAddress.replace(/'/g, "''")}'` : 'NULL'},
          '${(a.fullAddress || '').replace(/'/g, "''")}',
          ${addrPhone ? `'${addrPhone.replace(/'/g, "''")}'` : 'NULL'},
          ${addrFax ? `'${addrFax.replace(/'/g, "''")}'` : 'NULL'},
          ${a.contactPerson ? `'${a.contactPerson.trim().replace(/'/g, "''")}'` : 'NULL'},
          ${a.notes ? `'${a.notes.trim().replace(/'/g, "''")}'` : 'NULL'},
          ${a.isHistorical ? 1 : 0},
          ${a.archivedAt ? `'${a.archivedAt.replace(/'/g, "''")}'` : 'NULL'},
          ${a.archiveNote ? `'${a.archiveNote.replace(/'/g, "''")}'` : 'NULL'},
          0
        );
      `);
    }
  }

  if (partner.contacts && partner.contacts.length > 0) {
    dbInstance.run(`DELETE FROM partner_contacts WHERE partnerId = '${targetId}';`);
    for (const c of partner.contacts) {
      if (!c.name || !c.name.trim()) continue;
      const cId = c.id || `PCON-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substring(2, 6)}`;
      const conPhone = stripTaiwanPhoneForStorage(c.phone || '');
      const conMobile = stripTaiwanPhoneForStorage(c.mobile || '');
      const matchedBranch = c.addressId
        ? (partner.addresses || []).find(a => a.id === c.addressId)
        : undefined;
      const resolvedBranchLabel = matchedBranch?.label?.trim() || c.branchLabel?.trim() || '';
      dbInstance.run(`
        INSERT INTO partner_contacts (id, partnerId, contactType, addressId, branchLabel, name, title, phone, mobile, extension, email, notes, isDeleted)
        VALUES (
          '${cId}',
          '${targetId}',
          '${c.contactType || 'PRIMARY'}',
          ${c.addressId ? `'${c.addressId.replace(/'/g, "''")}'` : 'NULL'},
          ${resolvedBranchLabel ? `'${resolvedBranchLabel.replace(/'/g, "''")}'` : 'NULL'},
          '${c.name.replace(/'/g, "''")}',
          ${c.title ? `'${c.title.replace(/'/g, "''")}'` : 'NULL'},
          ${conPhone ? `'${conPhone.replace(/'/g, "''")}'` : 'NULL'},
          ${conMobile ? `'${conMobile.replace(/'/g, "''")}'` : 'NULL'},
          ${c.extension ? `'${c.extension.replace(/'/g, "''")}'` : 'NULL'},
          ${c.email ? `'${c.email.replace(/'/g, "''")}'` : 'NULL'},
          ${c.notes ? `'${c.notes.replace(/'/g, "''")}'` : 'NULL'},
          0
        );
      `);
    }
  }

  if (partner.bankAccounts && partner.bankAccounts.length > 0) {
    dbInstance.run(`DELETE FROM bp_bank_accounts WHERE bpId = '${targetId}';`);
    for (const b of partner.bankAccounts) {
      const hasBankDetail = Boolean(
        b.accountNumber?.trim() ||
          b.branchCode?.trim() ||
          b.branchName?.trim() ||
          (b.passbookFiles && b.passbookFiles.length > 0)
      );
      if (!hasBankDetail) continue;
      const bId = b.id || `BACC-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substring(2, 6)}`;
      dbInstance.run(`
        INSERT INTO bp_bank_accounts (id, bpId, bankCode, bankName, branchCode, branchName, accountNumber, accountName, isPrimary, passbookFileId, passbookFileData, passbookFiles, isDeleted)
        VALUES (
          '${bId}',
          '${targetId}',
          '${(b.bankCode || '').replace(/'/g, "''")}',
          '${(b.bankName || '').replace(/'/g, "''")}',
          ${b.branchCode ? `'${b.branchCode.replace(/'/g, "''")}'` : 'NULL'},
          ${b.branchName ? `'${b.branchName.replace(/'/g, "''")}'` : 'NULL'},
          '${(b.accountNumber || '').replace(/'/g, "''")}',
          '${(b.accountName || partner.name).replace(/'/g, "''")}',
          ${b.isPrimary ? 1 : 0},
          ${b.passbookFileId ? `'${b.passbookFileId.replace(/'/g, "''")}'` : 'NULL'},
          ${b.passbookFileData ? `'${b.passbookFileData.replace(/'/g, "''")}'` : 'NULL'},
          ${b.passbookFiles && b.passbookFiles.length > 0 ? `'${JSON.stringify(b.passbookFiles).replace(/'/g, "''")}'` : 'NULL'},
          0
        );
      `);
    }
  }

  if (partner.businessCards && partner.businessCards.length > 0) {
    dbInstance.run(`DELETE FROM partner_business_cards WHERE partnerId = '${targetId}';`);
    for (const card of partner.businessCards) {
      if (!card.name && !card.cardFrontUrl) continue;
      const cId = card.id || `PBC-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substring(2, 6)}`;
      const cardPhone = stripTaiwanPhoneForStorage(card.phone || '');
      const cardMobile = stripTaiwanPhoneForStorage(card.mobile || '');
      dbInstance.run(`
        INSERT INTO partner_business_cards (
          id, partnerId, name, title, companyName, phone, mobile, email, address,
          exchangeDate, cardFrontUrl, cardBackUrl, cardFileType, notes, createdAt
        ) VALUES (
          '${cId}',
          '${targetId}',
          '${(card.name || partner.name).replace(/'/g, "''")}',
          ${card.title ? `'${card.title.replace(/'/g, "''")}'` : 'NULL'},
          ${card.companyName ? `'${card.companyName.replace(/'/g, "''")}'` : `'${partner.name.replace(/'/g, "''")}'`},
          ${cardPhone ? `'${cardPhone.replace(/'/g, "''")}'` : 'NULL'},
          ${cardMobile ? `'${cardMobile.replace(/'/g, "''")}'` : 'NULL'},
          ${card.email ? `'${card.email.replace(/'/g, "''")}'` : 'NULL'},
          ${card.address ? `'${card.address.replace(/'/g, "''")}'` : 'NULL'},
          ${card.exchangeDate ? `'${card.exchangeDate.replace(/'/g, "''")}'` : 'NULL'},
          ${card.cardFrontUrl ? `'${card.cardFrontUrl.replace(/'/g, "''")}'` : 'NULL'},
          ${card.cardBackUrl ? `'${card.cardBackUrl.replace(/'/g, "''")}'` : 'NULL'},
          '${card.cardFileType || 'IMAGE'}',
          ${card.notes ? `'${card.notes.replace(/'/g, "''")}'` : 'NULL'},
          '${card.createdAt || now}'
        );
      `);
    }
  }

  try {
    const actionDesc = isExisting ? '修改資料' : '新增資料';
    recordAuditLog(operatorName, actionDesc, '商業夥伴', targetId, {
      夥伴編號: targetCode,
      夥伴名稱: partner.name,
      統一編號: partner.taxId,
      身分型態: partner.isCustomer && partner.isVendor ? '業主暨廠商' : partner.isCustomer ? '業主' : '合作廠商',
      工項分類: `${partner.serviceCategoryMain || ''} / ${partner.serviceCategorySub || ''}`,
      手續費負擔: partner.bankFeePayer === 'PARTNER' ? '廠商自付' : '公司自行吸收(不扣)',
      高風險註記: partner.isHighRisk ? `是 (${partner.riskReason || ''})` : '正常'
    });
  } catch (e) {}

  saveDatabaseSnapshot();
  notifyListeners();

  return getBusinessPartnerById(targetId) || partner;
}

// 綁定多筆商業夥伴為同體系關聯企業（如：同一老闆或家族之多間開票公司）
export function linkPartnersIntoGroup(
  partnerIds: string[],
  groupName?: string,
  operatorName: string = '系統管理員',
  existingGroupId?: string
): string {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未就緒');
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN partnerGroupId TEXT;`); } catch (_) {}
  try { dbInstance.run(`ALTER TABLE business_partners ADD COLUMN partnerGroupName TEXT;`); } catch (_) {}

  const uniqueIds = Array.from(new Set(partnerIds.map(id => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return '';

  const allPartners = getAllBusinessPartners();
  const targetPartners = allPartners.filter(p => uniqueIds.includes(p.id));
  const foundGroupId =
    existingGroupId?.trim() ||
    targetPartners.find(p => p.partnerGroupId)?.partnerGroupId ||
    `PG-${Date.now().toString().slice(-6)}`;

  // 若被選夥伴原本已在其他群組，一併併入共同群組確保雙向對等
  const oldGroupIds = Array.from(
    new Set(targetPartners.map(p => p.partnerGroupId).filter((g): g is string => Boolean(g && g !== foundGroupId)))
  );
  const allAffectedIds = Array.from(
    new Set([
      ...uniqueIds,
      ...allPartners
        .filter(p => p.partnerGroupId && (p.partnerGroupId === foundGroupId || oldGroupIds.includes(p.partnerGroupId)))
        .map(p => p.id)
    ])
  );

  const resolvedGroupName =
    groupName?.trim() ||
    targetPartners.find(p => p.partnerGroupName)?.partnerGroupName ||
    '';

  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  for (const id of allAffectedIds) {
    dbInstance.run(`
      UPDATE business_partners
      SET partnerGroupId = '${foundGroupId.replace(/'/g, "''")}',
          partnerGroupName = ${resolvedGroupName ? `'${resolvedGroupName.replace(/'/g, "''")}'` : 'partnerGroupName'},
          updatedAt = '${now}'
      WHERE id = '${id.replace(/'/g, "''")}';
    `);
  }

  try {
    recordAuditLog(operatorName, '關聯同體系企業', '商業夥伴', foundGroupId, {
      群組名稱: resolvedGroupName || '(未命名體系)',
      關聯夥伴ID: allAffectedIds.join(', ')
    });
  } catch (_) {}

  saveDatabaseSnapshot();
  notifyListeners();
  return foundGroupId;
}

// 解除單一商業夥伴的同體系關聯（若原群組僅剩 1 家則自動清除孤立群組標記）
export function unlinkPartnerFromGroup(
  partnerId: string,
  operatorName: string = '系統管理員'
): void {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未就緒');
  const target = getBusinessPartnerById(partnerId);
  if (!target?.partnerGroupId) return;

  const groupId = target.partnerGroupId;
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  dbInstance.run(`
    UPDATE business_partners
    SET partnerGroupId = NULL,
        partnerGroupName = NULL,
        updatedAt = '${now}'
    WHERE id = '${partnerId.replace(/'/g, "''")}';
  `);

  const remaining = getAllBusinessPartners().filter(p => p.partnerGroupId === groupId && p.id !== partnerId);
  if (remaining.length <= 1) {
    for (const r of remaining) {
      dbInstance.run(`
        UPDATE business_partners
        SET partnerGroupId = NULL,
            partnerGroupName = NULL,
            updatedAt = '${now}'
        WHERE id = '${r.id.replace(/'/g, "''")}';
      `);
    }
  }

  try {
    recordAuditLog(operatorName, '解除體系關聯', '商業夥伴', partnerId, {
      原群組代碼: groupId,
      夥伴名稱: target.name
    });
  } catch (_) {}

  saveDatabaseSnapshot();
  notifyListeners();
}

