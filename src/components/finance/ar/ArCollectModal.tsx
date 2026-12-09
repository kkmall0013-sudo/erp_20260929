// src/components/finance/ar/ArCollectModal.tsx
// 💰 出納應收收款登錄彈窗（支援部分收款／少收折讓結清／溢收直入案場總帳或暫收池）

import React, { useEffect, useState } from 'react';
import { Eye, FileText, Trash2, Upload, Wallet, X } from 'lucide-react';
import {
  AccountReceivable,
  Company,
  CompanyBankAccount,
  StoredMediaFile,
} from '../../../types/erp';
import { collectAccountsReceivable } from '../../../db/sqlite';
import { processUploadedMediaFiles } from '../../../utils/mediaUtils';
import { TaiwanBankChequeRow } from '../../widgets/TaiwanBankChequeRow';
import { MediaPreviewLightbox, MediaPreviewItem } from '../../widgets/MediaPreviewLightbox';
import {
  formatLocalYmd,
  getEligibleReceivingBanks,
  isBossPrivateAccount,
} from '../financeUtils';

interface ArCollectModalProps {
  targetAr: AccountReceivable | null;
  companies: Company[];
  bankAccounts: CompanyBankAccount[];
  operatorName: string;
  onClose: () => void;
  onNotify: (msg: string, type?: 'success' | 'warn' | 'error') => void;
  onCollected: () => void;
}

function addDaysYmd(baseYmd: string, days: number): string {
  const parts = baseYmd.split('-').map(Number);
  const d =
    parts.length === 3 && !parts.some(isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  d.setDate(d.getDate() + days);
  return formatLocalYmd(d);
}

export const ArCollectModal: React.FC<ArCollectModalProps> = ({
  targetAr,
  companies,
  bankAccounts,
  operatorName,
  onClose,
  onNotify,
  onCollected,
}) => {
  const [collectMethod, setCollectMethod] = useState<'TT' | 'CHECK' | 'CASH'>('TT');
  const [collectBankAccountId, setCollectBankAccountId] = useState<string>('');
  const [collectReceivedAmount, setCollectReceivedAmount] = useState<string>('');
  const [collectShortageMode, setCollectShortageMode] = useState<'PARTIAL' | 'SETTLE_SHORT'>('PARTIAL');
  const [collectOverpayMode, setCollectOverpayMode] = useState<'TO_PROJECT_ADVANCE' | 'TO_SUSPENSE' | 'DIRECT_OVERPAY'>('TO_PROJECT_ADVANCE');
  const [collectReceivedDate, setCollectReceivedDate] = useState<string>(formatLocalYmd(new Date()));
  const [collectCheckNumber, setCollectCheckNumber] = useState<string>('');
  const [collectCheckIssueDate, setCollectCheckIssueDate] = useState<string>(formatLocalYmd(new Date()));
  const [collectCheckDueDate, setCollectCheckDueDate] = useState<string>(formatLocalYmd(new Date()));
  const [collectDrawerBankCode, setCollectDrawerBankCode] = useState<string>('');
  const [collectDrawerBank, setCollectDrawerBank] = useState<string>('');
  const [collectDrawerBranch, setCollectDrawerBranch] = useState<string>('');
  const [collectDrawerAccountNumber, setCollectDrawerAccountNumber] = useState<string>('');
  const [collectPayeeName, setCollectPayeeName] = useState<string>('');
  const [collectIsCrossed, setCollectIsCrossed] = useState<boolean>(true);
  const [collectIsNonNegotiable, setCollectIsNonNegotiable] = useState<boolean>(true);
  const [collectChequeFiles, setCollectChequeFiles] = useState<StoredMediaFile[]>([]);
  const [lightboxMedia, setLightboxMedia] = useState<MediaPreviewItem | null>(null);
  const [collectNotes, setCollectNotes] = useState<string>('');

  useEffect(() => {
    if (!targetAr) return;
    const today = formatLocalYmd(new Date());
    const hasInv = targetAr.hasInvoice !== false;
    const eligibleBanks = getEligibleReceivingBanks(
      bankAccounts,
      targetAr.companyId,
      hasInv,
      targetAr.invoiceIssueMode
    );
    const comp = companies.find(c => c.id === targetAr.companyId);
    setCollectMethod(eligibleBanks.length > 0 ? 'TT' : 'CASH');
    setCollectBankAccountId(eligibleBanks[0]?.id || 'CASH');
    setCollectReceivedAmount(String(targetAr.remainingAmount));
    setCollectShortageMode('PARTIAL');
    setCollectOverpayMode('TO_PROJECT_ADVANCE');
    setCollectReceivedDate(today);
    setCollectCheckNumber('');
    setCollectCheckIssueDate(today);
    setCollectCheckDueDate(targetAr.dueDate || today);
    setCollectDrawerBankCode('');
    setCollectDrawerBank('');
    setCollectDrawerBranch('');
    setCollectDrawerAccountNumber('');
    setCollectPayeeName(comp?.name || comp?.shortName || '本公司');
    setCollectIsCrossed(true);
    setCollectIsNonNegotiable(true);
    setCollectChequeFiles([]);
    setLightboxMedia(null);
    setCollectNotes('');
  }, [targetAr]);

  if (!targetAr) return null;

  const hasInv = targetAr.hasInvoice !== false;
  const strictInvLock = hasInv && targetAr.invoiceIssueMode !== 'SELF_RETAINED';
  const targetComp = companies.find(c => c.id === targetAr.companyId);
  const eligibleBanks = getEligibleReceivingBanks(
    bankAccounts,
    targetAr.companyId,
    hasInv,
    targetAr.invoiceIssueMode
  );
  const remaining = targetAr.remainingAmount;
  const recNum = Math.max(0, Number(collectReceivedAmount || 0));
  const isShort = recNum > 0 && recNum < remaining - 0.01;
  const isOver = recNum > remaining + 0.01;
  const shortDiff = Math.max(0, remaining - recNum);
  const overDiff = Math.max(0, recNum - remaining);

  const handleConfirm = () => {
    const receivedAmt = Number(collectReceivedAmount || 0);
    if (receivedAmt <= 0) {
      onNotify('請輸入大於 0 的實收金額', 'warn');
      return;
    }
    if (collectMethod !== 'CASH' && (!collectBankAccountId || collectBankAccountId === 'CASH')) {
      onNotify('請選擇實際入帳的收款銀行帳戶', 'warn');
      return;
    }
    if (collectMethod === 'CHECK' && !collectCheckNumber.trim()) {
      onNotify('收受業主支票請填入支票號碼', 'warn');
      return;
    }

    let applyAmt = receivedAmt;
    let feeAmt = 0;
    let overpayAmt = 0;
    if (receivedAmt < remaining - 0.01) {
      if (collectShortageMode === 'SETTLE_SHORT') {
        applyAmt = remaining;
        feeAmt = remaining - receivedAmt;
      } else {
        applyAmt = receivedAmt;
        feeAmt = 0;
      }
    } else if (receivedAmt > remaining + 0.01) {
      applyAmt = remaining;
      overpayAmt = receivedAmt - remaining;
    }

    try {
      collectAccountsReceivable(
        {
          arId: targetAr.id,
          collectionMethod: collectMethod,
          bankAccountId: collectMethod === 'CASH' ? 'CASH' : collectBankAccountId,
          amount: applyAmt,
          feeAmount: feeAmt,
          overpaymentAmount: overpayAmt,
          overpaymentHandling: overpayAmt > 0 ? collectOverpayMode : undefined,
          receivedDate: collectReceivedDate,
          checkNumber: collectMethod === 'CHECK' ? collectCheckNumber.trim() : undefined,
          checkIssueDate: collectMethod === 'CHECK' ? collectCheckIssueDate : undefined,
          checkDueDate: collectMethod === 'CHECK' ? collectCheckDueDate : undefined,
          drawerBankCode: collectMethod === 'CHECK' ? collectDrawerBankCode.trim() || undefined : undefined,
          drawerBank: collectMethod === 'CHECK' ? collectDrawerBank.trim() || undefined : undefined,
          drawerBranch: collectMethod === 'CHECK' ? collectDrawerBranch.trim() || undefined : undefined,
          drawerAccountNumber:
            collectMethod === 'CHECK' ? collectDrawerAccountNumber.trim() || undefined : undefined,
          payeeName: collectMethod === 'CHECK' ? collectPayeeName.trim() || undefined : undefined,
          isCrossed: collectMethod === 'CHECK' ? collectIsCrossed : undefined,
          isNonNegotiable: collectMethod === 'CHECK' ? collectIsNonNegotiable : undefined,
          chequeFiles:
            collectMethod === 'CHECK' && collectChequeFiles.length > 0
              ? collectChequeFiles
              : undefined,
          notes: collectNotes.trim() || undefined,
        },
        operatorName || 'B出納'
      );
      onNotify(
        collectMethod === 'CHECK'
          ? `✅ 已收受業主支票 [${collectCheckNumber.trim()}] NT$ ${receivedAmt.toLocaleString()}！已納入票據雷達（黃燈待兌現）。`
          : overpayAmt > 0 && collectOverpayMode === 'TO_PROJECT_ADVANCE'
          ? `✅ 已收款入帳 NT$ ${receivedAmt.toLocaleString()}！溢收 NT$ ${overpayAmt.toLocaleString()} 已直接掛入該案場預收款／借貸總帳！`
          : overpayAmt > 0 && collectOverpayMode === 'TO_SUSPENSE'
          ? `✅ 已收款入帳 NT$ ${receivedAmt.toLocaleString()}！應收單已結清，溢收 NT$ ${overpayAmt.toLocaleString()} 已轉入暫收池！`
          : `✅ 應收單 [${targetAr.arNumber}] 已成功收款入帳 NT$ ${receivedAmt.toLocaleString()}！`,
        'success'
      );
      onClose();
      onCollected();
    } catch (e: any) {
      onNotify(`收款入帳失敗：${e.message}`, 'error');
    }
  };

  const handleUploadChequeFiles = async (files: FileList | null) => {
    const uploaded = await processUploadedMediaFiles(files, fileName => {
      onNotify(`讀取檔案 ${fileName} 失敗`, 'error');
    });
    if (uploaded.length > 0) {
      setCollectChequeFiles(prev => [...prev, ...uploaded]);
      onNotify(`📎 已附加 ${uploaded.length} 份支票影本`, 'success');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl p-5 space-y-4 text-xs animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-600" />
            <span>出納收款入帳確認 ({targetAr.arNumber})</span>
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          className={`p-3 rounded-xl border text-[11px] font-bold ${
            strictInvLock
              ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {strictInvLock
            ? `🔒 本案已開立銷項發票 [${targetAr.invoiceNumber || '開發票'}]：資金嚴格僅能入【${targetComp?.shortName || targetComp?.name}】實體銀行戶或公司現金，已鎖定排除老闆私帳與他公司帳戶。`
            : targetAr.invoiceIssueMode === 'SELF_RETAINED'
            ? `🏷️ 本案採自主報稅自留發票 [${targetAr.invoiceNumber}]：未交付業主，仍可入原定【老闆私人戶】、現金或本公司專戶。`
            : `🔓 本案免開發票：出納可選擇入【老闆私人戶】、現金或該公司專戶（禁止跨入其他公司戶）。`}
        </div>

        <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-500">付款業主：</span>
            <span className="font-bold text-slate-900">{targetAr.customerName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">本單尚未收回餘額：</span>
            <span className="font-mono font-black text-rose-700">NT$ {remaining.toLocaleString()}</span>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-700 mb-1.5">業主付款方式</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'TT', label: '銀行轉帳/匯款' },
              { id: 'CHECK', label: '收到業主支票' },
              { id: 'CASH', label: '現金收訖' },
            ].map(m => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setCollectMethod(m.id as 'TT' | 'CHECK' | 'CASH');
                  if (m.id === 'CASH') {
                    setCollectBankAccountId('CASH');
                  } else if (!collectBankAccountId || collectBankAccountId === 'CASH') {
                    setCollectBankAccountId(eligibleBanks[0]?.id || '');
                  }
                }}
                className={`py-2 px-2 rounded-lg font-bold border text-xs cursor-pointer ${
                  collectMethod === m.id
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {collectMethod !== 'CASH' && (
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              存入專戶 ({strictInvLock ? '僅限開票公司實體銀行' : '老闆私帳／本公司專戶'}) <span className="text-rose-500">*</span>
            </label>
            <select
              value={collectBankAccountId}
              onChange={(e) => setCollectBankAccountId(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg p-2 font-bold text-slate-800 outline-none"
            >
              {eligibleBanks.length === 0 ? (
                <option value="">（此公司尚未建立可用銀行帳戶，請改選現金或先至設定建檔）</option>
              ) : (
                eligibleBanks.map(b => (
                  <option key={b.id} value={b.id}>
                    {isBossPrivateAccount(b) ? '👤 [老闆私帳] ' : '🏦 '}
                    {b.bankName} {b.branchName || ''} · {b.accountNumber} (餘 NT$ {b.currentBalance.toLocaleString()})
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              實際收到金額／票面金額（可多給或少給）<span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              min="0"
              value={collectReceivedAmount}
              onChange={(e) => setCollectReceivedAmount(e.target.value)}
              className="w-full bg-white border-2 border-emerald-300 rounded-lg p-2 font-mono font-black text-slate-900 outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">收款 / 收票日</label>
            <input
              type="date"
              value={collectReceivedDate}
              onChange={(e) => setCollectReceivedDate(e.target.value)}
              className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-800 outline-none"
            />
          </div>
        </div>

        {/* 少收情境處置 */}
        {isShort && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
            <div className="font-bold text-amber-900">
              ⚠️ 業主實收少於應收餘額（少 NT$ {shortDiff.toLocaleString()}），請選擇帳務處置：
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${collectShortageMode === 'PARTIAL' ? 'bg-white border-amber-500 font-bold text-slate-900' : 'border-amber-200 text-slate-700'}`}>
                <input
                  type="radio"
                  checked={collectShortageMode === 'PARTIAL'}
                  onChange={() => setCollectShortageMode('PARTIAL')}
                />
                <span>部分收款（保留剩餘 NT$ {shortDiff.toLocaleString()} 待業主後續補付）</span>
              </label>
              <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${collectShortageMode === 'SETTLE_SHORT' ? 'bg-white border-emerald-500 font-bold text-emerald-900' : 'border-amber-200 text-slate-700'}`}>
                <input
                  type="radio"
                  checked={collectShortageMode === 'SETTLE_SHORT'}
                  onChange={() => setCollectShortageMode('SETTLE_SHORT')}
                />
                <span>折讓／扣匯費直接結清（差額 NT$ {shortDiff.toLocaleString()} 認列折讓不追討，應收結案）</span>
              </label>
            </div>
          </div>
        )}

        {/* 多給溢收情境處置 */}
        {isOver && (
          <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-300 space-y-2">
            <div className="font-bold text-indigo-900">
              💡 業主實付金額大於應收餘額（多給 NT$ {overDiff.toLocaleString()}），帳戶將完整入庫 NT$ {recNum.toLocaleString()}：
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${collectOverpayMode === 'TO_PROJECT_ADVANCE' ? 'bg-white border-teal-500 font-bold text-teal-950' : 'border-indigo-200 text-slate-700'}`}>
                <input
                  type="radio"
                  checked={collectOverpayMode === 'TO_PROJECT_ADVANCE'}
                  onChange={() => setCollectOverpayMode('TO_PROJECT_ADVANCE')}
                />
                <span>推薦：溢收 NT$ {overDiff.toLocaleString()} 直接掛入「本案場預收款／借貸總帳」（不丟入未知水池）</span>
              </label>
              <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${collectOverpayMode === 'TO_SUSPENSE' ? 'bg-white border-indigo-500 font-bold text-indigo-950' : 'border-indigo-200 text-slate-700'}`}>
                <input
                  type="radio"
                  checked={collectOverpayMode === 'TO_SUSPENSE'}
                  onChange={() => setCollectOverpayMode('TO_SUSPENSE')}
                />
                <span>轉入未知暫收池（待後續其他案件認領）</span>
              </label>
              <label className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${collectOverpayMode === 'DIRECT_OVERPAY' ? 'bg-white border-emerald-500 font-bold text-emerald-900' : 'border-indigo-200 text-slate-700'}`}>
                <input
                  type="radio"
                  checked={collectOverpayMode === 'DIRECT_OVERPAY'}
                  onChange={() => setCollectOverpayMode('DIRECT_OVERPAY')}
                />
                <span>直接認列為本期超收結清（不保留預收餘額）</span>
              </label>
            </div>
          </div>
        )}

        {collectMethod === 'CHECK' && (
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
            <div className="text-[11px] font-bold text-amber-900">
              📝 收到業主支票會先入「票據雷達」黃燈待兌現；銀行餘額於到期確認兌現後方正式增加
            </div>

            {/* 一行雙格：付款銀行 + 付款分行 (支援連打如：台灣銀行虎尾分行) */}
            <TaiwanBankChequeRow
              bankCode={collectDrawerBankCode}
              bankName={collectDrawerBank}
              branchName={collectDrawerBranch}
              onChange={next => {
                setCollectDrawerBankCode(next.bankCode);
                setCollectDrawerBank(next.bankName);
                setCollectDrawerBranch(next.branchName);
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-1">
                  支票號碼 <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={collectCheckNumber}
                  onChange={e => setCollectCheckNumber(e.target.value.toUpperCase())}
                  placeholder="例：RC-556677"
                  className="w-full bg-white border border-amber-300 rounded-lg p-2 font-mono font-bold text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-1">
                  支存帳號 (選填，空白可)
                </label>
                <input
                  type="text"
                  value={collectDrawerAccountNumber}
                  onChange={e => setCollectDrawerAccountNumber(e.target.value)}
                  placeholder="票面左下角支存帳號"
                  className="w-full bg-white border border-amber-300 rounded-lg p-2 font-mono font-semibold text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-1">受款人抬頭</label>
                <input
                  type="text"
                  value={collectPayeeName}
                  onChange={e => setCollectPayeeName(e.target.value)}
                  placeholder="例：本公司全銜"
                  className="w-full bg-white border border-amber-300 rounded-lg p-2 font-semibold text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-700 mb-1">票面發票日 (開票日)</label>
                <input
                  type="date"
                  value={collectCheckIssueDate}
                  onChange={e => setCollectCheckIssueDate(e.target.value)}
                  className="w-full bg-white border border-amber-300 rounded-lg p-2 font-mono font-bold text-slate-900 outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-slate-700">票面到期日 (兌現提示日)</label>
                  <div className="flex items-center gap-1">
                    {[
                      { label: '即期', days: 0 },
                      { label: '+30天', days: 30 },
                      { label: '+60天', days: 60 },
                    ].map(opt => (
                      <button
                        key={opt.days}
                        type="button"
                        onClick={() =>
                          setCollectCheckDueDate(
                            addDaysYmd(collectCheckIssueDate || collectReceivedDate, opt.days)
                          )
                        }
                        className="px-1.5 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="date"
                  value={collectCheckDueDate}
                  onChange={e => setCollectCheckDueDate(e.target.value)}
                  className="w-full bg-white border border-amber-300 rounded-lg p-2 font-mono font-bold text-slate-900 outline-none"
                />
              </div>
            </div>

            {/* 畫線與禁止背書轉讓獨立勾選 */}
            <div className="flex flex-wrap items-center gap-4 bg-white p-2.5 rounded-lg border border-amber-200">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={collectIsCrossed}
                  onChange={e => setCollectIsCrossed(e.target.checked)}
                  className="rounded border-amber-400 text-indigo-600 w-4 h-4"
                />
                <span>═ 票面有畫線（平行線，限存帳戶）</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={collectIsNonNegotiable}
                  onChange={e => setCollectIsNonNegotiable(e.target.checked)}
                  className="rounded border-amber-400 text-amber-600 w-4 h-4"
                />
                <span>🔒 禁止背書轉讓</span>
              </label>
            </div>

            {/* 支票正反面影本 / PDF 上傳 */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-700">
                  支票正反面影本／掃描檔 ({collectChequeFiles.length})
                </span>
                <label className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>上傳影本／PDF</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    multiple
                    onChange={e => {
                      handleUploadChequeFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              {collectChequeFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {collectChequeFiles.map(file => {
                    const isPdf = file.fileType === 'PDF';
                    return (
                      <div
                        key={file.id}
                        className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-amber-200 text-[11px]"
                      >
                        {isPdf ? (
                          <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                        ) : (
                          <img
                            src={file.dataUrl}
                            alt={file.name}
                            className="w-7 h-5 object-cover rounded border border-slate-200 shrink-0"
                          />
                        )}
                        <span className="max-w-[140px] truncate font-medium text-slate-700">
                          {file.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxMedia({
                              url: file.dataUrl,
                              title: `收受支票影本 - ${file.name}`,
                              isPdf
                            })
                          }
                          className="text-indigo-600 hover:text-indigo-800 cursor-pointer"
                          title="預覽"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCollectChequeFiles(prev => prev.filter(f => f.id !== file.id))
                          }
                          className="text-rose-500 hover:text-rose-700 cursor-pointer"
                          title="移除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between font-mono">
          <span className="font-sans text-emerald-900 font-bold">
            {collectMethod === 'CHECK' ? '票面實收金額：' : '實際入庫金額：'}
          </span>
          <span className="text-base font-black text-emerald-800">NT$ {recNum.toLocaleString()}</span>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-700 mb-1">收款備註</label>
          <input
            type="text"
            value={collectNotes}
            onChange={(e) => setCollectNotes(e.target.value)}
            placeholder="例：網銀後五碼 88991、業主少給尾款折讓、或預付超付..."
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-800 outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 border border-slate-300 rounded-lg font-bold text-slate-600 hover:bg-slate-100 text-xs cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs shadow-2xs cursor-pointer"
          >
            {collectMethod === 'CHECK' ? '確認收票登錄' : '確認收款入帳'}
          </button>
        </div>
      </div>
      {lightboxMedia && (
        <MediaPreviewLightbox media={lightboxMedia} onClose={() => setLightboxMedia(null)} />
      )}
    </div>
  );
};
