import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Landmark, Search, Check, ChevronDown, Copy, GitBranch, Edit3 } from 'lucide-react';
import {
  TAIWAN_BANKS,
  TAIWAN_BANK_BRANCHES_COUNT,
  BANK_CATEGORIES,
  BankCategory,
  BankInfo,
  BankBranchInfo,
  getBankByCode,
  getBanksByCode,
  searchTaiwanBanks,
  getBranchesForBank,
  getBranchByCode,
  getBranchBy7DigitCode,
  searchTaiwanBankBranches
} from '../../utils/taiwanBanks';
import { copyTextToClipboard } from '../../utils/fileIO';

export interface TaiwanBankSelection {
  bankCode: string;    // 3 碼銀行代碼（如 005）
  bankName: string;    // 金融機構全銜（如 臺灣土地銀行）
  shortName?: string;
  branchCode?: string; // 4 碼分行代碼（如 0027）
  branchName?: string; // 分行名稱（如 基隆分行）
  fiscCode?: string;   // 7 碼跨行通匯代碼（如 0050027）
}

export interface TaiwanBankPickerProps {
  bankCode?: string;
  bankName?: string;
  branchCode?: string;
  branchName?: string;
  onChange: (bank: TaiwanBankSelection) => void;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  showCategoryBadge?: boolean;
  showBranchSelector?: boolean;
}

/**
 * 🏦 全國金融機構與分行 7 碼代碼查詢選取小程式 (二階層雙向檢索)
 * 資料來源：財金資訊股份有限公司 (FISC) 台幣跨行通匯金融機構代號表 + 金管會銀行局分支機構名錄
 * 1. 第一階層：3 碼銀行代碼 ＋ 全國 414 家金融機構（本國銀行、純網銀、郵局、信合社、311 家農漁會、外商、電支）
 * 2. 第二階層：4 碼分行代碼 ＋ 5,031 處分支機構（如 005 臺灣土地銀行轄下 151 處分行，支援手動補填）
 * 3. 雙向速查：輸入 7 碼代碼 (0050027) 直接定位銀行＋分行；輸入「土地 基隆」直接反查 7 碼代碼
 */
export const TaiwanBankPickerWidget: React.FC<TaiwanBankPickerProps> = ({
  bankCode = '',
  bankName = '',
  branchCode = '',
  branchName = '',
  onChange,
  label = '金融機構與分行 7 碼代碼查詢',
  required = false,
  disabled = false,
  className = '',
  showCategoryBadge = true,
  showBranchSelector = true
}) => {
  // 全域 7 碼／銀行＋分行速查狀態
  const [quickQuery, setQuickQuery] = useState('');
  const [isQuickOpen, setIsQuickOpen] = useState(false);

  // 第一階層：銀行機構選單
  const [isBankOpen, setIsBankOpen] = useState(false);
  const [bankSearch, setBankSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<'ALL' | BankCategory>('ALL');
  const [bankCodeInput, setBankCodeInput] = useState(bankCode);

  // 第二階層：分行選單
  const [isBranchOpen, setIsBranchOpen] = useState(false);
  const [branchSearch, setBranchSearch] = useState('');
  const [branchCodeInput, setBranchCodeInput] = useState(branchCode);
  const [manualBranchMode, setManualBranchMode] = useState(false);
  const [copiedFisc, setCopiedFisc] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setBankCodeInput(bankCode || '');
  }, [bankCode]);

  useEffect(() => {
    setBranchCodeInput(branchCode || '');
  }, [branchCode]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsQuickOpen(false);
        setIsBankOpen(false);
        setIsBranchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const currentBank = useMemo(() => getBankByCode(bankCode, bankName), [bankCode, bankName]);
  const sharedCodeBanks = useMemo(() => (bankCode ? getBanksByCode(bankCode) : []), [bankCode]);
  const filteredBanks = useMemo(
    () => searchTaiwanBanks(bankSearch, activeCategory),
    [bankSearch, activeCategory]
  );

  // 該銀行轄下所有分行
  const bankBranches = useMemo(
    () => getBranchesForBank(bankCode, bankName),
    [bankCode, bankName]
  );

  const filteredBranches = useMemo(() => {
    if (!branchSearch.trim()) return bankBranches;
    const q = branchSearch.trim().toLowerCase().replace(/台/g, '臺');
    return bankBranches.filter(b => {
      const bn = b.branchName.toLowerCase().replace(/台/g, '臺');
      return b.branchCode.includes(q) || b.fiscCode.includes(q) || bn.includes(q);
    });
  }, [bankBranches, branchSearch]);

  const currentBranch = useMemo(
    () => getBranchByCode(bankCode, branchCode, bankName),
    [bankCode, branchCode, bankName]
  );

  const quickResults = useMemo(() => {
    if (!quickQuery.trim()) return [];
    return searchTaiwanBankBranches(quickQuery, undefined, undefined, 80);
  }, [quickQuery]);

  const cleanBank3 = (bankCode || '').replace(/\D/g, '').slice(0, 3);
  const cleanBranch4 = (branchCode || '').replace(/\D/g, '').slice(0, 4);
  const combinedFisc7 = cleanBank3.length === 3 && cleanBranch4.length === 4 ? `${cleanBank3}${cleanBranch4}` : '';

  const emitChange = (next: TaiwanBankSelection) => {
    const c3 = (next.bankCode || '').replace(/\D/g, '').slice(0, 3);
    const c4 = (next.branchCode || '').replace(/\D/g, '').slice(0, 4);
    onChange({
      ...next,
      bankCode: c3,
      branchCode: c4,
      fiscCode: c3.length === 3 && c4.length === 4 ? `${c3}${c4}` : next.fiscCode
    });
  };

  // 從雙向速查或第二階層點選完整分行
  const handleSelectFullBranch = (item: BankBranchInfo) => {
    const bankMeta = getBankByCode(item.bankCode, item.bankName);
    setBankCodeInput(item.bankCode);
    setBranchCodeInput(item.branchCode);
    setManualBranchMode(false);
    setQuickQuery('');
    setIsQuickOpen(false);
    setIsBranchOpen(false);
    setBranchSearch('');
    emitChange({
      bankCode: item.bankCode,
      bankName: item.bankName,
      shortName: bankMeta?.shortName,
      branchCode: item.branchCode,
      branchName: item.branchName,
      fiscCode: item.fiscCode
    });
  };

  // 第一階層選擇總行／金融機構
  const handleSelectBank = (b: BankInfo) => {
    setBankCodeInput(b.code);
    const branches = getBranchesForBank(b.code, b.name);
    // 若該機構僅有 1 筆分行／本會（例如單一農漁會本會或純網銀），自動帶入該 4 碼代碼
    const autoSingleBranch = branches.length === 1 ? branches[0] : undefined;
    const nextBranchCode = autoSingleBranch ? autoSingleBranch.branchCode : '';
    const nextBranchName = autoSingleBranch ? autoSingleBranch.branchName : '';
    setBranchCodeInput(nextBranchCode);
    setManualBranchMode(false);
    setIsBankOpen(false);
    setBankSearch('');
    emitChange({
      bankCode: b.code,
      bankName: b.name,
      shortName: b.shortName,
      branchCode: nextBranchCode,
      branchName: nextBranchName,
      fiscCode: autoSingleBranch?.fiscCode
    });
    if (showBranchSelector && branches.length > 1) {
      setIsBranchOpen(true);
    }
  };

  // 直接輸入 3 碼銀行代號或貼上 7 碼代碼
  const handleBankCodeInputChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 7);
    setBankCodeInput(digits);

    if (digits.length === 7) {
      const exact7 = getBranchBy7DigitCode(digits);
      if (exact7) {
        handleSelectFullBranch(exact7);
        return;
      }
      const head3 = digits.slice(0, 3);
      const tail4 = digits.slice(3, 7);
      const bankHit = getBankByCode(head3);
      setBankCodeInput(head3);
      setBranchCodeInput(tail4);
      emitChange({
        bankCode: head3,
        bankName: bankHit?.name || bankName,
        shortName: bankHit?.shortName,
        branchCode: tail4,
        branchName: branchName
      });
      return;
    }

    if (digits.length === 3) {
      const matches = getBanksByCode(digits);
      if (matches.length === 1) {
        handleSelectBank(matches[0]);
        return;
      } else if (matches.length > 1) {
        const chosen = getBankByCode(digits, bankName) || matches[0];
        setBankCodeInput(chosen.code);
        setBranchCodeInput('');
        emitChange({
          bankCode: chosen.code,
          bankName: chosen.name,
          shortName: chosen.shortName,
          branchCode: '',
          branchName: ''
        });
        setBankSearch(digits);
        setActiveCategory('ALL');
        setIsBankOpen(true);
        return;
      }
    }

    emitChange({
      bankCode: digits.slice(0, 3),
      bankName: digits.length < 3 ? '' : bankName,
      branchCode: '',
      branchName: ''
    });
    setBranchCodeInput('');
  };

  // 直接輸入 4 碼分行代碼反查
  const handleBranchCodeInputChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    setBranchCodeInput(digits);
    if (digits.length === 4 && cleanBank3.length === 3) {
      const hit = getBranchByCode(cleanBank3, digits, bankName);
      if (hit) {
        setManualBranchMode(false);
        emitChange({
          bankCode: hit.bankCode,
          bankName: hit.bankName,
          shortName: currentBank?.shortName,
          branchCode: hit.branchCode,
          branchName: hit.branchName,
          fiscCode: hit.fiscCode
        });
        return;
      }
    }
    emitChange({
      bankCode: cleanBank3,
      bankName,
      shortName: currentBank?.shortName,
      branchCode: digits,
      branchName
    });
  };

  // 全域速查框輸入（輸入 7 碼精準反查或打字搜尋銀行+分行）
  const handleQuickInputChange = (raw: string) => {
    setQuickQuery(raw);
    const trimmed = raw.trim();
    const onlyDigits = trimmed.replace(/\D/g, '');
    if (onlyDigits.length === 7 && trimmed === onlyDigits) {
      const hit7 = getBranchBy7DigitCode(onlyDigits);
      if (hit7) {
        handleSelectFullBranch(hit7);
        return;
      }
    }
    setIsQuickOpen(Boolean(trimmed));
  };

  const handleCopy7Code = async () => {
    if (!combinedFisc7) return;
    const ok = await copyTextToClipboard(combinedFisc7);
    if (ok) {
      setCopiedFisc(true);
      setTimeout(() => setCopiedFisc(false), 1800);
    }
  };

  return (
    <div className={`space-y-2.5 ${className}`} ref={containerRef}>
      {label && (
        <div className="flex items-center justify-between flex-wrap gap-1.5">
          <label className="block text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5 text-indigo-600" />
            <span>{label}</span>
            {required && <span className="text-red-500">*</span>}
          </label>
          <div className="flex items-center gap-1.5 flex-wrap">
            {sharedCodeBanks.length > 1 && (
              <span className="text-[10px] font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                代號 {cleanBank3} 共 {sharedCodeBanks.length} 家農漁會共用
              </span>
            )}
            <span className="text-[10px] font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
              {TAIWAN_BANKS.length} 機構 · {TAIWAN_BANK_BRANCHES_COUNT.toLocaleString()} 分行
            </span>
          </div>
        </div>
      )}

      {/* 雙向 7 碼速查列（打 7 碼找銀行分行，或打「銀行 分行」找 7 碼） */}
      {showBranchSelector && !disabled && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-indigo-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={quickQuery}
            onChange={e => handleQuickInputChange(e.target.value)}
            onFocus={() => {
              if (quickQuery.trim()) setIsQuickOpen(true);
            }}
            placeholder="雙向速查：輸入 7 碼代碼 (例 0050027) 或「銀行＋分行」(例 土地 基隆、土銀南港、台銀桃園)..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-indigo-200 bg-indigo-50/40 focus:bg-white text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 outline-none"
          />

          {isQuickOpen && quickQuery.trim() && (
            <div className="absolute left-0 right-0 top-full mt-1 z-[60] bg-white rounded-xl shadow-2xl border border-slate-200 max-h-72 overflow-y-auto divide-y divide-slate-100 p-1.5 animate-in fade-in zoom-in-95">
              {quickResults.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-400">
                  查無符合「{quickQuery}」之銀行／分行；可改從下方兩階層選單選取或手動補填。
                </div>
              ) : (
                quickResults.map(item => (
                  <button
                    key={`${item.fiscCode}-${item.bankName}`}
                    type="button"
                    onClick={() => handleSelectFullBranch(item)}
                    className="w-full px-3 py-2 text-left rounded-lg hover:bg-indigo-50 flex items-center justify-between gap-2 text-xs cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-extrabold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded shrink-0">
                        {item.bankCode}-{item.branchCode}
                      </span>
                      <span className="font-bold text-slate-900 truncate">{item.bankName}</span>
                      <span className="font-semibold text-emerald-700 shrink-0">{item.branchName}</span>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                      7碼 {item.fiscCode}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* 第一階層：銀行代碼 (3碼) + 金融機構名稱 */}
      <div className="space-y-1">
        <div className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
          <span>第一階層：銀行代碼（3碼）與金融機構</span>
        </div>
        <div className="grid grid-cols-12 gap-2 relative">
          <div className="col-span-4 sm:col-span-3">
            <input
              type="text"
              value={bankCodeInput}
              onChange={e => handleBankCodeInputChange(e.target.value)}
              disabled={disabled}
              maxLength={7}
              placeholder="3碼銀行"
              title="輸入 3 碼銀行代碼（如 005）或貼上 7 碼代碼（如 0050027）"
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 font-mono font-bold text-center focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="col-span-8 sm:col-span-9">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setIsBankOpen(!isBankOpen);
                setIsBranchOpen(false);
                setIsQuickOpen(false);
              }}
              className={`w-full px-3 py-2 text-xs rounded-lg border flex items-center justify-between text-left transition-all cursor-pointer ${
                disabled
                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                  : isBankOpen
                  ? 'border-indigo-500 ring-2 ring-indigo-100 bg-white'
                  : 'border-slate-300 bg-white hover:border-slate-400 text-slate-900'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                {currentBank ? (
                  <>
                    <span className="font-mono font-bold bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded border border-indigo-200 text-[11px] shrink-0">
                      {currentBank.code}
                    </span>
                    <span className="font-bold text-slate-900 truncate">
                      {bankName || currentBank.name}
                    </span>
                    {showCategoryBadge && currentBank.category && (
                      <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 shrink-0">
                        {currentBank.category}
                      </span>
                    )}
                  </>
                ) : bankCode ? (
                  <span className="font-mono text-slate-800">
                    [{bankCode}] {bankName || '查無此代號，請從選單選取'}
                  </span>
                ) : (
                  <span className="text-slate-400">請選擇銀行 / 金融機構（如：005 臺灣土地銀行）...</span>
                )}
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isBankOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          {isBankOpen && (
            <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white rounded-xl shadow-2xl border border-slate-200 p-2.5 space-y-2 max-h-88 flex flex-col animate-in fade-in zoom-in-95">
              <div className="relative shrink-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={bankSearch}
                  onChange={e => setBankSearch(e.target.value)}
                  placeholder="搜尋 3 碼代號 (005 / 616) 或銀行名稱 (土地銀行、台銀、玉山)..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-hidden"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-1 shrink-0">
                {BANK_CATEGORIES.map(cat => {
                  const active = activeCategory === cat.key;
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => setActiveCategory(cat.key)}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
                <span className="ml-auto text-[10px] font-mono text-slate-400 shrink-0 pl-2">
                  符合 {filteredBanks.length} 筆
                </span>
              </div>

              <div className="overflow-y-auto flex-1 space-y-1 pr-1 divide-y divide-slate-100 max-h-56">
                {filteredBanks.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    查無符合「{bankSearch}」之金融機構代碼
                  </div>
                ) : (
                  filteredBanks.map(b => {
                    const isSelected = b.code === bankCode && (!bankName || b.name === bankName);
                    const bCount = getBranchesForBank(b.code, b.name).length;
                    return (
                      <button
                        key={b.branchCode || `${b.code}-${b.name}`}
                        type="button"
                        onClick={() => handleSelectBank(b)}
                        className={`w-full px-2.5 py-2 text-left rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-50 text-indigo-900 font-bold'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          <span className="font-mono font-bold text-indigo-700 text-[11px] bg-indigo-50/60 px-1.5 py-0.5 rounded border border-indigo-100 shrink-0">
                            {b.code}
                          </span>
                          <span className="font-semibold text-slate-900 truncate">{b.name}</span>
                          {b.shortName && b.shortName !== b.name && (
                            <span className="text-[11px] text-slate-400 shrink-0">({b.shortName})</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                          {bCount > 0 && (
                            <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                              {bCount} 分行
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            {b.category}
                          </span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 第二階層：分行代碼 (4碼) + 分行名稱 */}
      {showBranchSelector && (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
              <GitBranch className="w-3 h-3 text-emerald-600" />
              <span>
                第二階層：分行代碼（4碼）與所屬分行
                {bankBranches.length > 0 && `（本機構共 ${bankBranches.length} 處分支機構）`}
              </span>
            </span>
            {!disabled && (
              <button
                type="button"
                onClick={() => {
                  setManualBranchMode(prev => !prev);
                  setIsBranchOpen(false);
                }}
                className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-0.5 cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                <span>{manualBranchMode ? '切回官方清單選單' : '手動輸入分行名稱'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-12 gap-2 relative">
            <div className="col-span-4 sm:col-span-3">
              <input
                type="text"
                value={branchCodeInput}
                onChange={e => handleBranchCodeInputChange(e.target.value)}
                disabled={disabled}
                maxLength={4}
                placeholder="4碼分行"
                title="輸入 4 碼分行代碼（如 0027、0418）自動對應分行名稱"
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white text-slate-900 font-mono font-bold text-center focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="col-span-8 sm:col-span-9">
              {manualBranchMode ? (
                <input
                  type="text"
                  value={branchName || ''}
                  onChange={e =>
                    emitChange({
                      bankCode: cleanBank3,
                      bankName,
                      shortName: currentBank?.shortName,
                      branchCode: branchCodeInput,
                      branchName: e.target.value
                    })
                  }
                  disabled={disabled}
                  placeholder="手動輸入分行名稱（例：基隆分行、營業部、台南支局）"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-emerald-400 bg-white text-slate-900 font-bold focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              ) : (
                <button
                  type="button"
                  disabled={disabled || !cleanBank3}
                  onClick={() => {
                    setIsBranchOpen(!isBranchOpen);
                    setIsBankOpen(false);
                    setIsQuickOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-xs rounded-lg border flex items-center justify-between text-left transition-all cursor-pointer ${
                    disabled || !cleanBank3
                      ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                      : isBranchOpen
                      ? 'border-emerald-500 ring-2 ring-emerald-100 bg-white'
                      : 'border-slate-300 bg-white hover:border-slate-400 text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    {cleanBranch4 ? (
                      <>
                        <span className="font-mono font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded border border-emerald-200 text-[11px] shrink-0">
                          {cleanBranch4}
                        </span>
                        <span className="font-bold text-slate-900 truncate">
                          {currentBranch?.branchName || branchName || '自訂／未列示分行'}
                        </span>
                      </>
                    ) : branchName ? (
                      <span className="font-bold text-slate-800 truncate">{branchName}</span>
                    ) : bankBranches.length > 0 ? (
                      <span className="text-slate-400">
                        請選擇「{bankName || currentBank?.name}」分行（共 {bankBranches.length} 處）...
                      </span>
                    ) : (
                      <span className="text-slate-400">無分行代碼資料，可點右上方手動輸入</span>
                    )}
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isBranchOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
            </div>

            {isBranchOpen && !manualBranchMode && (
              <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white rounded-xl shadow-2xl border border-slate-200 p-2.5 space-y-2 max-h-80 flex flex-col animate-in fade-in zoom-in-95">
                <div className="relative shrink-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoFocus
                    value={branchSearch}
                    onChange={e => setBranchSearch(e.target.value)}
                    placeholder={`搜尋「${bankName || currentBank?.name || cleanBank3}」4 碼代號或分行名稱（如 0027、營業部、南港）...`}
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-slate-50 focus:bg-white focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 outline-hidden"
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-500 px-1 shrink-0">
                  <span>點擊任一分行自動帶入 4 碼分行代碼與 7 碼通匯代碼</span>
                  <span className="font-mono">符合 {filteredBranches.length} 筆</span>
                </div>

                <div className="overflow-y-auto flex-1 space-y-1 pr-1 divide-y divide-slate-100 max-h-52">
                  {filteredBranches.length === 0 ? (
                    <div className="py-5 text-center space-y-2">
                      <div className="text-xs text-slate-400">
                        查無符合「{branchSearch}」之分行資料
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setManualBranchMode(true);
                          setIsBranchOpen(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold hover:bg-indigo-100 cursor-pointer"
                      >
                        切換手動輸入分行名稱
                      </button>
                    </div>
                  ) : (
                    filteredBranches.map(br => {
                      const isSel = br.branchCode === cleanBranch4;
                      return (
                        <button
                          key={`${br.fiscCode}-${br.branchName}`}
                          type="button"
                          onClick={() => handleSelectFullBranch(br)}
                          className={`w-full px-2.5 py-2 text-left rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
                            isSel
                              ? 'bg-emerald-50 text-emerald-950 font-bold'
                              : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span className="font-mono font-bold text-emerald-700 text-[11px] bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                              {br.branchCode}
                            </span>
                            <span className="font-semibold text-slate-900 truncate">
                              {br.branchName}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 ml-2">
                            <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              7碼 {br.fiscCode}
                            </span>
                            {isSel && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7 碼匯款代碼詳細文字資訊紀錄列 */}
      {showBranchSelector && (cleanBank3 || bankName) && (
        <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-2 flex-wrap text-slate-700">
            <span className="font-bold text-slate-500">匯款詳細代碼：</span>
            <span className="font-mono font-bold text-indigo-700">
              銀行 {cleanBank3 || '---'}
            </span>
            <span className="text-slate-300">|</span>
            <span className="font-mono font-bold text-emerald-700">
              分行 {cleanBranch4 || '----'}
            </span>
            <span className="text-slate-300">|</span>
            <span className="font-bold text-slate-900">
              {bankName || currentBank?.name || '未選銀行'}
              {branchName ? ` · ${branchName}` : ''}
            </span>
          </div>
          {combinedFisc7 ? (
            <button
              type="button"
              onClick={handleCopy7Code}
              className="px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-mono font-extrabold flex items-center gap-1 cursor-pointer transition-colors"
              title="點擊複製 7 碼銀行＋分行通匯代碼"
            >
              {copiedFisc ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600" />
                  <span>已複製 {combinedFisc7}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>7碼 {combinedFisc7}</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-[10px] text-amber-600 font-semibold">
              請補選或輸入 4 碼分行代碼以組成 7 碼匯款碼
            </span>
          )}
        </div>
      )}
    </div>
  );
};
