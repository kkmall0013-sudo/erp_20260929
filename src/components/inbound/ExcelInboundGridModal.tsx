// src/components/inbound/ExcelInboundGridModal.tsx
// 📊 Excel 試算表極速進貨打單工作台 (Excel-Style Inbound Data Grid)
// 純粹現場進貨點收 · 支援仿 Excel 鍵盤快速連續鍵入 · 專屬 CSV 匯出匯入 · 完整多草稿暫存切換 (草稿1/草稿2/草稿轉正) · 存檔自動清空防呆

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  FileSpreadsheet,
  Plus,
  Trash2,
  Copy,
  Download,
  Upload,
  CheckCircle2,
  Sparkles,
  Building2,
  Package,
  Save,
  X,
  ChevronDown,
  FolderOpen,
  RotateCcw,
  FileCheck,
  Truck,
  ArrowDown,
  Bot
} from 'lucide-react';
import { Company, Project, BusinessPartner, Item, InboundReceipt } from '../../types/erp';
import { InternalAssetManagerModal } from '../widgets/InternalAssetManagerModal';
import { InternalAsset, loadStoredInternalAssets, saveStoredInternalAssets } from '../../utils/internalAssetStore';
import {
  ExcelGridRow,
  InboundSpeedDraft,
  CanonicalRule,
  loadStoredSpeedDrafts,
  saveStoredSpeedDrafts,
  detectSpecInItemName,
  resolveSiteOrAsset,
  validateVendorName,
  buildHistoricalItemMemory,
  parseCsvRowsToGrid,
  exportGridRowsCsv,
  summarizeUnmappedGridSites
} from './excelInboundEngine';
import {
  FillDownField,
  FillDownMode,
  GridCommitValidationResult,
  commitGridRowsToReceipts,
  fillDownColumnValues,
  mapReceiptToExcelRows,
  saveGridAsDraftToDb,
  validateGridRowsForCommit
} from './excelInboundGridActions';
import { InboundBatchMappingBanner } from './InboundBatchMappingBanner';
import { InboundDraftDrawer } from './InboundDraftDrawer';
import { InboundGridDropdown, ActiveDropdownState } from './InboundGridDropdown';
import { InboundQuickCreateModal, QuickCreateRequest } from './InboundQuickCreateModal';
import { ConfirmDialogModal } from '../widgets/ConfirmDialogModal';
import { computeFloatingPopoverCoords } from '../../utils/floatingPopover';
import { readFileAsText } from '../../utils/fileIO';
import {
  getAllCompanies,
  getAllProjects,
  getAllBusinessPartners,
  getAllItems,
  getAllInboundReceipts,
  deleteInboundReceipt,
  isAutoDeliveryNote
} from '../../db/sqlite';

// 向下相容匯出
export type { ExcelGridRow, InboundSpeedDraft };
export { loadStoredSpeedDrafts, saveStoredSpeedDrafts };
export * from '../../utils/internalAssetStore';

interface ExcelInboundGridModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  triggerToast: (msg: string, type?: 'success' | 'warn' | 'error') => void;
  currentUserFullName?: string;
  canApprove?: boolean;
  initialDraftToLoad?: InboundReceipt | null;
  onClearInitialDraft?: () => void;
}

export const ExcelInboundGridModal: React.FC<ExcelInboundGridModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  triggerToast,
  currentUserFullName = '現場工程師',
  canApprove: _canApprove = true,
  initialDraftToLoad,
  onClearInitialDraft
}) => {
  // 主檔資料庫列表
  const [companies, setCompanies] = useState<Company[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [vendors, setVendors] = useState<BusinessPartner[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [internalAssets, setInternalAssets] = useState<InternalAsset[]>(loadStoredInternalAssets);

  // 表格全域預設設定
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [defaultDate, setDefaultDate] = useState<string>(todayStr);
  const [defaultCompanyId, setDefaultCompanyId] = useState<string>('UNASSIGNED');
  const [autoPostDirectly, setAutoPostDirectly] = useState<boolean>(true);
  const [gridRows, setGridRows] = useState<ExcelGridRow[]>([]);

  // 📋 多草稿管理系統狀態
  const [drafts, setDrafts] = useState<InboundSpeedDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [activeDraftTitle, setActiveDraftTitle] = useState<string>('');
  const [isDraftDrawerOpen, setIsDraftDrawerOpen] = useState<boolean>(false);

  // ⚡ 子彈窗狀態
  const [quickCreateRequest, setQuickCreateRequest] = useState<QuickCreateRequest | null>(null);
  const [isAssetManagerOpen, setIsAssetManagerOpen] = useState<boolean>(false);
  const [activeDropdown, setActiveDropdown] = useState<ActiveDropdownState | null>(null);

  // 📥 匯入／登打未知歸屬批次校正與過帳前防呆確認狀態
  const [dismissedUnmappedNames, setDismissedUnmappedNames] = useState<string[]>([]);
  const [commitValidationDialog, setCommitValidationDialog] = useState<{
    mode: 'BLOCKING_MASTER_DATA' | 'CONFIRM_UNMAPPED_SITES';
    validation: GridCommitValidationResult;
    validRows: ExcelGridRow[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const reloadMasterData = () => {
    setCompanies(getAllCompanies().filter(c => !c.isDeleted && c.entityType !== 'GROUP'));
    setProjects(getAllProjects());
    const bps = getAllBusinessPartners().filter(b => !b.isDeleted);
    setVendors(bps.filter(b => b.isVendor || b.type === 'VENDOR' || b.type === 'BOTH'));
    setItems(getAllItems());
    setInternalAssets(loadStoredInternalAssets());
  };

  const createBlankRow = (seq: number): ExcelGridRow => ({
    id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    seq,
    receivedDate: defaultDate,
    vendorInputName: '',
    matchedVendorId: undefined,
    vendorStatus: 'AMBIGUOUS',
    siteInputName: '',
    matchedProjectId: undefined,
    projectCodeSnapshot: undefined,
    projectStatus: 'AMBIGUOUS',
    itemName: '',
    spec: '',
    unit: '包',
    quantity: 1,
    unitPrice: 0,
    deliveryNoteNumber: '',
    splitGroupTag: '',
    billingOwnership: 'SELF',
    notes: ''
  });

  const generateInitialRows = (count: number): ExcelGridRow[] => {
    const rows: ExcelGridRow[] = [];
    for (let i = 1; i <= count; i++) rows.push(createBlankRow(i));
    setGridRows(rows);
    return rows;
  };

  const mapReceiptToRows = (dr: InboundReceipt): ExcelGridRow[] => {
    const mapped = mapReceiptToExcelRows(dr, defaultDate, projects, internalAssets);
    return mapped.length > 0 ? mapped : [createBlankRow(1)];
  };

  const reloadDraftsList = () => {
    const stored = loadStoredSpeedDrafts();
    try {
      const draftReceipts = getAllInboundReceipts().filter(r => r.status === 'DRAFT');
      const mergedDrafts = [...stored];
      for (const dr of draftReceipts) {
        if (!mergedDrafts.find(d => d.dbReceiptId === dr.id || d.id === dr.id)) {
          const rows = mapReceiptToRows(dr);
          mergedDrafts.push({
            id: dr.id,
            title: `草稿: ${dr.receiptNumber} (${dr.projectNameSnapshot || '未定案場'} · ${dr.vendorNameSnapshot || '未定廠商'})`,
            createdAt: dr.createdAt,
            updatedAt: dr.updatedAt,
            defaultDate: dr.receivedDate || defaultDate,
            companyId: dr.companyId || 'UNASSIGNED',
            rows,
            totalAmount: Number(dr.totalAmount) || 0,
            itemCount: (dr.items || []).length,
            primaryProjectName: dr.projectNameSnapshot,
            primaryVendorName: dr.vendorNameSnapshot,
            dbReceiptId: dr.id
          });
        }
      }
      setDrafts(mergedDrafts);
      saveStoredSpeedDrafts(mergedDrafts);
    } catch (e) {
      console.warn('載入草稿清單警示:', e);
      setDrafts(stored);
    }
  };

  useEffect(() => {
    if (isOpen) {
      reloadMasterData();
      reloadDraftsList();
      if (initialDraftToLoad) {
        setGridRows(mapReceiptToRows(initialDraftToLoad));
        setDefaultCompanyId(initialDraftToLoad.companyId || 'UNASSIGNED');
        setActiveDraftId(initialDraftToLoad.id);
        setActiveDraftTitle(
          `草稿: ${initialDraftToLoad.projectNameSnapshot || '未定案場'} · ${initialDraftToLoad.vendorNameSnapshot || '未定廠商'}`
        );
        if (onClearInitialDraft) onClearInitialDraft();
      } else if (gridRows.length === 0) {
        setDefaultCompanyId('UNASSIGNED');
        generateInitialRows(5);
      }
    }
  }, [isOpen, initialDraftToLoad]);

  const unmappedSiteGroups = useMemo(
    () => summarizeUnmappedGridSites(gridRows, dismissedUnmappedNames),
    [gridRows, dismissedUnmappedNames]
  );

  // 建立歷史進貨自適應記憶索引
  const historicalMemory = useMemo(() => {
    try {
      return buildHistoricalItemMemory(getAllInboundReceipts());
    } catch (e) {
      console.warn('建立歷史進貨自適應記憶失敗:', e);
      return { vendorMap: new Map(), globalItemSpecs: new Map() };
    }
  }, [isOpen, gridRows.length]);

  // 全局推薦下拉定位（複用共用 computeFloatingPopoverCoords）
  const openDropdown = (target: HTMLElement, rowId: string, field: 'site' | 'vendor' | 'item' | 'spec') => {
    const td = (target.closest('td') || target) as HTMLElement;
    setActiveDropdown({
      rowId,
      field,
      rect: computeFloatingPopoverCoords(td, {
        estimatedHeight: 300,
        minWidth: 360,
        viewportMargin: 16,
        gap: 4
      })
    });
  };

  // 儲存格操作
  const handleCellChange = (rowId: string, field: keyof ExcelGridRow, value: any) => {
    setGridRows(prev =>
      prev.map(row => {
        if (row.id !== rowId) return row;
        const updated = { ...row, [field]: value };
        if (field === 'siteInputName') {
          const resolved = resolveSiteOrAsset(String(value), projects, internalAssets);
          updated.projectStatus = resolved.status;
          updated.matchedProjectId =
            resolved.matchedProjectId || (resolved.status === 'INTERNAL_ASSET' ? 'PRJ-INTERNAL' : undefined);
          updated.projectCodeSnapshot = resolved.finalCode;
        }
        if (field === 'vendorInputName') {
          const check = validateVendorName(String(value), vendors);
          updated.vendorStatus = check.status;
          updated.matchedVendorId = check.matchedVen?.id;
        }
        return updated;
      })
    );
  };

  const handleNormalizeSiteCell = (rowId: string) => {
    setGridRows(prev =>
      prev.map(row => {
        if (row.id !== rowId) return row;
        const res = resolveSiteOrAsset(row.siteInputName, projects, internalAssets);
        if (res.status === 'INTERNAL_ASSET' && res.matchedAsset) {
          return {
            ...row,
            siteInputName: res.matchedAsset.name,
            matchedProjectId: 'PRJ-INTERNAL',
            projectCodeSnapshot: res.matchedAsset.code,
            projectStatus: 'INTERNAL_ASSET'
          };
        }
        if (res.status === 'MATCHED' && res.matchedProjectId) {
          return {
            ...row,
            siteInputName: res.finalName,
            matchedProjectId: res.matchedProjectId,
            projectCodeSnapshot: res.finalCode,
            projectStatus: 'MATCHED'
          };
        }
        return row;
      })
    );
  };

  const handleNormalizeVendorCell = (rowId: string) => {
    setGridRows(prev =>
      prev.map(row => {
        if (row.id !== rowId) return row;
        const res = validateVendorName(row.vendorInputName, vendors);
        if (res.status === 'MATCHED' && res.matchedVen) {
          return {
            ...row,
            vendorInputName: res.matchedVen.name,
            matchedVendorId: res.matchedVen.id,
            vendorStatus: 'MATCHED'
          };
        }
        return row;
      })
    );
  };

  // 下拉選單帶入回呼
  const handleSelectProject = (rowId: string, prj: Project) => {
    setGridRows(prev =>
      prev.map(r =>
        r.id === rowId
          ? { ...r, siteInputName: prj.name, matchedProjectId: prj.id, projectCodeSnapshot: prj.projectCode, projectStatus: 'MATCHED' }
          : r
      )
    );
    setActiveDropdown(null);
  };

  const handleSelectInternalAsset = (rowId: string, asset: InternalAsset | string) => {
    const isObj = typeof asset === 'object';
    const name = isObj ? asset.name : asset;
    const code = isObj ? asset.code : '廠內自用';
    setGridRows(prev =>
      prev.map(r =>
        r.id === rowId
          ? { ...r, siteInputName: name, matchedProjectId: 'PRJ-INTERNAL', projectCodeSnapshot: code, projectStatus: 'INTERNAL_ASSET' }
          : r
      )
    );
    setActiveDropdown(null);
  };

  const handleQuickCreateAsset = (rowId: string, inputName: string) => {
    const trimmed = inputName.trim();
    if (!trimmed) return;
    const isVeh = Boolean(trimmed.match(/[A-Z0-9]{2,4}-[A-Z0-9]{2,4}/i)) || trimmed.includes('車');
    const isStock = trimmed.includes('庫存') || trimmed.includes('備料') || trimmed.includes('倉庫');
    const newAsset: InternalAsset = {
      id: `asset-${Date.now()}`,
      code: isVeh ? `VEH-${Date.now().toString().slice(-3)}` : isStock ? `STOCK-${Date.now().toString().slice(-3)}` : `FAC-${Date.now().toString().slice(-3)}`,
      name: trimmed,
      assetCategory: isVeh ? 'MOVABLE' : isStock ? 'INVENTORY' : 'REAL_ESTATE',
      type: isVeh ? 'VEHICLE' : isStock ? 'CENTRAL_STOCK' : 'FACILITY',
      categoryLabel: isVeh ? '🚚 廠內車輛' : '🏠 廠區修繕',
      aliases: [trimmed],
      createdAt: new Date().toISOString().slice(0, 10)
    };
    const updated = [newAsset, ...internalAssets];
    setInternalAssets(updated);
    saveStoredInternalAssets(updated);
    setGridRows(prev =>
      prev.map(r =>
        r.id === rowId
          ? { ...r, siteInputName: newAsset.name, projectCodeSnapshot: newAsset.code, projectStatus: 'INTERNAL_ASSET' }
          : r
      )
    );
    triggerToast(`已就地建立「${trimmed}」並自動回填至本列！`, 'success');
    setActiveDropdown(null);
  };

  const handleBatchMapToProject = (unmappedName: string, targetProject: Project) => {
    const cleanUnmapped = unmappedName.trim();
    if (!cleanUnmapped) return;

    setGridRows(prev =>
      prev.map(r =>
        r.siteInputName.trim().toLowerCase() === cleanUnmapped.toLowerCase()
          ? {
              ...r,
              siteInputName: targetProject.name,
              matchedProjectId: targetProject.id,
              projectCodeSnapshot: targetProject.projectCode,
              projectStatus: 'MATCHED'
            }
          : r
      )
    );

    triggerToast(`🏗️ 批次對應成功！已將「${cleanUnmapped}」全面指定為【${targetProject.name}】`, 'success');
  };

  const handleBatchMapToAsset = (unmappedName: string, targetAsset: InternalAsset) => {
    const cleanUnmapped = unmappedName.trim();
    if (!cleanUnmapped) return;

    setGridRows(prev =>
      prev.map(r =>
        r.siteInputName.trim().toLowerCase() === cleanUnmapped.toLowerCase()
          ? {
              ...r,
              siteInputName: targetAsset.name,
              matchedProjectId: 'PRJ-INTERNAL',
              projectCodeSnapshot: targetAsset.code,
              projectStatus: 'INTERNAL_ASSET'
            }
          : r
      )
    );

    if (!targetAsset.aliases.map(a => a.toLowerCase()).includes(cleanUnmapped.toLowerCase())) {
      const updated = internalAssets.map(a =>
        a.id === targetAsset.id ? { ...a, aliases: [...a.aliases, cleanUnmapped] } : a
      );
      setInternalAssets(updated);
      saveStoredInternalAssets(updated);
    }

    triggerToast(`⚡ 批次校正成功！已將「${cleanUnmapped}」全面對齊為【${targetAsset.name}】，系統已自動記住別名！`, 'success');
  };

  const handleSelectVendor = (rowId: string, ven: BusinessPartner) => {
    setGridRows(prev =>
      prev.map(r =>
        r.id === rowId ? { ...r, vendorInputName: ven.name, matchedVendorId: ven.id, vendorStatus: 'MATCHED' } : r
      )
    );
    setActiveDropdown(null);
  };

  const handleSelectItem = (rowId: string, itemName: string, unit?: string, unitPrice?: number, suggestedSpec?: string) => {
    setGridRows(prev =>
      prev.map(r =>
        r.id === rowId
          ? {
              ...r,
              itemName,
              unit: unit || r.unit,
              unitPrice: unitPrice !== undefined && unitPrice > 0 ? unitPrice : r.unitPrice,
              spec: !r.spec && suggestedSpec ? suggestedSpec : r.spec
            }
          : r
      )
    );
    setActiveDropdown(null);
  };

  const handleApplySpecDetachment = (rowId: string, cleanedName: string, extractedSpec: string) => {
    setGridRows(prev => prev.map(r => (r.id === rowId ? { ...r, itemName: cleanedName, spec: extractedSpec } : r)));
    triggerToast(`已自動拆分：品名【${cleanedName}】+ 規格【${extractedSpec}】`, 'success');
  };

  const handleApplyCanonicalItem = (rowId: string, rule: CanonicalRule) => {
    setGridRows(prev =>
      prev.map(r =>
        r.id === rowId
          ? {
              ...r,
              itemName: rule.canonicalName,
              unit: rule.defaultUnit || r.unit,
              spec: !r.spec && rule.suggestedSpec ? rule.suggestedSpec : r.spec
            }
          : r
      )
    );
    triggerToast(`已採用公司標準品名【${rule.canonicalName}】！`, 'success');
  };

  const handleSelectSpec = (rowId: string, specVal: string) => {
    setGridRows(prev => prev.map(r => (r.id === rowId ? { ...r, spec: specVal } : r)));
    setActiveDropdown(null);
  };

  // 列增刪與複製
  const handleAddRows = (count: number = 1) => {
    setGridRows(prev => {
      const nextSeq = prev.length + 1;
      const added: ExcelGridRow[] = [];
      for (let i = 0; i < count; i++) added.push(createBlankRow(nextSeq + i));
      return [...prev, ...added];
    });
  };

  const handleDuplicateRow = (rowId: string) => {
    setGridRows(prev => {
      const idx = prev.findIndex(r => r.id === rowId);
      if (idx === -1) return prev;
      const cloned: ExcelGridRow = {
        ...prev[idx],
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        seq: prev.length + 1
      };
      const copy = [...prev];
      copy.splice(idx + 1, 0, cloned);
      return copy.map((r, i) => ({ ...r, seq: i + 1 }));
    });
    triggerToast('已複製選定列資料', 'success');
  };

  const handleDeleteRow = (rowId: string) => {
    if (gridRows.length <= 1) {
      triggerToast('至少保留一筆資料列', 'warn');
      return;
    }
    setGridRows(prev => {
      if (prev.length <= 1) return prev;
      return prev.filter(r => r.id !== rowId).map((r, i) => ({ ...r, seq: i + 1 }));
    });
  };

  const handleClearAllRows = () => {
    generateInitialRows(5);
    setDefaultCompanyId('UNASSIGNED');
    setActiveDraftId(null);
    setActiveDraftTitle('');
    setDismissedUnmappedNames([]);
    setActiveDropdown(null);
    triggerToast('已清空目前表格，並重設為 5 筆空白輸入列', 'success');
  };

  // 匯出 / 匯入 CSV
  const handleExportCsv = () => {
    try {
      exportGridRowsCsv(gridRows);
      triggerToast('🖨️ 已成功匯出標準 CSV 試算表（Excel 直接開不亂碼）！', 'success');
    } catch (err: any) {
      triggerToast('匯出失敗: ' + err.message, 'error');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await readFileAsText(file, 'utf-8');
      if (!text) return;
      const result = parseCsvRowsToGrid({ rawText: text, defaultDate, projects, vendors, internalAssets });
      if (result.errorMsg) {
        triggerToast(result.errorMsg, 'warn');
        return;
      }
      setDismissedUnmappedNames([]);
      setGridRows(result.rows);
      const unmatchedCount = result.rows.filter(r => r.projectStatus === 'NEW' || r.projectStatus === 'AMBIGUOUS').length;
      triggerToast(
        unmatchedCount > 0
          ? `📥 已匯入 ${result.rows.length} 筆進貨資料（其中 ${unmatchedCount} 筆案場待確認對齊，請見上方校正條）`
          : `🎉 成功匯入 ${result.rows.length} 筆進貨資料！案場與廠商已自動智慧辨識對齊！`,
        unmatchedCount > 0 ? 'warn' : 'success'
      );
    } catch (err) {
      triggerToast('❌ 讀取 CSV 失敗：' + (err as Error).message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  // ⬇ 仿 Excel 向下填滿欄位（Ctrl+D 或點選向下鈕）
  const handleFillDown = (rowIndex: number, field: FillDownField, mode: FillDownMode = 'ALL_BELOW') => {
    const labelMap: Record<FillDownField, string> = {
      deliveryNoteNumber: '送貨單號',
      siteInputName: '案場歸屬',
      vendorInputName: '廠商名稱',
      receivedDate: '進貨日',
    };
    const { nextRows, filledCount } = fillDownColumnValues(gridRows, rowIndex, field, mode);
    if (filledCount === 0) {
      triggerToast(`下方已無可填入之「${labelMap[field]}」目標列`, 'warn');
      return;
    }
    setGridRows(nextRows);
    triggerToast(`⬇ 已將第 ${rowIndex + 1} 列【${labelMap[field]}】向下填滿 ${filledCount} 列`, 'success');
  };

  const handleCellFillShortcut = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    field: FillDownField
  ) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      handleFillDown(rowIndex, field, e.shiftKey ? 'BLANKS_BELOW' : 'ALL_BELOW');
    }
  };

  // 草稿暫存 / 載入 / 刪除
  const handleSaveAsDraft = (options: { clearAfter: boolean; customTitle?: string }) => {
    const validRows = gridRows.filter(r => r.itemName.trim().length > 0 || r.vendorInputName.trim().length > 0);
    if (validRows.length === 0) {
      triggerToast('請至少填寫一筆進貨品項或廠商名稱，方可存為草稿', 'warn');
      return;
    }

    try {
      const { updatedDraft, dbReceiptId } = saveGridAsDraftToDb({
        gridRows,
        validRows,
        defaultDate,
        defaultCompanyId,
        currentUserFullName,
        activeDraftId,
        activeDraftTitle,
        customTitle: options.customTitle,
        drafts,
        projects,
        vendors,
        internalAssets,
      });

      const nextDrafts = [updatedDraft, ...drafts.filter(d => d.id !== updatedDraft.id && d.dbReceiptId !== dbReceiptId)];
      setDrafts(nextDrafts);
      saveStoredSpeedDrafts(nextDrafts);

      if (options.clearAfter) {
        setGridRows(generateInitialRows(5));
        setDefaultCompanyId('UNASSIGNED');
        setActiveDraftId(null);
        setActiveDraftTitle('');
        triggerToast(`🎉 已成功儲存【${updatedDraft.title}】！打單工作台已清空，可直接登打下一張單！`, 'success');
      } else {
        setActiveDraftId(updatedDraft.id);
        setActiveDraftTitle(updatedDraft.title);
        triggerToast(`💾 已儲存至【${updatedDraft.title}】！可隨時繼續編輯或在草稿箱切換。`, 'success');
      }

      onSaved();
    } catch (err: any) {
      triggerToast('存為草稿失敗: ' + err.message, 'error');
    }
  };

  const handleLoadDraft = (draft: InboundSpeedDraft) => {
    setGridRows(draft.rows);
    setDefaultCompanyId(draft.companyId || 'UNASSIGNED');
    setActiveDraftId(draft.id);
    setActiveDraftTitle(draft.title);
    setIsDraftDrawerOpen(false);
    triggerToast(`📋 已載入【${draft.title}】！可接續登打或一鍵轉為正式單。`, 'success');
  };

  const handleDeleteDraft = (draftId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const target = drafts.find(d => d.id === draftId);
    if (!target) return;

    if (target.dbReceiptId) {
      try {
        deleteInboundReceipt(target.dbReceiptId);
      } catch (err) {
        console.warn('從資料庫刪除草稿失敗:', err);
      }
    }

    const nextDrafts = drafts.filter(d => d.id !== draftId);
    setDrafts(nextDrafts);
    saveStoredSpeedDrafts(nextDrafts);

    if (activeDraftId === draftId) {
      setGridRows(generateInitialRows(5));
      setDefaultCompanyId('UNASSIGNED');
      setActiveDraftId(null);
      setActiveDraftTitle('');
    }

    triggerToast(`已自草稿箱刪除【${target.title}】`, 'success');
    onSaved();
  };

  const handleClearAndStartNew = () => {
    setGridRows(generateInitialRows(5));
    setDefaultCompanyId('UNASSIGNED');
    setActiveDraftId(null);
    setActiveDraftTitle('');
    setDismissedUnmappedNames([]);
    setActiveDropdown(null);
    setIsDraftDrawerOpen(false);
    triggerToast('打單工作台已清空重置，備妥 5 筆全新空白列！', 'success');
  };

  // 執行正式存入（通過防呆檢查或使用者確認後）
  const executeCommitFormalReceipts = (validRows: ExcelGridRow[]) => {
    try {
      const currentDraft = drafts.find(d => d.id === activeDraftId);
      const existingDbId = currentDraft?.dbReceiptId || (activeDraftId?.startsWith('INB-') ? activeDraftId : undefined);

      const { createdCount, autoGeneratedDnCount } = commitGridRowsToReceipts({
        validRows,
        defaultDate,
        defaultCompanyId,
        currentUserFullName,
        autoPostDirectly,
        existingDbId,
        projects,
        vendors,
        internalAssets,
      });

      if (activeDraftId) {
        const nextDrafts = drafts.filter(d => d.id !== activeDraftId && d.dbReceiptId !== existingDbId);
        setDrafts(nextDrafts);
        saveStoredSpeedDrafts(nextDrafts);
      }

      setGridRows(generateInitialRows(5));
      setDefaultCompanyId('UNASSIGNED');
      setActiveDraftId(null);
      setActiveDraftTitle('');
      setDismissedUnmappedNames([]);
      setCommitValidationDialog(null);
      const autoHint = autoGeneratedDnCount > 0 ? `（含 ${autoGeneratedDnCount} 張無紙本單號自動編列 SYS-AUTO）` : '';
      triggerToast(
        autoPostDirectly
          ? `🎉 成功儲存並正式過帳 ${createdCount} 筆現場進貨簽收單${autoHint}！直入案場累計成本！`
          : `💾 已儲存 ${createdCount} 筆現場草稿單，待主任覆核簽收。`,
        'success'
      );
      onSaved();
      onClose();
    } catch (e: any) {
      triggerToast('儲存失敗: ' + e.message, 'error');
    }
  };

  // 審核存入正式單（過帳前主檔完整性與未對應案場防呆檢查）
  const handleCommitFormalReceipts = () => {
    const validRows = gridRows.filter(r => r.itemName.trim().length > 0 || r.vendorInputName.trim().length > 0);
    if (validRows.length === 0) {
      triggerToast('請至少填寫一筆進貨品項或廠商名稱，方可審核存入', 'warn');
      return;
    }

    if (autoPostDirectly) {
      const validation = validateGridRowsForCommit(validRows);
      if (validation.missingVendorRows.length > 0 || validation.missingSiteRows.length > 0) {
        setCommitValidationDialog({
          mode: 'BLOCKING_MASTER_DATA',
          validation,
          validRows,
        });
        return;
      }
      if (validation.unmatchedSiteGroups.length > 0) {
        setCommitValidationDialog({
          mode: 'CONFIRM_UNMAPPED_SITES',
          validation,
          validRows,
        });
        return;
      }
    }

    executeCommitFormalReceipts(validRows);
  };

  const summaryStats = useMemo(() => {
    let selfSubtotal = 0;
    let partnerDirectSubtotal = 0;
    for (const r of gridRows) {
      const lineTotal = (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0);
      if (r.billingOwnership === 'PARTNER_DIRECT') {
        partnerDirectSubtotal += lineTotal;
      } else {
        selfSubtotal += lineTotal;
      }
    }
    const filledCount = gridRows.filter(r => r.itemName.trim() || r.vendorInputName.trim()).length;
    return {
      subtotal: selfSubtotal,
      partnerDirectSubtotal,
      filledCount,
      totalRows: gridRows.length,
    };
  }, [gridRows]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs flex flex-col justify-between overflow-hidden animate-in fade-in duration-200">
      {/* 頂部導航與功能列 */}
      <div className="bg-slate-900 text-white border-b border-slate-800 px-5 py-3 flex items-center justify-between shadow-md shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-600 rounded-lg text-white shadow-xs">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold tracking-tight">仿 Excel 極速進貨打單工作台</h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/30 text-indigo-300 border border-indigo-400/30">
                純粹現場進貨模式
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              專責物料現場簽收與數量單價登打 · 去除會計發票雜訊 · 支援 CSV 匯出匯入與案場廠商智慧檢驗建檔
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsDraftDrawerOpen(!isDraftDrawerOpen)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border ${
              isDraftDrawerOpen
                ? 'bg-amber-500 text-slate-900 border-amber-400 shadow-sm'
                : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-400/40'
            }`}
            title="查看所有暫存中的現場草稿單，支援多張草稿隨意切換、接續登打與一鍵正式入庫"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>📋 暫存草稿箱</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black ${
                isDraftDrawerOpen ? 'bg-slate-900 text-amber-300' : 'bg-amber-400 text-slate-900'
              }`}
            >
              {drafts.length}
            </span>
          </button>

          <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept=".csv,.txt" className="hidden" />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors cursor-pointer"
            title="匯入 CSV 試算表（自動依數量與單價重算金額，完美相容各版 CSV）"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-400" />
            <span>匯入 CSV 試算表</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors cursor-pointer"
            title="匯出標準 CSV 試算表 (Excel 直接開不亂碼，欄位純粹現場化)"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>匯出 CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAssetManagerOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors cursor-pointer"
            title="維護公務車換車、老舊報廢、重型機具與常備庫存別名"
          >
            <Truck className="w-3.5 h-3.5 text-blue-400" />
            <span>🚚 廠內資產維護</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer ml-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 草稿抽屜與作業狀態條 */}
      <InboundDraftDrawer
        isOpen={isDraftDrawerOpen}
        onCloseDrawer={() => setIsDraftDrawerOpen(false)}
        drafts={drafts}
        activeDraftId={activeDraftId}
        activeDraftTitle={activeDraftTitle}
        filledCount={summaryStats.filledCount}
        subtotal={summaryStats.subtotal}
        onLoadDraft={handleLoadDraft}
        onDeleteDraft={handleDeleteDraft}
        onSaveAsDraft={handleSaveAsDraft}
        onClearAndStartNew={handleClearAndStartNew}
      />

      {/* 匯入／登打未知歸屬批次校正看板 */}
      <InboundBatchMappingBanner
        activeGroup={unmappedSiteGroups[0] || null}
        totalGroups={unmappedSiteGroups.length}
        projects={projects}
        internalAssets={internalAssets}
        onMapToProject={handleBatchMapToProject}
        onMapToAsset={handleBatchMapToAsset}
        onQuickCreateProject={(unmappedName, sampleRowId) =>
          setQuickCreateRequest({ type: 'PROJECT', rowId: sampleRowId, initialName: unmappedName })
        }
        onDismiss={name => setDismissedUnmappedNames(prev => [...prev, name])}
      />

      {/* 批次工具列 */}
      <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-4 text-slate-700">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">新列預設進貨日:</span>
            <input
              type="date"
              value={defaultDate}
              onChange={e => setDefaultDate(e.target.value)}
              className="px-2 py-1 bg-white border border-slate-300 rounded font-mono text-xs focus:ring-1 focus:ring-indigo-500 outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">開票／歸屬公司 (選填):</span>
            <select
              value={defaultCompanyId}
              onChange={e => setDefaultCompanyId(e.target.value)}
              className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold text-slate-800 focus:ring-1 focus:ring-indigo-500 outline-none max-w-[260px]"
            >
              <option value="UNASSIGNED">⏳ 尚未指定（待確認或由會計對帳決定）</option>
              {companies.map(c => (
                <option key={c.id} value={c.id}>
                  {c.shortName || c.name} {c.taxId ? `(${c.taxId})` : ''}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoPostDirectly}
              onChange={e => setAutoPostDirectly(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="font-semibold">審核存入時正式過帳 (直入案場累計成本)</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleAddRows(1)}
            className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-indigo-600" />
            <span>加 1 列</span>
          </button>
          <button
            type="button"
            onClick={() => handleAddRows(5)}
            className="px-2.5 py-1 rounded bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-indigo-600" />
            <span>加 5 列</span>
          </button>
          <button
            type="button"
            onClick={handleClearAllRows}
            className="px-2.5 py-1 rounded bg-white hover:bg-rose-50 border border-slate-300 text-rose-600 font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors"
            title="一鍵清空目前所有輸入內容，重設為 5 筆空白列"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>清空表格</span>
          </button>
        </div>
      </div>

      {/* 試算表主網格 */}
      <div className="flex-1 overflow-auto bg-slate-100 p-2 sm:p-3">
        <div className="bg-white rounded-xl border border-slate-300 shadow-sm overflow-hidden min-w-[1300px]">
          <table className="w-full table-fixed text-left text-xs border-collapse">
            <thead className="bg-slate-800 text-white sticky top-0 z-20 select-none text-[11px]">
              <tr className="divide-x divide-slate-700">
                <th className="py-2.5 px-1.5 text-center w-[38px] font-bold">序號</th>
                <th className="py-2.5 px-2 text-center w-[112px] font-bold">進貨日</th>
                <th className="py-2.5 px-2 w-[140px] font-bold">
                  <span>廠商名稱</span>
                  <span className="text-[10px] text-slate-400 block font-normal truncate">Ctrl+D/⬇向下填滿</span>
                </th>
                <th className="py-2.5 px-2 w-[180px] font-bold">
                  <span>個案用料 / 案場</span>
                  <span className="text-[10px] text-slate-400 block font-normal truncate">每列獨立 · ⬇向下填滿</span>
                </th>
                <th className="py-2.5 px-2 w-[124px] font-bold">品名 (料件)</th>
                <th className="py-2.5 px-2 w-[92px] font-bold">規格</th>
                <th className="py-2.5 px-1.5 text-center w-[48px] font-bold">單位</th>
                <th className="py-2.5 px-3 text-right w-[112px] font-bold">數量</th>
                <th className="py-2.5 px-3 text-right w-[116px] font-bold">單價</th>
                <th className="py-2.5 px-3 text-right w-[116px] font-bold bg-slate-900 text-emerald-400">金額 (小計)</th>
                <th className="py-2.5 px-2 w-[104px] font-bold" title="留空正式簽收時自動編列 SYS-AUTO">
                  <span>送貨單號</span>
                  <span className="text-[10px] text-slate-400 block font-normal truncate">留空自編</span>
                </th>
                <th className="py-2.5 px-2 w-[84px] font-bold">備註</th>
                <th className="py-2.5 px-1.5 text-center w-[54px] font-bold">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {gridRows.map((row, rowIndex) => {
                const lineTotal = (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0);
                const cellDetectedSpec = detectSpecInItemName(row.itemName);
                const isPartnerDirect = row.billingOwnership === 'PARTNER_DIRECT';
                const isAutoDn = isAutoDeliveryNote(row.deliveryNoteNumber);

                return (
                  <tr
                    key={row.id}
                    className={`transition-colors divide-x divide-slate-200 group ${
                      isPartnerDirect ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-indigo-50/40'
                    }`}
                  >
                    <td className="py-1.5 px-1.5 text-center font-mono font-bold text-slate-500 bg-slate-50/70">{row.seq}</td>
                    <td className="p-1">
                      <input
                        type="date"
                        value={row.receivedDate}
                        onKeyDown={e => handleCellFillShortcut(e, rowIndex, 'receivedDate')}
                        onChange={e => handleCellChange(row.id, 'receivedDate', e.target.value)}
                        className="w-full min-w-0 px-1 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded font-mono text-xs outline-none transition-colors"
                      />
                    </td>

                    {/* 廠商 */}
                    <td className="p-1 relative" data-dropdown-trigger>
                      <div className="flex items-center gap-0.5 min-w-0">
                        <input
                          type="text"
                          placeholder="輸入廠商或拉選"
                          title={row.vendorInputName}
                          value={row.vendorInputName}
                          onFocus={e => openDropdown(e.currentTarget, row.id, 'vendor')}
                          onClick={e => openDropdown(e.currentTarget, row.id, 'vendor')}
                          onBlur={() => handleNormalizeVendorCell(row.id)}
                          onKeyDown={e => handleCellFillShortcut(e, rowIndex, 'vendorInputName')}
                          onChange={e => {
                            handleCellChange(row.id, 'vendorInputName', e.target.value);
                            openDropdown(e.currentTarget, row.id, 'vendor');
                          }}
                          className="flex-1 min-w-0 px-1.5 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded text-xs font-semibold text-slate-900 outline-none transition-colors"
                        />
                        {rowIndex < gridRows.length - 1 && row.vendorInputName.trim() && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={e => {
                              e.stopPropagation();
                              handleFillDown(rowIndex, 'vendorInputName', e.shiftKey ? 'BLANKS_BELOW' : 'ALL_BELOW');
                            }}
                            className="p-0.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 opacity-50 group-hover:opacity-100 cursor-pointer shrink-0"
                            title="向下填滿廠商名稱 (Shift+點擊僅填空白列；Ctrl+D 快捷鍵)"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={e => {
                            e.stopPropagation();
                            if (activeDropdown?.rowId === row.id && activeDropdown?.field === 'vendor') setActiveDropdown(null);
                            else openDropdown(e.currentTarget, row.id, 'vendor');
                          }}
                          className="p-0.5 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
                          title="下拉查看所有合作廠商清單"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        {row.vendorStatus === 'MATCHED' && (
                          <span
                            title="已匹配既有合作廠商"
                            className="p-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0 flex items-center"
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          </span>
                        )}
                        {row.vendorStatus === 'NEW' && row.vendorInputName.trim() && (
                          <button
                            type="button"
                            onClick={() =>
                              setQuickCreateRequest({ type: 'VENDOR', rowId: row.id, initialName: row.vendorInputName })
                            }
                            title="未建檔新廠商，點擊快速建檔"
                            className="px-1 py-0.5 rounded bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-[10px] font-bold shrink-0 flex items-center gap-0.5 cursor-pointer"
                          >
                            <Sparkles className="w-2.5 h-2.5 text-purple-600" />
                            <span>新</span>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* 案場 */}
                    <td className="p-1 relative" data-dropdown-trigger>
                      <div className="flex items-center gap-0.5 min-w-0">
                        <div className="flex-1 flex items-center min-w-0">
                          <input
                            type="text"
                            placeholder="輸入案場或廠內自用"
                            title={row.siteInputName}
                            value={row.siteInputName}
                            onFocus={e => openDropdown(e.currentTarget, row.id, 'site')}
                            onClick={e => openDropdown(e.currentTarget, row.id, 'site')}
                            onBlur={() => handleNormalizeSiteCell(row.id)}
                            onKeyDown={e => handleCellFillShortcut(e, rowIndex, 'siteInputName')}
                            onChange={e => {
                              handleCellChange(row.id, 'siteInputName', e.target.value);
                              openDropdown(e.currentTarget, row.id, 'site');
                            }}
                            className="w-full min-w-0 px-1.5 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded text-xs font-semibold text-slate-900 outline-none transition-colors"
                          />
                          {rowIndex < gridRows.length - 1 && row.siteInputName.trim() && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={e => {
                                e.stopPropagation();
                                handleFillDown(rowIndex, 'siteInputName', e.shiftKey ? 'BLANKS_BELOW' : 'ALL_BELOW');
                              }}
                              className="p-0.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 opacity-50 group-hover:opacity-100 cursor-pointer shrink-0"
                              title="向下填滿案場 (Shift+點擊僅填空白列；Ctrl+D 快捷鍵)"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={e => {
                              e.stopPropagation();
                              if (activeDropdown?.rowId === row.id && activeDropdown?.field === 'site') setActiveDropdown(null);
                              else openDropdown(e.currentTarget, row.id, 'site');
                            }}
                            className="p-0.5 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
                            title="下拉查看工程案場或廠內車輛維運標籤"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {row.projectStatus === 'MATCHED' && (
                          <span
                            title="已鎖定工程案場"
                            className="px-1 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0 flex items-center gap-0.5"
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>案場</span>
                          </span>
                        )}
                        {row.projectStatus === 'INTERNAL_ASSET' && (
                          <span
                            title="廠內自用 / 車輛維護"
                            className="px-1 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold shrink-0 flex items-center gap-0.5"
                          >
                            <Building2 className="w-3 h-3 text-blue-600" />
                            <span>自用</span>
                          </span>
                        )}
                        {row.projectStatus === 'NEW' && row.siteInputName.trim() && (
                          <button
                            type="button"
                            onClick={() =>
                              setQuickCreateRequest({ type: 'PROJECT', rowId: row.id, initialName: row.siteInputName })
                            }
                            title="未匹配案場，點擊快速建檔"
                            className="px-1 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold shrink-0 flex items-center gap-0.5 cursor-pointer"
                          >
                            <Sparkles className="w-2.5 h-2.5 text-amber-600" />
                            <span>新案場</span>
                          </button>
                        )}
                      </div>
                      {row.projectCodeSnapshot && (
                        <div
                          className={`text-[10px] font-mono font-bold px-1.5 mt-0.5 truncate ${
                            row.projectStatus === 'INTERNAL_ASSET' ? 'text-blue-600' : 'text-indigo-600'
                          }`}
                        >
                          {row.projectStatus === 'INTERNAL_ASSET'
                            ? '類別: 廠內自用 (免建案場)'
                            : `代碼: ${row.projectCodeSnapshot}`}
                        </div>
                      )}
                    </td>

                    {/* 品名 */}
                    <td className="p-1 relative" data-dropdown-trigger>
                      <div className="flex items-center gap-0.5 min-w-0">
                        <input
                          type="text"
                          placeholder="品名/料件"
                          title={row.itemName}
                          value={row.itemName}
                          onFocus={e => openDropdown(e.currentTarget, row.id, 'item')}
                          onClick={e => openDropdown(e.currentTarget, row.id, 'item')}
                          onChange={e => {
                            handleCellChange(row.id, 'itemName', e.target.value);
                            openDropdown(e.currentTarget, row.id, 'item');
                          }}
                          className="flex-1 min-w-0 px-1.5 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded text-xs font-bold text-slate-800 outline-none transition-colors"
                        />
                        {cellDetectedSpec && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={e => {
                              e.stopPropagation();
                              handleApplySpecDetachment(row.id, cellDetectedSpec.cleanedItemName, cellDetectedSpec.extractedSpec);
                            }}
                            className="px-1 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-[10px] font-bold shrink-0 flex items-center gap-0.5 cursor-pointer shadow-xs animate-pulse"
                            title={`偵測到規格！點擊一鍵拆分為：品名【${cellDetectedSpec.cleanedItemName}】+ 規格【${cellDetectedSpec.extractedSpec}】`}
                          >
                            <Sparkles className="w-2.5 h-2.5 text-amber-700" />
                            <span>拆規格</span>
                          </button>
                        )}
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={e => {
                            e.stopPropagation();
                            if (activeDropdown?.rowId === row.id && activeDropdown?.field === 'item') setActiveDropdown(null);
                            else openDropdown(e.currentTarget, row.id, 'item');
                          }}
                          className="p-0.5 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
                          title="下拉查看標準物料清單"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        {row.itemName.trim() && (
                          <button
                            type="button"
                            onClick={() =>
                              setQuickCreateRequest({
                                type: 'ITEM',
                                rowId: row.id,
                                initialName: row.itemName,
                                initialUnit: row.unit,
                                initialPrice: row.unitPrice
                              })
                            }
                            className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-indigo-600 rounded hover:bg-indigo-50 cursor-pointer transition-opacity shrink-0"
                            title="將此用料登記至物料庫主檔"
                          >
                            <Package className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </td>

                    {/* 規格 */}
                    <td className="p-1 relative" data-dropdown-trigger>
                      <div className="flex items-center gap-0.5 min-w-0">
                        <input
                          type="text"
                          placeholder="規格"
                          title={row.spec}
                          value={row.spec}
                          onFocus={e => openDropdown(e.currentTarget, row.id, 'spec')}
                          onClick={e => openDropdown(e.currentTarget, row.id, 'spec')}
                          onChange={e => {
                            handleCellChange(row.id, 'spec', e.target.value);
                            openDropdown(e.currentTarget, row.id, 'spec');
                          }}
                          className="flex-1 min-w-0 px-1.5 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded text-xs outline-none transition-colors font-medium text-slate-800"
                        />
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={e => {
                            e.stopPropagation();
                            if (activeDropdown?.rowId === row.id && activeDropdown?.field === 'spec') setActiveDropdown(null);
                            else openDropdown(e.currentTarget, row.id, 'spec');
                          }}
                          className="p-0.5 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer shrink-0"
                          title="下拉查看該品名之常用規格與歷史進貨規格"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="p-1">
                      <input
                        type="text"
                        value={row.unit}
                        onChange={e => handleCellChange(row.id, 'unit', e.target.value)}
                        className="w-full min-w-0 px-1 py-1 text-center bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded text-xs font-medium outline-none transition-colors"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={row.quantity}
                        onChange={e => handleCellChange(row.id, 'quantity', parseFloat(e.target.value) || 0)}
                        className="w-full min-w-0 px-2 py-1 text-right bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded font-mono tabular-nums text-xs font-bold text-slate-800 outline-none transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </td>
                    <td className="p-1">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={row.unitPrice}
                        onChange={e => handleCellChange(row.id, 'unitPrice', parseFloat(e.target.value) || 0)}
                        className="w-full min-w-0 px-2 py-1 text-right bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded font-mono tabular-nums text-xs font-semibold text-slate-800 outline-none transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                    </td>
                    <td className={`py-1 px-3 text-right font-mono tabular-nums font-bold text-xs ${
                      isPartnerDirect ? 'text-amber-700 bg-amber-50/70 line-through decoration-amber-400/70' : 'text-emerald-700 bg-emerald-50/50'
                    }`}>
                      ${lineTotal.toLocaleString()}
                    </td>
                    <td className="p-1">
                      <div className="flex items-center gap-0.5 min-w-0">
                        <input
                          type="text"
                          placeholder="留空自編"
                          title={row.deliveryNoteNumber || '留空正式簽收將自動編列 SYS-AUTO'}
                          value={row.deliveryNoteNumber}
                          onKeyDown={e => handleCellFillShortcut(e, rowIndex, 'deliveryNoteNumber')}
                          onChange={e => handleCellChange(row.id, 'deliveryNoteNumber', e.target.value)}
                          className="flex-1 min-w-0 px-1.5 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded font-mono text-xs text-slate-700 outline-none transition-colors"
                        />
                        {rowIndex < gridRows.length - 1 && row.deliveryNoteNumber.trim() && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={e => {
                              e.stopPropagation();
                              handleFillDown(rowIndex, 'deliveryNoteNumber', e.shiftKey ? 'BLANKS_BELOW' : 'ALL_BELOW');
                            }}
                            className="p-0.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 opacity-50 group-hover:opacity-100 cursor-pointer shrink-0"
                            title="將送貨單號向下填滿各列 (Shift+點擊僅填空白列；Ctrl+D 快捷鍵)"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      {isAutoDn && (
                        <div className="inline-flex items-center gap-0.5 px-1.5 py-0.2 mt-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                          <Bot className="w-2.5 h-2.5" />
                          <span>系統自編</span>
                        </div>
                      )}
                    </td>
                    <td className="p-1">
                      <input
                        type="text"
                        placeholder="備註"
                        title={row.notes}
                        value={row.notes}
                        onChange={e => handleCellChange(row.id, 'notes', e.target.value)}
                        className="w-full min-w-0 px-1.5 py-1 bg-transparent hover:bg-white focus:bg-white border border-transparent focus:border-indigo-500 rounded text-xs text-slate-600 outline-none transition-colors"
                      />
                    </td>
                    <td className="py-1 px-1.5 text-center">
                      <div className="flex items-center justify-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleDuplicateRow(row.id)}
                          className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                          title="複製此列"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(row.id)}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="刪除此列"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 底部摘要列與雙軌存檔按鈕 */}
      <div className="bg-white border-t border-slate-200 px-6 py-3 flex flex-wrap items-center justify-between gap-4 shadow-lg shrink-0">
        <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-500">有效填寫:</span>
            <span className="font-mono font-bold text-slate-800 text-sm">{summaryStats.filledCount} 筆</span>
            <span className="text-slate-400">（總共 {summaryStats.totalRows} 列）</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-500">進貨未稅合計:</span>
            <span className="font-mono font-bold text-emerald-600 text-base">${summaryStats.subtotal.toLocaleString()}</span>
          </div>
          {summaryStats.partnerDirectSubtotal > 0 && (
            <div className="flex items-center gap-1.5 text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-mono">
              <span className="font-sans font-semibold">含歷史協力直付備查:</span>
              <span className="font-bold">${summaryStats.partnerDirectSubtotal.toLocaleString()}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-slate-500 font-mono">
            <span>預估稅金 5%:</span>
            <span className="font-bold text-amber-700">${Math.round(summaryStats.subtotal * 0.05).toLocaleString()}</span>
          </div>
          {activeDraftId && (
            <span className="text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 font-bold flex items-center gap-1">
              <FolderOpen className="w-3 h-3 text-amber-600" />
              <span>目前編輯：{activeDraftTitle}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
          >
            關閉視窗
          </button>
          <button
            type="button"
            onClick={handleClearAndStartNew}
            className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer flex items-center gap-1"
            title="清空目前所有列，開一張全新的空白打單頁"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>清空開新單</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveAsDraft({ clearAfter: false })}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
            title="暫存為草稿，隨時可在草稿箱中切換或接續修改，不計入正式案場累計成本"
          >
            <Save className="w-4 h-4" />
            <span>{activeDraftId ? '💾 更新草稿' : `💾 存為草稿 (草稿 ${drafts.length + 1})`}</span>
          </button>
          <button
            type="button"
            onClick={handleCommitFormalReceipts}
            className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 shadow-md transition-all cursor-pointer"
            title="正式過帳進貨單，直入案場累計成本，並自動將草稿轉正移出草稿箱、清空打單工作台！"
          >
            <FileCheck className="w-4 h-4" />
            <span>🚀 審核存入正式單 (過帳入庫)</span>
          </button>
        </div>
      </div>

      {/* 全局浮動推薦下拉選單 */}
      <InboundGridDropdown
        activeDropdown={activeDropdown}
        onCloseDropdown={() => setActiveDropdown(null)}
        gridRows={gridRows}
        vendors={vendors}
        projects={projects}
        internalAssets={internalAssets}
        items={items}
        historicalMemory={historicalMemory}
        onSelectVendor={handleSelectVendor}
        onOpenQuickCreateVendor={(rowId, initialName) => setQuickCreateRequest({ type: 'VENDOR', rowId, initialName })}
        onSelectInternalAsset={handleSelectInternalAsset}
        onSelectProject={handleSelectProject}
        onQuickCreateAsset={handleQuickCreateAsset}
        onOpenQuickCreateProject={(rowId, initialName) => setQuickCreateRequest({ type: 'PROJECT', rowId, initialName })}
        onApplySpecDetachment={handleApplySpecDetachment}
        onApplyCanonicalItem={handleApplyCanonicalItem}
        onSelectItem={handleSelectItem}
        onOpenQuickCreateItem={(rowId, initialName, initialUnit, initialPrice) =>
          setQuickCreateRequest({ type: 'ITEM', rowId, initialName, initialUnit, initialPrice })
        }
        onSelectSpec={handleSelectSpec}
      />

      {/* 3 合 1 就地快速建檔 Modal */}
      <InboundQuickCreateModal
        request={quickCreateRequest}
        onClose={() => setQuickCreateRequest(null)}
        triggerToast={triggerToast}
        onProjectCreated={(rowId, createdPrj) => {
          reloadMasterData();
          if (rowId) {
            setGridRows(prev => {
              const sourceRow = prev.find(r => r.id === rowId);
              const sourceNameLower = (sourceRow?.siteInputName || '').trim().toLowerCase();
              return prev.map(r =>
                r.id === rowId ||
                (sourceNameLower &&
                  r.projectStatus === 'NEW' &&
                  r.siteInputName.trim().toLowerCase() === sourceNameLower)
                  ? {
                      ...r,
                      siteInputName: createdPrj.name,
                      matchedProjectId: createdPrj.id,
                      projectCodeSnapshot: createdPrj.projectCode,
                      projectStatus: 'MATCHED'
                    }
                  : r
              );
            });
          }
        }}
        onVendorCreated={(rowId, createdVen) => {
          reloadMasterData();
          if (rowId) {
            setGridRows(prev => {
              const sourceRow = prev.find(r => r.id === rowId);
              const sourceNameLower = (sourceRow?.vendorInputName || '').trim().toLowerCase();
              return prev.map(r =>
                r.id === rowId ||
                (sourceNameLower &&
                  r.vendorStatus === 'NEW' &&
                  r.vendorInputName.trim().toLowerCase() === sourceNameLower)
                  ? {
                      ...r,
                      vendorInputName: createdVen.name,
                      matchedVendorId: createdVen.id,
                      vendorStatus: 'MATCHED'
                    }
                  : r
              );
            });
          }
        }}
        onItemCreated={(rowId, createdItm) => {
          reloadMasterData();
          if (rowId) {
            setGridRows(prev =>
              prev.map(r =>
                r.id === rowId
                  ? { ...r, itemName: createdItm.name, unit: createdItm.unit, unitPrice: createdItm.unitPrice }
                  : r
              )
            );
          }
        }}
      />

      {/* 過帳前防呆確認對話框 */}
      <ConfirmDialogModal
        isOpen={Boolean(commitValidationDialog)}
        variant={commitValidationDialog?.mode === 'BLOCKING_MASTER_DATA' ? 'danger' : 'warning'}
        title={
          commitValidationDialog?.mode === 'BLOCKING_MASTER_DATA'
            ? '⛔ 尚有未匹配廠商或空白案場，無法直接過帳'
            : '⚠️ 發現尚未對應正式專案的案場名稱'
        }
        message={
          commitValidationDialog?.mode === 'BLOCKING_MASTER_DATA' ? (
            <div className="space-y-1.5">
              {commitValidationDialog.validation.missingVendorRows.length > 0 && (
                <div>
                  • <strong>未建檔／空白廠商</strong>（{commitValidationDialog.validation.missingVendorRows.length} 列）：
                  {commitValidationDialog.validation.missingVendorRows
                    .slice(0, 4)
                    .map(v => `第${v.seq}列「${v.vendorInputName}」`)
                    .join('、')}
                  {commitValidationDialog.validation.missingVendorRows.length > 4 ? '…' : ''}
                </div>
              )}
              {commitValidationDialog.validation.missingSiteRows.length > 0 && (
                <div>
                  • <strong>案場欄位空白</strong>（{commitValidationDialog.validation.missingSiteRows.length} 列）：第{' '}
                  {commitValidationDialog.validation.missingSiteRows
                    .slice(0, 6)
                    .map(s => s.seq)
                    .join('、')}
                  {commitValidationDialog.validation.missingSiteRows.length > 6 ? '…' : ''} 列
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div>以下輸入／匯入的案場名稱尚未對齊任何正式工程案場或廠內資產：</div>
              <ul className="list-disc pl-4 space-y-0.5 text-slate-700 font-medium">
                {commitValidationDialog?.validation.unmatchedSiteGroups.map(g => (
                  <li key={g.siteName}>
                    【{g.siteName}】共 {g.count} 筆（第 {g.seqs.slice(0, 5).join('、')}
                    {g.seqs.length > 5 ? '…' : ''} 列）
                  </li>
                ))}
              </ul>
            </div>
          )
        }
        extraNotice={
          commitValidationDialog?.mode === 'BLOCKING_MASTER_DATA'
            ? '為防止進貨帳務錯歸既有廠商或誤入廠內自用，請先點右側「✨新」快速建檔或改選既有廠商／案場；若資料尚未齊備，亦可先存為草稿。'
            : '若直接強制過帳，上述未配對項目將暫時歸入「廠內自用 (PRJ-INTERNAL)」，不會計入個別工程案場成本。建議先回畫面透過上方黃色校正條指定案場或建為新案場。'
        }
        cancelText={commitValidationDialog?.mode === 'BLOCKING_MASTER_DATA' ? '返回補齊資料' : '返回指定案場'}
        confirmText={
          commitValidationDialog?.mode === 'BLOCKING_MASTER_DATA'
            ? '先存為草稿'
            : '確定暫列「廠內自用」並過帳'
        }
        secondaryAction={
          commitValidationDialog?.mode === 'CONFIRM_UNMAPPED_SITES'
            ? {
                text: '先存為草稿',
                variant: 'amber',
                onClick: () => {
                  setCommitValidationDialog(null);
                  handleSaveAsDraft({ clearAfter: false });
                },
              }
            : undefined
        }
        onCancel={() => setCommitValidationDialog(null)}
        onConfirm={() => {
          if (!commitValidationDialog) return;
          if (commitValidationDialog.mode === 'BLOCKING_MASTER_DATA') {
            setCommitValidationDialog(null);
            handleSaveAsDraft({ clearAfter: false });
          } else {
            const rows = commitValidationDialog.validRows;
            setCommitValidationDialog(null);
            executeCommitFormalReceipts(rows);
          }
        }}
      />

      {/* 廠內自用公務車輛與廠務資產維護中心 Modal */}
      <InternalAssetManagerModal
        isOpen={isAssetManagerOpen}
        onClose={() => setIsAssetManagerOpen(false)}
        onAssetsUpdated={() => {
          setInternalAssets(loadStoredInternalAssets());
          triggerToast('✅ 廠內資產與車輛清冊已同步更新！', 'success');
        }}
        triggerToast={triggerToast}
      />
    </div>
  );
};
