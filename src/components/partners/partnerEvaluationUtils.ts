import type {
  PartnerCooperationTier,
  PartnerEvalApprovalStatus,
  PartnerEvalDimension,
  PartnerEvalSeverity,
  PartnerEvalStage
} from '../../types/erp';

export const COOPERATION_TIER_ORDER: PartnerCooperationTier[] = [
  'PREFERRED',
  'STANDARD',
  'TRIAL',
  'CAUTION',
  'AVOID'
];

export const COOPERATION_TIER_SORT_RANK: Record<PartnerCooperationTier, number> = {
  PREFERRED: 0,
  STANDARD: 1,
  TRIAL: 2,
  CAUTION: 3,
  AVOID: 4
};

export const COOPERATION_TIER_RISK_RANK: Record<PartnerCooperationTier, number> = {
  AVOID: 0,
  CAUTION: 1,
  TRIAL: 2,
  STANDARD: 3,
  PREFERRED: 4
};

export const COOPERATION_TIER_META: Record<
  PartnerCooperationTier,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeClass: string;
    bannerClass: string;
    dotClass: string;
  }
> = {
  PREFERRED: {
    label: '主力首選',
    shortLabel: '主力首選',
    description: '合作紀錄良好，品質與履約穩定。',
    badgeClass: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
    bannerClass: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    dotClass: 'bg-emerald-500'
  },
  STANDARD: {
    label: '正常合作',
    shortLabel: '正常合作',
    description: '一般業務可正常叫料與發包。',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200',
    bannerClass: 'bg-slate-50 border-slate-200 text-slate-700',
    dotClass: 'bg-slate-400'
  },
  TRIAL: {
    label: '試用觀察中',
    shortLabel: '試用觀察',
    description: '新往來廠商或新來源試用評估中，建議持續記錄回饋。',
    badgeClass: 'bg-sky-100 text-sky-900 border border-sky-300',
    bannerClass: 'bg-sky-50 border-sky-200 text-sky-900',
    dotClass: 'bg-sky-500'
  },
  CAUTION: {
    label: '慎選 / 需盯場',
    shortLabel: '慎選盯場',
    description: '曾有配合或品質異常紀錄，發包前宜加強確認與查驗。',
    badgeClass: 'bg-amber-100 text-amber-950 border border-amber-300',
    bannerClass: 'bg-amber-50 border-amber-300 text-amber-950',
    dotClass: 'bg-amber-500'
  },
  AVOID: {
    label: '不再建議叫料',
    shortLabel: '不再叫料',
    description: '曾有重大異常紀錄，暫不建議新案合作（保留歷史紀錄備查）。',
    badgeClass: 'bg-rose-100 text-rose-900 border border-rose-300',
    bannerClass: 'bg-rose-50 border-rose-300 text-rose-900',
    dotClass: 'bg-rose-500'
  }
};

export const EVAL_STAGE_META: Record<PartnerEvalStage, { label: string; hint: string }> = {
  QUOTING: { label: '報價接洽', hint: '議價、交期承諾、態度' },
  DELIVERY: { label: '進料點收', hint: '送貨速度、點收短少' },
  FABRICATION: { label: '廠內加工', hint: '加工時才發現漏料或錯誤' },
  ERECTION: { label: '現場組立', hint: '組立時發現孔位/焊接/標號問題' },
  DOCUMENT: { label: '文件/材證', hint: '材質證明 MTC、出廠證明、發票' },
  WARRANTY: { label: '驗收/保固', hint: '驗收缺失、售後修補' }
};

export const EVAL_DIMENSION_META: Record<PartnerEvalDimension, { label: string; shortLabel: string }> = {
  DELIVERY_ACCURACY: { label: '供料準確度', shortLabel: '供料準確' },
  QUALITY: { label: '加工/施工品質', shortLabel: '品質工法' },
  DOCUMENT_COMPLIANCE: { label: '文件與合規', shortLabel: '文件合規' },
  RESPONSIVENESS: { label: '交期與配合度', shortLabel: '交期配合' }
};

export const EVAL_SEVERITY_META: Record<
  PartnerEvalSeverity,
  {
    label: string;
    defaultDelta: number;
    badgeClass: string;
    buttonActiveClass: string;
    hint: string;
  }
> = {
  POSITIVE: {
    label: '亮點加分',
    defaultDelta: 5,
    badgeClass: 'bg-emerald-100 text-emerald-900 border border-emerald-300',
    buttonActiveClass: 'bg-emerald-600 text-white border-emerald-600',
    hint: '急件支援、零失誤、一次過審'
  },
  MINOR: {
    label: '輕微提醒',
    defaultDelta: -2,
    badgeClass: 'bg-sky-100 text-sky-900 border border-sky-300',
    buttonActiveClass: 'bg-sky-600 text-white border-sky-600',
    hint: '小疏失、補件稍慢但未誤工期'
  },
  MODERATE: {
    label: '一般扣分',
    defaultDelta: -5,
    badgeClass: 'bg-amber-100 text-amber-950 border border-amber-300',
    buttonActiveClass: 'bg-amber-600 text-white border-amber-600',
    hint: '少量缺料、現場抱怨推託'
  },
  MAJOR: {
    label: '重大出包',
    defaultDelta: -15,
    badgeClass: 'bg-rose-100 text-rose-900 border border-rose-300',
    buttonActiveClass: 'bg-rose-600 text-white border-rose-600',
    hint: '量大漏料、加工做錯返工、擅自轉包'
  }
};

export const EVAL_APPROVAL_META: Record<
  PartnerEvalApprovalStatus,
  { label: string; badgeClass: string }
> = {
  PENDING: {
    label: '待主管審核',
    badgeClass: 'bg-amber-100 text-amber-900 border border-amber-300'
  },
  APPROVED: {
    label: '已核准計分',
    badgeClass: 'bg-emerald-50 text-emerald-800 border border-emerald-200'
  },
  REJECTED: {
    label: '已退回不計',
    badgeClass: 'bg-slate-100 text-slate-500 border border-slate-200'
  }
};

export const WORK_SCOPE_PRESETS = ['供料', '代工加工', '組立施工', '材質證明', '運輸吊掛', '其他'];

export const SUGGESTED_FIT_TAG_GROUPS: { groupLabel: string; tags: string[] }[] = [
  {
    groupLabel: '合作特性',
    tags: ['品質穩定', '交期準時', '急件支援佳', '技術能力佳', '一般案適用']
  },
  {
    groupLabel: '價格與料源',
    tags: ['價格偏高', '價格合理', '價格具競爭力', '進口料源', '備料齊全']
  },
  {
    groupLabel: '注意事項',
    tags: ['文件／材證須複核', '大量供料須複點', '加工品質須抽驗', '曾有轉包紀錄', '溝通協調須留意', '零件標示須確認']
  }
];

export function getScoreToneClass(score: number): string {
  if (score >= 90) return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (score >= 80) return 'text-slate-700 bg-slate-50 border-slate-200';
  if (score >= 65) return 'text-amber-800 bg-amber-50 border-amber-300';
  return 'text-rose-700 bg-rose-50 border-rose-300';
}

export function canApprovePartnerEvaluations(auth: {
  isSuperadmin: boolean;
  isBoss: boolean;
  isAdmin?: boolean;
  currentUser?: { canManageSystemConfigs?: boolean; role?: string } | null;
}): boolean {
  return Boolean(
    auth.isSuperadmin ||
      auth.isBoss ||
      auth.isAdmin ||
      auth.currentUser?.canManageSystemConfigs ||
      auth.currentUser?.role === 'ADMIN' ||
      auth.currentUser?.role === 'BOSS'
  );
}
