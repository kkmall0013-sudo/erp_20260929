import React, { useMemo, useState } from 'react';
import {
  Users2,
  Layers,
  RotateCcw,
  Link2,
  CopyPlus,
  Unlink,
  Search,
  Plus,
  X
} from 'lucide-react';
import { BusinessPartner, PartnerAddress } from '../../../types/erp';
import { formatTaiwanPhoneInput, stripTaiwanPhoneForStorage } from '../../../utils/phoneFormat';
import { TaiwanIdTaxValidatorWidget } from '../../widgets/TaiwanIdTaxValidatorWidget';
import { TaiwanAddressPicker, TaiwanAddressValue } from '../../widgets/TaiwanAddressPicker';

export interface MappedCategoryItem {
  mainCategory: string;
  subCategories: string[];
}

export interface PartnerBasicInfoTabProps {
  editingPartner: BusinessPartner;
  setEditingPartner: React.Dispatch<React.SetStateAction<BusinessPartner>>;
  allPartners?: BusinessPartner[];
  categoryTree: MappedCategoryItem[];
  isClientOnly: boolean;
  isPerson: boolean;
  isTaxRequired: boolean;
  lastRemovedTag: string | null;
  setLastRemovedTag: React.Dispatch<React.SetStateAction<string | null>>;
  showToast: (msg: string) => void;
  hideFinanceFields?: boolean;
  onLinkExistingPartner?: (targetPartnerId: string, groupName?: string) => void;
  onUnlinkGroup?: () => void;
  onCreateSisterPartner?: () => void;
  pendingLinkPartnerIds?: string[];
  onRemovePendingLinkPartner?: (targetPartnerId: string) => void;
}

export const PartnerBasicInfoTab: React.FC<PartnerBasicInfoTabProps> = ({
  editingPartner,
  setEditingPartner,
  allPartners = [],
  categoryTree,
  isClientOnly,
  isPerson,
  isTaxRequired,
  lastRemovedTag,
  setLastRemovedTag,
  showToast,
  hideFinanceFields = false,
  onLinkExistingPartner,
  onUnlinkGroup,
  onCreateSisterPartner,
  pendingLinkPartnerIds = [],
  onRemovePendingLinkPartner
}) => {
  const [linkSearchTerm, setLinkSearchTerm] = useState('');

  const defaultCat = categoryTree[0]?.mainCategory || '鋼鐵';
  const currentTags =
    editingPartner.categoryTags && editingPartner.categoryTags.length > 0
      ? editingPartner.categoryTags
      : editingPartner.categoryMain
      ? [editingPartner.categoryMain]
      : [defaultCat];

  const partnerStatusMeta = [
    { value: 'ACTIVE', label: '正常往來' },
    { value: 'WARNING', label: '觀察警示' },
    { value: 'PAYMENT_LOCKED', label: '暫停付款' },
    { value: 'SUSPENDED', label: '已解散 / 廢止 / 歇業封存' }
  ];

  const archiveTargets = useMemo(() => {
    return allPartners
      .filter(p => !p.isDeleted && p.id !== editingPartner.id)
      .slice(0, 600);
  }, [allPartners, editingPartner.id]);

  const isExistingInDb = useMemo(
    () => allPartners.some(p => p.id === editingPartner.id),
    [allPartners, editingPartner.id]
  );

  const pendingLinkPartners = useMemo(() => {
    if (pendingLinkPartnerIds.length === 0) return [];
    const setIds = new Set(pendingLinkPartnerIds);
    return allPartners.filter(p => !p.isDeleted && setIds.has(p.id));
  }, [allPartners, pendingLinkPartnerIds]);

  const groupSizeById = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of allPartners) {
      if (p.isDeleted || !p.partnerGroupId) continue;
      map.set(p.partnerGroupId, (map.get(p.partnerGroupId) || 0) + 1);
    }
    return map;
  }, [allPartners]);

  const sisterMembers = useMemo(() => {
    if (!editingPartner.partnerGroupId) return [];
    return allPartners.filter(
      p => !p.isDeleted && p.id !== editingPartner.id && p.partnerGroupId === editingPartner.partnerGroupId
    );
  }, [allPartners, editingPartner.id, editingPartner.partnerGroupId]);

  const linkSearchMatches = useMemo(() => {
    const q = linkSearchTerm.trim().toLowerCase();
    if (!q) return { items: [] as BusinessPartner[], total: 0 };
    const pendingSet = new Set(pendingLinkPartnerIds);
    const filtered = allPartners.filter(p => {
      if (p.isDeleted || p.id === editingPartner.id) return false;
      if (editingPartner.partnerGroupId && p.partnerGroupId === editingPartner.partnerGroupId) return false;
      if (pendingSet.has(p.id)) return false;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.taxId || '').toLowerCase().includes(q) ||
        (p.bpCode || '').toLowerCase().includes(q) ||
        (p.representative || '').toLowerCase().includes(q)
      );
    });
    return { items: filtered.slice(0, 15), total: filtered.length };
  }, [allPartners, editingPartner.id, editingPartner.partnerGroupId, linkSearchTerm, pendingLinkPartnerIds]);

  const activeAddresses = useMemo(
    () => (editingPartner.addresses || []).filter(a => !a.isHistorical && !a.isDeleted),
    [editingPartner.addresses]
  );
  const primaryActiveAddr = activeAddresses[0];

  const handlePrimaryAddressChange = (val: TaiwanAddressValue) => {
    setEditingPartner(prev => {
      const list = [...(prev.addresses || [])];
      const idx = list.findIndex(a => !a.isHistorical && !a.isDeleted);
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          postalCode: val.postalCode || '',
          city: val.city || '',
          district: val.district || '',
          streetAddress: val.streetAddress || '',
          fullAddress: val.fullAddress || ''
        };
      } else {
        const fresh: PartnerAddress = {
          id: `PADDR-${Date.now()}-1`,
          partnerId: prev.id,
          addressType: 'COMMUNICATION',
          label: isClientOnly ? '主要通訊地址' : '公司本部地址',
          postalCode: val.postalCode || '',
          city: val.city || '',
          district: val.district || '',
          streetAddress: val.streetAddress || '',
          fullAddress: val.fullAddress || '',
          isHistorical: false,
          isDeleted: false
        };
        list.unshift(fresh);
      }
      return {
        ...prev,
        addresses: list,
        address: val.fullAddress || ''
      };
    });
  };

  return (
    <div className="space-y-4">
      {/* 業主名冊專屬說明橫幅 */}
      {isClientOnly && (
        <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl flex items-center justify-between text-xs gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Users2 className="w-4 h-4 text-indigo-600 shrink-0" />
            <div>
              <span className="font-bold text-indigo-950">業主名冊專屬建檔版面</span>
              <span className="text-[11px] text-indigo-700 block">
                公司法人統編（8 碼）與個人業主／工班身分證字號均支援暫無時留空待補，填寫時自動檢核格式。
              </span>
            </div>
          </div>
          <label className="flex items-center gap-2 px-3 py-1.5 bg-white border border-indigo-200 rounded-lg shadow-2xs cursor-pointer font-bold text-indigo-900 shrink-0">
            <input
              type="checkbox"
              checked={Boolean(editingPartner.isIndividual)}
              onChange={e => {
                const checked = e.target.checked;
                setEditingPartner({
                  ...editingPartner,
                  isIndividual: checked,
                  entityType: checked ? 'NATURAL_PERSON' : 'CORPORATION'
                });
              }}
              className="rounded text-indigo-600"
            />
            <span>個人自建/自住業主 (免身分證)</span>
          </label>
        </div>
      )}

      {/* 法人別與業務身分 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            實體組織型態 (法人別)
          </label>
          <div className="flex items-center gap-4 mt-2 flex-wrap">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="radio"
                name="modalEntityType"
                checked={editingPartner.entityType !== 'NATURAL_PERSON' && !editingPartner.isIndividual}
                onChange={() =>
                  setEditingPartner({
                    ...editingPartner,
                    entityType: 'CORPORATION',
                    isIndividual: false
                  })
                }
                className="text-indigo-600"
              />
              <span>公司法人 (公司／行號，統編可留空待補)</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="radio"
                name="modalEntityType"
                checked={editingPartner.entityType === 'NATURAL_PERSON' || Boolean(editingPartner.isIndividual)}
                onChange={() =>
                  setEditingPartner({
                    ...editingPartner,
                    entityType: 'NATURAL_PERSON',
                    isIndividual: true
                  })
                }
                className="text-indigo-600"
              />
              <span>自然人 (個人業主/工班師傅，身分證選填)</span>
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            業務身分定義 <span className="text-red-500">* (至少須勾選一項)</span>
          </label>
          <div className="flex items-center gap-4 mt-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editingPartner.isCustomer)}
                onChange={e => {
                  const newChecked = e.target.checked;
                  if (!newChecked && !editingPartner.isVendor) {
                    showToast('⚠️ 業務身分至少須勾選一項（業主或合作廠商）');
                    return;
                  }
                  const nextIsCust = newChecked;
                  const nextIsVend = Boolean(editingPartner.isVendor);
                  const nextType = nextIsCust && nextIsVend ? 'BOTH' : nextIsCust ? 'CUSTOMER' : 'VENDOR';
                  setEditingPartner({
                    ...editingPartner,
                    isCustomer: nextIsCust,
                    type: nextType
                  });
                }}
                className="rounded text-indigo-600"
              />
              <span>業主 (客戶 / 發包方)</span>
            </label>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editingPartner.isVendor)}
                onChange={e => {
                  const newChecked = e.target.checked;
                  if (!newChecked && !editingPartner.isCustomer) {
                    showToast('⚠️ 業務身分至少須勾選一項（業主或合作廠商）');
                    return;
                  }
                  const nextIsVend = newChecked;
                  const nextIsCust = Boolean(editingPartner.isCustomer);
                  const nextType = nextIsCust && nextIsVend ? 'BOTH' : nextIsCust ? 'CUSTOMER' : 'VENDOR';
                  setEditingPartner({
                    ...editingPartner,
                    isVendor: nextIsVend,
                    type: nextType,
                    categoryMain: nextIsVend ? editingPartner.categoryMain || defaultCat : editingPartner.categoryMain
                  });
                }}
                className="rounded text-indigo-600"
              />
              <span>合作廠商 (協力包商 / 材料商)</span>
            </label>
          </div>
        </div>
      </div>

      {/* 合作型態與廠商分類標籤 */}
      {editingPartner.isVendor && (
        <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
          {/* 合作型態：公司行號 / 點工零工 / 工班班頭 */}
          <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-amber-200/70">
            <span className="text-xs font-bold text-amber-950">
              合作廠商型態（皆隸屬合作廠商，非個人業主）：
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              {(
                [
                  { key: 'COMPANY', label: '公司 / 行號' },
                  { key: 'INDIVIDUAL_LABOR', label: '協力人員（點工 / 零工）' },
                  { key: 'CREW_TEAM', label: '工班（聯絡人即班頭）' }
                ] as const
              ).map(opt => {
                const activeKind =
                  editingPartner.vendorKind ||
                  (editingPartner.entityType === 'NATURAL_PERSON' || editingPartner.isIndividual
                    ? 'INDIVIDUAL_LABOR'
                    : 'COMPANY');
                const isSelected = activeKind === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      const isNatural = opt.key !== 'COMPANY' && !/^\d{8}$/.test((editingPartner.taxId || '').trim());
                      setEditingPartner({
                        ...editingPartner,
                        vendorKind: opt.key,
                        entityType: isNatural ? 'NATURAL_PERSON' : opt.key === 'COMPANY' ? 'CORPORATION' : editingPartner.entityType,
                        isIndividual: isNatural ? true : opt.key === 'COMPANY' ? false : editingPartner.isIndividual
                      });
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-100/60'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between flex-wrap gap-2">
            <label className="block text-xs font-bold text-amber-950 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-amber-700" />
              <span>專業分類標籤（可複選，詳細子分類與主項目設定請至「多元工種服務」頁籤）</span>
              <span className="text-red-500">* (至少保留 1 項)</span>
            </label>
            {currentTags.length <= 1 && (
              <span className="text-[11px] font-semibold text-amber-800 bg-amber-100/80 border border-amber-300 px-2.5 py-0.5 rounded-lg">
                僅剩 1 個標籤時不可刪除
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap p-2.5 bg-white border border-amber-300 rounded-xl min-h-[48px]">
            {currentTags.map((tag, tIdx) => {
              const canDeleteTag = currentTags.length > 1;
              return (
                <span
                  key={`${tag}-${tIdx}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold shadow-2xs bg-amber-50 text-amber-900 border border-amber-300"
                >
                  <span>{tag}</span>
                  {canDeleteTag && (
                    <button
                      type="button"
                      onClick={() => {
                        if (currentTags.length <= 1) {
                          showToast('⚠️ 至少須保留 1 個分類標籤！');
                          return;
                        }
                        const newTags = currentTags.filter((_, idx) => idx !== tIdx);
                        let nextSc = (editingPartner.serviceCategories || []).filter(s => s.main !== tag);
                        if (nextSc.length > 0 && !nextSc.some(s => s.isPrimary)) {
                          nextSc = nextSc.map((s, idx) => ({ ...s, isPrimary: idx === 0 }));
                        }
                        const primarySc = nextSc.find(s => s.isPrimary) || nextSc[0];
                        setEditingPartner({
                          ...editingPartner,
                          categoryTags: newTags,
                          serviceCategories: nextSc,
                          categoryMain: primarySc?.main || newTags[0] || '',
                          serviceCategoryMain: primarySc?.main || newTags[0] || '',
                          categorySub: primarySc?.sub ?? editingPartner.categorySub,
                          serviceCategorySub: primarySc?.sub ?? editingPartner.serviceCategorySub
                        });
                        setLastRemovedTag(tag);
                        showToast(`✓ 已移除標籤「${tag}」`);
                      }}
                      title={`移除標籤「${tag}」`}
                      className="ml-0.5 p-0.5 rounded-full text-amber-700 hover:bg-rose-100 hover:text-rose-700 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </span>
              );
            })}

            {/* 下拉添加字典標籤 */}
            <select
              value=""
              onChange={e => {
                const selected = e.target.value;
                if (!selected) return;
                if (!currentTags.includes(selected)) {
                  const updated = [...currentTags, selected];
                  const existingSc = editingPartner.serviceCategories || [];
                  const matchedGroup = categoryTree.find(g => g.mainCategory === selected);
                  const firstSub = matchedGroup?.subCategories?.[0] || '';
                  const nextSc = existingSc.some(s => s.main === selected)
                    ? existingSc
                    : [
                        ...existingSc,
                        {
                          id: `SC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                          main: selected,
                          sub: firstSub,
                          isPrimary: existingSc.length === 0
                        }
                      ];
                  const primarySc = nextSc.find(s => s.isPrimary) || nextSc[0];
                  setEditingPartner({
                    ...editingPartner,
                    categoryTags: updated,
                    serviceCategories: nextSc,
                    categoryMain: primarySc?.main || updated[0],
                    serviceCategoryMain: primarySc?.main || updated[0],
                    categorySub: primarySc?.sub ?? editingPartner.categorySub,
                    serviceCategorySub: primarySc?.sub ?? editingPartner.serviceCategorySub
                  });
                  showToast(`✓ 已加入專業分類「${selected}」`);
                }
              }}
              className="text-xs py-1.5 px-2 bg-amber-50 border border-dashed border-amber-400 rounded-lg text-amber-900 font-semibold cursor-pointer"
            >
              <option value="">＋ 新增專業分類...</option>
              {categoryTree
                .filter(g => !currentTags.includes(g.mainCategory))
                .map(g => (
                  <option key={g.mainCategory} value={g.mainCategory}>
                    {g.mainCategory}
                  </option>
                ))}
            </select>
          </div>

          {lastRemovedTag && (
            <div className="flex items-center justify-between p-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs">
              <span>剛才移除了標籤：{lastRemovedTag}</span>
              <button
                type="button"
                onClick={() => {
                  const existing = editingPartner.categoryTags || [];
                  if (existing.includes(lastRemovedTag)) {
                    setLastRemovedTag(null);
                    return;
                  }
                  const existingSc = editingPartner.serviceCategories || [];
                  const matchedGroup = categoryTree.find(g => g.mainCategory === lastRemovedTag);
                  const nextSc = existingSc.some(s => s.main === lastRemovedTag)
                    ? existingSc
                    : [
                        ...existingSc,
                        {
                          id: `SC-${Date.now()}-restore`,
                          main: lastRemovedTag,
                          sub: matchedGroup?.subCategories?.[0] || '',
                          isPrimary: existingSc.length === 0
                        }
                      ];
                  setEditingPartner({
                    ...editingPartner,
                    categoryTags: [...existing, lastRemovedTag],
                    serviceCategories: nextSc
                  });
                  setLastRemovedTag(null);
                }}
                className="px-2.5 py-0.5 rounded bg-emerald-600 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>復原</span>
              </button>
            </div>
          )}

          {/* 獨立欄位：營業項目 / 供應產品明細 */}
          <div>
            <label className="block text-xs font-bold text-amber-950 mb-1">
              營業項目 / 供應產品明細（供關鍵字精準檢索）
            </label>
            <textarea
              rows={2}
              value={editingPartner.businessItems || ''}
              onChange={e => setEditingPartner({ ...editingPartner, businessItems: e.target.value })}
              placeholder="例：H型鋼、C型鋼、彩色浪板、鋼結構組立、防水防火塗料、吊車出租..."
              className="w-full text-xs p-2.5 bg-white border border-amber-300 rounded-lg focus:ring-2 focus:ring-amber-500/20"
            />
          </div>
        </div>
      )}

      {/* 名稱與統編驗證機小程式 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            {isClientOnly ? '業主全銜 / 客戶名稱' : '夥伴名稱 / 公司全稱'} <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={editingPartner.name}
            onChange={e => setEditingPartner({ ...editingPartner, name: e.target.value })}
            placeholder={isPerson ? '例：林建國 (個人業主/地主代表)' : '例：宏聯資產開發股份有限公司'}
            className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500/20 font-bold"
          />
        </div>

        <div>
          <TaiwanIdTaxValidatorWidget
            type={isPerson ? 'NATIONAL_ID' : 'TAX_ID'}
            value={editingPartner.taxId || ''}
            onChange={val => setEditingPartner({ ...editingPartner, taxId: val })}
            label={
              isPerson
                ? '身分證字號 (自然人／工班師傅選填，免強制)'
                : isTaxRequired
                ? '公司統一編號 (8 碼必填)'
                : '公司統一編號 (8 碼，暫無可留空待補)'
            }
            required={isTaxRequired}
          />
        </div>
      </div>

      {/* 負責人與公司代表電話／傳真／信箱 */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            {isPerson ? '業主/聯絡代表姓名' : '負責人姓名'}
          </label>
          <input
            type="text"
            value={editingPartner.representative || ''}
            onChange={e => setEditingPartner({ ...editingPartner, representative: e.target.value })}
            placeholder={isPerson ? '填寫聯絡代表' : '公司代表人'}
            className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            公司電話 / 主要電話
          </label>
          <input
            type="text"
            value={formatTaiwanPhoneInput(editingPartner.phone || '')}
            onChange={e =>
              setEditingPartner({
                ...editingPartner,
                phone: stripTaiwanPhoneForStorage(e.target.value, true)
              })
            }
            placeholder="06-2664306 / 0953-513597"
            className="w-full text-xs p-2.5 font-mono bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            傳真機號碼 (Fax)
          </label>
          <input
            type="text"
            value={formatTaiwanPhoneInput(editingPartner.fax || '')}
            onChange={e =>
              setEditingPartner({
                ...editingPartner,
                fax: stripTaiwanPhoneForStorage(e.target.value, true)
              })
            }
            placeholder="06-2664306 / 02-23456789"
            className="w-full text-xs p-2.5 font-mono bg-white border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            公司電子信箱
          </label>
          <input
            type="email"
            value={editingPartner.email || ''}
            onChange={e => setEditingPartner({ ...editingPartner, email: e.target.value })}
            placeholder="service@company.com.tw"
            className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* 主要公司／通訊住址（直接在基本身分完成，多廠區請至左側「多廠區與據點地址」維護） */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
        <TaiwanAddressPicker
          label={isClientOnly ? '主要通訊／聯絡住址' : '公司主要營業／聯絡住址'}
          value={
            primaryActiveAddr
              ? {
                  postalCode: primaryActiveAddr.postalCode,
                  city: primaryActiveAddr.city,
                  district: primaryActiveAddr.district,
                  streetAddress: primaryActiveAddr.streetAddress,
                  fullAddress: primaryActiveAddr.fullAddress
                }
              : editingPartner.address || ''
          }
          onChange={handlePrimaryAddressChange}
          compact
          showAutoParse={false}
        />
        {activeAddresses.length > 1 && (
          <div className="text-[11px] text-indigo-700 font-semibold">
            📍 目前共有 {activeAddresses.length} 處廠區／據點地址（分廠專屬電話、傳真與駐廠窗口可於左側「多廠區與據點地址」頁籤管理）。
          </div>
        )}
      </div>

      {/* 收付款方式、匯費約定與票期條件 */}
      {!hideFinanceFields && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isClientOnly ? '常見／預設收款方式' : '常見／預設付款方式'}
            </label>
            <select
              value={editingPartner.preferredPaymentMethod || 'UNSPECIFIED'}
              onChange={e =>
                setEditingPartner({
                  ...editingPartner,
                  preferredPaymentMethod: e.target.value as BusinessPartner['preferredPaymentMethod']
                })
              }
              className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg font-bold"
            >
              <option value="UNSPECIFIED">未指定（匯款 / 支票 / 現金 / 混合皆可）</option>
              <option value="TRANSFER">🏦 銀行匯款轉帳</option>
              <option value="CHECK">💳 開立／收受支票</option>
              <option value="CASH">💵 現金交付</option>
            </select>
          </div>

          {!isClientOnly && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                手續費／匯費負擔方 (僅匯款適用)
              </label>
              {editingPartner.preferredPaymentMethod === 'TRANSFER' ? (
                <select
                  value={editingPartner.bankFeePayer || 'COMPANY'}
                  onChange={e =>
                    setEditingPartner({
                      ...editingPartner,
                      bankFeePayer: e.target.value as BusinessPartner['bankFeePayer']
                    })
                  }
                  className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg font-bold"
                >
                  <option value="COMPANY">🏢 公司自行吸收 (請款 100 全額匯 100)</option>
                  <option value="PARTNER">👤 廠商自付 (匯款時內扣手續費)</option>
                </select>
              ) : (
                <div className="w-full text-xs p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-slate-500 font-medium">
                  {editingPartner.preferredPaymentMethod === 'CHECK'
                    ? '支票往來無跨行匯款手續費'
                    : editingPartner.preferredPaymentMethod === 'CASH'
                    ? '現金交易無銀行匯款手續費'
                    : '尚未指定付款方式（選用匯款後可設定匯費）'}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {isClientOnly ? '請款收款天數' : '付款條件天數 (票期)'}
            </label>
            <select
              value={editingPartner.paymentTermsDays ?? 30}
              onChange={e =>
                setEditingPartner({
                  ...editingPartner,
                  paymentTermsDays: Number(e.target.value)
                })
              }
              className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg font-bold"
            >
              <option value={-1}>未指定</option>
              <option value={0}>0 天 (即期給付)</option>
              <option value={30}>30 天 (月結 30 天)</option>
              <option value={45}>45 天</option>
              <option value={60}>60 天 (二個月票期)</option>
              <option value={90}>90 天 (三個月票期)</option>
            </select>
          </div>
        </div>
      )}

      {!hideFinanceFields && (
        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            慣用付款方式備註 (自由填寫，對帳／請款時自動提示會計與出納)
          </label>
          <input
            type="text"
            value={editingPartner.paymentMethodNotes || ''}
            onChange={e => setEditingPartner({ ...editingPartner, paymentMethodNotes: e.target.value })}
            placeholder="例：月結30天支票、每月7/17/27日對帳電匯、現場完工領現..."
            className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg"
          />
        </div>
      )}

      {/* 營運狀態與封存／更名沿革引導（解散、廢止、家族交接承接設定） */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              商業登記／營運狀態
            </label>
            <select
              value={editingPartner.status || 'ACTIVE'}
              onChange={e =>
                setEditingPartner({
                  ...editingPartner,
                  status: e.target.value as BusinessPartner['status']
                })
              }
              className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg font-bold"
            >
              {partnerStatusMeta.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              封存原因／登記註記（停業、解散、廢止或更名註記）
            </label>
            <input
              type="text"
              value={editingPartner.archiveReason || ''}
              onChange={e => setEditingPartner({ ...editingPartner, archiveReason: e.target.value })}
              placeholder="例：已解散、已廢止、已更名轉由新公司承接..."
              className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {(editingPartner.status === 'SUSPENDED' || editingPartner.successorPartnerId || editingPartner.predecessorPartnerId) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                引導改找新承接公司（後繼公司）：
              </label>
              <select
                value={editingPartner.successorPartnerId || ''}
                onChange={e =>
                  setEditingPartner({ ...editingPartner, successorPartnerId: e.target.value })
                }
                className="w-full text-xs p-2 bg-white border border-slate-300 rounded-lg"
              >
                <option value="">（無設定引導新公司）</option>
                {archiveTargets.map(cand => (
                  <option key={cand.id} value={cand.id}>
                    {cand.name} ({cand.taxId || cand.bpCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                承接自前身舊公司（前身歷史紀錄）：
              </label>
              <select
                value={editingPartner.predecessorPartnerId || ''}
                onChange={e =>
                  setEditingPartner({ ...editingPartner, predecessorPartnerId: e.target.value })
                }
                className="w-full text-xs p-2 bg-white border border-slate-300 rounded-lg"
              >
                <option value="">（無前身關聯）</option>
                {archiveTargets.map(cand => (
                  <option key={cand.id} value={cand.id}>
                    {cand.name} ({cand.taxId || cand.bpCode})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* 免用統一發票 (僅合作廠商顯示) 與高風險管制 */}
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          {!hideFinanceFields && !isClientOnly && (
            <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 flex-wrap">
              <input
                type="checkbox"
                checked={editingPartner.hasInvoice === false}
                onChange={e => setEditingPartner({ ...editingPartner, hasInvoice: !e.target.checked })}
                className="rounded text-amber-600 focus:ring-amber-500"
              />
              <span>免用統一發票</span>
              <span className="text-[11px] font-normal text-slate-500">
                （未勾選預設開立統一發票；個人工班／點工／免開收據者請勾選）
              </span>
            </label>
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(editingPartner.isHighRisk)}
              onChange={e => setEditingPartner({ ...editingPartner, isHighRisk: e.target.checked })}
              className="rounded text-red-600 focus:ring-red-500"
            />
            <span className="text-xs font-bold text-red-700">
              列為高風險管制夥伴 (停權 / 警示 / 請款凍結)
            </span>
          </label>
        </div>

        {editingPartner.isHighRisk && (
          <input
            type="text"
            value={editingPartner.riskReason || ''}
            onChange={e => setEditingPartner({ ...editingPartner, riskReason: e.target.value })}
            placeholder="請述明風險原因（例：曾有工程逾期爭議紀錄，發包或計價前需副總核准）..."
            className="w-full text-xs p-2 bg-white border border-red-300 rounded-lg text-red-900"
          />
        )}
      </div>

      {/* 同體系／多統編關聯企業（如：同老闆之新頂／頂響雙公司開票關聯） */}
      <div className="p-4 rounded-xl bg-purple-50/50 border border-purple-200 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-purple-700 shrink-0" />
            <div>
              <div className="text-xs font-bold text-purple-950">
                同體系／多統編關聯企業（同一老闆／同窗口跨公司開發票）
              </div>
              <div className="text-[11px] text-purple-700">
                各自保留獨立統編與銀行帳戶；綁定後搜尋、瀏覽往來、案場與月報皆可並列或合併查看。
              </div>
            </div>
          </div>

          {onCreateSisterPartner && (
            <button
              type="button"
              onClick={onCreateSisterPartner}
              className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors shrink-0"
              title="儲存目前夥伴後，自動複製窗口、電話與地址快速建立同一老闆的另一家公司統編"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              <span>＋ 複製建立關聯公司 (不同統編)</span>
            </button>
          )}
        </div>

        <div className="space-y-3">
          {onLinkExistingPartner && (
            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-slate-700">
                ① 搜尋要關聯的既有公司 → ② 點右側「加入同體系」即可完成綁定
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-purple-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={linkSearchTerm}
                  onChange={e => setLinkSearchTerm(e.target.value)}
                  placeholder="輸入公司名稱、統編、編號或負責人搜尋（例：新富濠 或 54989684）..."
                  className="w-full text-xs pl-8 pr-8 py-2 bg-white border border-purple-300 focus:border-purple-500 focus:ring-2 focus:ring-purple-100 rounded-lg outline-none transition-all"
                />
                {linkSearchTerm && (
                  <button
                    type="button"
                    onClick={() => setLinkSearchTerm('')}
                    className="p-1 text-slate-400 hover:text-slate-600 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    title="清除搜尋"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {linkSearchTerm.trim() ? (
                <div className="bg-white border border-purple-200 rounded-lg overflow-hidden shadow-2xs">
                  {linkSearchMatches.items.length === 0 ? (
                    <div className="px-3 py-3 text-[11px] text-slate-500 text-center">
                      找不到符合「{linkSearchTerm.trim()}」的可綁定公司（可能已在本體系內，或尚未建檔）。
                    </div>
                  ) : (
                    <>
                      <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                        {linkSearchMatches.items.map(cand => {
                          const existingGroupSize = cand.partnerGroupId
                            ? groupSizeById.get(cand.partnerGroupId) || 1
                            : 0;
                          return (
                            <div
                              key={cand.id}
                              className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-purple-50/60 transition-colors"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-bold text-slate-900">{cand.name}</span>
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                    {cand.bpCode}
                                  </span>
                                  {cand.partnerGroupId && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 font-semibold">
                                      已在「{cand.partnerGroupName || cand.partnerGroupId}」（{existingGroupSize} 家）
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono truncate">
                                  統編：{cand.taxId || '未填寫'}
                                  {cand.representative ? ` · 負責人：${cand.representative}` : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  onLinkExistingPartner(cand.id, editingPartner.partnerGroupName);
                                  setLinkSearchTerm('');
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                                <span>加入同體系</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                      {linkSearchMatches.total > linkSearchMatches.items.length && (
                        <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[10px] text-slate-500">
                          共找到 {linkSearchMatches.total} 筆，僅顯示前 {linkSearchMatches.items.length} 筆，請輸入更精確名稱或統編縮小範圍。
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-purple-700/80">
                  提示：輸入關鍵字即會列出相符公司；若對方原本已有同體系群組，加入後會連同對方既有成員一併納入並保留原體系名稱。
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              同體系群組簡稱（選填，留空則自動沿用對方既有群組名稱）
            </label>
            <input
              type="text"
              value={editingPartner.partnerGroupName || ''}
              onChange={e =>
                setEditingPartner({
                  ...editingPartner,
                  partnerGroupName: e.target.value
                })
              }
              placeholder="例：新頂／頂響病媒防治體系（綁定既有體系時可留空不覆蓋原名）"
              className="w-full text-xs p-2 bg-white border border-purple-200 rounded-lg"
            />
          </div>
        </div>

        {(editingPartner.partnerGroupId || sisterMembers.length > 0 || pendingLinkPartners.length > 0) && (
          <div className="p-3 rounded-lg bg-white border border-purple-200 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold text-purple-900">
                  {!isExistingInDb && pendingLinkPartners.length > 0
                    ? '待儲存後綁定公司：'
                    : '目前已關聯公司：'}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-purple-600 text-white font-bold">
                  {editingPartner.name || '目前編輯中夥伴'} ({editingPartner.taxId || '無統編'})
                </span>
                {sisterMembers.map(mem => {
                  const isPendingDirect = pendingLinkPartnerIds.includes(mem.id);
                  return (
                    <span
                      key={mem.id}
                      className="text-[11px] px-2 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-semibold inline-flex items-center gap-1"
                    >
                      <span>
                        {mem.name} ({mem.taxId || mem.bpCode})
                      </span>
                      {!isExistingInDb && isPendingDirect && onRemovePendingLinkPartner && (
                        <button
                          type="button"
                          onClick={() => onRemovePendingLinkPartner(mem.id)}
                          className="text-purple-600 hover:text-rose-600 cursor-pointer"
                          title="取消預選綁定"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  );
                })}
                {pendingLinkPartners
                  .filter(p => !sisterMembers.some(mem => mem.id === p.id))
                  .map(pend => (
                    <span
                      key={pend.id}
                      className="text-[11px] px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-300 font-semibold inline-flex items-center gap-1"
                    >
                      <span>
                        {pend.name} ({pend.taxId || pend.bpCode}) · 待儲存
                      </span>
                      {onRemovePendingLinkPartner && (
                        <button
                          type="button"
                          onClick={() => onRemovePendingLinkPartner(pend.id)}
                          className="text-amber-700 hover:text-rose-600 cursor-pointer"
                          title="取消預選綁定"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
              </div>

              {onUnlinkGroup && (
                <button
                  type="button"
                  onClick={onUnlinkGroup}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-slate-600 hover:text-rose-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Unlink className="w-3 h-3" />
                  <span>退出此關聯群組</span>
                </button>
              )}
            </div>

            {!isExistingInDb && pendingLinkPartners.length > 0 && (
              <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                尚未儲存此新公司：請於填寫完成後點右下角「儲存此夥伴主檔」，系統即會正式將上方公司納入同一體系。
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
