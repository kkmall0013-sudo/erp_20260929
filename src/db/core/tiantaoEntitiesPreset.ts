import type { Database } from 'sql.js';
import { saveDatabaseSnapshot } from './dbContext';

export const TIANTAO_ENTITIES_APPLIED_KEY = 'APP_TIANTAO_1112_ENTITIES_APPLIED';

/**
 * 依據 2026 11-12 月測試用公司資料建立田頭集團與轄下營運法人實體
 * 僅在「尚未套用旗標且資料庫 companies 淨空」時單次寫入，絕不覆蓋使用者後續修正或乾淨原廠重置狀態
 */
export function ensureTiantao1112EntitiesInitialized(db: Database): boolean {
  try {
    const flagRes = db.exec(
      `SELECT configValue FROM app_configs WHERE configKey = '${TIANTAO_ENTITIES_APPLIED_KEY}' AND isDeleted = 0 LIMIT 1;`
    );
    if (flagRes.length > 0 && flagRes[0].values.length > 0) {
      return false;
    }

    const compCountRes = db.exec(`SELECT count(*) FROM companies;`);
    const compCount = Number(compCountRes[0]?.values[0]?.[0] || 0);
    if (compCount > 0) {
      return false;
    }

    const nowDate = new Date().toISOString().slice(0, 10);
    const nowTimestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);

    const commonPhones = JSON.stringify([
      { id: 'p-tt-tel', type: '市話', number: '05-5973882' },
      { id: 'p-tt-fax', type: '傳真', number: '05-5976962' },
      { id: 'p-tt-mob', type: '行動電話', number: '0932-554962' }
    ]).replace(/'/g, "''");

    const commonPersonnel = (title: string) =>
      JSON.stringify([{ id: 'kp-tt-boss', title, name: '李永勝', phone: '0932-554962' }]).replace(/'/g, "''");

    const regPostal = '630';
    const regCity = '雲林縣';
    const regDistrict = '斗南鎮';
    const regStreet = '田南一路53號';
    const regFull = '630 雲林縣斗南鎮田南一路53號';

    db.run('BEGIN TRANSACTION;');
    try {
      db.run(`
        INSERT INTO companies (
          id, companyCode, name, shortName, entityType, parentId, taxId, nationalId, representative, keyPersonnel, documentPrefix, phones, email,
          registeredAddress, registeredPostalCode, registeredCity, registeredDistrict, registeredStreetAddress, registeredAddressHistory,
          contactAddress, contactPostalCode, contactCity, contactDistrict, contactStreetAddress, contactAddressHistory,
          capitalAmount, baseCurrency, paymentScheduleDays, isDeleted, version, createdAt, updatedAt
        )
        VALUES
          (
            'GRP-TT', 'GRP-TT00', '田頭事業集團', '田頭集團', 'GROUP', NULL, NULL, NULL, '李永勝',
            '${commonPersonnel('負責人')}', 'TTG', '${commonPhones}', NULL,
            '${regFull}', '${regPostal}', '${regCity}', '${regDistrict}', '${regStreet}', '[]',
            '${regFull}', '${regPostal}', '${regCity}', '${regDistrict}', '${regStreet}', '[]',
            0, 'TWD', NULL, 0, 1, '${nowDate}', '${nowDate}'
          ),
          (
            'COMP-TT01', 'CMP-TT01', '田頭工程有限公司', '田頭工程', 'CORPORATION', 'GRP-TT', '13044353', NULL, '李永勝',
            '${commonPersonnel('負責人')}', 'TTE', '${commonPhones}', NULL,
            '${regFull}', '${regPostal}', '${regCity}', '${regDistrict}', '${regStreet}', '[]',
            '${regFull}', '${regPostal}', '${regCity}', '${regDistrict}', '${regStreet}', '[]',
            0, 'TWD', NULL, 0, 1, '${nowDate}', '${nowDate}'
          ),
          (
            'COMP-TT02', 'CMP-TT02', '田頭工業有限公司', '田頭工業', 'CORPORATION', 'GRP-TT', NULL, NULL, '李永勝',
            '${commonPersonnel('負責人')}', 'TTI', '${commonPhones}', NULL,
            '${regFull}', '${regPostal}', '${regCity}', '${regDistrict}', '${regStreet}', '[]',
            '${regFull}', '${regPostal}', '${regCity}', '${regDistrict}', '${regStreet}', '[]',
            0, 'TWD', NULL, 0, 1, '${nowDate}', '${nowDate}'
          ),
          (
            'COMP-TT03', 'CMP-TT03', '田頭工業社', '田頭工業社', 'CORPORATION', 'GRP-TT', NULL, NULL, '李永勝',
            '${commonPersonnel('負責人')}', 'TTS', '${commonPhones}', NULL,
            '${regFull}', '${regPostal}', '${regCity}', '${regDistrict}', '${regStreet}', '[]',
            '${regFull}', '${regPostal}', '${regCity}', '${regDistrict}', '${regStreet}', '[]',
            0, 'TWD', NULL, 0, 1, '${nowDate}', '${nowDate}'
          ),
          (
            'BOSS-TT01', 'BOSS-TT01', '李永勝個人調度帳戶', '李永勝', 'PERSONAL', 'GRP-TT', NULL, NULL, '李永勝',
            '[]', 'LY', '${commonPhones}', NULL,
            NULL, NULL, NULL, NULL, NULL, '[]',
            NULL, NULL, NULL, NULL, NULL, '[]',
            0, 'TWD', NULL, 0, 1, '${nowDate}', '${nowDate}'
          );
      `);

      const newCompanyIdsJson = JSON.stringify(['GRP-TT', 'COMP-TT01', 'COMP-TT02', 'COMP-TT03', 'BOSS-TT01']);
      db.run(`
        UPDATE users
        SET allowedCompanies = '${newCompanyIdsJson}',
            defaultCompanyId = CASE WHEN defaultCompanyId IS NULL OR defaultCompanyId = '' THEN 'COMP-TT01' ELSE defaultCompanyId END,
            updatedAt = '${nowDate}'
        WHERE id IN ('USR-001', 'USR-BOSS') OR role IN ('SUPERADMIN', 'BOSS');
      `);
      db.run(`
        UPDATE users
        SET fullName = CASE WHEN fullName IN ('林大巨 董事長', '最高負責人', '') OR fullName IS NULL THEN '李永勝' ELSE fullName END,
            title = CASE WHEN title LIKE '%林大巨%' OR title LIKE '%大巨%' OR title = '企業最高負責人 (BOSS)' OR title IS NULL OR title = '' THEN '企業最高負責人 (集團負責人)' ELSE title END,
            email = CASE WHEN email = 'lin.boss@mega-build.com.tw' THEN '' ELSE email END,
            updatedAt = '${nowDate}'
        WHERE id = 'USR-BOSS' OR role = 'BOSS';
      `);

      db.run(`
        INSERT INTO app_configs (id, configKey, configValue, description, valueType, isDeleted, version, updatedBy, createdAt, updatedAt)
        VALUES ('APP-CFG-TT-1112', '${TIANTAO_ENTITIES_APPLIED_KEY}', 'true', '是否已套用測試用公司 11-12 月營運法人初始化資料', 'STRING', 0, 1, 'SUPERADMIN', '${nowDate}', '${nowDate}')
        ON CONFLICT(configKey) DO UPDATE SET
          configValue = 'true',
          isDeleted = 0,
          updatedBy = 'SUPERADMIN',
          updatedAt = '${nowDate}';
      `);

      db.run(`
        INSERT INTO audit_logs (id, userId, userName, action, targetTable, targetId, beforeJson, afterJson, ipAddress, createdAt)
        VALUES (
          'LOG-TT-INIT-${Date.now()}',
          '系統管理員',
          '系統初始化匯入',
          '新增資料',
          '集團與公司設定',
          '田頭事業集團與營運法人 (5個實體)',
          NULL,
          '{"建立實體":"田頭事業集團 / 田頭工程有限公司(13044353) / 田頭工業有限公司 / 田頭工業社 / 李永勝個人調度帳戶","負責人":"李永勝","行動電話":"0932-554962","公司電話":"05-5973882","FAX":"05-5976962","住址":"630 雲林縣斗南鎮田南一路53號"}',
          '資料導入',
          '${nowTimestamp}'
        );
      `);

      db.run('COMMIT;');
      saveDatabaseSnapshot();
      return true;
    } catch (innerErr) {
      try { db.run('ROLLBACK;'); } catch (_) {}
      throw innerErr;
    }
  } catch (err) {
    console.error('ensureTiantao1112EntitiesInitialized failed:', err);
    return false;
  }
}
