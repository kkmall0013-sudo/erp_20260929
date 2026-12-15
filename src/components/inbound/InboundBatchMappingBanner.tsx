import React from 'react';
import { Plus, Sparkles, X } from 'lucide-react';
import { Project } from '../../types/erp';
import { InternalAsset } from '../../utils/internalAssetStore';
import { UnmappedSiteSummary } from './excelInboundEngine';

interface InboundBatchMappingBannerProps {
  activeGroup: UnmappedSiteSummary | null;
  totalGroups: number;
  projects: Project[];
  internalAssets: InternalAsset[];
  onMapToProject: (unmappedName: string, project: Project) => void;
  onMapToAsset: (unmappedName: string, asset: InternalAsset) => void;
  onQuickCreateProject: (unmappedName: string, sampleRowId: string) => void;
  onDismiss: (unmappedName: string) => void;
}

export const InboundBatchMappingBanner: React.FC<InboundBatchMappingBannerProps> = ({
  activeGroup,
  totalGroups,
  projects,
  internalAssets,
  onMapToProject,
  onMapToAsset,
  onQuickCreateProject,
  onDismiss,
}) => {
  if (!activeGroup) return null;

  const activeProjects = projects.filter(p => !p.isDeleted);

  return (
    <div className="bg-amber-950/85 text-amber-200 border-b border-amber-500/50 px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 animate-in slide-in-from-top-1 duration-150 shadow-md">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold text-[10px] flex items-center gap-1 shadow-xs">
          <Sparkles className="w-3 h-3 text-slate-950" />
          <span>未對應案場校正{totalGroups > 1 ? ` (尚有 ${totalGroups} 組)` : ''}</span>
        </span>
        <span>
          偵測到{' '}
          <strong className="text-white font-mono bg-amber-900/90 px-1.5 py-0.2 rounded border border-amber-600/50">
            {activeGroup.count}
          </strong>{' '}
          筆未對齊案場名稱：【<strong className="text-amber-300 font-bold">{activeGroup.unmappedName}</strong>】
        </span>
        <span className="text-[11px] text-slate-300 hidden lg:inline">
          （可一鍵批次指定為正式工程案場、廠內資產或直接建立新案場）
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-amber-300 font-medium">批次指派為：</span>
        <select
          key={activeGroup.unmappedName}
          onChange={e => {
            const val = e.target.value;
            if (val.startsWith('PRJ::')) {
              const prjId = val.slice(5);
              const prj = activeProjects.find(p => p.id === prjId);
              if (prj) onMapToProject(activeGroup.unmappedName, prj);
            } else if (val.startsWith('AST::')) {
              const astId = val.slice(5);
              const ast = internalAssets.find(a => a.id === astId);
              if (ast) onMapToAsset(activeGroup.unmappedName, ast);
            }
          }}
          defaultValue=""
          className="px-2.5 py-1 bg-slate-900 border border-amber-400/80 rounded text-amber-200 text-xs font-bold outline-none cursor-pointer hover:border-amber-300 transition-colors shadow-xs max-w-[300px]"
        >
          <option value="" disabled>
            請選擇對應工程案場或廠內資產...
          </option>
          {activeProjects.length > 0 && (
            <optgroup label="🏗️ 對應至現有工程案場">
              {activeProjects.map(p => (
                <option key={p.id} value={`PRJ::${p.id}`}>
                  {p.name} ({p.projectCode})
                </option>
              ))}
            </optgroup>
          )}
          {internalAssets.length > 0 && (
            <optgroup label="🚚 對應至廠內資產 / 車輛 / 備料">
              {internalAssets.map(a => (
                <option key={a.id} value={`AST::${a.id}`}>
                  {a.categoryLabel} {a.name} ({a.code})
                </option>
              ))}
            </optgroup>
          )}
        </select>

        <button
          type="button"
          onClick={() =>
            onQuickCreateProject(activeGroup.unmappedName, activeGroup.sampleRowIds[0] || '')
          }
          className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors shadow-xs"
          title="將此名稱建檔為正式工程案場，並自動套用到所有同名稱列"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>建為新案場</span>
        </button>

        <button
          type="button"
          onClick={() => onDismiss(activeGroup.unmappedName)}
          className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition-colors cursor-pointer"
          title="略過此名稱提醒"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
