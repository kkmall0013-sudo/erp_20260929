import React from 'react';
import { Star } from 'lucide-react';
import { BusinessPartner } from '../../types/erp';
import type { PartnerEvalSummary } from '../../db/sqlite';
import {
  getPartnerPrimaryCategory,
  getPartnerPrimarySubCategory,
  getVendorKindMeta
} from './partnerWorkspaceUtils';
import { COOPERATION_TIER_META, getScoreToneClass } from './partnerEvaluationUtils';

export interface DerivedPartnerRowMeta {
  isSuspended: boolean;
  successor?: BusinessPartner;
  predecessor?: BusinessPartner;
  groupMembers: BusinessPartner[];
  sisterMembers: BusinessPartner[];
  primaryCategory: string;
  primarySub: string;
  extraServiceCount: number;
  vendorKindMeta: ReturnType<typeof getVendorKindMeta> | null;
  tier: NonNullable<BusinessPartner['cooperationTier']>;
  tierMeta: (typeof COOPERATION_TIER_META)[NonNullable<BusinessPartner['cooperationTier']>];
  effectiveScore: number;
  fitTags: string[];
  activeBranchCount: number;
}

export function derivePartnerRowMeta(
  p: BusinessPartner,
  partnerByIdMap: Map<string, BusinessPartner>,
  partnerGroupMap: Map<string, BusinessPartner[]>,
  evalSummary?: PartnerEvalSummary
): DerivedPartnerRowMeta {
  const isSuspended = p.status === 'SUSPENDED';
  const successor = p.successorPartnerId ? partnerByIdMap.get(p.successorPartnerId) : undefined;
  const predecessor = p.predecessorPartnerId
    ? partnerByIdMap.get(p.predecessorPartnerId)
    : undefined;
  const groupMembers = p.partnerGroupId ? partnerGroupMap.get(p.partnerGroupId) || [] : [];
  const sisterMembers = groupMembers.filter(m => m.id !== p.id);
  const primaryCategory = getPartnerPrimaryCategory(p);
  const primarySub = getPartnerPrimarySubCategory(p);
  const serviceList = p.serviceCategories || [];
  const extraServiceCount =
    serviceList.length > 1
      ? serviceList.length - 1
      : Math.max(0, (p.categoryTags?.length || 0) - 1);
  const vendorKindMeta =
    p.isVendor && (p.vendorKind === 'INDIVIDUAL_LABOR' || p.vendorKind === 'CREW_TEAM')
      ? getVendorKindMeta(p.vendorKind)
      : null;
  const tier = p.cooperationTier || 'STANDARD';
  const tierMeta = COOPERATION_TIER_META[tier] || COOPERATION_TIER_META.STANDARD;
  const effectiveScore = evalSummary?.currentScore ?? p.currentScore ?? 85;
  const fitTags = p.fitTags || [];
  const activeBranchCount = (p.addresses || []).filter(
    a => !a.isHistorical && !a.isDeleted
  ).length;

  return {
    isSuspended,
    successor,
    predecessor,
    groupMembers,
    sisterMembers,
    primaryCategory,
    primarySub,
    extraServiceCount,
    vendorKindMeta,
    tier,
    tierMeta,
    effectiveScore,
    fitTags,
    activeBranchCount
  };
}

interface PartnerFavoriteStarButtonProps {
  partner: BusinessPartner;
  canWrite: boolean;
  onToggleFavorite?: (partner: BusinessPartner) => void;
}

export const PartnerFavoriteStarButton: React.FC<PartnerFavoriteStarButtonProps> = ({
  partner,
  canWrite,
  onToggleFavorite
}) => {
  if (!partner.isVendor) return null;
  return (
    <button
      type="button"
      onClick={e => {
        e.stopPropagation();
        onToggleFavorite?.(partner);
      }}
      className={`p-0.5 rounded transition-colors shrink-0 ${
        canWrite ? 'cursor-pointer hover:bg-amber-100' : 'cursor-default'
      }`}
      title={partner.isFavorite ? '常用廠商（點擊取消）' : '加入常用廠商'}
    >
      <Star
        className={`w-3.5 h-3.5 ${
          partner.isFavorite
            ? 'fill-amber-400 text-amber-500'
            : 'text-slate-300 hover:text-amber-400'
        }`}
      />
    </button>
  );
};

interface PartnerEvalScoreBadgesProps {
  partner: BusinessPartner;
  isSuspended: boolean;
  effectiveScore: number;
  evalSummary?: PartnerEvalSummary;
  compact?: boolean;
}

export const PartnerEvalScoreBadges: React.FC<PartnerEvalScoreBadgesProps> = ({
  partner,
  isSuspended,
  effectiveScore,
  evalSummary,
  compact = true
}) => {
  const padClass = compact ? 'px-1.5 py-0.2 rounded' : 'px-1.5 py-0.5 rounded';
  return (
    <>
      {partner.isVendor && !isSuspended && (
        <span
          className={`text-[10px] font-mono font-bold border shrink-0 whitespace-nowrap ${padClass} ${getScoreToneClass(
            effectiveScore
          )}`}
          title={`目前評分 ${effectiveScore} 分（基礎 85 分，僅計入已核准事件）`}
        >
          {effectiveScore}
          {compact ? '分' : ' 分'}
        </span>
      )}
      {(evalSummary?.pendingCount || 0) > 0 && (
        <span
          className={`text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300 shrink-0 whitespace-nowrap ${padClass}`}
          title="尚有待主管審核的事件"
        >
          {compact ? `待審${evalSummary?.pendingCount}` : `待審 ${evalSummary?.pendingCount}`}
        </span>
      )}
      {(evalSummary?.majorCount || 0) > 0 && (
        <span
          className={`text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300 shrink-0 whitespace-nowrap ${padClass}`}
          title="已核准重大出包次數"
        >
          {compact ? `出包${evalSummary?.majorCount}` : `出包 ${evalSummary?.majorCount}`}
        </span>
      )}
    </>
  );
};

interface PartnerFitTagsRowProps {
  fitTags: string[];
  compact?: boolean;
}

export const PartnerFitTagsRow: React.FC<PartnerFitTagsRowProps> = ({
  fitTags,
  compact = true
}) => {
  if (!fitTags || fitTags.length === 0) return null;
  const padClass = compact ? 'px-1.5 py-0.2 rounded' : 'px-1.5 py-0.5 rounded';
  return (
    <div className="flex items-center gap-1 flex-wrap pt-0.5">
      {fitTags.slice(0, 2).map(tag => (
        <span
          key={tag}
          className={`text-[10px] bg-indigo-50 text-indigo-800 border border-indigo-200 font-medium truncate max-w-[140px] ${padClass}`}
          title={tag}
        >
          {tag}
        </span>
      ))}
      {fitTags.length > 2 && (
        <span
          className="text-[10px] font-mono text-slate-500 font-bold"
          title={fitTags.join('、')}
        >
          +{fitTags.length - 2}
        </span>
      )}
    </div>
  );
};

interface PartnerLineageLinksProps {
  successor?: BusinessPartner;
  predecessor?: BusinessPartner;
  sisterMembers: BusinessPartner[];
  onJumpToPartner?: (partnerId: string) => void;
  variant?: 'table' | 'card';
}

export const PartnerLineageLinks: React.FC<PartnerLineageLinksProps> = ({
  successor,
  predecessor,
  sisterMembers,
  onJumpToPartner,
  variant = 'table'
}) => {
  if (!successor && !predecessor && sisterMembers.length === 0) return null;
  return (
    <>
      {successor && (
        <div className="mt-1">
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onJumpToPartner?.(successor.id);
            }}
            className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-600 text-indigo-800 hover:text-white border border-indigo-200 font-bold inline-flex items-center gap-1 transition-colors cursor-pointer max-w-full truncate"
            title={`此公司已封存，點擊切換至後繼公司：${successor.name}`}
          >
            <span>➔ 新公司：{successor.name}</span>
          </button>
        </div>
      )}

      {predecessor && (
        <div className="mt-0.5">
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              onJumpToPartner?.(predecessor.id);
            }}
            className="text-[10px] text-slate-500 hover:text-indigo-700 underline-offset-2 hover:underline truncate max-w-full cursor-pointer text-left"
            title={`點擊檢視前身紀錄：${predecessor.name}`}
          >
            承接自：{predecessor.name}
          </button>
        </div>
      )}

      {sisterMembers.length > 0 && (
        <div
          className="text-[10px] text-violet-700 mt-0.5 truncate"
          title={sisterMembers
            .map(s => `${s.name}${s.taxId ? ` (${s.taxId})` : ''}`)
            .join('、')}
        >
          {variant === 'card' ? '關聯體系：' : '關聯：'}
          {sisterMembers.map(s => s.name).join('、')}
        </div>
      )}
    </>
  );
};
