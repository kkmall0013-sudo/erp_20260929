import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Landmark, GitBranch } from 'lucide-react';
import {
  BankBranchInfo,
  BankInfo,
  getBranchesForBank,
  searchTaiwanBankBranches,
  searchTaiwanBanks,
} from '../../utils/taiwanBanks';

export interface TaiwanBankChequeRowProps {
  bankCode?: string;
  bankName: string;
  branchName: string;
  onChange: (next: { bankCode: string; bankName: string; branchName: string }) => void;
  disabled?: boolean;
}

/**
 * 💳 支票專用精簡「銀行＋分行」一行兩格輸入／速查元件
 * 1. 不顯示 7 碼跨行匯款代碼，保留純淨票面欄位。
 * 2. 支援直接連打「台灣銀行虎尾分行」或「台銀虎尾」，點選後自動拆填進【銀行】與【分行】兩格。
 * 3. 也支援先打銀行名選銀行，再到右格選取或手動輸入分行名稱。
 */
export const TaiwanBankChequeRow: React.FC<TaiwanBankChequeRowProps> = ({
  bankCode = '',
  bankName,
  branchName,
  onChange,
  disabled = false,
}) => {
  const [activeDropdown, setActiveDropdown] = useState<'BANK' | 'BRANCH' | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActiveDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // 左格輸入（可能單獨輸「台灣銀行」，或連打「台灣銀行虎尾分行」）
  const branchComboMatches = useMemo<BankBranchInfo[]>(() => {
    const q = bankName.trim();
    if (!q) return [];
    return searchTaiwanBankBranches(q, undefined, undefined, 25);
  }, [bankName]);

  const bankMatches = useMemo<BankInfo[]>(() => {
    const q = bankName.trim();
    return searchTaiwanBanks(q, 'ALL').slice(0, 20);
  }, [bankName]);

  // 右格輸入（依已選或相符銀行過濾分行，若無特定銀行也可全域比對）
  const branchMatches = useMemo<BankBranchInfo[]>(() => {
    const bq = branchName.trim();
    if (bankCode) {
      const list = getBranchesForBank(bankCode, bankName);
      if (!bq) return list.slice(0, 40);
      const normQ = bq.toLowerCase().replace(/台/g, '臺');
      return list
        .filter(b => b.branchName.toLowerCase().replace(/台/g, '臺').includes(normQ))
        .slice(0, 40);
    }
    const combined = `${bankName.trim()} ${bq}`.trim();
    if (!combined) return [];
    return searchTaiwanBankBranches(combined, undefined, undefined, 30);
  }, [bankCode, bankName, branchName]);

  const handlePickCombo = (item: BankBranchInfo) => {
    onChange({
      bankCode: item.bankCode,
      bankName: item.bankName,
      branchName: item.branchName,
    });
    setActiveDropdown(null);
  };

  const handlePickBank = (bank: BankInfo) => {
    const branches = getBranchesForBank(bank.code, bank.name);
    const singleBranch = branches.length === 1 ? branches[0].branchName : branchName;
    onChange({
      bankCode: bank.code,
      bankName: bank.name,
      branchName: singleBranch,
    });
    setActiveDropdown(branches.length > 1 ? 'BRANCH' : null);
  };

  return (
    <div ref={containerRef} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {/* 左格：付款銀行（支援直接連打 銀行+分行） */}
      <div className="relative">
        <label className="block text-[10px] font-bold text-slate-700 mb-1 flex items-center gap-1">
          <Landmark className="w-3 h-3 text-indigo-600" />
          <span>付款銀行（可連打如：台灣銀行虎尾分行）</span>
        </label>
        <input
          type="text"
          disabled={disabled}
          value={bankName}
          onFocus={() => !disabled && setActiveDropdown('BANK')}
          onChange={e => {
            onChange({
              bankCode: '',
              bankName: e.target.value,
              branchName,
            });
            setActiveDropdown('BANK');
          }}
          placeholder="例：台灣銀行虎尾分行、土銀..."
          className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
        />

        {activeDropdown === 'BANK' && !disabled && (branchComboMatches.length > 0 || bankMatches.length > 0) && (
          <div className="absolute left-0 right-0 top-full mt-1 z-[80] bg-white rounded-xl shadow-2xl border border-slate-200 max-h-60 overflow-y-auto divide-y divide-slate-100 p-1">
            {bankName.trim().length >= 2 && branchComboMatches.length > 0 && (
              <div className="pb-1">
                <div className="px-2 py-1 text-[10px] font-bold text-indigo-700 bg-indigo-50/70 rounded">
                  直接帶入「銀行 ＋ 分行」
                </div>
                {branchComboMatches.slice(0, 12).map(item => (
                  <button
                    key={`${item.fiscCode}-${item.bankName}`}
                    type="button"
                    onClick={() => handlePickCombo(item)}
                    className="w-full px-2.5 py-1.5 text-left text-xs rounded hover:bg-indigo-50 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="font-bold text-slate-900 truncate">{item.bankName}</span>
                    <span className="font-semibold text-emerald-700 shrink-0">{item.branchName}</span>
                  </button>
                ))}
              </div>
            )}

            {bankMatches.length > 0 && (
              <div className="pt-1">
                <div className="px-2 py-1 text-[10px] font-bold text-slate-500">
                  僅選取銀行機構（右格再選分行）
                </div>
                {bankMatches.slice(0, 10).map(b => (
                  <button
                    key={`${b.code}-${b.name}`}
                    type="button"
                    onClick={() => handlePickBank(b)}
                    className="w-full px-2.5 py-1.5 text-left text-xs rounded hover:bg-slate-100 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="font-semibold text-slate-800 truncate">{b.name}</span>
                    {b.shortName && b.shortName !== b.name && (
                      <span className="text-[10px] text-slate-400 shrink-0">{b.shortName}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 右格：付款分行 */}
      <div className="relative">
        <label className="block text-[10px] font-bold text-slate-700 mb-1 flex items-center gap-1">
          <GitBranch className="w-3 h-3 text-emerald-600" />
          <span>付款分行（自動帶出或手填）</span>
        </label>
        <input
          type="text"
          disabled={disabled}
          value={branchName}
          onFocus={() => !disabled && setActiveDropdown('BRANCH')}
          onChange={e => {
            onChange({
              bankCode,
              bankName,
              branchName: e.target.value,
            });
            setActiveDropdown('BRANCH');
          }}
          placeholder="例：虎尾分行、營業部..."
          className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
        />

        {activeDropdown === 'BRANCH' && !disabled && branchMatches.length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-1 z-[80] bg-white rounded-xl shadow-2xl border border-slate-200 max-h-56 overflow-y-auto divide-y divide-slate-100 p-1">
            {branchMatches.map(br => (
              <button
                key={`${br.fiscCode}-${br.bankName}`}
                type="button"
                onClick={() => handlePickCombo(br)}
                className="w-full px-2.5 py-1.5 text-left text-xs rounded hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="font-bold text-slate-900 truncate">{br.branchName}</span>
                <span className="text-[10px] text-slate-400 shrink-0 truncate">{br.bankName}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
