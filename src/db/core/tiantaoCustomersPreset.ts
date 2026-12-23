import type { Database } from 'sql.js';
import { getDbInstance, isFactoryCleanMode, notifyListeners, saveDatabaseSnapshot } from './dbContext';
import rawCustomersData from './tiantaoCustomersData.json';

export const TIANTAO_CUSTOMERS_IMPORT_V1_KEY = 'APP_TIANTAO_CUSTOMERS_IMPORT_V1';

interface PresetCustomerAddress {
  addressType: string;
  label: string;
  postalCode: string;
  city: string;
  district: string;
  streetAddress: string;
  fullAddress: string;
  phone: string;
  fax: string;
  contactPerson: string;
  notes: string;
  isHistorical: boolean;
}

interface PresetCustomerContact {
  contactType: string;
  name: string;
  title: string;
  branchLabel: string;
  phone: string;
  mobile: string;
  extension: string;
  email: string;
  notes: string;
}

interface PresetCustomerRecord {
  id: string;
  bpCode: string;
  origSeq: string;
  dataMode: 'ORIGINAL_RAW' | 'VERIFIED_MOEA';
  name: string;
  taxId: string;
  ownerIdNumber: string | null;
  entityType: 'CORPORATION' | 'NATURAL_PERSON';
  isIndividual: boolean;
  partnerGroupId: string | null;
  partnerGroupName: string | null;
  representative: string;
  contactPerson: string;
  phone: string;
  fax: string;
  email: string;
  address: string;
  businessItems: string | null;
  addresses: PresetCustomerAddress[];
  contacts: PresetCustomerContact[];
}

interface PresetUpgradeVendorTarget {
  vendorId: string;
  bpCode: string;
  vendorName: string;
  vendorTaxId: string;
  matchedImportKeys: string[];
  matchedCustomerNames: string[];
}

interface CustomersPresetPayload {
  generatedAt: string;
  sourceFile: string;
  summary: {
    upgradeVendorCount: number;
    upgradeMatchedStagingRows: number;
    newCustomerCount: number;
    originalRawCount: number;
    verifiedMoeaCount: number;
    totalAddresses: number;
    totalContacts: number;
  };
  upgradeVendorTargets: PresetUpgradeVendorTarget[];
  newCustomers: PresetCustomerRecord[];
}

function ensureCustomerImportExtendedColumns(db: Database): void {
  const safeAlters = [
    `ALTER TABLE business_partners ADD COLUMN paymentMethodNotes TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN partnerGroupId TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN partnerGroupName TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN fax TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN preferredPaymentMethod TEXT DEFAULT 'UNSPECIFIED';`,
    `ALTER TABLE business_partners ADD COLUMN branchCode TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN branchName TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN isIndividual INTEGER DEFAULT 0;`,
    `ALTER TABLE business_partners ADD COLUMN vendorKind TEXT DEFAULT 'COMPANY';`,
    `ALTER TABLE business_partners ADD COLUMN categoryMain TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN categorySub TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN categoryTags TEXT DEFAULT '[]';`,
    `ALTER TABLE business_partners ADD COLUMN businessItems TEXT;`,
    `ALTER TABLE partner_addresses ADD COLUMN postalCode TEXT;`,
    `ALTER TABLE partner_addresses ADD COLUMN city TEXT;`,
    `ALTER TABLE partner_addresses ADD COLUMN district TEXT;`,
    `ALTER TABLE partner_addresses ADD COLUMN streetAddress TEXT;`,
    `ALTER TABLE partner_addresses ADD COLUMN isHistorical INTEGER DEFAULT 0;`,
    `ALTER TABLE partner_addresses ADD COLUMN phone TEXT;`,
    `ALTER TABLE partner_addresses ADD COLUMN fax TEXT;`,
    `ALTER TABLE partner_addresses ADD COLUMN contactPerson TEXT;`,
    `ALTER TABLE partner_addresses ADD COLUMN notes TEXT;`,
    `ALTER TABLE partner_contacts ADD COLUMN addressId TEXT;`,
    `ALTER TABLE partner_contacts ADD COLUMN branchLabel TEXT;`
  ];
  for (const sql of safeAlters) {
    try {
      db.run(sql);
    } catch (_) {
      // ignore if column already exists
    }
  }
}

/**
 * 單次將清洗後業主名冊導入商業夥伴主檔 (business_partners)：
 * - 428 筆純業主新增為 isCustomer = 1, isVendor = 0, type = 'CUSTOMER'
 *   （其中 230 筆有疑問項目嚴格依原始資料輸入，不覆蓋；198 筆無疑問項目保留查核資訊）
 * - 14 筆既有重疊合作廠商（對應原始清單 15 列）保留原有廠商資料，將業務身分定義升級為
 *   type = 'BOTH', isCustomer = 1, isVendor = 1（同時勾選「業主」與「合作廠商」）。
 */
export function ensureTiantaoCustomersImported(
  db: Database,
  options?: { force?: boolean }
): boolean {
  try {
    const force = Boolean(options?.force);

    if (!force) {
      const flagRes = db.exec(
        `SELECT configValue FROM app_configs WHERE configKey = '${TIANTAO_CUSTOMERS_IMPORT_V1_KEY}' AND isDeleted = 0 LIMIT 1;`
      );
      const flagVal =
        flagRes.length > 0 && flagRes[0].values.length > 0
          ? String(flagRes[0].values[0][0])
          : '';
      if (flagVal === 'true') {
        return false;
      }

      if (isFactoryCleanMode(db)) {
        let existingPartnerCount = 0;
        try {
          const cntRes = db.exec(`SELECT count(*) FROM business_partners;`);
          existingPartnerCount = Number(cntRes[0]?.values[0]?.[0] || 0);
        } catch (_) {}
        if (existingPartnerCount === 0) {
          return false;
        }
      }
    }

    ensureCustomerImportExtendedColumns(db);

    let ownerCompanyId = 'COMP-TT01';
    try {
      const compRes = db.exec(
        `SELECT id FROM companies WHERE entityType = 'CORPORATION' AND isDeleted = 0 ORDER BY id LIMIT 1;`
      );
      if (compRes.length > 0 && compRes[0].values.length > 0 && compRes[0].values[0][0]) {
        ownerCompanyId = String(compRes[0].values[0][0]);
      }
    } catch (_) {
      // fallback COMP-TT01
    }

    const preset = rawCustomersData as CustomersPresetPayload;
    const nowDate = new Date().toISOString().slice(0, 10);
    const nowTimestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

    let upgradedVendorCount = 0;
    let insertedCustomerCount = 0;
    let insertedAddrCount = 0;
    let insertedContactCount = 0;
    const upgradedLogItems: string[] = [];

    db.run('BEGIN TRANSACTION;');
    try {
      // 1. 升級既有重疊合作廠商：保留原有所有廠商資料，業務身分定義同時勾選「業主」
      const findVendorStmt = db.prepare(`
        SELECT id, bpCode, name FROM business_partners
        WHERE (id = ? OR bpCode = ? OR (taxId = ? AND taxId != ''))
          AND isDeleted = 0
        LIMIT 1;
      `);
      const upgradeVendorStmt = db.prepare(`
        UPDATE business_partners
        SET type = 'BOTH',
            isCustomer = 1,
            isVendor = 1,
            version = version + 1,
            updatedAt = ?
        WHERE id = ?;
      `);

      try {
        for (const target of preset.upgradeVendorTargets) {
          findVendorStmt.bind([target.vendorId, target.bpCode, target.vendorTaxId]);
          if (findVendorStmt.step()) {
            const row = findVendorStmt.get();
            const foundId = String(row[0]);
            const foundCode = String(row[1]);
            const foundName = String(row[2]);
            upgradeVendorStmt.run([nowDate, foundId]);
            upgradedVendorCount++;
            upgradedLogItems.push(`${foundCode} ${foundName}`);
          }
          findVendorStmt.reset();
        }
      } finally {
        findVendorStmt.free();
        upgradeVendorStmt.free();
      }

      // 2. 寫入 428 筆純業主（有疑問者嚴格採原始資料，絕不覆蓋）
      const insertPartnerStmt = db.prepare(`
        INSERT OR IGNORE INTO business_partners (
          id, bpCode, name, taxId, entityType, vendorKind, type, isCustomer, isVendor, convertedFromVendorId,
          partnerGroupId, partnerGroupName,
          serviceCategoryMain, serviceCategorySub, serviceCategories,
          ownerIdNumber, representative, contactPerson,
          phone, fax, email, address,
          bankName, bankCode, branchCode, branchName, bankAccount, bankAccountName,
          preferredPaymentMethod, bankFeePayer, hasInvoice, paymentTermsDays,
          isHighRisk, riskReason, currentScore, status, companyId,
          isDeleted, version, isIndividual, categoryMain, categorySub, categoryTags,
          businessItems, createdAt, updatedAt
        ) VALUES (
          ?, ?, ?, ?, ?, 'COMPANY', 'CUSTOMER', 1, 0, NULL,
          ?, ?,
          NULL, NULL, NULL,
          ?, ?, ?,
          ?, ?, ?, ?,
          '', '', '', '', '', ?,
          'UNSPECIFIED', 'COMPANY', 1, 30,
          0, NULL, 85, 'ACTIVE', ?,
          0, 1, ?, NULL, NULL, '[]',
          ?, ?, ?
        );
      `);

      const insertAddrStmt = db.prepare(`
        INSERT OR IGNORE INTO partner_addresses (
          id, partnerId, addressType, label, postalCode, city, district, streetAddress, fullAddress,
          phone, fax, contactPerson, notes, isHistorical, archivedAt, archiveNote, isDeleted
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, NULL, NULL, 0
        );
      `);

      const insertContactStmt = db.prepare(`
        INSERT OR IGNORE INTO partner_contacts (
          id, partnerId, contactType, addressId, branchLabel, name, title, phone, mobile, extension, email, notes, isDeleted
        ) VALUES (
          ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 0
        );
      `);

      try {
        for (const c of preset.newCustomers) {
          insertPartnerStmt.run([
            c.id,
            c.bpCode,
            c.name,
            c.taxId || '',
            c.entityType || 'CORPORATION',
            c.partnerGroupId || null,
            c.partnerGroupName || null,
            c.ownerIdNumber || null,
            c.representative || '',
            c.contactPerson || '',
            c.phone || '',
            c.fax || null,
            c.email || '',
            c.address || '',
            c.name,
            ownerCompanyId,
            c.isIndividual ? 1 : 0,
            c.businessItems || null,
            nowDate,
            nowDate
          ]);
          insertedCustomerCount++;

          if (Array.isArray(c.addresses)) {
            c.addresses.forEach((a, idx) => {
              insertAddrStmt.run([
                `PADDR-${c.id}-${idx + 1}`,
                c.id,
                a.addressType || 'COMMUNICATION',
                a.label || '聯絡通訊住址',
                a.postalCode || null,
                a.city || null,
                a.district || null,
                a.streetAddress || null,
                a.fullAddress || '',
                a.phone || null,
                a.fax || null,
                a.contactPerson || null,
                a.notes || null,
                a.isHistorical ? 1 : 0
              ]);
              insertedAddrCount++;
            });
          }

          if (Array.isArray(c.contacts)) {
            c.contacts.forEach((ct, idx) => {
              if (!ct.name || !ct.name.trim()) return;
              insertContactStmt.run([
                `PCON-${c.id}-${idx + 1}`,
                c.id,
                ct.contactType || 'PRIMARY',
                ct.branchLabel || null,
                ct.name.trim(),
                ct.title || null,
                ct.phone || null,
                ct.mobile || null,
                ct.extension || null,
                ct.email || null,
                ct.notes || null
              ]);
              insertedContactCount++;
            });
          }
        }
      } finally {
        insertPartnerStmt.free();
        insertAddrStmt.free();
        insertContactStmt.free();
      }

      db.run(`
        INSERT INTO app_configs (id, configKey, configValue, description, valueType, isDeleted, version, updatedBy, createdAt, updatedAt)
        VALUES ('APP-CFG-TT-CUSTOMERS-V1', '${TIANTAO_CUSTOMERS_IMPORT_V1_KEY}', 'true', '是否已將業主客戶名冊導入商業夥伴並升級重疊合作廠商雙重身分', 'STRING', 0, 1, 'SUPERADMIN', '${nowDate}', '${nowDate}')
        ON CONFLICT(configKey) DO UPDATE SET
          configValue = 'true',
          isDeleted = 0,
          updatedBy = 'SUPERADMIN',
          updatedAt = '${nowDate}';
      `);

      const summaryJson = JSON.stringify({
        匯入來源: preset.sourceFile,
        新增純業主筆數: insertedCustomerCount,
        其中依原始資料輸入筆數: preset.summary.originalRawCount,
        其中無疑問查核保留筆數: preset.summary.verifiedMoeaCount,
        升級雙重身分合作廠商筆數: upgradedVendorCount,
        升級廠商明細: upgradedLogItems,
        新增地址據點數: insertedAddrCount,
        新增聯絡窗口數: insertedContactCount
      }).replace(/'/g, "''");

      db.run(`
        INSERT INTO audit_logs (id, userId, userName, action, targetTable, targetId, beforeJson, afterJson, ipAddress, createdAt)
        VALUES (
          'LOG-TT-CUSTOMERS-V1-${Date.now()}',
          '系統管理員',
          '系統資料導入',
          '批次導入',
          '商業夥伴',
          '業主名冊導入 (${insertedCustomerCount} 新建 / ${upgradedVendorCount} 升級雙重身分)',
          NULL,
          '${summaryJson}',
          '資料導入',
          '${nowTimestamp}'
        );
      `);

      db.run('COMMIT;');
      saveDatabaseSnapshot();
      return true;
    } catch (innerErr) {
      try {
        db.run('ROLLBACK;');
      } catch (_) {}
      throw innerErr;
    }
  } catch (err) {
    console.error('ensureTiantaoCustomersImported failed:', err);
    return false;
  }
}

export function runTiantaoCustomersImportNow(): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance) return false;
  const ok = ensureTiantaoCustomersImported(dbInstance, { force: true });
  if (ok) notifyListeners();
  return ok;
}
