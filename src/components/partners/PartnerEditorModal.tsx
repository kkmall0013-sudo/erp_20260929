import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2,
  Users2,
  MapPin,
  Landmark,
  Receipt,
  Contact,
  FolderLock,
  Layers,
  X,
  Save
} from 'lucide-react';
import {
  BusinessPartner,
  PartnerBusinessCard,
  PartnerChequeRecord,
  StoredMediaFile
} from '../../types/erp';
import { useAuth } from '../../context/AuthContext';
import {
  getAllBusinessPartners,
  linkPartnersIntoGroup,
  saveBusinessPartner,
  subscribeToDatabase,
  unlinkPartnerFromGroup,
  getSubcontractorCategoryTree,
  addVendorToSubcontractorCategory
} from '../../db/sqlite';
import { ENGINEERING_CATEGORIES } from '../../utils/engineeringCategories';
import { validateTaiwanTaxId, validateTaiwanNationalId } from '../../utils/taiwanValidation';
import { stripTaiwanPhoneForStorage } from '../../utils/phoneFormat';
import { processUploadedMediaFiles } from '../../utils/mediaUtils';
import { AttachmentUploader } from '../attachments/AttachmentUploader';
import { HoverMediaPopover, HoverMediaPreviewData } from '../widgets/HoverMediaPopover';
import { MediaPreviewLightbox, MediaPreviewItem } from '../widgets/MediaPreviewLightbox';
import { PartnerBasicInfoTab, MappedCategoryItem } from './tabs/PartnerBasicInfoTab';
import { PartnerAddressesTab, PartnerContactsTab } from './tabs/PartnerAddressesContactsTab';
import {
  buildSisterPartnerCloneDraft,
  normalizePartnerForEditor
} from './partnerWorkspaceUtils';
import {
  PartnerCategoryServiceTab,
  PartnerBankTab,
  PartnerFundsReadOnlyTab,
  PartnerCardsTab
} from './tabs/PartnerBankCardsTab';
import {
  PartnerFundTransaction,
  resolvePartnerFundsAccess
} from './partnerFundsUtils';

export interface PartnerEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  partner?: BusinessPartner | null;
  initialName?: string;
  defaultType?: 'CUSTOMER' | 'VENDOR' | 'BOTH';
  onSaved?: (partner: BusinessPartner) => void;
  title?: string;
  partnerFunds?: PartnerFundTransaction[];
  canNavigateToFinance?: boolean;
  onNavigateToFinance?: () => void;
  onSelectChequeDetail?: (cheque: PartnerChequeRecord) => void;
  onOpenAddCard?: (partner: BusinessPartner) => void;
  onOpenEditCard?: (partner: BusinessPartner, card: PartnerBusinessCard) => void;
  onRequestDeleteCard?: (card: PartnerBusinessCard) => void;
  onNotify?: (msg: string) => void;
}

function loadMappedCategoryTree(): MappedCategoryItem[] {
  try {
    const tree = getSubcontractorCategoryTree();
    if (tree && tree.length > 0) {
      return tree.map(cg => ({
        mainCategory: cg.category,
        subCategories: (cg.subCategories || []).map(s => s.name).filter(Boolean)
      }));
    }
  } catch {
    // 保留預設樹狀分類
  }
  return ENGINEERING_CATEGORIES;
}

function createDefaultPartner(
  initialName: string,
  defaultType: 'CUSTOMER' | 'VENDOR' | 'BOTH',
  categoryTree: MappedCategoryItem[]
): BusinessPartner {
  const isClientMode = defaultType === 'CUSTOMER';
  const newId = `BP-${Date.now().toString().slice(-6)}`;
  const newCode = isClientMode
    ? `CUST-${Date.now().toString().slice(-4)}`
    : `VEND-${Date.now().toString().slice(-4)}`;
  const defaultVendorCategory = categoryTree[0]?.mainCategory || '鋼鐵';
  const defaultVendorSub = categoryTree[0]?.subCategories?.[0] || '';

  return {
    id: newId,
    bpCode: newCode,
    name: initialName.trim(),
    taxId: '',
    entityType: 'CORPORATION',
    vendorKind: !isClientMode ? 'COMPANY' : undefined,
    isIndividual: false,
    type: defaultType,
    isCustomer: defaultType === 'CUSTOMER' || defaultType === 'BOTH',
    isVendor: defaultType === 'VENDOR' || defaultType === 'BOTH',
    categoryMain: !isClientMode ? defaultVendorCategory : undefined,
    categorySub: !isClientMode ? defaultVendorSub : '',
    categoryTags: !isClientMode ? [defaultVendorCategory] : [],
    serviceCategoryMain: !isClientMode ? defaultVendorCategory : '',
    serviceCategorySub: !isClientMode ? defaultVendorSub : '',
    serviceCategories: !isClientMode
      ? [{ id: `CAT-${Date.now()}-1`, main: defaultVendorCategory, sub: defaultVendorSub, isPrimary: true }]
      : [],
    businessItems: '',
    archiveReason: '',
    successorPartnerId: '',
    predecessorPartnerId: '',
    representative: '',
    contactPerson: '',
    phone: '',
    fax: '',
    email: '',
    address: '',
    bankName: '臺灣銀行',
    bankCode: '004',
    bankAccount: '',
    bankAccountName: '',
    preferredPaymentMethod: 'UNSPECIFIED',
    bankFeePayer: 'COMPANY',
    hasInvoice: true,
    paymentTermsDays: 30,
    isHighRisk: false,
    currentScore: 85,
    status: 'ACTIVE',
    companyId: 'COMP-01',
    isDeleted: false,
    version: 1,
    addresses: [
      {
        id: `PADDR-${Date.now()}-1`,
        partnerId: newId,
        addressType: 'COMMUNICATION',
        label: '通訊/營業地址',
        postalCode: '',
        city: '',
        district: '',
        streetAddress: '',
        fullAddress: '',
        isDeleted: false
      }
    ],
    contacts: [
      {
        id: `PCON-${Date.now()}-1`,
        partnerId: newId,
        contactType: 'PRIMARY',
        name: '',
        title: isClientMode ? '業務窗口 / 負責人' : '業務聯絡人',
        phone: '',
        mobile: '',
        extension: '',
        email: '',
        notes: '',
        isDeleted: false
      }
    ],
    bankAccounts: [
      {
        id: `BACC-${Date.now()}-1`,
        bpId: newId,
        bankCode: '004',
        bankName: '臺灣銀行',
        accountNumber: '',
        accountName: '',
        isPrimary: true,
        passbookFiles: [],
        isDeleted: false
      }
    ],
    chequeRecords: [],
    businessCards: []
  };
}

export const PartnerEditorModal: React.FC<PartnerEditorModalProps> = ({
  isOpen,
  onClose,
  partner,
  initialName = '',
  defaultType = 'CUSTOMER',
  onSaved,
  title,
  partnerFunds = [],
  canNavigateToFinance = false,
  onNavigateToFinance,
  onSelectChequeDetail,
  onOpenAddCard,
  onOpenEditCard,
  onRequestDeleteCard,
  onNotify
}) => {
  const { currentUser, isSuperadmin, isBoss, isAdmin, can } = useAuth();
  const fundsAccess = resolvePartnerFundsAccess({ isSuperadmin, isBoss, can });
  const canViewFinanceTerms = fundsAccess.canViewPartnerFunds;
  const canViewChecks = fundsAccess.canViewPartnerFunds;
  const canViewVault = isSuperadmin || isBoss || isAdmin || canViewFinanceTerms;
  const effectiveCanNavigateToFinance = Boolean(
    canNavigateToFinance && onNavigateToFinance && fundsAccess.canEditFinance
  );
  const [activeEditorTab, setActiveEditorTab] = useState<string>('BASIC');
  const [categoryTree, setCategoryTree] = useState<MappedCategoryItem[]>(() => loadMappedCategoryTree());
  const [allPartners, setAllPartners] = useState<BusinessPartner[]>([]);

  const [lastRemovedTag, setLastRemovedTag] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [pendingLinkPartnerIds, setPendingLinkPartnerIds] = useState<string[]>([]);

  const [hoverPreview, setHoverPreview] = useState<HoverMediaPreviewData | null>(null);
  const [lightboxMedia, setLightboxMedia] = useState<MediaPreviewItem | null>(null);

  const [editingPartner, setEditingPartner] = useState<BusinessPartner>(() =>
    partner ? normalizePartnerForEditor(partner) : createDefaultPartner(initialName, defaultType, categoryTree)
  );

  const prevOpenRef = useRef<boolean>(false);
  const prevPartnerIdRef = useRef<string | undefined>(partner?.id);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    onNotify?.(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  useEffect(() => {
    if (!isOpen) {
      prevOpenRef.current = false;
      return;
    }

    const loadPartners = () => {
      try {
        setAllPartners(getAllBusinessPartners());
      } catch {
        setAllPartners([]);
      }
      setCategoryTree(loadMappedCategoryTree());
    };
    loadPartners();
    const unsub = subscribeToDatabase(loadPartners);

    const freshTree = loadMappedCategoryTree();
    setCategoryTree(freshTree);

    const justOpened = !prevOpenRef.current;
    const partnerChanged = partner?.id !== prevPartnerIdRef.current;

    if (justOpened || partnerChanged) {
      setActiveEditorTab('BASIC');
      setLastRemovedTag(null);
      setLastSavedAt(null);
      setPendingLinkPartnerIds([]);
      setEditingPartner(
        partner ? normalizePartnerForEditor(partner) : createDefaultPartner(initialName, defaultType, freshTree)
      );
    } else if (partner) {
      // 同夥伴在編輯器開啟期間新增/刪除支票或名片時，僅同步即時子陣列，保留未儲存表單欄位與當前頁籤
      setEditingPartner(prev => ({
        ...prev,
        chequeRecords: partner.chequeRecords || prev.chequeRecords,
        businessCards: partner.businessCards || prev.businessCards
      }));
    } else if (initialName) {
      setEditingPartner(prev => (prev.name ? prev : { ...prev, name: initialName.trim() }));
    }

    prevOpenRef.current = true;
    prevPartnerIdRef.current = partner?.id;
    return () => unsub();
  }, [isOpen, partner, initialName, defaultType]);

  if (!isOpen) return null;

  const isClientOnly = Boolean(editingPartner.isCustomer && !editingPartner.isVendor);
  const isPerson = Boolean(editingPartner.entityType === 'NATURAL_PERSON' || editingPartner.isIndividual);
  // 自然人身分證字號為選填；公司法人若暫無統編亦允許留空待補，惟填寫時須通過 8 碼檢核
  const isTaxRequired = false;

  const handleProcessUploadedFiles = async (
    files: FileList | null,
    onSuccess: (newFiles: StoredMediaFile[]) => void
  ) => {
    const uploadedList = await processUploadedMediaFiles(files, fileName => {
      showToast(`❌ 讀取檔案 ${fileName} 失敗`);
    });
    if (uploadedList.length > 0) {
      onSuccess(uploadedList);
      showToast(`📎 成功上傳 ${uploadedList.length} 個檔案憑證`);
    }
  };

  const validateAndPersistPartner = (overrideFields?: Partial<BusinessPartner>): BusinessPartner | null => {
    const candidate = overrideFields ? { ...editingPartner, ...overrideFields } : editingPartner;
    const candidateIsPerson = Boolean(candidate.entityType === 'NATURAL_PERSON' || candidate.isIndividual);

    if (!candidate.name.trim()) {
      showToast('⚠️ 請填寫夥伴名稱 / 業主姓名！');
      return null;
    }
    if (!candidate.isCustomer && !candidate.isVendor) {
      showToast('⚠️ 業務身分至少須勾選一項（業主或合作廠商），不可全部取消！');
      return null;
    }
    const trimmedTaxId = candidate.taxId.trim();
    const originalTrimmedTaxId = (partner?.taxId || '').trim();
    const taxIdChanged = trimmedTaxId !== originalTrimmedTaxId;

    if (trimmedTaxId) {
      if (candidateIsPerson) {
        const v = validateTaiwanNationalId(trimmedTaxId);
        if (!v.isValid && (taxIdChanged || !partner)) {
          showToast(`⚠️ 身分證字號格式不符：${v.message}`);
          return null;
        }
      } else {
        const v = validateTaiwanTaxId(trimmedTaxId);
        if (!v.isValid && (taxIdChanged || !partner)) {
          showToast(`⚠️ 公司統一編號檢核不符：${v.message}`);
          return null;
        }
      }
    }

    try {
      const operator = currentUser?.fullName || '系統操作員';
      const primaryAddr =
        candidate.addresses?.find(a => !a.isHistorical) || candidate.addresses?.[0];
      const scList = candidate.serviceCategories || [];
      const primarySc = scList.find(s => s.isPrimary) || scList[0];
      const tags = Array.from(
        new Set([
          ...(primarySc?.main ? [primarySc.main] : []),
          ...(candidate.categoryTags || []),
          ...(scList.map(s => s.main))
        ].filter(Boolean))
      );
      const finalTags =
        tags.length > 0
          ? tags
          : candidate.categoryMain
          ? [candidate.categoryMain]
          : [categoryTree[0]?.mainCategory || '鋼鐵'];
      const fallbackCat = primarySc?.main || finalTags[0];
      const fallbackSub = primarySc?.sub ?? candidate.categorySub ?? candidate.serviceCategorySub ?? '';

      const partnerToSave: BusinessPartner = {
        ...candidate,
        name: candidate.name.trim(),
        taxId: candidate.taxId.trim(),
        representative: candidate.representative?.trim() || '',
        contactPerson:
          candidate.contactPerson?.trim() || candidate.contacts?.[0]?.name?.trim() || '',
        phone: stripTaiwanPhoneForStorage(
          candidate.phone?.trim() ||
            candidate.contacts?.[0]?.phone?.trim() ||
            candidate.contacts?.[0]?.mobile?.trim() ||
            ''
        ),
        fax: stripTaiwanPhoneForStorage(candidate.fax || ''),
        isIndividual: candidateIsPerson,
        vendorKind: candidate.isVendor
          ? candidate.vendorKind || (candidateIsPerson ? 'INDIVIDUAL_LABOR' : 'COMPANY')
          : undefined,
        businessItems: candidate.businessItems?.trim() || '',
        archiveReason: candidate.archiveReason?.trim() || '',
        successorPartnerId: candidate.successorPartnerId?.trim() || undefined,
        predecessorPartnerId: candidate.predecessorPartnerId?.trim() || undefined,
        categoryTags: candidate.isVendor ? finalTags : candidate.categoryTags,
        categoryMain: candidate.isVendor ? fallbackCat : candidate.categoryMain,
        categorySub: candidate.isVendor ? fallbackSub : candidate.categorySub,
        serviceCategoryMain: candidate.isVendor ? fallbackCat : candidate.serviceCategoryMain,
        serviceCategorySub: candidate.isVendor ? fallbackSub : candidate.serviceCategorySub,
        address: primaryAddr ? (primaryAddr.fullAddress || '') : (candidate.address || '')
      };

      const saved = saveBusinessPartner(partnerToSave, operator);
      let finalSaved = saved;

      if (pendingLinkPartnerIds.length > 0) {
        const firstPending = allPartners.find(p => p.id === pendingLinkPartnerIds[0]);
        const effectiveGroupName =
          partnerToSave.partnerGroupName?.trim() ||
          firstPending?.partnerGroupName?.trim() ||
          undefined;
        const effectiveGroupId =
          partnerToSave.partnerGroupId?.trim() ||
          firstPending?.partnerGroupId?.trim() ||
          undefined;
        linkPartnersIntoGroup(
          [saved.id, ...pendingLinkPartnerIds],
          effectiveGroupName,
          operator,
          effectiveGroupId
        );
        const refreshed = getAllBusinessPartners();
        setAllPartners(refreshed);
        finalSaved = refreshed.find(p => p.id === saved.id) || saved;
        setPendingLinkPartnerIds([]);
      }

      if (partnerToSave.isVendor && partnerToSave.name) {
        for (const tag of finalTags) {
          try {
            addVendorToSubcontractorCategory(tag, partnerToSave.name, operator);
          } catch {
            // ignore non-critical sync failure
          }
        }
      }

      return finalSaved;
    } catch (err: any) {
      showToast('❌ 儲存失敗：' + (err.message || '未知錯誤'));
      return null;
    }
  };

  const handleSavePartner = () => {
    const saved = validateAndPersistPartner();
    if (!saved) return;
    prevPartnerIdRef.current = saved.id;
    setEditingPartner(normalizePartnerForEditor(saved));
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    setLastSavedAt(`${hh}:${mm}:${ss}`);
    onSaved?.(saved);
    showToast(`✅ 已儲存「${saved.name}」主檔變更！可繼續編輯或點「關閉」離開`);
  };

  const handleLinkExistingPartner = (targetPartnerId: string, groupNameInput?: string) => {
    try {
      const operator = currentUser?.fullName || '系統操作員';
      const isExistingInDb = allPartners.some(p => p.id === editingPartner.id);
      const targetPartner = allPartners.find(p => p.id === targetPartnerId);
      if (!targetPartner) {
        showToast('⚠️ 找不到要綁定的公司資料');
        return;
      }

      // 優先順序：使用者輸入的群組名稱 → 目前夥伴既有群組名稱 → 目標公司既有群組名稱 → 預設「目前公司名稱體系」
      // 當新公司尚未填寫群組名稱而綁定至既有體系（如新富濠有限公司）時，保留對方既有體系名稱不覆蓋
      const resolvedName =
        groupNameInput?.trim() ||
        editingPartner.partnerGroupName?.trim() ||
        targetPartner.partnerGroupName?.trim() ||
        (editingPartner.name?.trim() ? `${editingPartner.name.trim()}體系` : '');

      if (isExistingInDb) {
        const gId = linkPartnersIntoGroup(
          [editingPartner.id, targetPartnerId],
          resolvedName,
          operator,
          editingPartner.partnerGroupId || targetPartner.partnerGroupId
        );
        const refreshed = getAllBusinessPartners();
        const updatedMe = refreshed.find(p => p.id === editingPartner.id);
        setAllPartners(refreshed);
        setEditingPartner(prev => ({
          ...prev,
          partnerGroupId: gId,
          partnerGroupName: updatedMe?.partnerGroupName || resolvedName || prev.partnerGroupName
        }));
        const memberCount = refreshed.filter(p => !p.isDeleted && p.partnerGroupId === gId).length;
        showToast(`🔗 已將「${targetPartner.name}」納入同體系（目前共 ${memberCount} 家關聯公司）！`);
      } else {
        setPendingLinkPartnerIds(prev => (prev.includes(targetPartnerId) ? prev : [...prev, targetPartnerId]));
        setEditingPartner(prev => ({
          ...prev,
          partnerGroupId: prev.partnerGroupId || targetPartner.partnerGroupId,
          partnerGroupName:
            prev.partnerGroupName?.trim() ||
            targetPartner.partnerGroupName?.trim() ||
            resolvedName ||
            prev.partnerGroupName
        }));
        showToast(`🔗 已預選綁定「${targetPartner.name}」！請填寫完資料後按「儲存」正式建立同體系關聯`);
      }
    } catch (err: any) {
      showToast('❌ 綁定關聯公司失敗：' + (err?.message || '未知錯誤'));
    }
  };

  const handleRemovePendingLinkPartner = (targetPartnerId: string) => {
    const removedPartner = allPartners.find(p => p.id === targetPartnerId);
    setPendingLinkPartnerIds(prev => {
      const next = prev.filter(id => id !== targetPartnerId);
      const isExistingInDb = allPartners.some(p => p.id === editingPartner.id);
      if (!isExistingInDb && !partner?.partnerGroupId && next.length === 0) {
        setEditingPartner(curr => {
          if (
            removedPartner?.partnerGroupId &&
            curr.partnerGroupId === removedPartner.partnerGroupId
          ) {
            return {
              ...curr,
              partnerGroupId: undefined,
              partnerGroupName:
                curr.partnerGroupName === removedPartner.partnerGroupName
                  ? undefined
                  : curr.partnerGroupName
            };
          }
          return curr;
        });
      }
      return next;
    });
    showToast(`✓ 已取消預選綁定「${removedPartner?.name || '目標公司'}」`);
  };

  const handleUnlinkGroup = () => {
    try {
      const operator = currentUser?.fullName || '系統操作員';
      if (allPartners.some(p => p.id === editingPartner.id)) {
        unlinkPartnerFromGroup(editingPartner.id, operator);
      }
      setPendingLinkPartnerIds([]);
      setEditingPartner(prev => ({
        ...prev,
        partnerGroupId: undefined,
        partnerGroupName: undefined
      }));
      setAllPartners(getAllBusinessPartners());
      showToast('✓ 已退出同體系關聯群組');
    } catch (err: any) {
      showToast('❌ 解除關聯失敗：' + (err?.message || '未知錯誤'));
    }
  };

  const handleCreateSisterPartner = () => {
    const groupId = editingPartner.partnerGroupId || `PG-${Date.now().toString().slice(-6)}`;
    const groupName =
      editingPartner.partnerGroupName?.trim() ||
      (editingPartner.name.trim() ? `${editingPartner.name.trim()}體系` : '關聯企業體系');

    const savedCurrent = validateAndPersistPartner({
      partnerGroupId: groupId,
      partnerGroupName: groupName
    });
    if (!savedCurrent) return;

    onSaved?.(savedCurrent);
    setAllPartners(getAllBusinessPartners());
    setActiveEditorTab('BASIC');
    setEditingPartner(buildSisterPartnerCloneDraft(savedCurrent, groupId, groupName));
    showToast(`✨ 已儲存「${savedCurrent.name}」，並複製聯絡資料建立關聯公司草稿，請填寫新公司名稱與統編！`);
  };

  const modalTabs = [
    { key: 'BASIC', label: isClientOnly ? '基本身分與體系' : '基本身分與風控', icon: Building2 },
    ...(isClientOnly ? [] : [{ key: 'CATEGORY', label: '多元工種服務', icon: Layers }]),
    { key: 'ADDRESSES', label: isClientOnly ? '通訊與現勘據點' : '多廠區與據點地址', icon: MapPin },
    { key: 'CONTACTS', label: '聯絡人名冊', icon: Users2 },
    ...(isClientOnly
      ? []
      : [
          ...(canViewFinanceTerms
            ? [{ key: 'BANK', label: '金融帳戶與存摺', icon: Landmark }]
            : [])
        ]),
    ...(canViewChecks
      ? [
          {
            key: 'FUNDS',
            label: `資金往來 (${partnerFunds.length})`,
            icon: Receipt
          }
        ]
      : []),
    {
      key: 'CARDS',
      label: `名片管理 (${editingPartner.businessCards?.length || 0})`,
      icon: Contact
    },
    ...(canViewVault
      ? [{ key: 'VAULT', label: '無紙化金庫', icon: FolderLock }]
      : [])
  ];

  return createPortal(
    <>
      <div
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }}
        className="fixed inset-0 z-[999999] flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in"
      >
        <div
          onClick={e => e.stopPropagation()}
          className="bg-white w-[94vw] max-w-5xl h-[84vh] min-h-[540px] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-150 relative"
        >
          {toastMessage && (
            <div className="absolute top-4 right-4 z-[1000000] px-4 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
              <span>{toastMessage}</span>
            </div>
          )}

          {/* Modal Header */}
          <div className="px-6 py-4 bg-slate-900 text-white grid grid-cols-[96px_minmax(0,1fr)_96px] sm:grid-cols-[150px_minmax(0,1fr)_150px] items-center gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 truncate">
                {editingPartner.bpCode}
              </span>
            </div>

            <div className="text-center min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
                {editingPartner.name.trim() ||
                  (isClientOnly ? '新增業主主檔（未命名）' : '新增商業夥伴主檔（未命名）')}
              </h3>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {isClientOnly
                  ? '業主主檔編輯'
                  : editingPartner.isCustomer && editingPartner.isVendor
                  ? '業主暨合作廠商主檔編輯'
                  : '合作廠商主檔編輯'}
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onClose();
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
                title="關閉視窗"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 方案 A：彈窗左側直式導覽 + 右側主編輯區（完全消除上方橫向拉桿） */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <nav className="w-44 sm:w-48 shrink-0 bg-slate-50 border-r border-slate-200 p-3 space-y-1 overflow-y-auto">
              <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 tracking-wider">
                主檔編輯項目
              </div>
              {modalTabs.map(tab => {
                const Icon = tab.icon;
                const isActive = activeEditorTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveEditorTab(tab.key)}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center gap-2 text-left transition-all cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Modal Body */}
            <div className="flex-1 min-w-0 p-6 overflow-y-scroll space-y-5 text-xs bg-white">
              {activeEditorTab === 'BASIC' && (
                <PartnerBasicInfoTab
                  editingPartner={editingPartner}
                  setEditingPartner={setEditingPartner}
                  allPartners={allPartners}
                  categoryTree={categoryTree}
                  isClientOnly={isClientOnly}
                  isPerson={isPerson}
                  isTaxRequired={isTaxRequired}
                  lastRemovedTag={lastRemovedTag}
                  setLastRemovedTag={setLastRemovedTag}
                  showToast={showToast}
                  hideFinanceFields={!canViewFinanceTerms}
                  onLinkExistingPartner={handleLinkExistingPartner}
                  onUnlinkGroup={handleUnlinkGroup}
                  onCreateSisterPartner={handleCreateSisterPartner}
                  pendingLinkPartnerIds={pendingLinkPartnerIds}
                  onRemovePendingLinkPartner={handleRemovePendingLinkPartner}
                />
              )}

            {activeEditorTab === 'CATEGORY' && (
              <PartnerCategoryServiceTab
                editingPartner={editingPartner}
                setEditingPartner={setEditingPartner}
                categoryTree={categoryTree}
                showToast={showToast}
              />
            )}

            {activeEditorTab === 'ADDRESSES' && (
              <PartnerAddressesTab
                editingPartner={editingPartner}
                setEditingPartner={setEditingPartner}
                isClientOnly={isClientOnly}
              />
            )}

            {activeEditorTab === 'CONTACTS' && (
              <PartnerContactsTab
                editingPartner={editingPartner}
                setEditingPartner={setEditingPartner}
                isClientOnly={isClientOnly}
              />
            )}

            {activeEditorTab === 'BANK' && canViewFinanceTerms && (
              <PartnerBankTab
                editingPartner={editingPartner}
                setEditingPartner={setEditingPartner}
                handleProcessFiles={handleProcessUploadedFiles}
                setLightboxMedia={setLightboxMedia}
                setHoverPreview={setHoverPreview}
              />
            )}

            {activeEditorTab === 'FUNDS' && canViewChecks && (
              <PartnerFundsReadOnlyTab
                editingPartner={editingPartner}
                funds={partnerFunds}
                canNavigateToFinance={effectiveCanNavigateToFinance}
                onNavigateToFinance={() => {
                  onClose();
                  onNavigateToFinance?.();
                }}
                onSelectChequeDetail={onSelectChequeDetail}
              />
            )}

            {activeEditorTab === 'CARDS' && (
              <PartnerCardsTab
                editingPartner={editingPartner}
                setEditingPartner={setEditingPartner}
                handleProcessFiles={handleProcessUploadedFiles}
                setLightboxMedia={setLightboxMedia}
                setHoverPreview={setHoverPreview}
                onOpenAddCard={onOpenAddCard}
                onOpenEditCard={onOpenEditCard}
                onRequestDeleteCard={onRequestDeleteCard}
                showToast={showToast}
              />
            )}

            {activeEditorTab === 'VAULT' && canViewVault && (
              <div className="space-y-4">
                <AttachmentUploader
                  targetTable="business_partners"
                  targetId={editingPartner.id}
                  partnerId={editingPartner.id}
                  title={`【${editingPartner.name || '此夥伴'}】專屬無紙化金庫與合約證件`}
                  defaultCategory="正式合約"
                />
              </div>
            )}
            </div>
          </div>

          {/* Modal Footer */}
          <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0 gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 flex-wrap text-[11px] font-mono">
              <span className="text-slate-400">
                {isClientOnly ? '✓ 聯絡明細規格業主主檔' : '✓ 商業夥伴全功能規格'}
              </span>
              {lastSavedAt && (
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                  ✓ 已於 {lastSavedAt} 儲存
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onClose();
                }}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer transition-colors"
              >
                關閉
              </button>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  handleSavePartner();
                }}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{isClientOnly ? '儲存業主主檔' : '儲存此夥伴主檔'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <HoverMediaPopover preview={hoverPreview} />
      {lightboxMedia && (
        <MediaPreviewLightbox media={lightboxMedia} onClose={() => setLightboxMedia(null)} />
      )}
    </>,
    document.body
  );
};
