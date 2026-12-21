import React, { useMemo, useState } from 'react';
import {
  Layers,
  Tag,
  Plus,
  X,
  Landmark,
  Upload,
  FileText,
  Trash2,
  Contact,
  Edit,
  ArrowUpRight,
  Lock,
  Wallet,
  CreditCard
} from 'lucide-react';
import {
  BusinessPartner,
  PartnerBusinessCard,
  PartnerChequeRecord,
  StoredMediaFile
} from '../../../types/erp';
import { TaiwanBankPickerWidget } from '../../widgets/TaiwanBankPickerWidget';
import { MediaPreviewItem } from '../../widgets/MediaPreviewLightbox';
import { HoverMediaPreviewData } from '../../widgets/HoverMediaPopover';
import {
  formatTaiwanPhoneInput,
  isTaiwanMobilePhone,
  stripTaiwanPhoneForStorage
} from '../../../utils/phoneFormat';
import { MappedCategoryItem } from './PartnerBasicInfoTab';
import {
  mapBankCheckToPartnerChequeRecord,
  PartnerFundTransaction,
  summarizePartnerFunds
} from '../partnerFundsUtils';

interface CategoryServiceTabProps {
  editingPartner: BusinessPartner;
  setEditingPartner: React.Dispatch<React.SetStateAction<BusinessPartner>>;
  categoryTree: MappedCategoryItem[];
  showToast: (msg: string) => void;
}

export const PartnerCategoryServiceTab: React.FC<CategoryServiceTabProps> = ({
  editingPartner,
  setEditingPartner,
  categoryTree,
  showToast
}) => {
  const defaultMain = categoryTree[0]?.mainCategory || '鋼鐵';
  const [draftMain, setDraftMain] = useState<string>(
    editingPartner.serviceCategoryMain || editingPartner.categoryMain || defaultMain
  );
  const subCategories = categoryTree.find(g => g.mainCategory === draftMain)?.subCategories || [];
  const [draftSub, setDraftSub] = useState<string>(
    editingPartner.serviceCategorySub || editingPartner.categorySub || subCategories[0] || ''
  );

  const list = editingPartner.serviceCategories || [];

  const syncServiceCategories = (nextList: typeof list) => {
    const hasPrimary = nextList.some(s => s.isPrimary);
    const normalized = nextList.map((s, idx) => ({
      ...s,
      isPrimary: hasPrimary ? Boolean(s.isPrimary) : idx === 0
    }));
    const primaryItem = normalized.find(s => s.isPrimary) || normalized[0];
    const orderedTags = Array.from(
      new Set([
        ...(primaryItem?.main ? [primaryItem.main] : []),
        ...normalized.map(s => s.main).filter(Boolean)
      ])
    );

    setEditingPartner({
      ...editingPartner,
      serviceCategories: normalized,
      categoryTags: orderedTags.length > 0 ? orderedTags : editingPartner.categoryTags,
      categoryMain: primaryItem?.main || '',
      categorySub: primaryItem?.sub || '',
      serviceCategoryMain: primaryItem?.main || '',
      serviceCategorySub: primaryItem?.sub || ''
    });
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-1 text-xs">
        <h4 className="font-bold text-indigo-900 flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-indigo-600" />
          <span>多元營運項目設定（104 履歷式多類別 · 支援設定「主要營運項目」）</span>
        </h4>
        <p className="text-indigo-700 text-[11px]">
          可替廠商新增複數組「大分類 + 子分類」（例如正偉同時叫 C型鋼 與 浪板），並指定其中一項作為清單預設排序與代表主色顯示。
        </p>
      </div>

      {/* 新增一組 (大分類 + 子分類) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end p-4 rounded-xl bg-slate-50 border border-slate-200">
        <div className="md:col-span-5">
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            第一階：專業大分類
          </label>
          <select
            value={draftMain}
            onChange={e => {
              const main = e.target.value;
              const group = categoryTree.find(g => g.mainCategory === main);
              setDraftMain(main);
              setDraftSub(group?.subCategories?.[0] || '');
            }}
            className="w-full text-xs font-bold p-2 bg-white border border-slate-300 rounded-lg"
          >
            {categoryTree.map(g => (
              <option key={g.mainCategory} value={g.mainCategory}>
                {g.mainCategory}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-5">
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            第二階：專業子分類
          </label>
          <select
            value={draftSub}
            onChange={e => setDraftSub(e.target.value)}
            className="w-full text-xs font-bold p-2 bg-white border border-slate-300 rounded-lg"
          >
            <option value="">（不限 / 通用）</option>
            {subCategories.map(sub => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <button
            type="button"
            onClick={() => {
              const main = draftMain || defaultMain;
              const sub = draftSub || '';
              if (list.some(c => c.main === main && c.sub === sub)) {
                showToast('⚠️ 該大分類／子分類組合已經在清單中');
                return;
              }
              const nextList = [
                ...list,
                {
                  id: `CAT-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
                  main,
                  sub,
                  isPrimary: list.length === 0
                }
              ];
              syncServiceCategories(nextList);
              showToast(`✅ 已加入營運項目：${main}${sub ? ` › ${sub}` : ''}`);
            }}
            className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1 shadow-2xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>加入項目</span>
          </button>
        </div>
      </div>

      {/* 已登錄營運項目清單 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-700">
            已登錄之營運項目清單（{list.length} 項）：
          </span>
          <span className="text-[11px] text-slate-400">
            星號項目為主要搜尋與分類排序基準
          </span>
        </div>
        {list.length > 0 ? (
          <div className="space-y-2">
            {list.map((c, idx) => (
              <div
                key={c.id || idx}
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                  c.isPrimary
                    ? 'bg-amber-50/80 border-amber-300'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Tag className={`w-3.5 h-3.5 shrink-0 ${c.isPrimary ? 'text-amber-600' : 'text-indigo-500'}`} />
                  <span className="font-bold text-slate-800">{c.main}</span>
                  {c.sub && (
                    <>
                      <span className="text-slate-400">›</span>
                      <span className="font-semibold text-slate-700">{c.sub}</span>
                    </>
                  )}
                  {c.isPrimary && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-600 text-white font-bold">
                      ★ 主要營運項目
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!c.isPrimary && (
                    <button
                      type="button"
                      onClick={() => {
                        const updated = list.map((item, i) => ({ ...item, isPrimary: i === idx }));
                        syncServiceCategories(updated);
                        showToast(`★ 已將「${c.main}${c.sub ? ` › ${c.sub}` : ''}」設為主要營運項目`);
                      }}
                      className="px-2 py-1 rounded-lg bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-[11px] font-bold text-slate-600 hover:text-amber-800 cursor-pointer"
                    >
                      設為主要
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (editingPartner.isVendor && list.length <= 1) {
                        showToast('⚠️ 合作廠商至少須保留一項營運分類');
                        return;
                      }
                      const nextList = list.filter((_, i) => i !== idx);
                      syncServiceCategories(nextList);
                    }}
                    className="text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer"
                    title="移除此項目"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-300">
            尚未加入任何細部營運項目分類
          </div>
        )}
      </div>

      {/* 營業項目 / 供應產品明細 (同步檢視與編修) */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
        <label className="block text-xs font-bold text-slate-700">
          營業項目 / 供應產品明細（獨立文字說明）
        </label>
        <textarea
          rows={2}
          value={editingPartner.businessItems || ''}
          onChange={e => setEditingPartner({ ...editingPartner, businessItems: e.target.value })}
          placeholder="描述具體供料品項、加工服務或點工／工班施作內容..."
          className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500/20"
        />
      </div>
    </div>
  );
};

interface PartnerBankTabProps {
  editingPartner: BusinessPartner;
  setEditingPartner: React.Dispatch<React.SetStateAction<BusinessPartner>>;
  handleProcessFiles: (files: FileList | null, onSuccess: (newFiles: StoredMediaFile[]) => void) => void;
  setLightboxMedia: (media: MediaPreviewItem | null) => void;
  setHoverPreview: (preview: HoverMediaPreviewData | null) => void;
}

export const PartnerBankTab: React.FC<PartnerBankTabProps> = ({
  editingPartner,
  setEditingPartner,
  handleProcessFiles,
  setLightboxMedia,
  setHoverPreview
}) => {
  const primaryAcc = editingPartner.bankAccounts?.[0];
  const passbookFiles = primaryAcc?.passbookFiles || [];
  const activeBankCode = editingPartner.bankCode || primaryAcc?.bankCode || '';
  const activeBankName = editingPartner.bankName || primaryAcc?.bankName || '';
  const activeBranchCode = editingPartner.branchCode ?? primaryAcc?.branchCode ?? '';
  const activeBranchName = editingPartner.branchName ?? primaryAcc?.branchName ?? '';

  const syncPrimaryBankState = (patch: {
    bankCode?: string;
    bankName?: string;
    branchCode?: string;
    branchName?: string;
    bankAccount?: string;
    bankAccountName?: string;
  }) => {
    const nextBankCode = patch.bankCode ?? activeBankCode ?? '004';
    const nextBankName = patch.bankName ?? activeBankName ?? '臺灣銀行';
    const nextBranchCode = patch.branchCode ?? activeBranchCode ?? '';
    const nextBranchName = patch.branchName ?? activeBranchName ?? '';
    const nextAccountNumber = patch.bankAccount ?? editingPartner.bankAccount ?? '';
    const nextAccountName =
      patch.bankAccountName ?? editingPartner.bankAccountName ?? editingPartner.name;

    const bList = [...(editingPartner.bankAccounts || [])];
    if (bList.length === 0) {
      bList.push({
        id: `BACC-${Date.now()}-1`,
        bpId: editingPartner.id,
        bankCode: nextBankCode,
        bankName: nextBankName,
        branchCode: nextBranchCode,
        branchName: nextBranchName,
        accountNumber: nextAccountNumber,
        accountName: nextAccountName,
        isPrimary: true,
        passbookFiles: []
      });
    } else {
      bList[0] = {
        ...bList[0],
        bankCode: nextBankCode,
        bankName: nextBankName,
        branchCode: nextBranchCode,
        branchName: nextBranchName,
        accountNumber: nextAccountNumber,
        accountName: nextAccountName
      };
    }

    setEditingPartner({
      ...editingPartner,
      bankCode: nextBankCode,
      bankName: nextBankName,
      branchCode: nextBranchCode,
      branchName: nextBranchName,
      bankAccount: nextAccountNumber,
      bankAccountName: nextAccountName,
      bankAccounts: bList
    });
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
        <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <Landmark className="w-4 h-4 text-indigo-600" />
          <span>主要收款/扣款金融機構帳號 (出納匯款標的 · 含 7 碼銀行分行代碼)</span>
        </h4>

        <TaiwanBankPickerWidget
          bankCode={activeBankCode || '004'}
          bankName={activeBankName || '臺灣銀行'}
          branchCode={activeBranchCode}
          branchName={activeBranchName}
          onChange={({ bankCode, bankName, branchCode, branchName }) =>
            syncPrimaryBankState({
              bankCode,
              bankName,
              branchCode: branchCode || '',
              branchName: branchName || ''
            })
          }
          label="全國金融機構與分行 7 碼代碼查詢 (雙向定位 414 機構 / 5,031 分行)"
          required
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">銀行帳戶戶名</label>
            <input
              type="text"
              value={editingPartner.bankAccountName ?? editingPartner.name}
              onChange={e => syncPrimaryBankState({ bankAccountName: e.target.value })}
              placeholder="戶名 (通常同公司全稱)"
              className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              銀行帳號 (10 ~ 16 碼純數字)
            </label>
            <input
              type="text"
              value={editingPartner.bankAccount || ''}
              onChange={e => syncPrimaryBankState({ bankAccount: e.target.value.trim() })}
              placeholder="請輸入無破折號之帳號"
              className="w-full text-xs p-2.5 font-mono font-bold bg-white border border-slate-300 rounded-lg tracking-wider"
            />
          </div>
        </div>
      </div>

      {/* 存摺封面多檔案上傳與預覽 */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <CreditCard className="w-4 h-4 text-emerald-600" />
              <span>存摺封面 / 印鑑卡 / 匯款同意書 (多檔案支援)</span>
            </h4>
            <p className="text-[11px] text-slate-500">
              支援上傳多個圖檔或 PDF。滑鼠懸停放大預覽，點擊燈箱檢視與下載。
            </p>
          </div>
          <label className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs">
            <Upload className="w-3.5 h-3.5" />
            <span>上傳存摺</span>
            <input
              type="file"
              multiple
              accept="image/*,application/pdf"
              className="hidden"
              onChange={e =>
                handleProcessFiles(e.target.files, newFiles => {
                  const bList = [...(editingPartner.bankAccounts || [])];
                  if (bList.length === 0) {
                    bList.push({
                      id: `BACC-${Date.now()}-1`,
                      bpId: editingPartner.id,
                      bankCode: editingPartner.bankCode || '004',
                      bankName: editingPartner.bankName || '臺灣銀行',
                      accountNumber: editingPartner.bankAccount || '',
                      accountName: editingPartner.bankAccountName || editingPartner.name,
                      isPrimary: true,
                      passbookFiles: newFiles
                    });
                  } else {
                    bList[0] = {
                      ...bList[0],
                      passbookFiles: [...(bList[0].passbookFiles || []), ...newFiles]
                    };
                  }
                  setEditingPartner({ ...editingPartner, bankAccounts: bList });
                })
              }
            />
          </label>
        </div>

        {passbookFiles.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {passbookFiles.map((f, idx) => (
              <div key={f.id || idx} className="bg-white p-2 rounded-xl border border-slate-200 space-y-1.5">
                <div
                  className="aspect-4/3 bg-slate-100 rounded-lg overflow-hidden flex items-center justify-center cursor-pointer relative"
                  onClick={() =>
                    setLightboxMedia({
                      url: f.dataUrl,
                      title: f.name,
                      isPdf: f.fileType === 'PDF'
                    })
                  }
                  onMouseEnter={e => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHoverPreview({
                      url: f.dataUrl,
                      title: f.name,
                      isPdf: f.fileType === 'PDF',
                      x: rect.left - 420,
                      y: rect.top - 80
                    });
                  }}
                  onMouseLeave={() => setHoverPreview(null)}
                >
                  {f.fileType === 'PDF' ? (
                    <div className="text-red-600 flex flex-col items-center">
                      <FileText className="w-8 h-8" />
                      <span className="text-[10px] font-bold">PDF 憑據</span>
                    </div>
                  ) : (
                    <img src={f.dataUrl} alt={f.name} className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="truncate max-w-[100px] text-slate-700 font-medium" title={f.name}>
                    {f.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const bList = [...(editingPartner.bankAccounts || [])];
                      bList[0] = {
                        ...bList[0],
                        passbookFiles: bList[0].passbookFiles!.filter((_, i) => i !== idx)
                      };
                      setEditingPartner({ ...editingPartner, bankAccounts: bList });
                    }}
                    className="text-slate-400 hover:text-red-600 p-0.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-6 text-xs text-slate-400 italic">
            尚未上傳存摺影本照片或 PDF 掃描檔
          </div>
        )}
      </div>
    </div>
  );
};

interface PartnerFundsReadOnlyTabProps {
  editingPartner: BusinessPartner;
  funds: PartnerFundTransaction[];
  canNavigateToFinance?: boolean;
  onNavigateToFinance?: () => void;
  onSelectChequeDetail?: (cheque: PartnerChequeRecord) => void;
}

export const PartnerFundsReadOnlyTab: React.FC<PartnerFundsReadOnlyTabProps> = ({
  editingPartner,
  funds,
  canNavigateToFinance = false,
  onNavigateToFinance,
  onSelectChequeDetail
}) => {
  const [methodFilter, setMethodFilter] = useState<'ALL' | 'TT' | 'CHECK' | 'CASH'>('ALL');
  const [directionFilter, setDirectionFilter] = useState<'ALL' | 'RECEIPT' | 'PAYMENT'>('ALL');

  const summary = useMemo(() => summarizePartnerFunds(funds), [funds]);
  const filteredFunds = useMemo(
    () =>
      funds.filter(f => {
        if (methodFilter !== 'ALL' && f.method !== methodFilter) return false;
        if (directionFilter !== 'ALL' && f.direction !== directionFilter) return false;
        return true;
      }),
    [funds, methodFilter, directionFilter]
  );

  const methodBadge = (m: PartnerFundTransaction['method']) => {
    if (m === 'CHECK') return { label: '支票', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
    if (m === 'CASH') return { label: '現金', cls: 'bg-teal-100 text-teal-800 border-teal-200' };
    return { label: '匯款', cls: 'bg-indigo-100 text-indigo-800 border-indigo-200' };
  };

  const toneBadge = (t: PartnerFundTransaction['statusTone']) => {
    if (t === 'EMERALD') return 'bg-emerald-100 text-emerald-800';
    if (t === 'AMBER') return 'bg-amber-100 text-amber-800';
    if (t === 'BLUE') return 'bg-sky-100 text-sky-800';
    if (t === 'ROSE') return 'bg-rose-100 text-rose-800';
    return 'bg-slate-200 text-slate-600';
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between flex-wrap gap-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-indigo-600" />
            <span>資金往來紀錄（唯讀 · 即時同步財務收支模組）({funds.length})</span>
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
            <Lock className="w-3 h-3 text-slate-400 shrink-0" />
            <span>
              為確保帳務唯一來源與出納收支一致，此處僅供唯讀查帳檢視；日常作帳與收付款作業請於「財務收支」模組統一處理。
            </span>
          </p>
        </div>
        {canNavigateToFinance && onNavigateToFinance ? (
          <button
            type="button"
            onClick={onNavigateToFinance}
            title="具備財務收支異動權限之會計／出納專用快捷入口"
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 shadow-2xs cursor-pointer"
          >
            <span>前往財務收支處理</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <span
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0"
            title="具財務唯讀查帳權限，僅可瀏覽往來紀錄，無財務收支異動權限"
          >
            <Lock className="w-3.5 h-3.5 text-slate-500" />
            <span>唯讀查帳模式（無財務異動權限）</span>
          </span>
        )}
      </div>

      {/* 資金往來摘要卡 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
          <div className="text-[10px] font-bold text-emerald-800">累計已收款 (入帳)</div>
          <div className="text-sm font-mono font-black text-emerald-700 mt-0.5">
            NT$ {summary.totalReceivedCleared.toLocaleString()}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
          <div className="text-[10px] font-bold text-blue-800">累計已付款 (出金)</div>
          <div className="text-sm font-mono font-black text-blue-700 mt-0.5">
            NT$ {summary.totalPaidCleared.toLocaleString()}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
          <div className="text-[10px] font-bold text-amber-800">未到期應收支票</div>
          <div className="text-sm font-mono font-black text-amber-700 mt-0.5">
            NT$ {summary.pendingReceivableChecks.toLocaleString()}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
          <div className="text-[10px] font-bold text-amber-800">未到期應付支票</div>
          <div className="text-sm font-mono font-black text-amber-700 mt-0.5">
            NT$ {summary.pendingPayableChecks.toLocaleString()}
          </div>
        </div>
      </div>

      {/* 快速篩選列 */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
        <div className="flex items-center gap-1 flex-wrap">
          {([
            { id: 'ALL', label: '全部方式' },
            { id: 'TT', label: '🏦 匯款' },
            { id: 'CHECK', label: '💳 支票' },
            { id: 'CASH', label: '💵 現金' }
          ] as const).map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMethodFilter(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                methodFilter === opt.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {([
            { id: 'ALL', label: '收付全部' },
            { id: 'RECEIPT', label: '收款' },
            { id: 'PAYMENT', label: '付款' }
          ] as const).map(opt => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDirectionFilter(opt.id)}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                directionFilter === opt.id
                  ? 'bg-slate-800 text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {filteredFunds.length > 0 ? (
        <div className="space-y-2">
          {filteredFunds.map(tx => {
            const mBadge = methodBadge(tx.method);
            const canPreviewCheck = Boolean(tx.linkedBankCheck && onSelectChequeDetail);
            return (
              <div
                key={tx.id}
                onClick={() => {
                  if (tx.linkedBankCheck && onSelectChequeDetail) {
                    onSelectChequeDetail(
                      mapBankCheckToPartnerChequeRecord(tx.linkedBankCheck, editingPartner.id)
                    );
                  }
                }}
                className={`p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3 text-xs transition-colors ${
                  canPreviewCheck ? 'hover:bg-indigo-50/50 cursor-pointer' : ''
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                        tx.direction === 'RECEIPT'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {tx.direction === 'RECEIPT' ? '收款' : '付款'}
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border font-bold ${mBadge.cls}`}>
                      {mBadge.label}
                    </span>
                    <span className="font-mono font-bold text-slate-900">{tx.referenceNo}</span>
                    <span className="font-mono font-extrabold text-indigo-700">
                      NT$ {tx.amount.toLocaleString()}
                    </span>
                    <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${toneBadge(tx.statusTone)}`}>
                      {tx.statusLabel}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-3 flex-wrap">
                    <span>日期：{tx.date}</span>
                    {tx.dueDate && (
                      <span className="font-bold text-indigo-700">到期：{tx.dueDate}</span>
                    )}
                    <span>帳戶／銀行：{tx.bankLabel}</span>
                    {tx.notes && (
                      <span className="text-slate-600 truncate max-w-[260px]" title={tx.notes}>
                        {tx.notes}
                      </span>
                    )}
                  </div>
                </div>

                {canPreviewCheck && (
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      if (tx.linkedBankCheck && onSelectChequeDetail) {
                        onSelectChequeDetail(
                          mapBankCheckToPartnerChequeRecord(tx.linkedBankCheck, editingPartner.id)
                        );
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded shrink-0 cursor-pointer"
                  >
                    支票明細
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">
          財務收支模組尚無與「{editingPartner.name || '此商業夥伴'}」往來的{methodFilter === 'ALL' ? '' : methodBadge(methodFilter).label}紀錄
        </div>
      )}
    </div>
  );
};

interface PartnerCardsTabProps {
  editingPartner: BusinessPartner;
  setEditingPartner: React.Dispatch<React.SetStateAction<BusinessPartner>>;
  handleProcessFiles: (files: FileList | null, onSuccess: (newFiles: StoredMediaFile[]) => void) => void;
  setLightboxMedia: (media: MediaPreviewItem | null) => void;
  setHoverPreview: (preview: HoverMediaPreviewData | null) => void;
  onOpenAddCard?: (partner: BusinessPartner) => void;
  onOpenEditCard?: (partner: BusinessPartner, card: PartnerBusinessCard) => void;
  onRequestDeleteCard?: (card: PartnerBusinessCard) => void;
  showToast: (msg: string) => void;
}

export const PartnerCardsTab: React.FC<PartnerCardsTabProps> = ({
  editingPartner,
  setEditingPartner,
  handleProcessFiles,
  setLightboxMedia,
  setHoverPreview,
  onOpenAddCard,
  onOpenEditCard,
  onRequestDeleteCard,
  showToast
}) => {
  const cards = editingPartner.businessCards || [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Contact className="w-4 h-4 text-indigo-600" />
            <span>交換名片存查庫 ({cards.length})</span>
          </h4>
          <p className="text-[11px] text-slate-500">
            廠商或業主拜訪交換名片時，上傳正反面圖檔或 PDF 掃描件，亦可一鍵同步為主要聯絡人。
          </p>
        </div>

        {onOpenAddCard ? (
          <button
            type="button"
            onClick={() => onOpenAddCard(editingPartner)}
            className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>上傳/新增名片</span>
          </button>
        ) : (
          <label className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs">
            <Upload className="w-3.5 h-3.5" />
            <span>上傳名片照片</span>
            <input
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={e =>
                handleProcessFiles(e.target.files, newFiles => {
                  if (newFiles.length > 0) {
                    const f = newFiles[0];
                    const activeContacts = (editingPartner.contacts || []).filter(c => !c.isDeleted);
                    const primaryCon = activeContacts.find(c => c.contactType === 'PRIMARY') || activeContacts[0];
                    const rawPhone = (editingPartner.phone || '').trim();
                    const conPhone = (primaryCon?.phone || '').trim();
                    const conMobile = (primaryCon?.mobile || '').trim();
                    const resolvedMobile =
                      conMobile ||
                      (isTaiwanMobilePhone(conPhone) ? conPhone : '') ||
                      (isTaiwanMobilePhone(rawPhone) ? rawPhone : '');
                    const resolvedPhone =
                      (!isTaiwanMobilePhone(rawPhone) ? rawPhone : '') ||
                      (!isTaiwanMobilePhone(conPhone) ? conPhone : '');

                    const newCard: PartnerBusinessCard = {
                      id: `PBC-${Date.now()}`,
                      partnerId: editingPartner.id,
                      name: primaryCon?.name || editingPartner.contactPerson || editingPartner.name,
                      title: primaryCon?.title || '窗口代表',
                      companyName: editingPartner.name,
                      phone: stripTaiwanPhoneForStorage(resolvedPhone),
                      mobile: stripTaiwanPhoneForStorage(resolvedMobile),
                      email: primaryCon?.email || editingPartner.email || '',
                      exchangeDate: new Date().toISOString().slice(0, 10),
                      cardFrontUrl: f.dataUrl,
                      cardFileType: f.fileType === 'PDF' ? 'PDF' : 'IMAGE',
                      notes: '建檔建立'
                    };
                    setEditingPartner({
                      ...editingPartner,
                      businessCards: [...cards, newCard]
                    });
                  }
                })
              }
            />
          </label>
        )}
      </div>

      {cards.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {cards.map((card, idx) => {
            const frontThumbUrl = card.cardFrontUrl || card.cardBackUrl;
            const frontIsPdf = card.cardFrontUrl
              ? card.cardFileType === 'PDF' || card.cardFrontUrl.startsWith('data:application/pdf')
              : Boolean(card.cardBackUrl?.startsWith('data:application/pdf'));
            const hasBothSides = Boolean(card.cardFrontUrl && card.cardBackUrl);

            return (
              <div
                key={card.id || idx}
                className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-slate-900 text-sm">{card.name || '名片'}</span>
                      {card.title && (
                        <span className="text-[11px] bg-slate-200 text-slate-700 px-1.5 py-0.2 rounded font-medium">
                          {card.title}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 space-y-0.5">
                      {card.phone && (
                        <div className="font-mono">總機: {formatTaiwanPhoneInput(card.phone)}</div>
                      )}
                      {card.mobile && (
                        <div className="font-mono">手機: {formatTaiwanPhoneInput(card.mobile)}</div>
                      )}
                      {card.email && <div className="font-mono truncate">信箱: {card.email}</div>}
                      {card.exchangeDate && (
                        <div className="text-[10px] text-slate-400">交換日期: {card.exchangeDate}</div>
                      )}
                    </div>
                  </div>

                  {frontThumbUrl && (
                    <div
                      className="w-20 h-14 bg-slate-200 rounded-lg overflow-hidden shrink-0 cursor-pointer border border-slate-300 relative group"
                      title={hasBothSides ? '點擊預覽正面（視窗內可切換看背面）' : '點擊放大預覽名片'}
                      onClick={() =>
                        setLightboxMedia({
                          url: frontThumbUrl,
                          title: `名片：${card.name}`,
                          isPdf: frontIsPdf,
                          backUrl: card.cardFrontUrl ? card.cardBackUrl : undefined,
                          backIsPdf: Boolean(card.cardBackUrl?.startsWith('data:application/pdf'))
                        })
                      }
                      onMouseEnter={e => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHoverPreview({
                          url: frontThumbUrl,
                          title: `名片：${card.name}${hasBothSides ? ' (正面)' : ''}`,
                          isPdf: frontIsPdf,
                          x: rect.left - 420,
                          y: rect.top - 80
                        });
                      }}
                      onMouseLeave={() => setHoverPreview(null)}
                    >
                      {frontIsPdf ? (
                        <div className="w-full h-full flex flex-col items-center justify-center text-red-600 bg-red-50">
                          <FileText className="w-5 h-5" />
                          <span className="text-[8px] font-bold">PDF</span>
                        </div>
                      ) : (
                        <img src={frontThumbUrl} alt="名片正面" className="w-full h-full object-cover" />
                      )}
                      {hasBothSides && (
                        <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-slate-900/75 text-white text-[9px] font-bold">
                          正反
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/60">
                  <button
                    type="button"
                    onClick={() => {
                      const existingContacts = [...(editingPartner.contacts || [])];
                      const primaryIdx = existingContacts.findIndex(
                        c => !c.isDeleted && c.contactType === 'PRIMARY'
                      );
                      const targetIdx =
                        primaryIdx >= 0
                          ? primaryIdx
                          : existingContacts.findIndex(c => !c.isDeleted);

                      const updatedContacts = [...existingContacts];
                      if (targetIdx >= 0) {
                        const prev = updatedContacts[targetIdx];
                        updatedContacts[targetIdx] = {
                          ...prev,
                          contactType: 'PRIMARY',
                          name: card.name,
                          title: card.title || prev.title || '主要聯絡人',
                          phone: card.phone || prev.phone || '',
                          mobile: card.mobile || prev.mobile || '',
                          email: card.email || prev.email || ''
                        };
                      } else {
                        updatedContacts.unshift({
                          id: `PCON-${Date.now()}`,
                          partnerId: editingPartner.id,
                          contactType: 'PRIMARY',
                          name: card.name,
                          title: card.title || '主要聯絡人',
                          phone: card.phone || '',
                          mobile: card.mobile || '',
                          extension: '',
                          email: card.email || '',
                          notes: '',
                          isDeleted: false
                        });
                      }

                      setEditingPartner({
                        ...editingPartner,
                        contactPerson: card.name,
                        phone: card.phone || editingPartner.phone || card.mobile || '',
                        email: card.email || editingPartner.email,
                        contacts: updatedContacts
                      });
                      showToast(
                        `✅ 已將「${card.name}」設為主要聯絡人並同步至聯絡人名冊，請點擊下方儲存主檔生效`
                      );
                    }}
                    className="text-[11px] text-indigo-600 hover:underline font-bold cursor-pointer"
                  >
                    設為主要聯絡人
                  </button>
                  <div className="flex items-center gap-1">
                    {onOpenEditCard && (
                      <button
                        type="button"
                        onClick={() => onOpenEditCard(editingPartner, card)}
                        title="編輯名片與正反面圖檔"
                        className="text-slate-400 hover:text-indigo-600 text-xs p-1 cursor-pointer"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (onRequestDeleteCard) {
                          onRequestDeleteCard(card);
                        } else {
                          const list = cards.filter((_, i) => i !== idx);
                          setEditingPartner({ ...editingPartner, businessCards: list });
                        }
                      }}
                      title="刪除名片"
                      className="text-slate-400 hover:text-red-600 text-xs p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-6 text-center bg-slate-50 rounded-xl border border-dashed border-slate-300 text-slate-400">
          尚未收存任何名片
        </div>
      )}
    </div>
  );
};
