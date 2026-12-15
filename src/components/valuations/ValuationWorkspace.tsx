import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Edit3, FileText, GitBranch, Plus, Search, ShieldAlert } from 'lucide-react';
import type {
  BusinessPartner,
  Company,
  Project,
  Subcontract,
  SubcontractChangeOrder,
  Valuation
} from '../../types/erp';
import {
  computeSubcontractWaterfallSummary,
  getAllBusinessPartners,
  getAllCompanies,
  getAllProjects,
  getAllSubcontractChangeOrders,
  getAllSubcontracts,
  getAllValuations,
  subscribeToDatabase
} from '../../db/sqlite';
import { useAuth } from '../../context/AuthContext';
import { SubcontractEditorModal } from './SubcontractEditorModal';
import { SubcontractDetailAndCoModal } from './SubcontractDetailAndCoModal';
import { ValuationWaterfallModal } from './ValuationWaterfallModal';

interface ValuationWorkspaceProps {
  onNotify?: (msg: string) => void;
}

type ValuationTab = 'VALUATIONS' | 'SUBCONTRACTS' | 'RETENTION_LEDGER';

const STATUS_LABEL_MAP: Record<Valuation['status'], { text: string; cls: string }> = {
  DRAFT: { text: '草稿暫存', cls: 'text-slate-600' },
  SUBMITTED: { text: '已送審待核', cls: 'text-indigo-700' },
  PENDING_OVERRIDE: { text: '超額特簽中', cls: 'text-rose-700 font-bold' },
  APPROVED: { text: '已核准待過帳', cls: 'text-emerald-700 font-bold' },
  POSTED: { text: '已過帳拋轉AP', cls: 'text-slate-900 font-bold' },
  VOIDED: { text: '已作廢沖銷', cls: 'text-slate-400 line-through' },
};

export const ValuationWorkspace: React.FC<ValuationWorkspaceProps> = ({ onNotify = () => {} }) => {
  const { currentUser, activeCompanyId, can, isSuperadmin, isBoss, isAdmin } = useAuth();
  const operatorName = currentUser?.fullName || '系統操作員';

  const canWrite = isSuperadmin || isBoss || isAdmin || can('VALUATIONS', 'write') || can('SUBCONTRACTS', 'write');
  const canApprove = isSuperadmin || isBoss || isAdmin || can('VALUATIONS', 'approve') || can('SUBCONTRACTS', 'approve');

  const [activeTab, setActiveTab] = useState<ValuationTab>('VALUATIONS');
  const [companyScope, setCompanyScope] = useState<string>('ALL');
  const [searchText, setSearchText] = useState('');

  const [subcontracts, setSubcontracts] = useState<Subcontract[]>([]);
  const [valuations, setValuations] = useState<Valuation[]>([]);
  const [changeOrders, setChangeOrders] = useState<SubcontractChangeOrder[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [partners, setPartners] = useState<BusinessPartner[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);

  const [subEditorState, setSubEditorState] = useState<{ open: boolean; editing: Subcontract | null }>({
    open: false,
    editing: null,
  });
  const [coModalSub, setCoModalSub] = useState<Subcontract | null>(null);
  const [valModalState, setValModalState] = useState<{
    open: boolean;
    subcontract: Subcontract | null;
    valuation: Valuation | null;
  }>({ open: false, subcontract: null, valuation: null });

  const loadAll = () => {
    setSubcontracts(getAllSubcontracts());
    setValuations(getAllValuations());
    setChangeOrders(getAllSubcontractChangeOrders());
    setProjects(getAllProjects());
    setPartners(getAllBusinessPartners());
    setCompanies(getAllCompanies());
  };

  useEffect(() => {
    loadAll();
    const unsubscribe = subscribeToDatabase(loadAll);
    return () => unsubscribe();
  }, []);

  const corpCompanies = useMemo(
    () => companies.filter(c => c.entityType === 'CORPORATION' && !c.isDeleted),
    [companies]
  );

  const filteredSubs = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return subcontracts.filter(s => {
      if (companyScope !== 'ALL' && s.companyId !== companyScope) return false;
      if (!q) return true;
      return (
        s.contractCode.toLowerCase().includes(q) ||
        s.contractName.toLowerCase().includes(q) ||
        s.subcontractorName.toLowerCase().includes(q) ||
        s.projectName.toLowerCase().includes(q)
      );
    });
  }, [subcontracts, companyScope, searchText]);

  const filteredVals = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return valuations.filter(v => {
      if (companyScope !== 'ALL' && v.companyId !== companyScope) return false;
      if (!q) return true;
      return (
        v.valuationNumber.toLowerCase().includes(q) ||
        v.periodName.toLowerCase().includes(q) ||
        v.counterpartyNameSnapshot.toLowerCase().includes(q) ||
        v.projectNameSnapshot.toLowerCase().includes(q)
      );
    });
  }, [valuations, companyScope, searchText]);

  const kpis = useMemo(() => {
    const ceilingSum = filteredSubs.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
    const activeVals = filteredVals.filter(v => ['APPROVED', 'POSTED'].includes(v.status));
    const approvedGrossSum = activeVals.reduce((s, v) => s + Number(v.grossAmount || 0), 0);
    const retentionHeldSum = activeVals.reduce((s, v) => s + Number(v.retentionDeductionAmount || 0), 0);
    const prepaidRemainingSum = filteredSubs.reduce((s, x) => s + Number(x.prepaidRemaining || 0), 0);
    const pendingOverrideCount = filteredVals.filter(v => v.status === 'PENDING_OVERRIDE').length;
    return { ceilingSum, approvedGrossSum, retentionHeldSum, prepaidRemainingSum, pendingOverrideCount };
  }, [filteredSubs, filteredVals]);

  return (
    <div className="space-y-4">
      {/* 頂部控制台與 KPI 統計 */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'VALUATIONS' as const, label: `估驗計價請款清單 (${filteredVals.length})` },
              { id: 'SUBCONTRACTS' as const, label: `發包合約＆變更單 (${filteredSubs.length})` },
              { id: 'RETENTION_LEDGER' as const, label: '保留款／預付款台帳' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTab === tab.id ? 'bg-white text-slate-900 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={companyScope}
              onChange={e => setCompanyScope(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-700 bg-white outline-none"
            >
              <option value="ALL">全部營運法人</option>
              {corpCompanies.map(c => (
                <option key={c.id} value={c.id}>
                  {c.shortName || c.name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchText}
                onChange={e => setSearchText(e.target.value)}
                placeholder="搜尋單號、案場、下包商..."
                className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs w-52 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {canWrite && (
              <button
                type="button"
                onClick={() => setSubEditorState({ open: true, editing: null })}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新增發包合約</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="text-xs text-slate-500">發包合約天花板總額</div>
            <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1">
              NT$ {kpis.ceilingSum.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="text-xs text-slate-500">累計已核准／過帳估驗毛額</div>
            <div className="text-lg font-mono tabular-nums font-bold text-indigo-700 mt-1">
              NT$ {kpis.approvedGrossSum.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="text-xs text-slate-500">累計扣留保留款餘額</div>
            <div className="text-lg font-mono tabular-nums font-bold text-emerald-700 mt-1">
              NT$ {kpis.retentionHeldSum.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <div className="text-xs text-slate-500 flex items-center justify-between">
              <span>預付款尚餘待抵額</span>
              {kpis.pendingOverrideCount > 0 && (
                <span className="text-rose-700 font-bold">特簽待審 {kpis.pendingOverrideCount}</span>
              )}
            </div>
            <div className="text-lg font-mono tabular-nums font-bold text-slate-900 mt-1">
              NT$ {kpis.prepaidRemainingSum.toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* Tab 1: 工程估驗計價清單 */}
      {activeTab === 'VALUATIONS' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">估驗單號 / 期別</th>
                  <th className="py-2.5 px-3">承攬廠商 / 案場</th>
                  <th className="py-2.5 px-3 text-right">本期毛額</th>
                  <th className="py-2.5 px-3 text-right">保留款／預付／扣項</th>
                  <th className="py-2.5 px-3 text-right">實付含稅額</th>
                  <th className="py-2.5 px-3">進度 / 狀態</th>
                  <th className="py-2.5 px-3 text-right">作業</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVals.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      尚無估驗請款紀錄，請先至「發包合約」點選開立本期估驗。
                    </td>
                  </tr>
                ) : (
                  filteredVals.map(val => {
                    const matchedSub = subcontracts.find(s => s.id === val.subcontractId) || null;
                    const stMeta = STATUS_LABEL_MAP[val.status] || { text: val.status, cls: 'text-slate-600' };
                    const totalOffsets = val.retentionDeductionAmount + val.prepaidDeductionAmount + val.otherDeductionAmount;
                    return (
                      <tr key={val.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-bold text-slate-900">{val.valuationNumber}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {val.periodName} {val.isFinalPeriod ? '· 結案期' : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800">{val.counterpartyNameSnapshot}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                            {val.projectNameSnapshot}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                          NT$ {val.grossAmount.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="text-slate-600">- NT$ {totalOffsets.toLocaleString()}</div>
                          <div className="text-[11px] text-slate-400">
                            保 {val.retentionDeductionAmount.toLocaleString()} · 預 {val.prepaidDeductionAmount.toLocaleString()}
                            {val.otherDeductionAmount > 0 ? ` · 扣 ${val.otherDeductionAmount.toLocaleString()}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-indigo-700">
                          NT$ {val.totalAmount.toLocaleString()}
                          <div className="text-[11px] font-normal text-slate-400">
                            {val.isTaxExclusive === false ? '免稅工班' : `含稅 ${val.taxAmount.toLocaleString()}`}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className={stMeta.cls}>{stMeta.text}</div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            累計 {val.cumulativeProgressPct}%
                            {val.status === 'POSTED' &&
                              ` · 出納${val.paymentStatus === 'PAID' ? '已結清' : val.paymentStatus === 'PARTIAL' ? '部分付款' : '待放款'}`}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            disabled={!matchedSub}
                            onClick={() =>
                              matchedSub && setValModalState({ open: true, subcontract: matchedSub, valuation: val })
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold cursor-pointer inline-flex items-center gap-1"
                          >
                            {val.status === 'PENDING_OVERRIDE' ? (
                              <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                            ) : val.status === 'APPROVED' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-slate-500" />
                            )}
                            <span>{val.status === 'POSTED' || val.status === 'VOIDED' ? '檢視明細' : '開啟計價單'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: 發包合約與變更單管理 */}
      {activeTab === 'SUBCONTRACTS' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">合約字號 / 名稱</th>
                  <th className="py-2.5 px-3">協力商 / 案場</th>
                  <th className="py-2.5 px-3 text-right">合約天花板 (原始/現行)</th>
                  <th className="py-2.5 px-3 text-right">累計已估驗 / 尚餘可領</th>
                  <th className="py-2.5 px-3 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      尚無符合條件之發包合約，請點擊右上方「新增發包合約」。
                    </td>
                  </tr>
                ) : (
                  filteredSubs.map(sub => {
                    const wf = computeSubcontractWaterfallSummary(sub.id);
                    const subPendingCos = changeOrders.filter(
                      c => c.subcontractId === sub.id && c.status === 'PENDING'
                    ).length;
                    return (
                      <tr key={sub.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-mono font-bold text-indigo-700">{sub.contractCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>{sub.isTaxExclusive === false ? '免稅工班' : '5% 發票'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{sub.status}</span>
                          </div>
                          <div className="font-bold text-slate-900 mt-0.5">{sub.contractName}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800">{sub.subcontractorName}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[220px]">{sub.projectName}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="font-bold text-slate-900">NT$ {wf.contractCeiling.toLocaleString()}</div>
                          <div className="text-[11px] text-slate-400">
                            原 {wf.originalAmount.toLocaleString()}
                            {wf.approvedAddTotal > 0 ? ` +追 ${wf.approvedAddTotal.toLocaleString()}` : ''}
                            {wf.approvedDeductTotal > 0 ? ` -減 ${wf.approvedDeductTotal.toLocaleString()}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="text-indigo-700 font-semibold">
                            已領 NT$ {wf.previousApprovedGross.toLocaleString()} ({wf.progressPct}%)
                          </div>
                          <div className="text-[11px] text-slate-500">
                            餘額 NT$ {wf.remainingCeiling.toLocaleString()}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setCoModalSub(sub)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <GitBranch className="w-3.5 h-3.5" />
                              <span>變更單{subPendingCos > 0 ? ` (${subPendingCos}待審)` : ''}</span>
                            </button>
                            {canWrite && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setSubEditorState({ open: true, editing: sub })}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>條款</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={sub.status !== 'ACTIVE'}
                                  onClick={() => setValModalState({ open: true, subcontract: sub, valuation: null })}
                                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>開立估驗</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: 保留款與預付款台帳 */}
      {activeTab === 'RETENTION_LEDGER' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">合約字號</th>
                  <th className="py-2.5 px-3">承攬商 / 工程案場</th>
                  <th className="py-2.5 px-3 text-right">合約總天花板</th>
                  <th className="py-2.5 px-3 text-right">累計扣留保留款</th>
                  <th className="py-2.5 px-3 text-right">初始預付款</th>
                  <th className="py-2.5 px-3 text-right">尚未沖抵預付餘額</th>
                  <th className="py-2.5 px-3">預計完工日 / 狀態</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSubs.map(sub => {
                  const wf = computeSubcontractWaterfallSummary(sub.id);
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">{sub.contractCode}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-800">{sub.subcontractorName}</div>
                        <div className="text-[11px] text-slate-500">{sub.projectName}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                        NT$ {wf.contractCeiling.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                        NT$ {wf.cumulativeRetentionHeld.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                        NT$ {sub.prepaidAmount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        NT$ {sub.prepaidRemaining.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 font-mono">
                        {sub.endDate || '-'} · {sub.status}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SubcontractEditorModal
        isOpen={subEditorState.open}
        editingSubcontract={subEditorState.editing}
        projects={projects}
        partners={partners}
        companies={companies}
        defaultCompanyId={activeCompanyId || 'COMP-01'}
        operatorName={operatorName}
        onClose={() => setSubEditorState({ open: false, editing: null })}
        onSaved={msg => {
          onNotify(msg);
          loadAll();
        }}
      />

      <SubcontractDetailAndCoModal
        subcontract={coModalSub ? subcontracts.find(s => s.id === coModalSub.id) || coModalSub : null}
        canWrite={canWrite}
        canApprove={canApprove}
        operatorName={operatorName}
        onClose={() => setCoModalSub(null)}
        onNotify={onNotify}
        onChanged={loadAll}
      />

      <ValuationWaterfallModal
        isOpen={valModalState.open}
        subcontract={
          valModalState.subcontract
            ? subcontracts.find(s => s.id === valModalState.subcontract!.id) || valModalState.subcontract
            : null
        }
        editingValuation={valModalState.valuation}
        canWrite={canWrite}
        canApprove={canApprove}
        operatorName={operatorName}
        onClose={() => setValModalState({ open: false, subcontract: null, valuation: null })}
        onNotify={onNotify}
        onChanged={loadAll}
      />
    </div>
  );
};
