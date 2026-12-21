import React, { useRef, useState } from 'react';
import { Upload, X, Image as ImageIcon } from 'lucide-react';
import {
  BusinessPartner,
  PartnerEvalDimension,
  PartnerEvalSeverity,
  PartnerEvalStage,
  PartnerEvaluationEvent,
  Project,
  StoredMediaFile
} from '../../../types/erp';
import { createPartnerEvaluationEvent } from '../../../db/sqlite';
import { processUploadedMediaFiles } from '../../../utils/mediaUtils';
import {
  EVAL_DIMENSION_META,
  EVAL_SEVERITY_META,
  EVAL_STAGE_META,
  WORK_SCOPE_PRESETS
} from '../partnerEvaluationUtils';

interface PartnerEvaluationEventFormProps {
  partner: BusinessPartner;
  projects: Project[];
  canApprove: boolean;
  operator: { id?: string; name: string };
  defaultProjectId?: string;
  defaultProjectName?: string;
  onCancel: () => void;
  onCreated?: (event: PartnerEvaluationEvent) => void;
  onNotify?: (message: string) => void;
}

export const PartnerEvaluationEventForm: React.FC<PartnerEvaluationEventFormProps> = ({
  partner,
  projects,
  canApprove,
  operator,
  defaultProjectId,
  defaultProjectName,
  onCancel,
  onCreated,
  onNotify
}) => {
  const [projectMode, setProjectMode] = useState<'PICK' | 'MANUAL'>(
    defaultProjectId ? 'PICK' : defaultProjectName ? 'MANUAL' : 'PICK'
  );
  const [selectedProjectId, setSelectedProjectId] = useState(defaultProjectId || '');
  const [manualProjectName, setManualProjectName] = useState(defaultProjectName || '');
  const [workScope, setWorkScope] = useState('供料');
  const [stage, setStage] = useState<PartnerEvalStage>('FABRICATION');
  const [dimension, setDimension] = useState<PartnerEvalDimension>('QUALITY');
  const [severity, setSeverity] = useState<PartnerEvalSeverity>('MODERATE');
  const [occurredDate, setOccurredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<StoredMediaFile[]>([]);
  const [autoApprove, setAutoApprove] = useState<boolean>(canApprove);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUploadEvidence = async (files: FileList | null) => {
    const uploaded = await processUploadedMediaFiles(files, name => {
      onNotify?.(`❌ 讀取附件「${name}」失敗`);
    });
    if (uploaded.length > 0) {
      setEvidenceFiles(prev => [...prev, ...uploaded]);
    }
  };

  const handleSubmit = () => {
    const resolvedProject =
      projectMode === 'PICK'
        ? projects.find(p => p.id === selectedProjectId)?.name || manualProjectName.trim()
        : manualProjectName.trim();

    if (!resolvedProject) {
      onNotify?.('⚠️ 請選擇系統案場或手動輸入案場名稱');
      return;
    }
    if (!summary.trim()) {
      onNotify?.('⚠️ 請簡要描述事件內容（例如：漏料、孔位做錯或急件支援）');
      return;
    }

    try {
      const created = createPartnerEvaluationEvent(
        {
          partnerId: partner.id,
          projectId: projectMode === 'PICK' && selectedProjectId ? selectedProjectId : undefined,
          projectName: resolvedProject,
          workScope,
          stage,
          dimension,
          severity,
          summary: summary.trim(),
          evidenceFiles,
          occurredDate,
          autoApprove: canApprove && autoApprove
        },
        {
          id: operator.id,
          name: operator.name || '系統人員',
          canApprove
        }
      );

      onNotify?.(
        created.approvalStatus === 'APPROVED'
          ? `✓ 已新增並核准事件（${created.scoreDelta > 0 ? `+${created.scoreDelta}` : created.scoreDelta} 分），廠商最新分數已更新`
          : '✓ 已提報廠商事件，待主管審核通過後列入分數計算'
      );
      onCreated?.(created);
    } catch (err: any) {
      onNotify?.(`❌ 儲存失敗：${err?.message || '未知錯誤'}`);
    }
  };

  return (
    <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-bold text-indigo-950 text-xs">
          補記合作案場事件（事後發現問題或表現優良皆可隨時補記）
        </div>
        <span className="text-[10px] text-indigo-700 font-medium">
          {canApprove
            ? '主管可直接核准計分，或先送待審'
            : '送出後為「待主管審核」，主管核准後才列入分數計算'}
        </span>
      </div>

      {/* 案場與日期 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2 space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold text-slate-700">關聯案場（必填）</label>
            <div className="flex items-center gap-1 text-[10px]">
              <button
                type="button"
                onClick={() => setProjectMode('PICK')}
                className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                  projectMode === 'PICK'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-500 hover:bg-white'
                }`}
              >
                系統案場
              </button>
              <button
                type="button"
                onClick={() => setProjectMode('MANUAL')}
                className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                  projectMode === 'MANUAL'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-500 hover:bg-white'
                }`}
              >
                手動輸入舊案
              </button>
            </div>
          </div>
          {projectMode === 'PICK' && projects.length > 0 ? (
            <select
              value={selectedProjectId}
              onChange={e => setSelectedProjectId(e.target.value)}
              className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
            >
              <option value="">請選擇系統案場（或切換手動輸入）</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>
                  {p.projectCode ? `[${p.projectCode}] ` : ''}
                  {p.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={manualProjectName}
              onChange={e => setManualProjectName(e.target.value)}
              placeholder="輸入案場名稱（例：某年某廠房新建工程）"
              className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
            />
          )}
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">發生／發現日期</label>
          <input
            type="date"
            value={occurredDate}
            onChange={e => setOccurredDate(e.target.value)}
            className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-mono"
          />
        </div>
      </div>

      {/* 發現階段 + 影響項目 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">發現階段</label>
          <div className="flex items-center gap-1 flex-wrap">
            {(Object.keys(EVAL_STAGE_META) as PartnerEvalStage[]).map(st => (
              <button
                key={st}
                type="button"
                onClick={() => setStage(st)}
                title={EVAL_STAGE_META[st].hint}
                className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                  stage === st
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {EVAL_STAGE_META[st].label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">影響項目（選填）</label>
          <div className="flex items-center gap-1 flex-wrap">
            {WORK_SCOPE_PRESETS.map(sc => (
              <button
                key={sc}
                type="button"
                onClick={() => setWorkScope(workScope === sc ? '' : sc)}
                className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                  workScope === sc
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                }`}
              >
                {sc}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 評估面向 + 事件等級與加減分 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">評估面向</label>
          <div className="flex items-center gap-1 flex-wrap">
            {(Object.keys(EVAL_DIMENSION_META) as PartnerEvalDimension[]).map(d => (
              <button
                key={d}
                type="button"
                onClick={() => setDimension(d)}
                className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                  dimension === d
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-indigo-50'
                }`}
              >
                {EVAL_DIMENSION_META[d].label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">等級與預設加減分</label>
          <div className="grid grid-cols-4 gap-1.5">
            {(['POSITIVE', 'MINOR', 'MODERATE', 'MAJOR'] as PartnerEvalSeverity[]).map(sev => {
              const m = EVAL_SEVERITY_META[sev];
              const active = severity === sev;
              return (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverity(sev)}
                  title={m.hint}
                  className={`px-1.5 py-1 rounded-md text-[10px] font-bold border text-center transition-colors cursor-pointer ${
                    active
                      ? m.buttonActiveClass
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div>{m.label}</div>
                  <div className="font-mono">
                    {m.defaultDelta > 0 ? `+${m.defaultDelta}` : m.defaultDelta}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 白話說明 */}
      <div className="space-y-1">
        <label className="text-[11px] font-bold text-slate-700">事件說明（必填）</label>
        <textarea
          rows={2}
          value={summary}
          onChange={e => setSummary(e.target.value)}
          placeholder="例：量大漏送多支構件，廠內加工才發現；代工孔位做錯、鐵板焊錯位置、相似件未標號需人工修改..."
          className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 leading-relaxed"
        />
      </div>

      {/* 附件與送出列 */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="hidden"
            onChange={e => {
              handleUploadEvidence(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>上傳現場照片/佐證</span>
          </button>
          {evidenceFiles.map((f, idx) => (
            <span
              key={f.id || idx}
              className="text-[10px] px-2 py-1 rounded bg-white border border-slate-200 text-slate-700 inline-flex items-center gap-1 max-w-[160px]"
            >
              <ImageIcon className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="truncate">{f.name}</span>
              <button
                type="button"
                onClick={() => setEvidenceFiles(prev => prev.filter((_, i) => i !== idx))}
                className="text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {canApprove && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={e => setAutoApprove(e.target.checked)}
                className="rounded text-indigo-600"
              />
              <span>主管填報直接核准計分</span>
            </label>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] font-bold cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer shadow-2xs"
          >
            {canApprove && autoApprove ? '儲存並計入分數' : '送出待主管審核'}
          </button>
        </div>
      </div>
    </div>
  );
};
