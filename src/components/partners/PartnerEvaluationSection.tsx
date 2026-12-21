import React, { useMemo, useState } from 'react';
import { Star, Plus, Clock, Tag, X, ClipboardList } from 'lucide-react';
import {
  BusinessPartner,
  PartnerCooperationTier,
  PartnerEvalDimension,
  PartnerEvaluationEvent,
  Project
} from '../../types/erp';
import {
  deletePartnerEvaluationEvent,
  getAllProjects,
  getPartnerEvaluationEvents,
  getPartnerEvaluationSummaryMap,
  reviewPartnerEvaluationEvent,
  togglePartnerFavorite,
  updatePartnerEvaluationProfile
} from '../../db/sqlite';
import { useAuth } from '../../context/AuthContext';
import { MediaPreviewItem } from '../widgets/MediaPreviewLightbox';
import {
  COOPERATION_TIER_META,
  COOPERATION_TIER_ORDER,
  EVAL_DIMENSION_META,
  SUGGESTED_FIT_TAG_GROUPS,
  canApprovePartnerEvaluations,
  getScoreToneClass
} from './partnerEvaluationUtils';
import { PartnerEvaluationEventForm } from './evaluation/PartnerEvaluationEventForm';
import { PartnerEvaluationEventList } from './evaluation/PartnerEvaluationEventList';

interface PartnerEvaluationSectionProps {
  partner: BusinessPartner;
  canWrite: boolean;
  dbRevision: number;
  onOpenLightbox?: (media: MediaPreviewItem) => void;
  onNotify?: (message: string) => void;
}

type EventFilterMode = 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'MAJOR';

export const PartnerEvaluationSection: React.FC<PartnerEvaluationSectionProps> = ({
  partner,
  canWrite,
  dbRevision,
  onOpenLightbox,
  onNotify
}) => {
  const { currentUser, isSuperadmin, isBoss, isAdmin } = useAuth();
  const canApprove = canApprovePartnerEvaluations({
    isSuperadmin,
    isBoss,
    isAdmin,
    currentUser
  });
  const canEditProfile = canApprove || canWrite;

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<EventFilterMode>('ALL');
  const [isTagEditorOpen, setIsTagEditorOpen] = useState(false);
  const [customTagInput, setCustomTagInput] = useState('');

  const projects = useMemo<Project[]>(() => {
    try {
      return getAllProjects().filter(p => !p.isDeleted);
    } catch {
      return [];
    }
  }, [dbRevision]);

  const events = useMemo<PartnerEvaluationEvent[]>(
    () => getPartnerEvaluationEvents(partner.id),
    [partner.id, dbRevision]
  );

  const evalSummary = useMemo(
    () => getPartnerEvaluationSummaryMap().get(partner.id),
    [partner.id, dbRevision]
  );

  const currentTier: PartnerCooperationTier = partner.cooperationTier || 'STANDARD';
  const tierMeta = COOPERATION_TIER_META[currentTier];
  const scoreBase = partner.scoreBase ?? evalSummary?.scoreBase ?? 85;
  const currentScore = evalSummary ? evalSummary.currentScore : partner.currentScore ?? 85;
  const fitTags = partner.fitTags || [];

  const filteredEvents = useMemo(() => {
    return events.filter(ev => {
      if (filterMode === 'PENDING') return ev.approvalStatus === 'PENDING';
      if (filterMode === 'APPROVED') return ev.approvalStatus === 'APPROVED';
      if (filterMode === 'REJECTED') return ev.approvalStatus === 'REJECTED';
      if (filterMode === 'MAJOR') return ev.severity === 'MAJOR';
      return true;
    });
  }, [events, filterMode]);

  const handleToggleFavorite = () => {
    if (!canEditProfile) return;
    const next = !partner.isFavorite;
    togglePartnerFavorite(partner.id, next, currentUser?.fullName || '系統人員');
    onNotify?.(next ? `★ 已將「${partner.name}」加入常用廠商` : `已取消「${partner.name}」常用標記`);
  };

  const handleChangeTier = (nextTier: PartnerCooperationTier) => {
    if (!canEditProfile) return;
    updatePartnerEvaluationProfile(
      partner.id,
      { cooperationTier: nextTier },
      currentUser?.fullName || '主管'
    );
    onNotify?.(`✓ 已更新合作分級為「${COOPERATION_TIER_META[nextTier].label}」`);
  };

  const handleToggleFitTag = (tag: string) => {
    if (!canEditProfile) return;
    const exists = fitTags.includes(tag);
    const next = exists ? fitTags.filter(t => t !== tag) : [...fitTags, tag];
    updatePartnerEvaluationProfile(
      partner.id,
      { fitTags: next },
      currentUser?.fullName || '主管'
    );
  };

  const handleAddCustomTag = () => {
    const cleaned = customTagInput.trim();
    if (!cleaned || !canEditProfile) return;
    if (!fitTags.includes(cleaned)) {
      updatePartnerEvaluationProfile(
        partner.id,
        { fitTags: [...fitTags, cleaned] },
        currentUser?.fullName || '主管'
      );
    }
    setCustomTagInput('');
  };

  const handleReview = (eventId: string, decision: 'APPROVED' | 'REJECTED', note: string) => {
    if (!canApprove) return;
    try {
      reviewPartnerEvaluationEvent(eventId, decision, note, {
        id: currentUser?.id,
        name: currentUser?.fullName || '主管'
      });
      onNotify?.(
        decision === 'APPROVED' ? '✓ 已核准該事件並更新廠商分數' : '已退回該事件（不列入分數計算）'
      );
    } catch (err: any) {
      onNotify?.(`❌ 審核失敗：${err?.message || '未知錯誤'}`);
    }
  };

  const handleDelete = (eventId: string) => {
    try {
      deletePartnerEvaluationEvent(eventId, currentUser?.fullName || '系統人員');
      onNotify?.('🗑️ 已刪除該筆事件紀錄並重新計算分數');
    } catch (err: any) {
      onNotify?.(`❌ 刪除失敗：${err?.message || '未知錯誤'}`);
    }
  };

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3.5 shadow-2xs">
      {/* 標題列 + 常用星號 + 補記按鈕 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <ClipboardList className="w-4 h-4 text-indigo-600 shrink-0" />
          <h4 className="font-bold text-slate-900 text-xs">
            合作分級、情境標籤與案場事件紀錄
          </h4>
          <span
            className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${getScoreToneClass(
              currentScore
            )}`}
            title={`計算方式：基礎 ${scoreBase} 分 + 已核准事件加減分總和（上限 100、下限 0）`}
          >
            {currentScore} 分
          </span>
          {(evalSummary?.pendingCount || 0) > 0 && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-bold inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              待主管審核 {evalSummary?.pendingCount} 件
            </span>
          )}
          {(evalSummary?.majorCount || 0) > 0 && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 font-bold">
              重大出包 {evalSummary?.majorCount} 次
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canEditProfile}
            onClick={handleToggleFavorite}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border transition-colors ${
              !canEditProfile
                ? 'cursor-default opacity-75'
                : 'cursor-pointer'
            } ${
              partner.isFavorite
                ? `bg-amber-50 text-amber-900 border-amber-300 ${canEditProfile ? 'hover:bg-amber-100' : ''}`
                : `bg-slate-50 text-slate-600 border-slate-200 ${canEditProfile ? 'hover:bg-slate-100' : ''}`
            }`}
            title={
              !canEditProfile
                ? partner.isFavorite
                  ? '常用廠商（僅供檢視）'
                  : '一般廠商（僅供檢視）'
                : '標記常用廠商後，可於清單一鍵篩選並優先排序'
            }
          >
            <Star
              className={`w-3.5 h-3.5 ${
                partner.isFavorite ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
              }`}
            />
            <span>{partner.isFavorite ? '常用廠商' : '設為常用'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFormOpen(prev => !prev)}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isFormOpen ? '收合表單' : '補記事件（加扣分）'}</span>
          </button>
        </div>
      </div>

      {/* 分級警示 / 選用指南 + 快速切換 */}
      <div
        className={`p-3 rounded-xl border flex items-center justify-between gap-3 flex-wrap ${tierMeta.bannerClass}`}
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`w-2 h-2 rounded-full ${tierMeta.dotClass}`} />
            <span className="font-bold text-xs">合作分級：{tierMeta.label}</span>
          </div>
          <p className="text-[11px] opacity-90">{tierMeta.description}</p>
        </div>

        {canEditProfile && (
          <div className="flex items-center gap-1 flex-wrap shrink-0">
            {COOPERATION_TIER_ORDER.map(tierKey => {
              const m = COOPERATION_TIER_META[tierKey];
              const active = currentTier === tierKey;
              return (
                <button
                  key={tierKey}
                  type="button"
                  onClick={() => handleChangeTier(tierKey)}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white/80 text-slate-700 border-slate-300/80 hover:bg-white'
                  }`}
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 適用情境與風險標籤 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-500 inline-flex items-center gap-1 mr-0.5">
              <Tag className="w-3 h-3" />
              <span>適用情境／特性標籤：</span>
            </span>
            {fitTags.length > 0 ? (
              fitTags.map(tag => (
                <span
                  key={tag}
                  className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200 font-bold inline-flex items-center gap-1"
                >
                  <span>{tag}</span>
                  {canEditProfile && (
                    <button
                      type="button"
                      onClick={() => handleToggleFitTag(tag)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="移除標籤"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))
            ) : (
              <span className="text-[11px] text-slate-400">
                尚未標記（如：品質穩定、價格合理、文件／材證須複核）
              </span>
            )}
          </div>
          {canEditProfile && (
            <button
              type="button"
              onClick={() => setIsTagEditorOpen(prev => !prev)}
              className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer whitespace-nowrap"
            >
              {isTagEditorOpen ? '完成標籤編輯' : '+ 管理標籤'}
            </button>
          )}
        </div>

        {isTagEditorOpen && canEditProfile && (
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            {SUGGESTED_FIT_TAG_GROUPS.map(group => (
              <div key={group.groupLabel} className="flex items-start gap-2 flex-wrap">
                <span className="text-[10px] font-bold text-slate-500 w-16 shrink-0 pt-1">
                  {group.groupLabel}：
                </span>
                <div className="flex items-center gap-1.5 flex-wrap flex-1">
                  {group.tags.map(tag => {
                    const selected = fitTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleFitTag(tag)}
                        className={`text-[10px] px-2 py-0.5 rounded-md font-bold border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50'
                        }`}
                      >
                        {selected ? '✓ ' : '+ '}
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="flex items-center gap-2 pt-1.5 border-t border-slate-200">
              <input
                type="text"
                value={customTagInput}
                onChange={e => setCustomTagInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomTag();
                  }
                }}
                placeholder="自訂標籤（例如：品質穩定、交期準時、H型鋼齊全）按 Enter 新增"
                className="flex-1 text-[11px] bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="button"
                onClick={handleAddCustomTag}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
              >
                加入
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 四面向統計 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(Object.keys(EVAL_DIMENSION_META) as PartnerEvalDimension[]).map(dimKey => {
          const dimMeta = EVAL_DIMENSION_META[dimKey];
          const stat = evalSummary?.dimensionStats[dimKey] || {
            positive: 0,
            negative: 0,
            delta: 0
          };
          return (
            <div
              key={dimKey}
              className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 flex flex-col gap-0.5"
            >
              <span className="text-[10px] font-bold text-slate-500">{dimMeta.label}</span>
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`font-mono font-bold text-xs ${
                    stat.delta > 0
                      ? 'text-emerald-700'
                      : stat.delta < 0
                      ? 'text-rose-700'
                      : 'text-slate-500'
                  }`}
                >
                  {stat.delta > 0 ? `+${stat.delta}` : stat.delta} 分
                </span>
                <span className="text-[10px] font-mono text-slate-500">
                  +{stat.positive} / -{stat.negative}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 新增／補記事件表單 */}
      {isFormOpen && (
        <PartnerEvaluationEventForm
          partner={partner}
          projects={projects}
          canApprove={canApprove}
          operator={{ id: currentUser?.id, name: currentUser?.fullName || '系統人員' }}
          onCancel={() => setIsFormOpen(false)}
          onCreated={() => setIsFormOpen(false)}
          onNotify={onNotify}
        />
      )}

      {/* 事件篩選 chips */}
      {events.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap pt-1">
          {(
            [
              { key: 'ALL', label: `全部 (${events.length})` },
              { key: 'PENDING', label: `待審核 (${evalSummary?.pendingCount || 0})` },
              { key: 'APPROVED', label: `已採計 (${evalSummary?.approvedCount || 0})` },
              {
                key: 'MAJOR',
                label: `重大出包 (${events.filter(e => e.severity === 'MAJOR').length})`
              },
              { key: 'REJECTED', label: `已退回 (${evalSummary?.rejectedCount || 0})` }
            ] as const
          ).map(tab => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterMode(tab.key)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                filterMode === tab.key
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* 事件履歷清單 */}
      <PartnerEvaluationEventList
        events={filteredEvents}
        totalEventsCount={events.length}
        canApprove={canApprove}
        currentUserId={currentUser?.id}
        onReview={handleReview}
        onDelete={handleDelete}
        onOpenLightbox={onOpenLightbox}
      />
    </section>
  );
};
