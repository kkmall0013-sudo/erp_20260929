import React, { useEffect, useState } from 'react';
import { FileSignature, Lock, X } from 'lucide-react';
import type {
  BusinessPartner,
  Company,
  Project,
  Subcontract,
  SubcontractRetentionMethod,
  SubcontractType
} from '../../types/erp';
import { createSubcontract, updateSubcontract } from '../../db/sqlite';

interface SubcontractEditorModalProps {
  isOpen: boolean;
  editingSubcontract: Subcontract | null;
  projects: Project[];
  partners: BusinessPartner[];
  companies: Company[];
  defaultCompanyId: string;
  operatorName: string;
  onClose: () => void;
  onSaved: (msg: string) => void;
}

export const SubcontractEditorModal: React.FC<SubcontractEditorModalProps> = ({
  isOpen,
  editingSubcontract,
  projects,
  partners,
  companies,
  defaultCompanyId,
  operatorName,
  onClose,
  onSaved,
}) => {
  const isEdit = Boolean(editingSubcontract);
  const vendorList = partners.filter(
    p => !p.isDeleted && (p.isVendor || p.type === 'VENDOR' || p.type === 'SUBCONTRACTOR' || p.type === 'BOTH')
  );
  const corpList = companies.filter(c => c.entityType === 'CORPORATION' && !c.isDeleted);

  const [projectId, setProjectId] = useState('');
  const [subcontractorId, setSubcontractorId] = useState('');
  const [companyId, setCompanyId] = useState(defaultCompanyId || 'COMP-01');
  const [contractName, setContractName] = useState('');
  const [contractType, setContractType] = useState<SubcontractType>('LUMP_SUM');
  const [isTaxExclusive, setIsTaxExclusive] = useState<boolean>(true);
  const [originalAmount, setOriginalAmount] = useState<number>(0);
  const [retentionRate, setRetentionRate] = useState<number>(10);
  const [retentionMethod, setRetentionMethod] = useState<SubcontractRetentionMethod>('MANUAL');
  const [prepaidAmount, setPrepaidAmount] = useState<number>(0);
  const [startDate, setStartDate] = useState<string>('2026-04-01');
  const [endDate, setEndDate] = useState<string>('2026-12-31');
  const [status, setStatus] = useState<Subcontract['status']>('ACTIVE');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    if (editingSubcontract) {
      setProjectId(editingSubcontract.projectId);
      setSubcontractorId(editingSubcontract.subcontractorId);
      setCompanyId(editingSubcontract.companyId);
      setContractName(editingSubcontract.contractName);
      setContractType(editingSubcontract.contractType || 'LUMP_SUM');
      setIsTaxExclusive(editingSubcontract.isTaxExclusive !== false);
      setOriginalAmount(editingSubcontract.originalAmount ?? editingSubcontract.totalAmount);
      setRetentionRate(editingSubcontract.retentionRate ?? 10);
      setRetentionMethod(editingSubcontract.retentionMethod || 'MANUAL');
      setPrepaidAmount(editingSubcontract.prepaidAmount ?? 0);
      setStartDate(editingSubcontract.startDate || '');
      setEndDate(editingSubcontract.endDate || '');
      setStatus(editingSubcontract.status || 'ACTIVE');
      setNotes(editingSubcontract.notes || '');
    } else {
      const firstProj = projects.find(p => !p.isDeleted) || projects[0];
      setProjectId(firstProj?.id || '');
      setSubcontractorId(vendorList[0]?.id || '');
      setCompanyId(firstProj?.companyId || defaultCompanyId || corpList[0]?.id || 'COMP-01');
      setContractName('');
      setContractType('LUMP_SUM');
      setIsTaxExclusive(true);
      setOriginalAmount(0);
      setRetentionRate(10);
      setRetentionMethod('MANUAL');
      setPrepaidAmount(0);
      setStartDate(new Date().toISOString().slice(0, 10));
      setEndDate('2026-12-31');
      setStatus('ACTIVE');
      setNotes('');
    }
  }, [isOpen, editingSubcontract]);

  if (!isOpen) return null;

  const selectedPartner = vendorList.find(v => v.id === subcontractorId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      if (editingSubcontract) {
        updateSubcontract(
          editingSubcontract.id,
          {
            contractName,
            isTaxExclusive,
            retentionRate,
            retentionMethod,
            startDate,
            endDate,
            status,
            notes,
          },
          operatorName
        );
        onSaved(`已更新發包合約【${editingSubcontract.contractCode}】條款條件。`);
      } else {
        const proj = projects.find(p => p.id === projectId);
        const bp = vendorList.find(v => v.id === subcontractorId);
        if (!proj || !bp) {
          setErrorMsg('請選擇有效工程案場與承攬協力商');
          return;
        }
        const created = createSubcontract(
          {
            projectId: proj.id,
            projectName: proj.name,
            subcontractorId: bp.id,
            subcontractorName: bp.name,
            companyId,
            contractName,
            contractType,
            isTaxExclusive,
            originalAmount,
            retentionRate,
            retentionMethod,
            prepaidAmount,
            startDate,
            endDate,
            notes,
          },
          operatorName
        );
        onSaved(`已建立新發包合約【${created.contractCode}】，原始總價封印鎖定。`);
      }
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || '儲存合約失敗');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-2xs p-4"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="bg-white w-full max-w-2xl rounded-xl border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <FileSignature className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isEdit ? `編輯發包合約條款 · ${editingSubcontract?.contractCode}` : '建立下包工程發包主合約'}
              </h3>
              <p className="text-xs text-slate-500">
                {isEdit
                  ? '簽約原始總價已鎖定，若需增減工程金額請至變更單 (CO) 辦理'
                  : '簽訂後將鎖定原始合約天花板，並支援工班免稅設定與手動彈性保留款'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">承攬案場</label>
              <select
                value={projectId}
                disabled={isEdit}
                onChange={e => {
                  const pId = e.target.value;
                  setProjectId(pId);
                  const matched = projects.find(p => p.id === pId);
                  if (matched?.companyId) setCompanyId(matched.companyId);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {projects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} · {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">開立法人公司</label>
              <select
                value={companyId}
                disabled={isEdit}
                onChange={e => setCompanyId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {corpList.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.shortName || c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">承攬協力商 / 工班</label>
              <select
                value={subcontractorId}
                disabled={isEdit}
                onChange={e => {
                  const vId = e.target.value;
                  setSubcontractorId(vId);
                  const vp = vendorList.find(v => v.id === vId);
                  if (vp) setIsTaxExclusive(vp.hasInvoice !== false);
                }}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {vendorList.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.name} {v.isHighRisk ? '(高風險警戒)' : ''}
                  </option>
                ))}
              </select>
              {selectedPartner?.isHighRisk && (
                <div className="mt-1 text-[11px] text-rose-700 font-medium">
                  風險註記：{selectedPartner.riskReason || '高風險合作對象，發包須主管複核'}
                </div>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">合約計價性質</label>
              <select
                value={contractType}
                disabled={isEdit}
                onChange={e => setContractType(e.target.value as SubcontractType)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="LUMP_SUM">總價承包 (Lump Sum)</option>
                <option value="UNIT_PRICE">單價實作實算 (Unit Price)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">發包合約工程名稱</label>
            <input
              type="text"
              required
              value={contractName}
              onChange={e => setContractName(e.target.value)}
              placeholder="例：地下室連續壁導溝開挖工程承攬合約"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-1">
            <div>
              <label className="flex items-center gap-1 font-semibold text-slate-700 mb-1">
                {isEdit && <Lock className="w-3.5 h-3.5 text-slate-400" />}
                <span>簽約原始總價 (未稅 NTD)</span>
              </label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={isEdit}
                value={originalAmount || ''}
                onChange={e => setOriginalAmount(Math.max(0, Math.round(Number(e.target.value || 0))))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums text-right disabled:bg-slate-100 font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">預設預付款額度 (NTD)</label>
              <input
                type="number"
                min={0}
                step={1}
                disabled={isEdit}
                value={prepaidAmount || ''}
                onChange={e => setPrepaidAmount(Math.max(0, Math.round(Number(e.target.value || 0))))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums text-right disabled:bg-slate-100 text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">保留款基準比例 (%)</label>
              <input
                type="number"
                min={0}
                max={50}
                step={0.5}
                value={retentionRate}
                onChange={e => setRetentionRate(Math.max(0, Number(e.target.value || 0)))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums text-right text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">保留款扣款模式</label>
              <select
                value={retentionMethod}
                onChange={e => setRetentionMethod(e.target.value as SubcontractRetentionMethod)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="MANUAL">手動彈性扣留 (期別時依工程實況人工鍵入)</option>
                <option value="PER_PERIOD">依每期比例試算建議 (可微調)</option>
                <option value="NONE">不扣留保留款</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">統一發票計稅規則</label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setIsTaxExclusive(true)}
                  className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    isTaxExclusive ? 'bg-white text-indigo-700 shadow-2xs font-bold' : 'text-slate-600'
                  }`}
                >
                  開立發票 (+5% 稅)
                </button>
                <button
                  type="button"
                  onClick={() => setIsTaxExclusive(false)}
                  className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    !isTaxExclusive ? 'bg-white text-amber-800 shadow-2xs font-bold' : 'text-slate-600'
                  }`}
                >
                  免開發票工班 (鎖定 0 稅)
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">預計開工日</label>
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">預計完工日</label>
              <input
                type="date"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {isEdit && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">合約執行狀態</label>
                <select
                  value={status}
                  onChange={e => setStatus(e.target.value as Subcontract['status'])}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ACTIVE">履行中 (ACTIVE)</option>
                  <option value="CLOSED">已結案 (CLOSED)</option>
                  <option value="TERMINATED">已終止 (TERMINATED)</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">合約備註 / 驗收特約條款</label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="填寫工區規範、保固年限或押款放行條件..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-medium cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer shadow-2xs"
            >
              {isEdit ? '儲存合約條款變更' : '建立並鎖定原始合約'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
