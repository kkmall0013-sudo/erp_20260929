import type { Database } from 'sql.js';
import { getDbInstance, isFactoryCleanMode, notifyListeners, saveDatabaseSnapshot } from './dbContext';
import { DEFAULT_SUBCONTRACTOR_CATEGORY_TREE } from './dbConstants';
import rawPartnersData from './tiantaoPartnersData.json';

export const TIANTAO_PARTNERS_APPLIED_KEY = 'APP_TIANTAO_PARTNERS_APPLIED';
export const TIANTAO_PARTNERS_V2_KEY = 'APP_TIANTAO_PARTNERS_1217_V2';
export const TIANTAO_PARTNERS_ADD_89291255_KEY = 'APP_TIANTAO_PARTNERS_ADD_89291255';

interface PresetPartnerAddress {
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

interface PresetPartnerContact {
  contactType: string;
  name: string;
  title: string;
  phone: string;
  mobile: string;
  extension: string;
  email: string;
  notes: string;
}

interface PresetServiceCategory {
  id: string;
  main: string;
  sub: string;
  isPrimary?: boolean;
}

interface PresetPartnerRecord {
  id: string;
  bpCode: string;
  csvItemNo: string;
  csvRow: number;
  name: string;
  taxId: string;
  entityType: 'CORPORATION' | 'NATURAL_PERSON';
  vendorKind?: 'COMPANY' | 'INDIVIDUAL_LABOR' | 'CREW_TEAM';
  isIndividual: boolean;
  type: 'CUSTOMER' | 'VENDOR' | 'BOTH';
  isCustomer: boolean;
  isVendor: boolean;
  partnerGroupId: string | null;
  partnerGroupName: string | null;
  categoryMain: string | null;
  categorySub: string | null;
  categoryTags: string[];
  serviceCategories?: PresetServiceCategory[];
  businessItems?: string;
  status?: 'ACTIVE' | 'PENDING' | 'WARNING' | 'SUSPENDED' | 'PAYMENT_LOCKED';
  archiveReason?: string | null;
  successorPartnerId?: string | null;
  predecessorPartnerId?: string | null;
  ownerIdNumber: string | null;
  representative: string;
  contactPerson: string;
  phone: string;
  fax: string;
  email: string;
  address: string;
  addresses: PresetPartnerAddress[];
  contacts: PresetPartnerContact[];
}

function ensurePartnerTablesExtendedColumns(db: Database): void {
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
    `ALTER TABLE business_partners ADD COLUMN archiveReason TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN successorPartnerId TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN predecessorPartnerId TEXT;`,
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
 * 依據 1217 查核版合作廠商清冊與 17 大分類 / 70 子分類字典，單次清空重建連絡明細。
 * 若為乾淨原廠模式 (APP_FACTORY_CLEAN_MODE) 或已套用 V2 旗標 (含 SKIPPED)，則不覆蓋。
 */
export function ensureTiantaoPartnersInitialized(
  db: Database,
  options?: { force?: boolean; operatorName?: string }
): boolean {
  try {
    const force = Boolean(options?.force);

    if (!force) {
      const v2FlagRes = db.exec(
        `SELECT configValue FROM app_configs WHERE configKey = '${TIANTAO_PARTNERS_V2_KEY}' AND isDeleted = 0 LIMIT 1;`
      );
      const v2Val =
        v2FlagRes.length > 0 && v2FlagRes[0].values.length > 0
          ? String(v2FlagRes[0].values[0][0])
          : '';
      if (v2Val === 'true') {
        return false;
      }

      if (isFactoryCleanMode(db)) {
        let existingPartnerCount = 0;
        try {
          const cntRes = db.exec(`SELECT count(*) FROM business_partners;`);
          existingPartnerCount = Number(cntRes[0]?.values[0]?.[0] || 0);
        } catch (_) {}
        // 僅在「真正已清空為 0 筆且標記 SKIPPED」的原廠空庫狀態下略過；
        // 若仍有舊版錯誤資料（如 316 業主 / 119 廠商）則仍強制執行清空重建。
        if (v2Val === 'SKIPPED' && existingPartnerCount === 0) {
          return false;
        }
      }
    }

    ensurePartnerTablesExtendedColumns(db);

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

    const partners = rawPartnersData as PresetPartnerRecord[];
    const nowDate = new Date().toISOString().slice(0, 10);
    const nowTimestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

    let vendorCount = 0;
    let archivedCount = 0;
    let addrCount = 0;
    let contactCount = 0;

    db.run('BEGIN TRANSACTION;');
    try {
      // 1. 清空既有聯絡明細資料，並重置專業分類為 17 大分類 × 70 子分類標準樹狀結構
      db.run(`DELETE FROM partner_addresses;`);
      db.run(`DELETE FROM partner_contacts;`);
      db.run(`DELETE FROM bp_bank_accounts;`);
      db.run(`DELETE FROM partner_business_cards;`);
      db.run(`DELETE FROM business_partners;`);

      const treePayload = DEFAULT_SUBCONTRACTOR_CATEGORY_TREE.map(c => ({
        id: c.id,
        category: c.category,
        subCategories: c.subCategories || []
      }));
      const treeJson = JSON.stringify(treePayload).replace(/'/g, "''");
      db.run(`
        INSERT INTO system_configs (id, configKey, configValue, description, valueType, validFrom, isDeleted, version, updatedBy, createdAt, updatedAt)
        VALUES ('CFG-SUBCONTRACTOR-TREE', 'SUBCONTRACTOR_CATEGORY_TREE', '${treeJson}', '協力廠商二階段階層分類字典 (大分類 / 子分類)', 'JSON', '${nowDate}', 0, 1, 'SUPERADMIN', '${nowDate}', '${nowDate}')
        ON CONFLICT(configKey) DO UPDATE SET
          configValue = excluded.configValue,
          version = version + 1,
          updatedBy = 'SUPERADMIN',
          updatedAt = '${nowDate}';
      `);

      // 2. 寫入清洗查核後之 1217 合作廠商清冊
      const insertPartnerStmt = db.prepare(`
        INSERT INTO business_partners (
          id, bpCode, name, taxId, entityType, vendorKind, type, isCustomer, isVendor, convertedFromVendorId,
          partnerGroupId, partnerGroupName,
          serviceCategoryMain, serviceCategorySub, serviceCategories,
          ownerIdNumber, representative, contactPerson,
          phone, fax, email, address,
          bankName, bankCode, branchCode, branchName, bankAccount, bankAccountName,
          preferredPaymentMethod, bankFeePayer, hasInvoice, paymentTermsDays,
          isHighRisk, riskReason, currentScore, status, companyId,
          isDeleted, version, isIndividual, categoryMain, categorySub, categoryTags,
          businessItems, archiveReason, successorPartnerId, predecessorPartnerId,
          createdAt, updatedAt
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL,
          ?, ?,
          ?, ?, ?,
          ?, ?, ?,
          ?, ?, ?, ?,
          '', '', '', '', '', ?,
          'UNSPECIFIED', 'COMPANY', 1, 30,
          0, NULL, 85, ?, ?,
          0, 1, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?
        );
      `);

      const insertAddrStmt = db.prepare(`
        INSERT INTO partner_addresses (
          id, partnerId, addressType, label, postalCode, city, district, streetAddress, fullAddress,
          phone, fax, contactPerson, notes, isHistorical, archivedAt, archiveNote, isDeleted
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?, NULL, NULL, 0
        );
      `);

      const insertContactStmt = db.prepare(`
        INSERT INTO partner_contacts (
          id, partnerId, contactType, addressId, branchLabel, name, title, phone, mobile, extension, email, notes, isDeleted
        ) VALUES (
          ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, 0
        );
      `);

      try {
        for (const p of partners) {
          vendorCount++;
          if (p.status === 'SUSPENDED') archivedCount++;

          const serviceCats =
            Array.isArray(p.serviceCategories) && p.serviceCategories.length > 0
              ? p.serviceCategories
              : p.categoryMain
              ? [
                  {
                    id: `SC-${p.id}-1`,
                    main: p.categoryMain,
                    sub: p.categorySub || '',
                    isPrimary: true
                  }
                ]
              : [];

          const serviceCatsJson = serviceCats.length > 0 ? JSON.stringify(serviceCats) : null;
          const tagsJson = JSON.stringify(
            p.categoryTags?.length > 0 ? p.categoryTags : p.categoryMain ? [p.categoryMain] : []
          );

          insertPartnerStmt.run([
            p.id,
            p.bpCode,
            p.name,
            p.taxId || '',
            p.entityType || 'CORPORATION',
            p.vendorKind || 'COMPANY',
            'VENDOR',
            0,
            1,
            p.partnerGroupId || null,
            p.partnerGroupName || null,
            p.categoryMain || null,
            p.categorySub || null,
            serviceCatsJson,
            p.ownerIdNumber || null,
            p.representative || '',
            p.contactPerson || '',
            p.phone || '',
            p.fax || null,
            p.email || '',
            p.address || '',
            p.name,
            p.status || 'ACTIVE',
            ownerCompanyId,
            p.isIndividual ? 1 : 0,
            p.categoryMain || null,
            p.categorySub || null,
            tagsJson,
            p.businessItems || null,
            p.archiveReason || null,
            p.successorPartnerId || null,
            p.predecessorPartnerId || null,
            nowDate,
            nowDate
          ]);

          if (Array.isArray(p.addresses)) {
            p.addresses.forEach((a, idx) => {
              const aId = `PADDR-${p.id}-${idx + 1}`;
              insertAddrStmt.run([
                aId,
                p.id,
                a.addressType || 'COMMUNICATION',
                a.label || '主要通訊地址',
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
              addrCount++;
            });
          }

          if (Array.isArray(p.contacts)) {
            p.contacts.forEach((c, idx) => {
              if (!c.name || !c.name.trim()) return;
              const cId = `PCON-${p.id}-${idx + 1}`;
              insertContactStmt.run([
                cId,
                p.id,
                c.contactType || 'PRIMARY',
                c.name.trim(),
                c.title || null,
                c.phone || null,
                c.mobile || null,
                c.extension || null,
                c.email || null,
                c.notes || null
              ]);
              contactCount++;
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
        VALUES ('APP-CFG-TT-PARTNERS', '${TIANTAO_PARTNERS_APPLIED_KEY}', 'true', '是否已套用聯絡明細名冊初始化資料', 'STRING', 0, 1, 'SUPERADMIN', '${nowDate}', '${nowDate}')
        ON CONFLICT(configKey) DO UPDATE SET
          configValue = 'true',
          isDeleted = 0,
          updatedBy = 'SUPERADMIN',
          updatedAt = '${nowDate}';
      `);

      db.run(`
        INSERT INTO app_configs (id, configKey, configValue, description, valueType, isDeleted, version, updatedBy, createdAt, updatedAt)
        VALUES ('APP-CFG-TT-PARTNERS-V2', '${TIANTAO_PARTNERS_V2_KEY}', 'true', '是否已執行 1217 查核版專業分類與合作廠商清空重建', 'STRING', 0, 1, 'SUPERADMIN', '${nowDate}', '${nowDate}')
        ON CONFLICT(configKey) DO UPDATE SET
          configValue = 'true',
          isDeleted = 0,
          updatedBy = 'SUPERADMIN',
          updatedAt = '${nowDate}';
      `);

      db.run(`
        INSERT INTO app_configs (id, configKey, configValue, description, valueType, isDeleted, version, updatedBy, createdAt, updatedAt)
        VALUES ('APP-CFG-TT-ADD-89291255', '${TIANTAO_PARTNERS_ADD_89291255_KEY}', 'true', '是否已補建金大祥鋼鐵(89291255)與鈺山鋼鐵(22538700)關聯企業', 'STRING', 0, 1, 'SUPERADMIN', '${nowDate}', '${nowDate}')
        ON CONFLICT(configKey) DO UPDATE SET
          configValue = 'true',
          isDeleted = 0,
          updatedBy = 'SUPERADMIN',
          updatedAt = '${nowDate}';
      `);

      const summaryJson = JSON.stringify({
        匯入來源: '合作廠商_1217-1 查核重建版',
        合作廠商總筆數: vendorCount,
        封存歷史家數: archivedCount,
        大分類數: 17,
        子分類數: 70,
        地址據點數: addrCount,
        聯絡窗口數: contactCount
      }).replace(/'/g, "''");

      db.run(`
        INSERT INTO audit_logs (id, userId, userName, action, targetTable, targetId, beforeJson, afterJson, ipAddress, createdAt)
        VALUES (
          'LOG-TT-PARTNERS-V2-${Date.now()}',
          '系統管理員',
          '系統初始化重建',
          '重建資料',
          '商業夥伴',
          '1217-查核版合作廠商清冊 (${partners.length} 筆)',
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
    console.error('ensureTiantaoPartnersInitialized failed:', err);
    return false;
  }
}

export function ensureAdditionalTiantaoPartnersSeeded(db: Database): boolean {
  try {
    const flagRes = db.exec(
      `SELECT configValue FROM app_configs WHERE configKey = '${TIANTAO_PARTNERS_ADD_89291255_KEY}' AND isDeleted = 0 LIMIT 1;`
    );
    if (flagRes.length > 0 && flagRes[0].values.length > 0 && String(flagRes[0].values[0][0]) === 'true') {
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

    ensurePartnerTablesExtendedColumns(db);

    let ownerCompanyId = 'COMP-TT01';
    try {
      const compRes = db.exec(
        `SELECT id FROM companies WHERE entityType = 'CORPORATION' AND isDeleted = 0 ORDER BY id LIMIT 1;`
      );
      if (compRes.length > 0 && compRes[0].values.length > 0 && compRes[0].values[0][0]) {
        ownerCompanyId = String(compRes[0].values[0][0]);
      }
    } catch (_) {}

    const targetIds = new Set(['BP-TT-89291255', 'BP-TT-22538700']);
    const additions = (rawPartnersData as PresetPartnerRecord[]).filter(p => targetIds.has(p.id));
    if (additions.length === 0) return false;

    const nowDate = new Date().toISOString().slice(0, 10);
    const nowTimestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    let insertedAny = false;

    db.run('BEGIN TRANSACTION;');
    try {
      const insertPartnerStmt = db.prepare(`
        INSERT INTO business_partners (
          id, bpCode, name, taxId, entityType, vendorKind, type, isCustomer, isVendor, convertedFromVendorId,
          partnerGroupId, partnerGroupName,
          serviceCategoryMain, serviceCategorySub, serviceCategories,
          ownerIdNumber, representative, contactPerson,
          phone, fax, email, address,
          bankName, bankCode, branchCode, branchName, bankAccount, bankAccountName,
          preferredPaymentMethod, bankFeePayer, hasInvoice, paymentTermsDays,
          isHighRisk, riskReason, currentScore, status, companyId,
          isDeleted, version, isIndividual, categoryMain, categorySub, categoryTags,
          businessItems, archiveReason, successorPartnerId, predecessorPartnerId,
          createdAt, updatedAt
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL,
          ?, ?,
          ?, ?, ?,
          ?, ?, ?,
          ?, ?, ?, ?,
          '', '', '', '', '', ?,
          'UNSPECIFIED', 'COMPANY', 1, 30,
          0, NULL, 85, ?, ?,
          0, 1, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?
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
          ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, 0
        );
      `);

      try {
        for (const p of additions) {
          const existsRes = db.exec(
            `SELECT id FROM business_partners WHERE id = '${p.id}' OR taxId = '${p.taxId}' LIMIT 1;`
          );
          if (existsRes.length > 0 && existsRes[0].values.length > 0) {
            continue;
          }

          const serviceCats = p.serviceCategories || [];
          const serviceCatsJson = serviceCats.length > 0 ? JSON.stringify(serviceCats) : null;
          const tagsJson = JSON.stringify(p.categoryTags || []);

          insertPartnerStmt.run([
            p.id,
            p.bpCode,
            p.name,
            p.taxId || '',
            p.entityType || 'CORPORATION',
            p.vendorKind || 'COMPANY',
            'VENDOR',
            0,
            1,
            p.partnerGroupId || null,
            p.partnerGroupName || null,
            p.categoryMain || null,
            p.categorySub || null,
            serviceCatsJson,
            p.ownerIdNumber || null,
            p.representative || '',
            p.contactPerson || '',
            p.phone || '',
            p.fax || null,
            p.email || '',
            p.address || '',
            p.name,
            p.status || 'ACTIVE',
            ownerCompanyId,
            p.isIndividual ? 1 : 0,
            p.categoryMain || null,
            p.categorySub || null,
            tagsJson,
            p.businessItems || null,
            p.archiveReason || null,
            p.successorPartnerId || null,
            p.predecessorPartnerId || null,
            nowDate,
            nowDate
          ]);

          if (Array.isArray(p.addresses)) {
            p.addresses.forEach((a, idx) => {
              insertAddrStmt.run([
                `PADDR-${p.id}-${idx + 1}`,
                p.id,
                a.addressType || 'COMMUNICATION',
                a.label || '主要通訊地址',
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
            });
          }

          if (Array.isArray(p.contacts)) {
            p.contacts.forEach((c, idx) => {
              if (!c.name || !c.name.trim()) return;
              insertContactStmt.run([
                `PCON-${p.id}-${idx + 1}`,
                p.id,
                c.contactType || 'PRIMARY',
                c.name.trim(),
                c.title || null,
                c.phone || null,
                c.mobile || null,
                c.extension || null,
                c.email || null,
                c.notes || null
              ]);
            });
          }
          insertedAny = true;
        }
      } finally {
        insertPartnerStmt.free();
        insertAddrStmt.free();
        insertContactStmt.free();
      }

      db.run(`
        INSERT INTO app_configs (id, configKey, configValue, description, valueType, isDeleted, version, updatedBy, createdAt, updatedAt)
        VALUES ('APP-CFG-TT-ADD-89291255', '${TIANTAO_PARTNERS_ADD_89291255_KEY}', 'true', '是否已補建金大祥鋼鐵(89291255)與鈺山鋼鐵(22538700)關聯企業', 'STRING', 0, 1, 'SUPERADMIN', '${nowDate}', '${nowDate}')
        ON CONFLICT(configKey) DO UPDATE SET
          configValue = 'true',
          isDeleted = 0,
          updatedBy = 'SUPERADMIN',
          updatedAt = '${nowDate}';
      `);

      if (insertedAny) {
        db.run(`
          INSERT INTO audit_logs (id, userId, userName, action, targetTable, targetId, beforeJson, afterJson, ipAddress, createdAt)
          VALUES (
            'LOG-TT-ADD-89291255-${Date.now()}',
            '系統管理員',
            '系統資料建檔',
            '新增資料',
            '商業夥伴',
            '金大祥鋼鐵(89291255) / 鈺山鋼鐵工業(22538700)',
            NULL,
            '{"關聯集團":"金大祥鋼鐵 / 鈺山鋼鐵集團","統一編號":["89291255","22538700"]}',
            '資料導入',
            '${nowTimestamp}'
          );
        `);
      }

      db.run('COMMIT;');
      saveDatabaseSnapshot();
      return insertedAny;
    } catch (innerErr) {
      try {
        db.run('ROLLBACK;');
      } catch (_) {}
      throw innerErr;
    }
  } catch (err) {
    console.error('ensureAdditionalTiantaoPartnersSeeded failed:', err);
    return false;
  }
}

export function rebuildTiantaoPartnersFromPreset(operatorName: string = '系統管理員'): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance) return false;
  const ok = ensureTiantaoPartnersInitialized(dbInstance, { force: true, operatorName });
  if (ok) {
    notifyListeners();
  }
  return ok;
}
