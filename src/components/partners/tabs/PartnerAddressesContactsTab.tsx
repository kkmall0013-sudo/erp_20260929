import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Trash2,
  Archive,
  History,
  ChevronDown,
  ChevronUp,
  Copy,
  Factory,
  Search,
  Edit3,
  Phone,
  Printer,
  User,
  MapPin,
  Star,
  X,
  Check
} from 'lucide-react';
import { BusinessPartner, PartnerAddress } from '../../../types/erp';
import { formatTaiwanPhoneInput, stripTaiwanPhoneForStorage } from '../../../utils/phoneFormat';
import { TaiwanAddressPicker } from '../../widgets/TaiwanAddressPicker';

interface PartnerAddressesContactsTabProps {
  editingPartner: BusinessPartner;
  setEditingPartner: React.Dispatch<React.SetStateAction<BusinessPartner>>;
  isClientOnly: boolean;
}

export const BRANCH_TYPE_LABELS: Record<PartnerAddress['addressType'], string> = {
  COMMUNICATION: '🏢 公司總部 / 營業處',
  FACTORY: '🏭 工廠 / 加工廠',
  SITE_OFFICE: '🏗️ 工務所 / 工區現場',
  REGISTERED: '📜 登記設立地址',
  OTHER: '📍 倉庫 / 其他據點'
};

export const BRANCH_TYPE_SHORT: Record<PartnerAddress['addressType'], string> = {
  COMMUNICATION: '🏢 總部/營業處',
  FACTORY: '🏭 工廠/加工廠',
  SITE_OFFICE: '🏗️ 工務所/工區',
  REGISTERED: '📜 登記地址',
  OTHER: '📍 倉庫/其他'
};

function formatPartnerArchiveTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

interface BranchModalState {
  mode: 'ADD' | 'EDIT' | 'ARCHIVE_REPLACE';
  targetOrigIdx?: number;
  archivedOrigIdx?: number;
  draft: PartnerAddress;
  setAsPrimary: boolean;
}

export const PartnerAddressesTab: React.FC<PartnerAddressesContactsTabProps> = ({
  editingPartner,
  setEditingPartner,
  isClientOnly
}) => {
  const [showHistorical, setShowHistorical] = useState<boolean>(true);
  const [branchSearch, setBranchSearch] = useState<string>('');
  const [modalState, setModalState] = useState<BranchModalState | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [recentSavedId, setRecentSavedId] = useState<string | null>(null);

  const allAddresses = editingPartner.addresses || [];
  const indexedAddresses = allAddresses.map((addr, origIdx) => ({ addr, origIdx }));
  const activeItems = indexedAddresses.filter(item => !item.addr.isHistorical && !item.addr.isDeleted);
  const historicalItems = indexedAddresses.filter(item => Boolean(item.addr.isHistorical) && !item.addr.isDeleted);

  const filteredActiveItems = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    if (!q) return activeItems;
    const qDigits = q.replace(/\D/g, '');
    return activeItems.filter(({ addr }) => {
      const hay = [
        addr.label || '',
        BRANCH_TYPE_LABELS[addr.addressType] || '',
        addr.postalCode || '',
        addr.city || '',
        addr.district || '',
        addr.streetAddress || '',
        addr.fullAddress || '',
        addr.contactPerson || '',
        addr.notes || '',
        addr.phone || '',
        addr.fax || ''
      ]
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) return true;
      if (qDigits && ((addr.phone || '').includes(qDigits) || (addr.fax || '').includes(qDigits))) {
        return true;
      }
      return false;
    });
  }, [activeItems, branchSearch]);

  const syncPrimaryAddressField = (list: PartnerAddress[]) => {
    const firstActive = list.find(a => !a.isHistorical && !a.isDeleted);
    return firstActive ? (firstActive.fullAddress || '') : '';
  };

  const highlightSavedBranch = (id: string) => {
    setRecentSavedId(id);
    setTimeout(() => {
      setRecentSavedId(prev => (prev === id ? null : prev));
    }, 2600);
  };

  const openAddBranchModal = (presetType: PartnerAddress['addressType'], presetLabel: string) => {
    setModalError(null);
    setModalState({
      mode: 'ADD',
      setAsPrimary: activeItems.length === 0,
      draft: {
        id: `PADDR-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        partnerId: editingPartner.id,
        addressType: presetType,
        label: presetLabel,
        postalCode: '',
        city: '',
        district: '',
        streetAddress: '',
        fullAddress: '',
        phone: '',
        fax: '',
        contactPerson: '',
        notes: '',
        isHistorical: false,
        isDeleted: false
      }
    });
  };

  const openEditBranchModal = (origIdx: number) => {
    const target = allAddresses[origIdx];
    if (!target) return;
    setModalError(null);
    setModalState({
      mode: 'EDIT',
      targetOrigIdx: origIdx,
      setAsPrimary: activeItems[0]?.origIdx === origIdx,
      draft: { ...target }
    });
  };

  const openArchiveReplaceModal = (origIdx: number) => {
    const target = allAddresses[origIdx];
    if (!target) return;
    const wasPrimary = activeItems[0]?.origIdx === origIdx;
    setModalError(null);
    setModalState({
      mode: 'ARCHIVE_REPLACE',
      archivedOrigIdx: origIdx,
      setAsPrimary: wasPrimary,
      draft: {
        id: `PADDR-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        partnerId: editingPartner.id,
        addressType: target.addressType || 'COMMUNICATION',
        label: target.label || (isClientOnly ? '通訊地址' : '公司本部'),
        postalCode: '',
        city: '',
        district: '',
        streetAddress: '',
        fullAddress: '',
        phone: target.phone || '',
        fax: target.fax || '',
        contactPerson: target.contactPerson || '',
        notes: target.notes || '',
        isHistorical: false,
        isDeleted: false
      }
    });
  };

  const handleSetPrimaryBranch = (origIdx: number) => {
    const target = allAddresses[origIdx];
    if (!target || origIdx === activeItems[0]?.origIdx) return;
    const withoutTarget = allAddresses.filter((_, i) => i !== origIdx);
    const nextList = [target, ...withoutTarget];
    setEditingPartner({
      ...editingPartner,
      addresses: nextList,
      address: syncPrimaryAddressField(nextList)
    });
    highlightSavedBranch(target.id);
  };

  const handleConfirmBranchModal = () => {
    if (!modalState) return;
    const { mode, targetOrigIdx, archivedOrigIdx, draft, setAsPrimary } = modalState;
    const cleanDraft: PartnerAddress = {
      ...draft,
      label: (draft.label || '').trim(),
      phone: stripTaiwanPhoneForStorage(draft.phone || ''),
      fax: stripTaiwanPhoneForStorage(draft.fax || ''),
      contactPerson: (draft.contactPerson || '').trim(),
      notes: (draft.notes || '').trim(),
      isHistorical: false,
      isDeleted: false
    };

    const hasAddress = Boolean(
      cleanDraft.city || cleanDraft.district || cleanDraft.streetAddress?.trim() || cleanDraft.fullAddress?.trim()
    );
    if (!cleanDraft.label && !hasAddress) {
      setModalError('請至少填寫「廠區／據點名稱」或「地址內容」再確認儲存。');
      return;
    }

    let nextList = [...allAddresses];

    if (mode === 'EDIT' && targetOrigIdx !== undefined) {
      nextList[targetOrigIdx] = cleanDraft;
      if (setAsPrimary) {
        const others = nextList.filter((_, i) => i !== targetOrigIdx);
        nextList = [cleanDraft, ...others];
      }
    } else if (mode === 'ARCHIVE_REPLACE' && archivedOrigIdx !== undefined) {
      const archivedTarget = nextList[archivedOrigIdx];
      if (archivedTarget) {
        nextList[archivedOrigIdx] = {
          ...archivedTarget,
          isHistorical: true,
          archivedAt: new Date().toISOString()
        };
      }
      if (setAsPrimary) {
        nextList.unshift(cleanDraft);
      } else {
        const firstActiveIdx = nextList.findIndex(a => !a.isHistorical && !a.isDeleted);
        const insertAt = firstActiveIdx >= 0 ? firstActiveIdx + 1 : 0;
        nextList.splice(insertAt, 0, cleanDraft);
      }
      setShowHistorical(true);
    } else {
      // ADD 模式：設為主要據點則置頂（index 0），否則置於主要據點正下方（第二列），確保使用者免捲動即可立即看見新增結果
      if (setAsPrimary || activeItems.length === 0) {
        nextList.unshift(cleanDraft);
      } else {
        const firstActiveIdx = nextList.findIndex(a => !a.isHistorical && !a.isDeleted);
        const insertAt = firstActiveIdx >= 0 ? firstActiveIdx + 1 : 0;
        nextList.splice(insertAt, 0, cleanDraft);
      }
    }

    setEditingPartner({
      ...editingPartner,
      addresses: nextList,
      address: syncPrimaryAddressField(nextList)
    });
    setModalState(null);
    setModalError(null);
    setBranchSearch('');
    highlightSavedBranch(cleanDraft.id);
  };

  const handleCopyStreetToFirstActive = (streetText?: string) => {
    if (!streetText) return;
    const list = [...allAddresses];
    const firstActiveIdx = list.findIndex(a => !a.isHistorical && !a.isDeleted);
    if (firstActiveIdx < 0) return;
    const cur = list[firstActiveIdx];
    const full = `${cur.city || ''}${cur.district || ''}${streetText}`.trim();
    const fullWithZip = full ? (cur.postalCode ? `${cur.postalCode} ${full}`.trim() : full) : streetText;
    list[firstActiveIdx] = {
      ...cur,
      streetAddress: streetText,
      fullAddress: fullWithZip
    };
    setEditingPartner({
      ...editingPartner,
      addresses: list,
      address: syncPrimaryAddressField(list)
    });
    highlightSavedBranch(list[firstActiveIdx].id);
  };

  return (
    <div className="space-y-3.5">
      {/* 標題列與彈窗新增按鈕 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Factory className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              {isClientOnly
                ? `通訊與案場現勘據點（現行 ${activeItems.length} 處）`
                : `多廠區與據點地址管理（現行 ${activeItems.length} 處）`}
            </span>
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            點擊上方新增按鈕將於中央彈窗輸入廠區資訊，確認後立即顯示於列表上方；列表採用雙行精簡排版，輕鬆管理十餘個分廠據點。
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {!isClientOnly && (
            <button
              type="button"
              onClick={() => openAddBranchModal('FACTORY', `加工廠 / 分廠 #${activeItems.length}`)}
              className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-2xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>新增廠區 / 分廠</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              openAddBranchModal(
                isClientOnly ? 'SITE_OFFICE' : 'COMMUNICATION',
                isClientOnly ? '案場現勘地址' : '營業據點 / 辦公室'
              )
            }
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-2xs transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isClientOnly ? '新增現勘地址' : '新增營業據點'}</span>
          </button>
        </div>
      </div>

      {/* 當廠區據點多於 2 筆時提供快速搜尋過濾（支援台積電等多廠區架構） */}
      {activeItems.length >= 3 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={branchSearch}
            onChange={e => setBranchSearch(e.target.value)}
            placeholder={`快速搜尋這 ${activeItems.length} 處廠區／據點（名稱、縣市、路名、電話、窗口）...`}
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
      )}

      {/* 精簡 1~2 行廠區／據點列表 */}
      <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200 bg-white">
        {filteredActiveItems.map(({ addr, origIdx }, activeOrder) => {
          const isPrimary = activeItems[0]?.origIdx === origIdx;
          const isHighlighted = recentSavedId === addr.id;
          const addressDisplay =
            addr.fullAddress ||
            `${addr.city || ''}${addr.district || ''}${addr.streetAddress || ''}`.trim();
          const hasContent = Boolean(
            addr.postalCode?.trim() ||
              addr.city?.trim() ||
              addr.district?.trim() ||
              addr.streetAddress?.trim() ||
              addr.fullAddress?.trim()
          );

          return (
            <div
              key={addr.id || origIdx}
              className={`px-3.5 py-2.5 transition-colors ${
                isHighlighted
                  ? 'bg-emerald-50/70 ring-1 ring-inset ring-emerald-400'
                  : isPrimary
                  ? 'bg-indigo-50/35 hover:bg-indigo-50/55'
                  : addr.addressType === 'FACTORY'
                  ? 'bg-amber-50/25 hover:bg-amber-50/45'
                  : 'bg-white hover:bg-slate-50/80'
              }`}
            >
              {/* 第 1 行：序號/類別徽章 + 廠區名稱 + 電話/傳真/窗口 + 操作按鈕 */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0 flex-wrap flex-1">
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      isPrimary
                        ? 'bg-indigo-600 text-white'
                        : addr.addressType === 'FACTORY'
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {isPrimary ? '主要據點' : `#${activeOrder + 1}`}
                  </span>

                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                    {BRANCH_TYPE_SHORT[addr.addressType] || '📍 據點'}
                  </span>

                  <span className="text-xs font-extrabold text-slate-900 truncate max-w-[200px]">
                    {addr.label || '(未命名據點)'}
                  </span>

                  {addr.phone && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-700 bg-slate-100/80 px-1.5 py-0.5 rounded">
                      <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>{formatTaiwanPhoneInput(addr.phone)}</span>
                    </span>
                  )}

                  {addr.fax && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-600">
                      <Printer className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>{formatTaiwanPhoneInput(addr.fax)}</span>
                    </span>
                  )}

                  {addr.contactPerson && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-700">
                      <User className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>{addr.contactPerson}</span>
                    </span>
                  )}
                </div>

                {/* 右側精簡操作鈕 */}
                <div className="flex items-center gap-1 shrink-0">
                  {!isPrimary && (
                    <button
                      type="button"
                      onClick={() => handleSetPrimaryBranch(origIdx)}
                      title="設為主要代表據點（置頂）"
                      className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-600 hover:text-indigo-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Star className="w-3 h-3" />
                      <span>設為主址</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openEditBranchModal(origIdx)}
                    className="px-2.5 py-1 rounded border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>編輯</span>
                  </button>

                  {hasContent && (
                    <button
                      type="button"
                      onClick={() => openArchiveReplaceModal(origIdx)}
                      title="將此舊址轉為歷史留存參考，並於視窗填寫新址取代"
                      className="px-2 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Archive className="w-3 h-3" />
                      <span>封存換新</span>
                    </button>
                  )}

                  {activeItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const list = allAddresses.filter((_, i) => i !== origIdx);
                        setEditingPartner({
                          ...editingPartner,
                          addresses: list,
                          address: syncPrimaryAddressField(list)
                        });
                      }}
                      title="刪除此廠區據點"
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* 第 2 行：郵遞區號 + 完整地址 + 廠區備註 */}
              <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-600 min-w-0 flex-wrap">
                <span className="inline-flex items-center gap-1 min-w-0">
                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                  {addr.postalCode && (
                    <span className="font-mono text-[10px] text-slate-500">[{addr.postalCode}]</span>
                  )}
                  <span className={addressDisplay ? 'text-slate-800 font-medium break-all' : 'text-amber-600 italic'}>
                    {addressDisplay || '尚未填寫詳細地址（點右側「編輯」補填）'}
                  </span>
                </span>
                {addr.notes && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 truncate max-w-[320px]">
                    註：{addr.notes}
                  </span>
                )}
              </div>
            </div>
          );
        })}

        {filteredActiveItems.length === 0 && (
          <div className="p-6 text-center text-xs text-slate-500">
            {activeItems.length > 0
              ? `查無符合「${branchSearch}」的廠區／據點。`
              : '尚無據點資料，請點擊右上角新增廠區或據點。'}
          </div>
        )}
      </div>

      {/* 歷史留存舊址（唯讀靜態參考清單） */}
      {historicalItems.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-100/80 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowHistorical(prev => !prev)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-1.5">
              <History className="w-4 h-4 text-slate-500" />
              <span>歷史留存舊址參考（唯讀靜態資料，共 {historicalItems.length} 筆）</span>
            </span>
            {showHistorical ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showHistorical && (
            <div className="px-4 pb-3 pt-1 space-y-2 border-t border-slate-200">
              {historicalItems.map(({ addr, origIdx }) => (
                <div
                  key={addr.id || origIdx}
                  className="p-3 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                        歷史舊址
                      </span>
                      {addr.label && (
                        <span className="text-[11px] font-bold text-slate-600">[{addr.label}]</span>
                      )}
                      <span className="font-mono font-bold text-slate-800 break-all">
                        {addr.postalCode ? `[${addr.postalCode}] ` : ''}
                        {addr.city || ''}
                        {addr.district || ''}
                        {addr.streetAddress || (!addr.city && !addr.district ? addr.fullAddress : '')}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      封存時間：{formatPartnerArchiveTime(addr.archivedAt) || '歷史紀錄'}
                      {addr.archiveNote ? ` · ${addr.archiveNote}` : ''}
                    </div>
                  </div>

                  {addr.streetAddress && activeItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleCopyStreetToFirstActive(addr.streetAddress)}
                      className="px-2.5 py-1 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Copy className="w-3 h-3" />
                      <span>帶入原路街段至目前主址</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 新增／編輯廠區據點獨立彈窗 */}
      {modalState &&
        createPortal(
          <div
            onClick={e => {
              e.stopPropagation();
              setModalState(null);
            }}
            className="fixed inset-0 z-[1000010] flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in"
          >
            <div
              onClick={e => e.stopPropagation()}
              className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh] animate-in zoom-in-95 duration-150"
            >
              {/* Header */}
              <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Factory className="w-4 h-4 text-amber-400 shrink-0" />
                  <h4 className="text-sm font-extrabold truncate">
                    {modalState.mode === 'EDIT'
                      ? `編輯廠區／據點資訊：${modalState.draft.label || '未命名'}`
                      : modalState.mode === 'ARCHIVE_REPLACE'
                      ? '封存舊址並填寫新廠區／據點地址'
                      : modalState.draft.addressType === 'FACTORY'
                      ? '新增廠區 / 分廠資訊'
                      : isClientOnly
                      ? '新增現勘據點地址'
                      : '新增營業據點 / 辦公室'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setModalState(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                {modalState.mode === 'ARCHIVE_REPLACE' && (
                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
                    確認儲存後，原舊址將自動移至下方「歷史留存舊址參考」保留查核軌跡，並以此新填資料取代。
                  </div>
                )}

                {modalError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold">
                    ⚠️ {modalError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">據點 / 廠區性質</label>
                    <select
                      value={modalState.draft.addressType || 'COMMUNICATION'}
                      onChange={e =>
                        setModalState(prev =>
                          prev
                            ? {
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  addressType: e.target.value as PartnerAddress['addressType']
                                }
                              }
                            : null
                        )
                      }
                      className="w-full text-xs p-2 bg-white border border-slate-300 rounded-lg font-semibold"
                    >
                      {Object.entries(BRANCH_TYPE_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      廠區 / 據點名稱 <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      autoFocus
                      value={modalState.draft.label || ''}
                      onChange={e =>
                        setModalState(prev =>
                          prev ? { ...prev, draft: { ...prev.draft, label: e.target.value } } : null
                        )
                      }
                      placeholder={
                        isClientOnly
                          ? '例：台北總部 / 南港工務所'
                          : '例：公司總部、永康加工廠、南科18廠'
                      }
                      className="w-full text-xs p-2 bg-white border border-slate-300 rounded-lg font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      廠區 / 據點專屬電話
                    </label>
                    <input
                      type="text"
                      value={formatTaiwanPhoneInput(modalState.draft.phone || '')}
                      onChange={e =>
                        setModalState(prev =>
                          prev
                            ? {
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  phone: stripTaiwanPhoneForStorage(e.target.value, true)
                                }
                              }
                            : null
                        )
                      }
                      placeholder="06-2664306 / 0953-513597"
                      className="w-full text-xs p-2 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      廠區 / 據點專屬傳真 (Fax)
                    </label>
                    <input
                      type="text"
                      value={formatTaiwanPhoneInput(modalState.draft.fax || '')}
                      onChange={e =>
                        setModalState(prev =>
                          prev
                            ? {
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  fax: stripTaiwanPhoneForStorage(e.target.value, true)
                                }
                              }
                            : null
                        )
                      }
                      placeholder="06-2664306"
                      className="w-full text-xs p-2 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      駐廠窗口 / 收貨聯絡人
                    </label>
                    <input
                      type="text"
                      value={modalState.draft.contactPerson || ''}
                      onChange={e =>
                        setModalState(prev =>
                          prev
                            ? { ...prev, draft: { ...prev.draft, contactPerson: e.target.value } }
                            : null
                        )
                      }
                      placeholder="例：王廠長 / 張小姐"
                      className="w-full text-xs p-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <TaiwanAddressPicker
                    label="詳細地址（郵遞區號 / 縣市 / 鄉鎮市區 / 路街號）"
                    value={{
                      postalCode: modalState.draft.postalCode,
                      city: modalState.draft.city,
                      district: modalState.draft.district,
                      streetAddress: modalState.draft.streetAddress,
                      fullAddress: modalState.draft.fullAddress
                    }}
                    onChange={val =>
                      setModalState(prev =>
                        prev
                          ? {
                              ...prev,
                              draft: {
                                ...prev.draft,
                                postalCode: val.postalCode || '',
                                city: val.city || '',
                                district: val.district || '',
                                streetAddress: val.streetAddress || '',
                                fullAddress: val.fullAddress || ''
                              }
                            }
                          : null
                      )
                    }
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    廠區 / 進貨動線或收貨時間備註
                  </label>
                  <input
                    type="text"
                    value={modalState.draft.notes || ''}
                    onChange={e =>
                      setModalState(prev =>
                        prev ? { ...prev, draft: { ...prev.draft, notes: e.target.value } } : null
                      )
                    }
                    placeholder="例：17噸大貨車請走西門、限 08:30~16:30 收貨"
                    className="w-full text-xs p-2 bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <label className="flex items-center gap-2 p-2.5 rounded-lg bg-indigo-50/60 border border-indigo-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={modalState.setAsPrimary}
                    onChange={e =>
                      setModalState(prev =>
                        prev ? { ...prev, setAsPrimary: e.target.checked } : null
                      )
                    }
                    className="rounded text-indigo-600 focus:ring-0"
                  />
                  <span className="text-xs font-bold text-indigo-900">
                    設為主要代表據點（置於列表最上方第 1 筆，並同步為主檔代表地址）
                  </span>
                </label>
              </div>

              {/* Footer */}
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setModalState(null)}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBranchModal}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{modalState.mode === 'EDIT' ? '確認更新廠區' : '確認加入列表'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export const PartnerContactsTab: React.FC<PartnerAddressesContactsTabProps> = ({
  editingPartner,
  setEditingPartner,
  isClientOnly
}) => {
  const activeBranches = useMemo(
    () => (editingPartner.addresses || []).filter(a => !a.isHistorical && !a.isDeleted),
    [editingPartner.addresses]
  );

  const resolveBranchDefaultPhone = (addressId?: string): string => {
    if (addressId) {
      const matched = activeBranches.find(b => b.id === addressId);
      if (matched?.phone?.trim()) {
        return stripTaiwanPhoneForStorage(matched.phone);
      }
    }
    return stripTaiwanPhoneForStorage(editingPartner.phone || activeBranches[0]?.phone || '');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-xs font-bold text-slate-900">
            {isClientOnly ? '業主窗口名冊' : '商業夥伴多元聯絡人'}
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            選擇所屬廠區時會自動帶入該廠區電話（未填廠區電話則帶入公司總機），您可自由修改或於後方加註「#分機號碼」，行動電話則依個人實際資訊填寫。
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const list = editingPartner.contacts ? [...editingPartner.contacts] : [];
            const defaultCompanyPhone = stripTaiwanPhoneForStorage(
              editingPartner.phone || activeBranches[0]?.phone || ''
            );
            list.push({
              id: `PCON-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
              partnerId: editingPartner.id,
              contactType: 'ENGINEERING',
              addressId: '',
              branchLabel: '',
              name: '',
              title: isClientOnly ? '現勘工地窗口' : '工務窗口',
              phone: defaultCompanyPhone,
              mobile: '',
              extension: '',
              email: '',
              notes: '',
              isDeleted: false
            });
            setEditingPartner({ ...editingPartner, contacts: list });
          }}
          className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>新增聯絡人</span>
        </button>
      </div>

      <div className="space-y-3">
        {(editingPartner.contacts || []).map((con, idx) => {
          const branchOrCompanyDefault = resolveBranchDefaultPhone(con.addressId);
          const currentStoredPhone = stripTaiwanPhoneForStorage(con.phone || '');
          const canQuickFillDefault =
            Boolean(branchOrCompanyDefault) && currentStoredPhone !== branchOrCompanyDefault;

          return (
            <div key={con.id || idx} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-slate-700 text-xs">
                  {idx === 0 ? '主要業務窗口' : `聯絡人 #${idx + 1}`}
                </span>
                {(editingPartner.contacts || []).length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const list = editingPartner.contacts!.filter((_, i) => i !== idx);
                      setEditingPartner({ ...editingPartner, contacts: list });
                    }}
                    className="text-slate-400 hover:text-red-600 text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>刪除</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">姓名</label>
                  <input
                    type="text"
                    value={con.name}
                    onChange={e => {
                      const list = [...(editingPartner.contacts || [])];
                      list[idx] = { ...list[idx], name: e.target.value };
                      setEditingPartner({
                        ...editingPartner,
                        contacts: list,
                        contactPerson: idx === 0 ? e.target.value : editingPartner.contactPerson
                      });
                    }}
                    placeholder="聯絡人姓名"
                    className="w-full text-xs p-2 bg-white border border-slate-300 rounded font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">職稱</label>
                  <input
                    type="text"
                    value={con.title || ''}
                    onChange={e => {
                      const list = [...(editingPartner.contacts || [])];
                      list[idx] = { ...list[idx], title: e.target.value };
                      setEditingPartner({ ...editingPartner, contacts: list });
                    }}
                    placeholder="例：廠務主任、專案經理"
                    className="w-full text-xs p-2 bg-white border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                    所屬廠區 / 據點
                  </label>
                  <select
                    value={con.addressId || ''}
                    onChange={e => {
                      const selectedId = e.target.value;
                      const prevDefaultPhone = resolveBranchDefaultPhone(con.addressId);
                      const matched = activeBranches.find(b => b.id === selectedId);
                      const nextDefaultPhone = resolveBranchDefaultPhone(selectedId);
                      const existingPhone = stripTaiwanPhoneForStorage(con.phone || '');
                      const shouldAutoFillPhone =
                        Boolean(nextDefaultPhone) &&
                        (!existingPhone || existingPhone === prevDefaultPhone);

                      const list = [...(editingPartner.contacts || [])];
                      list[idx] = {
                        ...list[idx],
                        addressId: selectedId || '',
                        branchLabel: matched?.label || '',
                        phone: shouldAutoFillPhone ? nextDefaultPhone : con.phone || ''
                      };
                      setEditingPartner({ ...editingPartner, contacts: list });
                    }}
                    className="w-full text-xs p-2 bg-white border border-slate-300 rounded font-medium"
                  >
                    <option value="">全公司通用／未指定</option>
                    {activeBranches.map((b, bIdx) => (
                      <option key={b.id || bIdx} value={b.id}>
                        {b.label || `據點 #${bIdx + 1}`}
                        {b.city ? ` (${b.city}${b.district || ''})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <label className="text-[10px] font-bold text-slate-500">電話 / #分機</label>
                    {canQuickFillDefault && (
                      <button
                        type="button"
                        onClick={() => {
                          const list = [...(editingPartner.contacts || [])];
                          list[idx] = { ...list[idx], phone: branchOrCompanyDefault };
                          setEditingPartner({ ...editingPartner, contacts: list });
                        }}
                        className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                        title={`帶入${con.addressId ? '所屬廠區' : '公司'}電話 ${formatTaiwanPhoneInput(branchOrCompanyDefault)}`}
                      >
                        帶入{con.addressId ? '廠區' : '公司'}電話
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={formatTaiwanPhoneInput(con.phone || '')}
                    onChange={e => {
                      const list = [...(editingPartner.contacts || [])];
                      list[idx] = {
                        ...list[idx],
                        phone: stripTaiwanPhoneForStorage(e.target.value, true)
                      };
                      setEditingPartner({ ...editingPartner, contacts: list });
                    }}
                    placeholder="06-2664306#101"
                    className="w-full text-xs p-2 font-mono bg-white border border-slate-300 rounded"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                    行動電話（選填）
                  </label>
                  <input
                    type="text"
                    value={formatTaiwanPhoneInput(con.mobile || '')}
                    onChange={e => {
                      const list = [...(editingPartner.contacts || [])];
                      list[idx] = {
                        ...list[idx],
                        mobile: stripTaiwanPhoneForStorage(e.target.value, true)
                      };
                      setEditingPartner({
                        ...editingPartner,
                        contacts: list
                      });
                    }}
                    placeholder="0953-513597"
                    className="w-full text-xs p-2 font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
              </div>

              {/* 業務負責範疇 / 注意事項備註欄 */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                  業務備註 / 注意事項
                </label>
                <input
                  type="text"
                  value={con.notes || ''}
                  onChange={e => {
                    const list = [...(editingPartner.contacts || [])];
                    list[idx] = { ...list[idx], notes: e.target.value };
                    setEditingPartner({ ...editingPartner, contacts: list });
                  }}
                  placeholder="例：主要負責北區叫料排程與對帳／下午三點後較易聯絡／開立發票需先傳真確認"
                  className="w-full text-xs p-2 bg-white border border-slate-300 rounded"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
