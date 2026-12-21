// 營造工程協力廠商與商業夥伴標準二階層分類清單 (同步 17 大分類 / 70 子分類字典)
import { DEFAULT_SUBCONTRACTOR_CATEGORY_TREE } from '../db/core/dbConstants';

export interface ServiceCategoryGroup {
  mainCategory: string;
  subCategories: string[];
}

export const ENGINEERING_CATEGORIES: ServiceCategoryGroup[] = DEFAULT_SUBCONTRACTOR_CATEGORY_TREE.map(group => ({
  mainCategory: group.category,
  subCategories: (group.subCategories || []).map(sub => sub.name),
}));
