import React from 'react';
import { Link2, Layers, FolderGit2, ChevronRight, Plus } from 'lucide-react';
import { BusinessPartner, Project } from '../../../types/erp';
import { formatTaiwanPhoneInput } from '../../../utils/phoneFormat';
import { getProjectStatusMeta } from '../partnerWorkspaceUtils';

export interface ProjectWithOwner {
  project: Project;
  ownerEntityName: string;
}

interface PartnerGroupAndProjectsPanelProps {
  partner: BusinessPartner;
  groupMembers: BusinessPartner[];
  hasSisterGroup: boolean;
  shouldMergeGroup: boolean;
  onChangeMergeGroupData: (merge: boolean) => void;
  onSwitchPartner?: (partner: BusinessPartner) => void;
  onManageGroup?: () => void;
  canViewFinanceTerms: boolean;
  hasCustomerMember: boolean;
  ongoingProjectsWithOwner: ProjectWithOwner[];
  closedProjectsWithOwner: ProjectWithOwner[];
  canViewProjectMoney: boolean;
  canReadProject: (companyId?: string) => boolean;
  onDrillProject: (projectId: string) => void;
}

export const PartnerGroupAndProjectsPanel: React.FC<PartnerGroupAndProjectsPanelProps> = ({
  partner,
  groupMembers,
  hasSisterGroup,
  shouldMergeGroup,
  onChangeMergeGroupData,
  onSwitchPartner,
  onManageGroup,
  canViewFinanceTerms,
  hasCustomerMember,
  ongoingProjectsWithOwner,
  closedProjectsWithOwner,
  canViewProjectMoney,
  canReadProject,
  onDrillProject
}) => {
  const showProjectsSection =
    hasCustomerMember || ongoingProjectsWithOwner.length > 0 || closedProjectsWithOwner.length > 0;

  if (!hasSisterGroup && !showProjectsSection) return null;

  return (
    <>
      {/* 0. 同體系／多統編關聯企業並列面板 */}
      {hasSisterGroup && (
        <section className="bg-purple-50/60 rounded-xl border border-purple-200 p-4 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <Link2 className="w-4 h-4 text-purple-700 shrink-0" />
              <h4 className="font-bold text-purple-950 text-xs">
                同體系／多統編關聯公司（共 {groupMembers.length} 家並列）
              </h4>
              {partner.partnerGroupName && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-300 font-bold">
                  {partner.partnerGroupName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {onManageGroup && (
                <button
                  type="button"
                  onClick={onManageGroup}
                  className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>管理／新增關聯</span>
                </button>
              )}
              <div className="inline-flex items-center rounded-lg bg-white border border-purple-200 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangeMergeGroupData(true)}
                  className={`px-2.5 py-1 rounded-md font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                    shouldMergeGroup
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-600 hover:bg-purple-50'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>合併全部體系往來</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMergeGroupData(false)}
                  className={`px-2.5 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                    !shouldMergeGroup
                      ? 'bg-purple-600 text-white'
                      : 'text-slate-600 hover:bg-purple-50'
                  }`}
                >
                  僅看本家公司
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {groupMembers.map(mem => {
              const isCurrent = mem.id === partner.id;
              return (
                <div
                  key={mem.id}
                  className={`p-3 rounded-xl border flex flex-col justify-between gap-2 transition-all ${
                    isCurrent
                      ? 'bg-white border-purple-400 ring-1 ring-purple-300'
                      : 'bg-white/80 border-purple-200 hover:border-purple-400'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-900 text-xs">{mem.name}</span>
                        {isCurrent && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-600 text-white font-bold">
                            目前檢視
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                        {mem.bpCode} · 統編：{mem.taxId || '未填寫'}
                      </div>
                    </div>

                    {!isCurrent && onSwitchPartner && (
                      <button
                        type="button"
                        onClick={() => onSwitchPartner(mem)}
                        className="px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-600 text-purple-800 hover:text-white border border-purple-200 text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                      >
                        切換檢視 →
                      </button>
                    )}
                  </div>

                  <div className="space-y-1 text-[11px] text-slate-500 pt-1.5 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span>
                        窗口：{mem.contactPerson || mem.representative || '-'}
                        {mem.phone ? ` · ${formatTaiwanPhoneInput(mem.phone)}` : ''}
                        {mem.fax ? ` · 傳真 ${formatTaiwanPhoneInput(mem.fax)}` : ''}
                      </span>
                      {canViewFinanceTerms && mem.bankAccount && (
                        <span className="font-mono text-slate-600">
                          {mem.bankName} ({mem.bankAccount.slice(-5)})
                        </span>
                      )}
                    </div>
                    {(mem.address ||
                      (mem.addresses || []).some(a => !a.isHistorical && !a.isDeleted)) && (
                      <div className="text-[10px] text-slate-500 truncate">
                        📍{' '}
                        {mem.address ||
                          mem.addresses?.find(a => !a.isHistorical && !a.isDeleted)?.fullAddress}
                        {(() => {
                          const bCount = (mem.addresses || []).filter(
                            a => !a.isHistorical && !a.isDeleted
                          ).length;
                          return bCount > 1 ? ` （共 ${bCount} 處廠區據點）` : '';
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 1. 關聯案場進度 (具 PROJECTS:read 權限可點擊穿透並直接編修案場後跳回) */}
      {showProjectsSection && (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
              <FolderGit2 className="w-4 h-4 text-indigo-600" />
              <span>
                {shouldMergeGroup ? '關聯工程案場狀態（同體系合併）' : '關聯工程案場狀態'}
              </span>
            </h4>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold border border-indigo-200">
                進行中尚未結案：{ongoingProjectsWithOwner.length} 案
              </span>
              {closedProjectsWithOwner.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold border border-slate-200">
                  已結算：{closedProjectsWithOwner.length} 案
                </span>
              )}
            </div>
          </div>

          {ongoingProjectsWithOwner.length === 0 && closedProjectsWithOwner.length === 0 ? (
            <div className="p-3 rounded-lg bg-slate-50 border border-dashed border-slate-200 text-slate-400">
              目前尚無關聯案場紀錄
            </div>
          ) : (
            <div className="space-y-2">
              {ongoingProjectsWithOwner.map(({ project: proj, ownerEntityName }) => {
                const meta = getProjectStatusMeta(proj.status);
                const canReadProj = canReadProject(proj.companyId);

                const content = (
                  <>
                    <div className="min-w-0 space-y-0.5 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[10px] px-2 py-0.5 rounded border font-bold ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                        {shouldMergeGroup && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold">
                            {ownerEntityName}
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-slate-500">{proj.projectCode}</span>
                        <span className="font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                          {proj.name}
                        </span>
                      </div>
                      {(proj.buildingType || proj.workScope) && (
                        <div className="text-[11px] text-slate-500">
                          {[proj.buildingType, proj.workScope].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        {canViewProjectMoney && (
                          <div className="font-bold text-slate-800">
                            NT$ {Number(proj.contractAmount || 0).toLocaleString()}
                          </div>
                        )}
                        {(proj.startDate || proj.endDate) && (
                          <div className="text-[10px] text-slate-400">
                            {proj.startDate || '-'} ~ {proj.endDate || '-'}
                          </div>
                        )}
                      </div>
                      {canReadProj && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-indigo-600 bg-white px-2 py-1 rounded-lg border border-indigo-200 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                          <span>檢視案場</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </>
                );

                return canReadProj ? (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onDrillProject(proj.id)}
                    className="w-full text-left p-3 rounded-lg bg-indigo-50/40 hover:bg-indigo-50 border border-indigo-200/80 hover:border-indigo-400 flex flex-wrap items-center justify-between gap-2 transition-all cursor-pointer group"
                    title="點擊直接開啟案場詳情"
                  >
                    {content}
                  </button>
                ) : (
                  <div
                    key={proj.id}
                    className="p-3 rounded-lg bg-indigo-50/20 border border-slate-200 flex flex-wrap items-center justify-between gap-2"
                  >
                    {content}
                  </div>
                );
              })}

              {closedProjectsWithOwner.map(({ project: proj, ownerEntityName }) => {
                const meta = getProjectStatusMeta(proj.status);
                const canReadProj = canReadProject(proj.companyId);

                const content = (
                  <>
                    <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
                      <span className={`text-[10px] px-2 py-0.5 rounded border font-bold ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      {shouldMergeGroup && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold">
                          {ownerEntityName}
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-slate-400">{proj.projectCode}</span>
                      <span className="font-semibold text-slate-700 group-hover:text-indigo-700 transition-colors">
                        {proj.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {canViewProjectMoney && (
                        <span className="font-mono tabular-nums text-[11px] text-slate-500">
                          NT$ {Number(proj.contractAmount || 0).toLocaleString()}
                        </span>
                      )}
                      {canReadProj && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-600 group-hover:text-indigo-700">
                          <span>檢視</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </>
                );

                return canReadProj ? (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onDrillProject(proj.id)}
                    className="w-full text-left p-2.5 rounded-lg bg-slate-50 hover:bg-indigo-50/50 border border-slate-200 hover:border-indigo-300 flex flex-wrap items-center justify-between gap-2 text-slate-600 transition-all cursor-pointer group"
                    title="點擊直接開啟案場詳情"
                  >
                    {content}
                  </button>
                ) : (
                  <div
                    key={proj.id}
                    className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-slate-600"
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </>
  );
};
