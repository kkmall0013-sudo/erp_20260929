import type {
  BuildingCategoryGroup,
  PartnerServiceCategoryItem,
  SubcontractorCategoryGroup,
  SubcontractorSubCategoryItem,
  SubcontractorVendorItem
} from '../../types/erp';
import { getDbInstance, notifyListeners, saveDatabaseSnapshot } from '../core/dbContext';
import {
  DEFAULT_BUILDING_CATEGORY_TREE,
  DEFAULT_SUBCONTRACTOR_CATEGORY_TREE
} from '../core/dbConstants';
import { ensureDatabaseIntegrity } from '../core/dbIntegrity';
import { logAudit } from './auditRepository';

// ============================================================================
// 🏗️ 建造物與業務項目階層分類字典 (大項 -> 小項) 管理函數
// ============================================================================
export function getBuildingCategoryTree(): BuildingCategoryGroup[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return DEFAULT_BUILDING_CATEGORY_TREE;
  ensureDatabaseIntegrity(dbInstance);
  try {
    const res = dbInstance.exec(`SELECT configValue FROM system_configs WHERE configKey = 'BUILDING_CATEGORY_TREE';`);
    if (res.length && res[0].values.length && res[0].values[0][0]) {
      const parsed = JSON.parse(String(res[0].values[0][0]));
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('getBuildingCategoryTree failed:', err);
  }
  return DEFAULT_BUILDING_CATEGORY_TREE;
}

export function saveBuildingCategoryTree(tree: BuildingCategoryGroup[], operatorName = '系統管理員'): void {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const now = new Date().toISOString();
  const jsonStr = JSON.stringify(tree);
  dbInstance.run(`
    INSERT INTO system_configs (id, configKey, configValue, description, valueType, validFrom, isDeleted, version, updatedBy, createdAt, updatedAt)
    VALUES ('CFG-BLD-TREE', 'BUILDING_CATEGORY_TREE', '${jsonStr.replace(/'/g, "''")}', '建造物與業務項目階層分類字典 (大項/小項)', 'JSON', '${now.slice(0, 10)}', 0, 1, '${operatorName.replace(/'/g, "''")}', '${now}', '${now}')
    ON CONFLICT(configKey) DO UPDATE SET
      configValue = excluded.configValue,
      version = version + 1,
      updatedBy = excluded.updatedBy,
      updatedAt = excluded.updatedAt;
  `);

  try {
    logAudit(dbInstance, operatorName, '修改字典', '建造物與業務項目分類', '兩階層分類字典更新', {}, { 分類群組數: tree.length }, operatorName);
  } catch (_) {}

  saveDatabaseSnapshot();
  notifyListeners();
}

// ============================================================================
// 🏗️ 協力廠商二階段階層分類字典 (第一階層: 工料大分類 ➔ 第二階層: 專業子分類 + 關聯廠商)
// ============================================================================
function normalizeSubCategories(rawSubs: any, fallbackCategoryName: string): SubcontractorSubCategoryItem[] {
  if (Array.isArray(rawSubs)) {
    const cleaned = rawSubs
      .map((s: any, idx: number): SubcontractorSubCategoryItem | null => {
        if (typeof s === 'string') {
          const name = s.trim();
          return name ? { id: `SUB-${idx + 1}-${name}`, name, sortOrder: idx + 1 } : null;
        }
        const name = String(s?.name || '').trim();
        if (!name) return null;
        return {
          id: String(s?.id || `SUB-${idx + 1}`),
          name,
          sortOrder: typeof s?.sortOrder === 'number' ? s.sortOrder : idx + 1
        };
      })
      .filter((x): x is SubcontractorSubCategoryItem => Boolean(x));
    if (cleaned.length > 0) return cleaned;
  }
  const defaultMatch = DEFAULT_SUBCONTRACTOR_CATEGORY_TREE.find(d => d.category === fallbackCategoryName);
  return defaultMatch?.subCategories
    ? defaultMatch.subCategories.map(s => ({ ...s }))
    : [];
}

export function getSubcontractorCategoryTree(): SubcontractorCategoryGroup[] {
  const dbInstance = getDbInstance();
  let categoryList: { id: string; category: string; subCategories: SubcontractorSubCategoryItem[] }[] =
    DEFAULT_SUBCONTRACTOR_CATEGORY_TREE.map(c => ({
      id: c.id,
      category: c.category,
      subCategories: (c.subCategories || []).map(s => ({ ...s }))
    }));

  if (dbInstance) {
    ensureDatabaseIntegrity(dbInstance);
    try {
      const res = dbInstance.exec(`SELECT configValue FROM system_configs WHERE configKey = 'SUBCONTRACTOR_CATEGORY_TREE';`);
      if (res.length && res[0].values.length && res[0].values[0][0]) {
        const parsed = JSON.parse(String(res[0].values[0][0]));
        if (Array.isArray(parsed) && parsed.length > 0) {
          categoryList = parsed
            .map((item: any, idx: number) => {
              const catName = String(item.category || '').trim();
              if (!catName) return null;
              return {
                id: item.id || `CAT-${idx + 1}`,
                category: catName,
                subCategories: normalizeSubCategories(item.subCategories, catName)
              };
            })
            .filter((c): c is { id: string; category: string; subCategories: SubcontractorSubCategoryItem[] } => Boolean(c));
        }
      }
    } catch (err) {
      console.error('getSubcontractorCategoryTree category loading failed:', err);
    }
  }

  const realVendorsMap = new Map<string, SubcontractorVendorItem[]>();
  categoryList.forEach(c => realVendorsMap.set(c.category, []));

  if (dbInstance) {
    try {
      const bpRes = dbInstance.exec(`
        SELECT id, bpCode, name, categoryMain, serviceCategoryMain, categorySub, serviceCategorySub, contactPerson, phone, status, categoryTags, serviceCategories 
        FROM business_partners 
        WHERE isVendor = 1 AND isDeleted = 0
        ORDER BY bpCode ASC, name ASC;
      `);
      if (bpRes.length && bpRes[0].values) {
        for (const row of bpRes[0].values) {
          const bpId = String(row[0] || '');
          const bpCode = String(row[1] || '');
          const bpName = String(row[2] || '').trim();
          const catMain = String(row[3] || row[4] || '').trim();
          const catSub = String(row[5] || row[6] || '').trim();
          const contact = String(row[7] || '').trim();
          const phone = String(row[8] || '').trim();
          const status = String(row[9] || 'ACTIVE');
          const rawTags = row[10] ? String(row[10]) : '';
          const rawServiceCats = row[11] ? String(row[11]) : '';

          if (!bpName) continue;

          let serviceCats: PartnerServiceCategoryItem[] = [];
          if (rawServiceCats) {
            try {
              const parsed = JSON.parse(rawServiceCats);
              if (Array.isArray(parsed)) serviceCats = parsed.filter((s: any) => s && s.main);
            } catch (_) {}
          }

          let tags: string[] = [];
          if (rawTags) {
            try {
              const parsed = JSON.parse(rawTags);
              if (Array.isArray(parsed)) tags = parsed.map(s => String(s).trim()).filter(Boolean);
            } catch (_) {}
          }
          for (const sc of serviceCats) {
            const m = String(sc.main || '').trim();
            if (m && !tags.includes(m)) tags.push(m);
          }
          if (tags.length === 0 && catMain) {
            tags = [catMain];
          }

          const primarySc = serviceCats.find(s => s.isPrimary) || serviceCats[0];
          const resolvedSub = primarySc?.sub || catSub;

          const vendorItem: SubcontractorVendorItem = {
            id: bpId,
            bpCode,
            name: bpName,
            categorySub: resolvedSub,
            categoryTags: tags,
            contactPerson: contact,
            phone,
            isActive: status !== 'SUSPENDED'
          };

          for (const tag of tags) {
            if (!realVendorsMap.has(tag)) {
              const newCatId = `CAT-${Date.now().toString().slice(-4)}-${Math.random().toString(36).substring(2, 5)}`;
              categoryList.push({ id: newCatId, category: tag, subCategories: [] });
              realVendorsMap.set(tag, []);
            }
            realVendorsMap.get(tag)!.push(vendorItem);
          }
        }
      }
    } catch (err) {
      console.error('Failed to link business_partners to subcontractor categories:', err);
    }
  }

  return categoryList.map(c => ({
    id: c.id,
    category: c.category,
    subCategories: c.subCategories,
    vendors: realVendorsMap.get(c.category) || []
  }));
}

export function saveSubcontractorCategoryTree(tree: SubcontractorCategoryGroup[], operatorName = '系統管理員'): void {
  const dbInstance = getDbInstance();
  if (!dbInstance) throw new Error('資料庫尚未初始化');
  const now = new Date().toISOString();
  const payload = tree.map(c => ({
    id: c.id,
    category: c.category.trim(),
    subCategories: (c.subCategories || [])
      .map((s, idx) => ({
        id: s.id || `SUB-${Date.now().toString().slice(-4)}-${idx + 1}`,
        name: String(s.name || '').trim(),
        sortOrder: idx + 1
      }))
      .filter(s => Boolean(s.name))
  }));
  const jsonStr = JSON.stringify(payload);
  dbInstance.run(`
    INSERT INTO system_configs (id, configKey, configValue, description, valueType, validFrom, isDeleted, version, updatedBy, createdAt, updatedAt)
    VALUES ('CFG-SUBCONTRACTOR-TREE', 'SUBCONTRACTOR_CATEGORY_TREE', '${jsonStr.replace(/'/g, "''")}', '協力廠商二階段階層分類字典 (大分類 / 子分類)', 'JSON', '${now.slice(0, 10)}', 0, 1, '${operatorName.replace(/'/g, "''")}', '${now}', '${now}')
    ON CONFLICT(configKey) DO UPDATE SET
      configValue = excluded.configValue,
      version = version + 1,
      updatedBy = excluded.updatedBy,
      updatedAt = excluded.updatedAt;
  `);

  try {
    logAudit(
      dbInstance,
      operatorName,
      '修改字典',
      '協力廠商專業分類',
      '二階分類字典更新',
      {},
      { 大分類數: payload.length, 子分類總數: payload.reduce((sum, g) => sum + g.subCategories.length, 0) },
      operatorName
    );
  } catch (_) {}

  saveDatabaseSnapshot();
  notifyListeners();
}

export function resetSubcontractorCategoryTreeToDefault(operatorName = '系統管理員'): SubcontractorCategoryGroup[] {
  saveSubcontractorCategoryTree(DEFAULT_SUBCONTRACTOR_CATEGORY_TREE, operatorName);
  return getSubcontractorCategoryTree();
}

export function addSubcontractorSubcategory(
  categoryId: string,
  subName: string,
  operatorName = '系統管理員'
): SubcontractorCategoryGroup[] {
  const cleanSub = subName.trim();
  if (!cleanSub) return getSubcontractorCategoryTree();
  const tree = getSubcontractorCategoryTree();
  const updated = tree.map(group => {
    if (group.id !== categoryId) return group;
    const subs = group.subCategories || [];
    if (subs.some(s => s.name === cleanSub)) return group;
    return {
      ...group,
      subCategories: [
        ...subs,
        {
          id: `SUB-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5)}`,
          name: cleanSub,
          sortOrder: subs.length + 1
        }
      ]
    };
  });
  saveSubcontractorCategoryTree(updated, operatorName);
  return getSubcontractorCategoryTree();
}

export function renameSubcontractorSubcategory(
  categoryName: string,
  oldSubName: string,
  newSubName: string,
  operatorName = '系統管理員'
): SubcontractorCategoryGroup[] {
  const dbInstance = getDbInstance();
  if (!dbInstance) return getSubcontractorCategoryTree();
  const cleanCat = categoryName.trim();
  const oldClean = oldSubName.trim();
  const newClean = newSubName.trim();
  if (!cleanCat || !oldClean || !newClean || oldClean === newClean) return getSubcontractorCategoryTree();

  const now = new Date().toISOString();
  try {
    const bpRes = dbInstance.exec(`
      SELECT id, categoryMain, categorySub, serviceCategoryMain, serviceCategorySub, serviceCategories
      FROM business_partners
      WHERE isDeleted = 0;
    `);
    if (bpRes.length && bpRes[0].values) {
      for (const row of bpRes[0].values) {
        const bpId = String(row[0]);
        const cMain = String(row[1] || row[3] || '');
        const cSub = String(row[2] || row[4] || '');
        const rawSc = row[5] ? String(row[5]) : '';
        let changed = false;
        let nextMainSub = cSub;
        if (cMain === cleanCat && cSub === oldClean) {
          nextMainSub = newClean;
          changed = true;
        }
        let nextSc: PartnerServiceCategoryItem[] = [];
        if (rawSc) {
          try {
            const parsed = JSON.parse(rawSc);
            if (Array.isArray(parsed)) {
              nextSc = parsed.map((item: any) => {
                if (item.main === cleanCat && item.sub === oldClean) {
                  changed = true;
                  return { ...item, sub: newClean };
                }
                return item;
              });
            }
          } catch (_) {}
        }
        if (changed) {
          dbInstance.run(`
            UPDATE business_partners
            SET categorySub = '${nextMainSub.replace(/'/g, "''")}',
                serviceCategorySub = '${nextMainSub.replace(/'/g, "''")}',
                serviceCategories = ${nextSc.length ? `'${JSON.stringify(nextSc).replace(/'/g, "''")}'` : 'serviceCategories'},
                updatedAt = '${now}'
            WHERE id = '${bpId.replace(/'/g, "''")}';
          `);
        }
      }
    }
  } catch (err) {
    console.error('renameSubcontractorSubcategory sync error:', err);
  }

  const tree = getSubcontractorCategoryTree();
  const updated = tree.map(group => {
    if (group.category !== cleanCat) return group;
    return {
      ...group,
      subCategories: (group.subCategories || []).map(s => (s.name === oldClean ? { ...s, name: newClean } : s))
    };
  });
  saveSubcontractorCategoryTree(updated, operatorName);
  return getSubcontractorCategoryTree();
}

export function deleteSubcontractorSubcategory(
  categoryId: string,
  subName: string,
  operatorName = '系統管理員'
): SubcontractorCategoryGroup[] {
  const cleanSub = subName.trim();
  const tree = getSubcontractorCategoryTree();
  const updated = tree.map(group => {
    if (group.id !== categoryId) return group;
    return {
      ...group,
      subCategories: (group.subCategories || []).filter(s => s.name !== cleanSub)
    };
  });
  saveSubcontractorCategoryTree(updated, operatorName);
  return getSubcontractorCategoryTree();
}

export function assignVendorToCategory(vendorId: string, categoryName: string, categorySub?: string): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance || !vendorId) return false;
  ensureDatabaseIntegrity(dbInstance);
  const now = new Date().toISOString();
  const cleanCat = categoryName.trim();
  const cleanSub = (categorySub || '').trim();
  if (!cleanCat) return false;

  let currentTags: string[] = [];
  let serviceCats: PartnerServiceCategoryItem[] = [];
  try {
    const res = dbInstance.exec(`SELECT categoryTags, categoryMain, serviceCategories FROM business_partners WHERE id = '${vendorId}';`);
    if (res.length && res[0].values.length) {
      const raw = res[0].values[0][0];
      const catMain = res[0].values[0][1];
      const rawSc = res[0].values[0][2];
      if (raw) {
        try {
          const p = JSON.parse(String(raw));
          if (Array.isArray(p)) currentTags = p.map(s => String(s).trim()).filter(Boolean);
        } catch (_) {}
      }
      if (rawSc) {
        try {
          const p = JSON.parse(String(rawSc));
          if (Array.isArray(p)) serviceCats = p;
        } catch (_) {}
      }
      if (currentTags.length === 0 && catMain) {
        currentTags = [String(catMain).trim()];
      }
    }
  } catch (_) {}

  if (!currentTags.includes(cleanCat)) {
    currentTags.push(cleanCat);
  }
  if (!serviceCats.some(s => s.main === cleanCat && (!cleanSub || s.sub === cleanSub))) {
    serviceCats.push({
      id: `SC-${Date.now().toString().slice(-5)}`,
      main: cleanCat,
      sub: cleanSub,
      isPrimary: serviceCats.length === 0
    });
  }

  const tagsJson = JSON.stringify(currentTags);
  const scJson = JSON.stringify(serviceCats);
  const primaryEntry = serviceCats.find(s => s.isPrimary) || serviceCats[0];
  const primaryCat = primaryEntry?.main || currentTags[0] || cleanCat;
  const subClause = cleanSub
    ? `, categorySub = '${cleanSub.replace(/'/g, "''")}', serviceCategorySub = '${cleanSub.replace(/'/g, "''")}'`
    : '';

  dbInstance.run(`
    UPDATE business_partners 
    SET categoryTags = '${tagsJson.replace(/'/g, "''")}',
        categoryMain = '${primaryCat.replace(/'/g, "''")}',
        serviceCategoryMain = '${primaryCat.replace(/'/g, "''")}',
        serviceCategories = '${scJson.replace(/'/g, "''")}',
        updatedAt = '${now}'
        ${subClause}
    WHERE id = '${vendorId}';
  `);

  saveDatabaseSnapshot();
  notifyListeners();
  return true;
}

export function removeVendorFromCategory(vendorId: string, categoryNameToRemove?: string): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance || !vendorId) return false;
  ensureDatabaseIntegrity(dbInstance);
  const now = new Date().toISOString();

  if (categoryNameToRemove) {
    const cleanRemove = categoryNameToRemove.trim();
    let currentTags: string[] = [];
    let serviceCats: PartnerServiceCategoryItem[] = [];
    try {
      const res = dbInstance.exec(`SELECT categoryTags, categoryMain, serviceCategories FROM business_partners WHERE id = '${vendorId}';`);
      if (res.length && res[0].values.length) {
        const raw = res[0].values[0][0];
        const catMain = res[0].values[0][1];
        const rawSc = res[0].values[0][2];
        if (raw) {
          try {
            const p = JSON.parse(String(raw));
            if (Array.isArray(p)) currentTags = p.map(s => String(s).trim()).filter(Boolean);
          } catch (_) {}
        }
        if (rawSc) {
          try {
            const p = JSON.parse(String(rawSc));
            if (Array.isArray(p)) serviceCats = p;
          } catch (_) {}
        }
        if (currentTags.length === 0 && catMain) {
          currentTags = [String(catMain).trim()];
        }
      }
    } catch (_) {}

    currentTags = currentTags.filter(t => t !== cleanRemove);
    serviceCats = serviceCats.filter(s => s.main !== cleanRemove);
    if (serviceCats.length > 0 && !serviceCats.some(s => s.isPrimary)) {
      serviceCats[0] = { ...serviceCats[0], isPrimary: true };
    }
    const primarySc = serviceCats.find(s => s.isPrimary) || serviceCats[0];
    const tagsJson = JSON.stringify(currentTags);
    const primaryCat = primarySc?.main || currentTags[0] || null;
    const primarySub = primarySc?.sub || null;

    dbInstance.run(`
      UPDATE business_partners 
      SET categoryTags = '${tagsJson.replace(/'/g, "''")}',
          categoryMain = ${primaryCat ? `'${primaryCat.replace(/'/g, "''")}'` : 'NULL'},
          serviceCategoryMain = ${primaryCat ? `'${primaryCat.replace(/'/g, "''")}'` : 'NULL'},
          categorySub = ${primarySub ? `'${primarySub.replace(/'/g, "''")}'` : 'NULL'},
          serviceCategorySub = ${primarySub ? `'${primarySub.replace(/'/g, "''")}'` : 'NULL'},
          serviceCategories = ${serviceCats.length ? `'${JSON.stringify(serviceCats).replace(/'/g, "''")}'` : 'NULL'},
          updatedAt = '${now}'
      WHERE id = '${vendorId}';
    `);
  } else {
    dbInstance.run(`
      UPDATE business_partners 
      SET categoryTags = '[]',
          categoryMain = NULL,
          serviceCategoryMain = NULL,
          serviceCategories = NULL,
          updatedAt = '${now}'
      WHERE id = '${vendorId}';
    `);
  }

  saveDatabaseSnapshot();
  notifyListeners();
  return true;
}

export function updateVendorCategoryTags(vendorId: string, tags: string[], categorySub?: string): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance || !vendorId) return false;
  ensureDatabaseIntegrity(dbInstance);
  const now = new Date().toISOString();
  const cleanTags = Array.from(new Set(tags.map(s => s.trim()).filter(Boolean)));
  const tagsJson = JSON.stringify(cleanTags);
  const primaryCat = cleanTags[0] || null;
  const subClause = categorySub !== undefined
    ? `, categorySub = '${categorySub.trim().replace(/'/g, "''")}', serviceCategorySub = '${categorySub.trim().replace(/'/g, "''")}'`
    : '';

  dbInstance.run(`
    UPDATE business_partners 
    SET categoryTags = '${tagsJson.replace(/'/g, "''")}',
        categoryMain = ${primaryCat ? `'${primaryCat.replace(/'/g, "''")}'` : 'NULL'},
        serviceCategoryMain = ${primaryCat ? `'${primaryCat.replace(/'/g, "''")}'` : 'NULL'},
        updatedAt = '${now}'
        ${subClause}
    WHERE id = '${vendorId}';
  `);

  saveDatabaseSnapshot();
  notifyListeners();
  return true;
}

export function updateVendorCategorySub(vendorId: string, categorySub: string): boolean {
  const dbInstance = getDbInstance();
  if (!dbInstance || !vendorId) return false;
  ensureDatabaseIntegrity(dbInstance);
  const now = new Date().toISOString();
  const cleanSub = categorySub.trim();

  dbInstance.run(`
    UPDATE business_partners 
    SET categorySub = '${cleanSub.replace(/'/g, "''")}',
        serviceCategorySub = '${cleanSub.replace(/'/g, "''")}',
        updatedAt = '${now}'
    WHERE id = '${vendorId}';
  `);

  saveDatabaseSnapshot();
  notifyListeners();
  return true;
}

export function renameSubcontractorCategory(oldCategoryName: string, newCategoryName: string, operatorName = '系統管理員'): void {
  const dbInstance = getDbInstance();
  if (!dbInstance) return;
  ensureDatabaseIntegrity(dbInstance);
  const now = new Date().toISOString();
  const oldClean = oldCategoryName.trim();
  const newClean = newCategoryName.trim();
  if (!oldClean || !newClean || oldClean === newClean) return;

  try {
    const bpRes = dbInstance.exec(`
      SELECT id, categoryMain, serviceCategoryMain, categoryTags, serviceCategories
      FROM business_partners
      WHERE isDeleted = 0;
    `);
    if (bpRes.length && bpRes[0].values) {
      for (const row of bpRes[0].values) {
        const bpId = String(row[0]);
        const cMain = String(row[1] || '');
        const scMain = String(row[2] || '');
        const rawTags = row[3] ? String(row[3]) : '';
        const rawSc = row[4] ? String(row[4]) : '';

        let changed = false;
        let nextMain = cMain;
        let nextScMain = scMain;
        if (cMain === oldClean) { nextMain = newClean; changed = true; }
        if (scMain === oldClean) { nextScMain = newClean; changed = true; }

        let nextTags: string[] = [];
        if (rawTags) {
          try {
            const parsed = JSON.parse(rawTags);
            if (Array.isArray(parsed)) {
              nextTags = Array.from(new Set(parsed.map((t: any) => {
                const s = String(t).trim();
                if (s === oldClean) { changed = true; return newClean; }
                return s;
              }).filter(Boolean)));
            }
          } catch (_) {}
        }

        let nextSc: PartnerServiceCategoryItem[] = [];
        if (rawSc) {
          try {
            const parsed = JSON.parse(rawSc);
            if (Array.isArray(parsed)) {
              nextSc = parsed.map((item: any) => {
                if (item.main === oldClean) { changed = true; return { ...item, main: newClean }; }
                return item;
              });
            }
          } catch (_) {}
        }

        if (changed) {
          dbInstance.run(`
            UPDATE business_partners
            SET categoryMain = ${nextMain ? `'${nextMain.replace(/'/g, "''")}'` : 'NULL'},
                serviceCategoryMain = ${nextScMain ? `'${nextScMain.replace(/'/g, "''")}'` : 'NULL'},
                categoryTags = '${JSON.stringify(nextTags).replace(/'/g, "''")}',
                serviceCategories = ${nextSc.length ? `'${JSON.stringify(nextSc).replace(/'/g, "''")}'` : 'serviceCategories'},
                updatedAt = '${now}'
            WHERE id = '${bpId.replace(/'/g, "''")}';
          `);
        }
      }
    }
  } catch (err) {
    console.error('renameSubcontractorCategory sync error:', err);
  }

  const tree = getSubcontractorCategoryTree();
  const updatedTree = tree.map(c => c.category === oldClean ? { ...c, category: newClean } : c);
  saveSubcontractorCategoryTree(updatedTree, operatorName);
}

export function addVendorToSubcontractorCategory(categoryName: string, _vendorName: string, operatorName = '系統管理員'): SubcontractorCategoryGroup[] {
  const tree = getSubcontractorCategoryTree();
  const cleanName = categoryName.trim() || '生活服務/其他';
  const cat = tree.find(c => c.category === cleanName);
  if (!cat) {
    tree.push({
      id: `CAT-${Date.now().toString().slice(-6)}`,
      category: cleanName,
      subCategories: [],
      vendors: []
    });
    saveSubcontractorCategoryTree(tree, operatorName);
  }
  return getSubcontractorCategoryTree();
}
