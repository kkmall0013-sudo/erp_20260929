import React, { useState, useEffect } from 'react';
import { useEscapeToClose } from './useEscapeToClose';
import {
  X,
  Layers,
  Plus,
  Trash2,
  Edit2,
  Check,
  RotateCcw,
  AlertCircle,
  FolderPlus,
  ChevronRight,
  Building2,
  Phone,
  User,
  Tag
} from 'lucide-react';
import { SubcontractorCategoryGroup, SubcontractorVendorItem, BusinessPartner } from '../../types/erp';
import {
  getSubcontractorCategoryTree,
  saveSubcontractorCategoryTree,
  resetSubcontractorCategoryTreeToDefault,
  addSubcontractorSubcategory,
  renameSubcontractorSubcategory,
  deleteSubcontractorSubcategory,
  assignVendorToCategory,
  removeVendorFromCategory,
  updateVendorCategorySub,
  renameSubcontractorCategory,
  getAllBusinessPartners
} from '../../db/sqlite';
import { ConfirmDialogModal } from '../widgets/ConfirmDialogModal';

interface SubcontractorCategoryManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
  currentUser?: any;
}

export const SubcontractorCategoryManagerModal: React.FC<SubcontractorCategoryManagerModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  currentUser
}) => {
  useEscapeToClose(isOpen, onClose);
  const [tree, setTree] = useState<SubcontractorCategoryGroup[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [allVendors, setAllVendors] = useState<BusinessPartner[]>([]);
  const [rightTab, setRightTab] = useState<'SUBCATEGORIES' | 'VENDORS'>('SUBCATEGORIES');

  // 編輯第一階大分類狀態
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [isAddingCat, setIsAddingCat] = useState(false);

  // 編輯第二階子分類狀態
  const [newSubName, setNewSubName] = useState('');
  const [editingSubKey, setEditingSubKey] = useState<string | null>(null);
  const [editingSubNameInput, setEditingSubNameInput] = useState('');

  // 指派已建檔廠商至此大分類狀態
  const [isAssigningVendor, setIsAssigningVendor] = useState(false);
  const [assignTargetBpId, setAssignTargetBpId] = useState('');
  const [assignCategorySub, setAssignCategorySub] = useState('');
  const [assignSearchTerm, setAssignSearchTerm] = useState('');

  // 編輯廠商子分類備註狀態 (categorySub)
  const [editingSubVendorId, setEditingSubVendorId] = useState<string | null>(null);
  const [editingSubValue, setEditingSubValue] = useState('');

  // 提示訊息
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // 安全確認彈窗 (100% 杜絕原生 window.confirm)
  const [confirmTarget, setConfirmTarget] = useState<{
    title: string;
    message: string;
    isDanger?: boolean;
    confirmText?: string;
    onConfirm: () => void;
  } | null>(null);

  const operatorName = currentUser?.fullName || '管理員';

  const refreshData = () => {
    const currentTree = getSubcontractorCategoryTree();
    setTree(currentTree);
    const partners = getAllBusinessPartners().filter(p => Boolean(p.isVendor) && !p.isDeleted);
    setAllVendors(partners);

    if (currentTree.length > 0) {
      if (!selectedCatId || !currentTree.some(c => c.id === selectedCatId)) {
        setSelectedCatId(currentTree[0].id);
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      refreshData();
      setRightTab('SUBCATEGORIES');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedCategory = tree.find(c => c.id === selectedCatId) || tree[0];
  const currentSubCategories = selectedCategory?.subCategories || [];

  const triggerMessage = (text: string, type: 'success' | 'error' = 'success') => {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 3000);
  };

  // 計算每個子分類底下目前的廠商數
  const getVendorCountForSub = (catGroup: SubcontractorCategoryGroup | undefined, subName: string): number => {
    if (!catGroup) return 0;
    return allVendors.filter(v => {
      if (v.serviceCategories && v.serviceCategories.length > 0) {
        return v.serviceCategories.some(sc => sc.main === catGroup.category && sc.sub === subName);
      }
      return (v.categoryMain === catGroup.category || v.serviceCategoryMain === catGroup.category) &&
        (v.categorySub === subName || v.serviceCategorySub === subName);
    }).length;
  };

  // 1. 新增第一階專業大分類
  const handleAddCategory = () => {
    if (!newCatName.trim()) {
      triggerMessage('請輸入專業大分類名稱', 'error');
      return;
    }
    const clean = newCatName.trim();
    if (tree.some(c => c.category === clean)) {
      triggerMessage(`專業大分類【${clean}】已存在`, 'error');
      return;
    }
    const newGroup: SubcontractorCategoryGroup = {
      id: `CAT-${Date.now().toString().slice(-6)}`,
      category: clean,
      subCategories: [],
      vendors: []
    };
    const updated = [...tree, newGroup];
    saveSubcontractorCategoryTree(updated, operatorName);
    refreshData();
    setSelectedCatId(newGroup.id);
    setNewCatName('');
    setIsAddingCat(false);
    triggerMessage(`已新增專業大分類【${clean}】`);
  };

  // 2. 重新命名第一階專業大分類 (同步更新關聯廠商)
  const handleSaveCategoryEdit = (catId: string) => {
    if (!editingCatName.trim()) return;
    const clean = editingCatName.trim();
    const oldCat = tree.find(c => c.id === catId);
    if (!oldCat) return;

    if (oldCat.category === clean) {
      setEditingCatId(null);
      return;
    }

    if (tree.some(c => c.id !== catId && c.category === clean)) {
      triggerMessage(`專業大分類【${clean}】已存在`, 'error');
      return;
    }

    renameSubcontractorCategory(oldCat.category, clean, operatorName);
    refreshData();
    setEditingCatId(null);
    setEditingCatName('');
    triggerMessage(`專業大分類已更名為【${clean}】，關聯廠商已同步更新`);
  };

  // 3. 刪除第一階專業大分類
  const handleDeleteCategory = (catId: string) => {
    const target = tree.find(c => c.id === catId);
    if (!target) return;
    if (tree.length <= 1) {
      triggerMessage('系統至少須保留一個專業大分類，禁止全部刪除', 'error');
      return;
    }

    const hasVendors = target.vendors.length > 0;
    const message = hasVendors
      ? `確定要刪除專業大分類【${target.category}】嗎？\n\n⚠️ 重要提醒：此大類底下目前有 ${target.vendors.length} 家已建檔合作廠商，且包含 ${target.subCategories?.length || 0} 個子分類。刪除後廠商主檔將完整保留，僅移除此大類標籤。`
      : `確定要刪除專業大分類【${target.category}】嗎？\n\n刪除後將一併移除其底下的 ${target.subCategories?.length || 0} 個子分類。`;

    setConfirmTarget({
      title: '確認刪除專業大分類',
      message,
      isDanger: true,
      confirmText: '確定刪除大分類',
      onConfirm: () => {
        if (hasVendors) {
          for (const v of target.vendors) {
            removeVendorFromCategory(v.id, target.category);
          }
        }
        const updated = tree.filter(c => c.id !== catId);
        saveSubcontractorCategoryTree(updated, operatorName);
        refreshData();
        if (selectedCatId === catId) {
          setSelectedCatId(updated[0]?.id || '');
        }
        triggerMessage(`已刪除專業大分類【${target.category}】`);
        setConfirmTarget(null);
      }
    });
  };

  // 4. 新增第二階專業子分類
  const handleAddSubcategory = () => {
    if (!selectedCategory) return;
    const clean = newSubName.trim();
    if (!clean) {
      triggerMessage('請輸入子分類名稱', 'error');
      return;
    }
    if (currentSubCategories.some(s => s.name === clean)) {
      triggerMessage(`子分類【${clean}】已存在於【${selectedCategory.category}】中`, 'error');
      return;
    }
    const updatedTree = addSubcontractorSubcategory(selectedCategory.id, clean, operatorName);
    setTree(updatedTree);
    setNewSubName('');
    triggerMessage(`已於【${selectedCategory.category}】新增子分類「${clean}」`);
  };

  // 5. 重新命名第二階專業子分類（同步更新所有使用該子分類的廠商）
  const handleSaveSubcategoryRename = (oldSubName: string) => {
    if (!selectedCategory) return;
    const cleanNew = editingSubNameInput.trim();
    if (!cleanNew || cleanNew === oldSubName) {
      setEditingSubKey(null);
      return;
    }
    if (currentSubCategories.some(s => s.name === cleanNew)) {
      triggerMessage(`子分類【${cleanNew}】已存在`, 'error');
      return;
    }
    const updatedTree = renameSubcontractorSubcategory(
      selectedCategory.category,
      oldSubName,
      cleanNew,
      operatorName
    );
    setTree(updatedTree);
    setAllVendors(getAllBusinessPartners().filter(p => Boolean(p.isVendor) && !p.isDeleted));
    setEditingSubKey(null);
    setEditingSubNameInput('');
    triggerMessage(`子分類已更名為「${cleanNew}」，關聯廠商同步更新`);
  };

  // 6. 刪除第二階專業子分類
  const handleDeleteSubcategory = (subName: string) => {
    if (!selectedCategory) return;
    const usedCount = getVendorCountForSub(selectedCategory, subName);
    const message =
      usedCount > 0
        ? `確定要移除子分類【${subName}】嗎？\n\n目前有 ${usedCount} 家廠商選用此子分類，從字典移除不會刪除廠商通訊錄資料，僅不再於新建選單中出現。`
        : `確定要從【${selectedCategory.category}】中移除子分類【${subName}】嗎？`;

    setConfirmTarget({
      title: '確認移除子分類',
      message,
      isDanger: usedCount > 0,
      confirmText: '確定移除',
      onConfirm: () => {
        const updatedTree = deleteSubcontractorSubcategory(selectedCategory.id, subName, operatorName);
        setTree(updatedTree);
        triggerMessage(`已自【${selectedCategory.category}】移除子分類「${subName}」`);
        setConfirmTarget(null);
      }
    });
  };

  // 7. 指派已建檔廠商至此大分類
  const handleConfirmAssignVendor = () => {
    if (!selectedCategory) return;
    if (!assignTargetBpId) {
      triggerMessage('請先從名冊中選取要指派的合作廠商', 'error');
      return;
    }
    const targetPartner = allVendors.find(p => p.id === assignTargetBpId);
    if (!targetPartner) {
      triggerMessage('找不到選定的廠商資料', 'error');
      return;
    }
    assignVendorToCategory(targetPartner.id, selectedCategory.category, assignCategorySub.trim());
    refreshData();
    setIsAssigningVendor(false);
    setAssignTargetBpId('');
    setAssignCategorySub('');
    setAssignSearchTerm('');
    triggerMessage(`✓ 已將【${targetPartner.name}】歸類於【${selectedCategory.category}】`);
  };

  const handleSaveVendorSub = (vendorId: string) => {
    updateVendorCategorySub(vendorId, editingSubValue);
    refreshData();
    setEditingSubVendorId(null);
    setEditingSubValue('');
    triggerMessage('已更新廠商主要子分類');
  };

  const handleRemoveVendor = (vendor: SubcontractorVendorItem) => {
    if (!selectedCategory) return;
    const otherTags = (vendor.categoryTags || []).filter(t => t !== selectedCategory.category);
    const message =
      otherTags.length > 0
        ? `確定要將【${vendor.name}】自【${selectedCategory.category}】移出嗎？\n\n該廠商仍保留「${otherTags.join('、')}」等其他分類，通訊資料完整保留。`
        : `確定要將【${vendor.name}】自【${selectedCategory.category}】移出嗎？\n\n移出後僅清除此分類歸屬，廠商通訊資料完整保留。`;

    setConfirmTarget({
      title: '確認移出分類歸屬',
      message,
      onConfirm: () => {
        removeVendorFromCategory(vendor.id, selectedCategory.category);
        refreshData();
        triggerMessage(`已將【${vendor.name}】自【${selectedCategory.category}】移出`);
        setConfirmTarget(null);
      }
    });
  };

  // 8. 恢復 1217 標準 17×70 專業分類字典
  const handleResetDefault = () => {
    setConfirmTarget({
      title: '恢復標準 17×70 二階專業分類字典',
      message:
        '確定要將專業分類架構重設為標準 17 大分類 / 70 子分類字典嗎？（不會刪除或覆蓋任何已建檔廠商資料）',
      onConfirm: () => {
        const freshTree = resetSubcontractorCategoryTreeToDefault(operatorName);
        setTree(freshTree);
        setSelectedCatId(freshTree[0]?.id || '');
        triggerMessage('已重設為標準 17 大分類 / 70 子分類字典');
        setConfirmTarget(null);
      }
    });
  };

  const assignableVendors = allVendors.filter(p => {
    const isAlreadyInThisCat = selectedCategory?.vendors.some(v => v.id === p.id);
    if (isAlreadyInThisCat) return false;
    if (!assignSearchTerm.trim()) return true;
    const term = assignSearchTerm.trim().toLowerCase();
    return (
      p.name.toLowerCase().includes(term) ||
      (p.bpCode && p.bpCode.toLowerCase().includes(term)) ||
      (p.contactPerson && p.contactPerson.toLowerCase().includes(term))
    );
  });

  const totalSubCount = tree.reduce((sum, g) => sum + (g.subCategories?.length || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-xs">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-800">
                  專業分類管理（兩階分類字典）
                </h2>
                <span className="text-[11px] bg-amber-100 text-amber-800 font-mono font-bold px-2 py-0.5 rounded border border-amber-300">
                  {tree.length} 大分類 · {totalSubCount} 子分類
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                左側維護「第一階大分類」，右側維護該大類下的「第二階專業子分類」與關聯廠商檢視
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 提示訊息 */}
        {statusMessage && (
          <div
            className={`mx-6 mt-3 px-4 py-2 rounded-lg text-xs flex items-center gap-2 ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{statusMessage.text}</span>
          </div>
        )}

        {/* 雙欄主體 */}
        <div className="flex-1 overflow-hidden p-6 grid grid-cols-1 md:grid-cols-12 gap-5 text-xs">
          {/* 左欄：第一階 大分類 (佔 4 欄) */}
          <div className="md:col-span-4 border border-slate-200 rounded-xl flex flex-col bg-slate-50/50 overflow-hidden">
            <div className="p-3 border-b border-slate-200 bg-slate-100/70 flex items-center justify-between">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <FolderPlus className="w-4 h-4 text-amber-600" />
                <span>第一階：大分類 ({tree.length})</span>
              </span>
              <button
                type="button"
                onClick={() => setIsAddingCat(true)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-900 bg-white border border-amber-300 px-2 py-0.5 rounded-md hover:bg-amber-50 shadow-2xs transition-colors cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>新增大類</span>
              </button>
            </div>

            {isAddingCat && (
              <div className="p-2.5 bg-amber-50/80 border-b border-amber-200 flex items-center gap-1.5 animate-in fade-in">
                <input
                  type="text"
                  autoFocus
                  placeholder="輸入大分類名稱 (如: 鋼鐵、土木營造)"
                  value={newCatName}
                  onChange={e => setNewCatName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleAddCategory();
                    if (e.key === 'Escape') setIsAddingCat(false);
                  }}
                  className="flex-1 px-2.5 py-1.5 bg-white border border-amber-300 rounded text-xs outline-none focus:ring-1 focus:ring-amber-500"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="p-1.5 bg-amber-600 text-white rounded hover:bg-amber-700 cursor-pointer"
                  title="確認新增"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddingCat(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded cursor-pointer"
                  title="取消"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-1.5 space-y-1">
              {tree.map(cat => {
                const isSelected = cat.id === selectedCatId;
                const isEditingThis = editingCatId === cat.id;
                const subCount = cat.subCategories?.length || 0;

                if (isEditingThis) {
                  return (
                    <div key={cat.id} className="p-2 bg-amber-50/80 rounded-lg flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={editingCatName}
                        onChange={e => setEditingCatName(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleSaveCategoryEdit(cat.id);
                          if (e.key === 'Escape') setEditingCatId(null);
                        }}
                        className="flex-1 px-2 py-1 bg-white border border-amber-300 rounded text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveCategoryEdit(cat.id)}
                        className="p-1 bg-amber-600 text-white rounded hover:bg-amber-700 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingCatId(null)}
                        className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={cat.id}
                    onClick={() => {
                      setSelectedCatId(cat.id);
                      setIsAssigningVendor(false);
                      setEditingSubKey(null);
                    }}
                    className={`group flex items-center justify-between p-2.5 rounded-lg cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-amber-600 text-white font-bold shadow-xs'
                        : 'hover:bg-slate-200/60 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ChevronRight
                        className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-white' : 'text-slate-400'}`}
                      />
                      <span className="truncate">{cat.category}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                          isSelected ? 'bg-amber-700 text-amber-100' : 'bg-slate-200 text-slate-600'
                        }`}
                        title={`${subCount} 個子分類 · ${cat.vendors.length} 家廠商`}
                      >
                        {subCount}子 / {cat.vendors.length}廠
                      </span>

                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          setEditingCatId(cat.id);
                          setEditingCatName(cat.category);
                        }}
                        className={`p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/10 cursor-pointer ${
                          isSelected ? 'text-white' : 'text-slate-400 hover:text-slate-700'
                        }`}
                        title="重新命名此大類"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 右欄：第二階 子分類字典 + 歸類廠商名冊分頁 (佔 8 欄) */}
          <div className="md:col-span-8 border border-slate-200 rounded-xl flex flex-col bg-white overflow-hidden shadow-2xs">
            <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-amber-700" />
                  <span className="font-bold text-slate-800 text-sm">
                    【{selectedCategory?.category || '未選'}】分類管理
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-2">
                  <button
                    type="button"
                    onClick={() => setRightTab('SUBCATEGORIES')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      rightTab === 'SUBCATEGORIES'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    第二階：專業子分類 ({currentSubCategories.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('VENDORS')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      rightTab === 'VENDORS'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    已歸類合作廠商 ({selectedCategory?.vendors.length || 0})
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedCategory && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(selectedCategory.id);
                        setEditingCatName(selectedCategory.category);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 px-2.5 py-1 rounded-lg hover:bg-slate-50 shadow-2xs transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3 text-slate-500" />
                      <span>大類改名</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(selectedCategory.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg hover:bg-rose-100 shadow-2xs transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3 text-rose-600" />
                      <span>刪除此大類</span>
                    </button>
                  </>
                )}

                {rightTab === 'VENDORS' && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAssigningVendor(!isAssigningVendor);
                      setAssignTargetBpId('');
                      setAssignCategorySub(currentSubCategories[0]?.name || '');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-lg hover:bg-amber-100 shadow-2xs transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>指派已建檔廠商</span>
                  </button>
                )}
              </div>
            </div>

            {rightTab === 'SUBCATEGORIES' ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* 新增第二階子分類列 */}
                <div className="p-3 bg-slate-50/70 border-b border-slate-200 flex items-center gap-2">
                  <input
                    type="text"
                    value={newSubName}
                    onChange={e => setNewSubName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleAddSubcategory();
                    }}
                    placeholder={`輸入欲加入【${selectedCategory?.category || ''}】的新子分類名稱（如：鋼構工程、浪板/鋼板）...`}
                    className="flex-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:ring-1 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubcategory}
                    disabled={!newSubName.trim()}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white font-bold rounded-lg text-xs cursor-pointer transition-colors shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>新增子分類</span>
                  </button>
                </div>

                {/* 子分類清單表格 */}
                <div className="flex-1 overflow-y-auto p-3">
                  {currentSubCategories.length === 0 ? (
                    <div className="py-14 text-center text-slate-400 space-y-2 border border-dashed border-slate-200 rounded-xl">
                      <Tag className="w-8 h-8 mx-auto text-slate-300" />
                      <p className="font-semibold text-slate-600">
                        【{selectedCategory?.category}】目前尚無第二階子分類
                      </p>
                      <p className="text-[11px]">請於上方輸入框新增此大分類所屬之專業子項目</p>
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[11px]">
                          <tr>
                            <th className="py-2 px-3 w-12 text-center">#</th>
                            <th className="py-2 px-3">第二階子分類名稱</th>
                            <th className="py-2 px-3 w-28 text-center">套用廠商數</th>
                            <th className="py-2 px-3 w-28 text-right">操作</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {currentSubCategories.map((sub, idx) => {
                            const isEditingThis = editingSubKey === sub.name;
                            const vendorCount = getVendorCountForSub(selectedCategory, sub.name);

                            return (
                              <tr key={sub.id || sub.name} className="hover:bg-slate-50/80 transition-colors">
                                <td className="py-2 px-3 text-center font-mono text-slate-400">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-3">
                                  {isEditingThis ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        autoFocus
                                        value={editingSubNameInput}
                                        onChange={e => setEditingSubNameInput(e.target.value)}
                                        onKeyDown={e => {
                                          if (e.key === 'Enter') handleSaveSubcategoryRename(sub.name);
                                          if (e.key === 'Escape') setEditingSubKey(null);
                                        }}
                                        className="flex-1 px-2 py-1 bg-white border border-amber-400 rounded text-xs outline-none focus:ring-1 focus:ring-amber-500"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleSaveSubcategoryRename(sub.name)}
                                        className="p-1 bg-amber-600 text-white rounded hover:bg-amber-700 cursor-pointer"
                                        title="儲存"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingSubKey(null)}
                                        className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                                        title="取消"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="font-bold text-slate-800">{sub.name}</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-600">
                                  {vendorCount} 家
                                </td>
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingSubKey(sub.name);
                                        setEditingSubNameInput(sub.name);
                                      }}
                                      className="p-1 rounded text-slate-500 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                                      title="重新命名子分類（同步更新關聯廠商）"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteSubcategory(sub.name)}
                                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      title="移除子分類"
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
                  )}
                </div>
              </div>
            ) : (
              /* 已歸類合作廠商預覽／指派分頁 */
              <div className="flex-1 flex flex-col overflow-hidden">
                {isAssigningVendor && (
                  <div className="p-3 bg-amber-50/70 border-b border-amber-200 space-y-2.5 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-900 text-xs flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-amber-700" />
                        <span>將已建檔之合作廠商歸入【{selectedCategory?.category}】</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsAssigningVendor(false)}
                        className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          選擇合作廠商（可輸入篩選）
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="關鍵字..."
                            value={assignSearchTerm}
                            onChange={e => setAssignSearchTerm(e.target.value)}
                            className="w-24 px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none"
                          />
                          <select
                            value={assignTargetBpId}
                            onChange={e => {
                              setAssignTargetBpId(e.target.value);
                              const p = allVendors.find(v => v.id === e.target.value);
                              if (p && (p.categorySub || p.serviceCategorySub)) {
                                setAssignCategorySub(p.categorySub || p.serviceCategorySub || '');
                              }
                            }}
                            className="flex-1 min-w-0 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:ring-1 focus:ring-amber-500"
                          >
                            <option value="">-- 請選取合作廠商 --</option>
                            {assignableVendors.slice(0, 120).map(p => (
                              <option key={p.id} value={p.id}>
                                {p.bpCode ? `[${p.bpCode}] ` : ''}
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          指定第二階子分類
                        </label>
                        {currentSubCategories.length > 0 ? (
                          <select
                            value={assignCategorySub}
                            onChange={e => setAssignCategorySub(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:ring-1 focus:ring-amber-500"
                          >
                            <option value="">（不指定子分類）</option>
                            {currentSubCategories.map(s => (
                              <option key={s.id} value={s.name}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            placeholder="輸入子分類名稱..."
                            value={assignCategorySub}
                            onChange={e => setAssignCategorySub(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs outline-none focus:ring-1 focus:ring-amber-500"
                          />
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setIsAssigningVendor(false)}
                        className="px-3 py-1 bg-white border border-slate-300 rounded text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmAssignVendor}
                        disabled={!assignTargetBpId}
                        className="px-3.5 py-1 bg-amber-600 text-white font-bold rounded hover:bg-amber-700 disabled:opacity-40 cursor-pointer shadow-xs"
                      >
                        確認指派加入
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-3">
                  {!selectedCategory || selectedCategory.vendors.length === 0 ? (
                    <div className="py-14 text-center text-slate-400 space-y-2 border border-dashed border-slate-200 rounded-xl">
                      <Building2 className="w-8 h-8 mx-auto text-slate-300" />
                      <p className="font-semibold text-slate-600">
                        目前尚未有建檔廠商歸類於【{selectedCategory?.category}】
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsAssigningVendor(true)}
                        className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 text-white rounded-lg font-bold text-xs hover:bg-amber-700 cursor-pointer shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>立即指派廠商</span>
                      </button>
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold text-[11px]">
                          <tr>
                            <th className="py-2.5 px-3 w-1/3">廠商編號 / 名稱</th>
                            <th className="py-2.5 px-3 w-1/4">窗口 & 電話</th>
                            <th className="py-2.5 px-3">主要子分類</th>
                            <th className="py-2.5 px-3 text-right w-24">操作</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {selectedCategory.vendors.map(v => {
                            const isEditingThisSub = editingSubVendorId === v.id;
                            return (
                              <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-800 flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 ${
                                        v.isActive === false ? 'bg-slate-400' : 'bg-emerald-500'
                                      }`}
                                    />
                                    <span>{v.name}</span>
                                    {v.bpCode && (
                                      <span className="text-[10px] text-slate-400 font-mono font-normal">
                                        ({v.bpCode})
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-slate-600">
                                  <div className="space-y-0.5">
                                    {v.contactPerson && (
                                      <div className="flex items-center gap-1 text-[11px]">
                                        <User className="w-3 h-3 text-slate-400" />
                                        <span>{v.contactPerson}</span>
                                      </div>
                                    )}
                                    {v.phone ? (
                                      <div className="flex items-center gap-1 text-[11px] text-slate-500 font-mono">
                                        <Phone className="w-3 h-3 text-slate-400" />
                                        <span>{v.phone}</span>
                                      </div>
                                    ) : (
                                      <span className="text-slate-300 text-[10px]">未填電話</span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  {isEditingThisSub ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        autoFocus
                                        value={editingSubValue}
                                        onChange={e => setEditingSubValue(e.target.value)}
                                        onKeyDown={e => {
                                          if (e.key === 'Enter') handleSaveVendorSub(v.id);
                                          if (e.key === 'Escape') setEditingSubVendorId(null);
                                        }}
                                        className="flex-1 px-2 py-1 bg-white border border-amber-400 rounded text-xs outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleSaveVendorSub(v.id)}
                                        className="p-1 bg-amber-600 text-white rounded hover:bg-amber-700 cursor-pointer"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingSubVendorId(null)}
                                        className="p-1 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div
                                      onClick={() => {
                                        setEditingSubVendorId(v.id);
                                        setEditingSubValue(v.categorySub || '');
                                      }}
                                      className="flex items-center justify-between cursor-pointer hover:bg-amber-50/50 p-1 rounded"
                                    >
                                      <span className={v.categorySub ? 'text-amber-900 font-medium' : 'text-slate-400'}>
                                        {v.categorySub || '點擊設定子分類'}
                                      </span>
                                      <Edit2 className="w-3 h-3 text-slate-300" />
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveVendor(v)}
                                    className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-1 rounded cursor-pointer"
                                  >
                                    <span>移出</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 底部按鈕 */}
        <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-between bg-slate-50">
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>恢復 1217 標準 17×70 分類字典</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onSaved) onSaved();
              onClose();
            }}
            className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-slate-800 hover:bg-slate-900 transition-colors shadow-xs cursor-pointer"
          >
            完成並關閉
          </button>
        </div>
      </div>

      <ConfirmDialogModal
        isOpen={Boolean(confirmTarget)}
        title={confirmTarget?.title || ''}
        message={
          confirmTarget ? <span className="whitespace-pre-line">{confirmTarget.message}</span> : ''
        }
        variant={confirmTarget?.isDanger ? 'danger' : 'warning'}
        confirmText={confirmTarget?.confirmText || '確定執行'}
        cancelText="取消（保留）"
        onConfirm={() => confirmTarget?.onConfirm()}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
};
