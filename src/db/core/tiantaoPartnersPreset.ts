import type { Database } from 'sql.js';
import { saveDatabaseSnapshot } from './dbContext';
import rawPartnersData from './tiantaoPartnersData.json';

export const TIANTAO_PARTNERS_APPLIED_KEY = 'APP_TIANTAO_PARTNERS_APPLIED';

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

interface PresetPartnerRecord {
  id: string;
  bpCode: string;
  csvItemNo: string;
  csvRow: number;
  name: string;
  taxId: string;
  entityType: 'CORPORATION' | 'NATURAL_PERSON';
  isIndividual: boolean;
  type: 'CUSTOMER' | 'VENDOR' | 'BOTH';
  isCustomer: boolean;
  isVendor: boolean;
  partnerGroupId: string | null;
  partnerGroupName: string | null;
  categoryMain: string | null;
  categorySub: string | null;
  categoryTags: string[];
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
    `ALTER TABLE business_partners ADD COLUMN preferredPaymentMethod TEXT DEFAULT 'TRANSFER';`,
    `ALTER TABLE business_partners ADD COLUMN branchCode TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN branchName TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN isIndividual INTEGER DEFAULT 0;`,
    `ALTER TABLE business_partners ADD COLUMN categoryMain TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN categorySub TEXT;`,
    `ALTER TABLE business_partners ADD COLUMN categoryTags TEXT DEFAULT '[]';`,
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
 * 依據「廠商及客戶」正式名冊單次初始化寫入連絡明細（業主名冊 + 合作廠商）
 * 僅於「尚未套用旗標且 business_partners 資料淨空」時單次寫入，絕不覆蓋使用者後續編修或乾淨原廠重置
 */
export function ensureTiantaoPartnersInitialized(db: Database): boolean {
  try {
    const flagRes = db.exec(
      `SELECT configValue FROM app_configs WHERE configKey = '${TIANTAO_PARTNERS_APPLIED_KEY}' AND isDeleted = 0 LIMIT 1;`
    );
    if (flagRes.length > 0 && flagRes[0].values.length > 0) {
      return false;
    }

    const bpCountRes = db.exec(`SELECT count(*) FROM business_partners;`);
    const bpCount = Number(bpCountRes[0]?.values[0]?.[0] || 0);
    if (bpCount > 0) {
      return false;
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

    let customerCount = 0;
    let vendorCount = 0;
    let dualCount = 0;
    let addrCount = 0;
    let contactCount = 0;

    db.run('BEGIN TRANSACTION;');
    try {
      const insertPartnerStmt = db.prepare(`
        INSERT INTO business_partners (
          id, bpCode, name, taxId, entityType, type, isCustomer, isVendor, convertedFromVendorId,
          partnerGroupId, partnerGroupName,
          serviceCategoryMain, serviceCategorySub, serviceCategories,
          ownerIdNumber, representative, contactPerson,
          phone, fax, email, address,
          bankName, bankCode, branchCode, branchName, bankAccount, bankAccountName,
          preferredPaymentMethod, bankFeePayer, hasInvoice, paymentTermsDays,
          isHighRisk, riskReason, currentScore, status, companyId,
          isDeleted, version, isIndividual, categoryMain, categorySub, categoryTags,
          createdAt, updatedAt
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, NULL,
          ?, ?,
          ?, ?, ?,
          ?, ?, ?,
          ?, ?, ?, ?,
          '', '', '', '', '', ?,
          'TRANSFER', 'COMPANY', 1, 30,
          0, NULL, 85, 'ACTIVE', ?,
          0, 1, ?, ?, ?, ?,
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
          if (p.isCustomer && p.isVendor) dualCount++;
          else if (p.isCustomer) customerCount++;
          else if (p.isVendor) vendorCount++;

          const serviceCatsJson =
            p.isVendor && p.categoryMain
              ? JSON.stringify([
                  {
                    id: `CAT-${p.id}`,
                    main: p.categoryMain,
                    sub: p.categorySub || ''
                  }
                ])
              : null;

          const tagsJson = JSON.stringify(
            p.isVendor && p.categoryTags?.length > 0 ? p.categoryTags : []
          );

          insertPartnerStmt.run([
            p.id,
            p.bpCode,
            p.name,
            p.taxId || '',
            p.entityType || 'CORPORATION',
            p.type,
            p.isCustomer ? 1 : 0,
            p.isVendor ? 1 : 0,
            p.partnerGroupId || null,
            p.partnerGroupName || null,
            p.isVendor ? p.categoryMain || null : null,
            p.isVendor ? p.categorySub || null : null,
            serviceCatsJson,
            p.ownerIdNumber || null,
            p.representative || '',
            p.contactPerson || '',
            p.phone || '',
            p.fax || null,
            p.email || '',
            p.address || '',
            p.name,
            ownerCompanyId,
            p.isIndividual ? 1 : 0,
            p.isVendor ? p.categoryMain || null : null,
            p.isVendor ? p.categorySub || null : null,
            tagsJson,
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
        VALUES ('APP-CFG-TT-PARTNERS', '${TIANTAO_PARTNERS_APPLIED_KEY}', 'true', '是否已套用正式「廠商及客戶」連絡明細名冊初始化資料', 'STRING', 0, 1, 'SUPERADMIN', '${nowDate}', '${nowDate}')
        ON CONFLICT(configKey) DO UPDATE SET
          configValue = 'true',
          isDeleted = 0,
          updatedBy = 'SUPERADMIN',
          updatedAt = '${nowDate}';
      `);

      const summaryJson = JSON.stringify({
        匯入來源: '廠商及客戶名冊 (客戶聯絡資料)',
        總夥伴數: partners.length,
        純業主: customerCount,
        純合作廠商: vendorCount,
        業主暨廠商: dualCount,
        地址據點數: addrCount,
        聯絡窗口數: contactCount
      }).replace(/'/g, "''");

      db.run(`
        INSERT INTO audit_logs (id, userId, userName, action, targetTable, targetId, beforeJson, afterJson, ipAddress, createdAt)
        VALUES (
          'LOG-TT-PARTNERS-${Date.now()}',
          '系統管理員',
          '系統初始化匯入',
          '新增資料',
          '商業夥伴',
          '聯絡明細-業主與合作廠商名冊 (${partners.length} 筆)',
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
