import React, { useEffect, useMemo, useState } from 'react';
import { useEscapeToClose } from './useEscapeToClose';
import {
  X,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Download,
  Loader2,
  LogOut,
  Search
} from 'lucide-react';
import type { User } from 'firebase/auth';
import stagingJson from '../../data/customerImportStaging.json';
import type { CustomerStagingPayload } from '../../types/customerStaging';
import { exportCsvFile } from '../../utils/csvExport';
import {
  buildAuditIssueRows,
  buildStagingSheetValues,
  createCustomerStagingSpreadsheet,
  getAddressComparisonMeta,
  getAddressTypeMeta,
  getMasterDisplayMeta,
  initSheetsAuth,
  SheetsApiAuthError,
  signInForGoogleSheets,
  signOutGoogleSheets,
  type CreatedSpreadsheetResult
} from '../../services/googleSheetsAuth';

interface CustomerStagingSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

type PreviewTab = 'MASTERS' | 'ADDRESSES' | 'CONTACTS' | 'REVIEWS' | 'AUDIT';
type AuditFilter = 'ALL' | 'HIGH' | 'MED' | 'LOW' | 'ADDR_DIFF';

const payload = stagingJson as CustomerStagingPayload;

export const CustomerStagingSheetModal: React.FC<CustomerStagingSheetModalProps> = ({
  isOpen,
  onClose,
  onNotify
}) => {
  useEscapeToClose(isOpen, onClose);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('MASTERS');
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('ALL');
  const [keyword, setKeyword] = useState('');
  const [sheetTitle, setSheetTitle] = useState(
    `業主客戶導入前檢視表_${new Date().toISOString().slice(0, 10)}`
  );

  // Firebase Auth state (strictly in-memory access token)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  // Export & explicit confirmation state
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<CreatedSpreadsheetResult | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const unsubscribe = initSheetsAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, [isOpen]);

  const sheetData = useMemo(() => buildStagingSheetValues(payload), []);
  const masterByKey = useMemo(
    () => new Map(payload.masters.map(m => [m.importKey, m])),
    []
  );
  const addrCmpByKey = useMemo(
    () => new Map(payload.masters.map(m => [m.importKey, getAddressComparisonMeta(m)])),
    []
  );
  const auditItems = useMemo(() => buildAuditIssueRows(payload), []);
  const q = keyword.trim().toLowerCase();

  const filteredMasters = useMemo(() => {
    if (!q) return payload.masters;
    return payload.masters.filter(m =>
      [
        m.importKey,
        m.groupCode,
        m.name,
        m.taxId,
        m.representative,
        m.contactPersonSummary,
        m.primaryAddress,
        m.registryCompanyName,
        m.registryTaxId,
        m.registryRepresentative,
        m.registryAddress,
        m.registryBusinessStatus,
        m.rawCompanyName,
        m.rawAddress,
        m.reviewFlag
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [q]);

  const filteredAddresses = useMemo(() => {
    if (!q) return payload.addresses;
    return payload.addresses.filter(a =>
      [a.importKey, a.companyName, a.branchLabel, a.fullAddress, a.phone]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [q]);

  const filteredContacts = useMemo(() => {
    if (!q) return payload.contacts;
    return payload.contacts.filter(c =>
      [c.importKey, c.companyName, c.name, c.title, c.mobile, c.phone, c.notes]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [q]);

  const filteredReviews = useMemo(() => {
    if (!q) return payload.reviews;
    return payload.reviews.filter(rv =>
      [rv.origSeq, rv.importKey, rv.category, rv.companyName, rv.detail]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [q]);

  const filteredAuditItems = useMemo(() => {
    return auditItems.filter(it => {
      if (auditFilter === 'HIGH' && it.priorityRank !== 1) return false;
      if (auditFilter === 'MED' && it.priorityRank !== 2) return false;
      if (auditFilter === 'LOW' && it.priorityRank !== 3) return false;
      if (auditFilter === 'ADDR_DIFF' && !it.addrIsDifferent) return false;
      if (!q) return true;
      return [
        it.auditKey,
        it.importKey,
        it.groupCode,
        it.name,
        it.tagsLabel,
        it.taxCompare,
        it.repCompare,
        it.primaryAddress,
        it.registryAddress,
        it.detail,
        it.registryBusinessStatus
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [auditItems, auditFilter, q]);

  const auditCounts = useMemo(
    () => ({
      high: auditItems.filter(a => a.priorityRank === 1).length,
      med: auditItems.filter(a => a.priorityRank === 2).length,
      low: auditItems.filter(a => a.priorityRank === 3).length,
      addrDiff: auditItems.filter(a => a.addrIsDifferent).length
    }),
    [auditItems]
  );

  if (!isOpen) return null;

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setErrorMsg(null);
    try {
      const res = await signInForGoogleSheets();
      setUser(res.user);
      setAccessToken(res.accessToken);
      setNeedsAuth(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google 登入取消或遭瀏覽器封鎖，請允許彈出視窗後再試。');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleSheets();
    setUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setIsConfirmOpen(false);
  };

  const handleConfirmCreateSheet = async () => {
    if (!accessToken) {
      setNeedsAuth(true);
      setIsConfirmOpen(false);
      return;
    }
    setIsConfirmOpen(false);
    setIsCreating(true);
    setErrorMsg(null);
    try {
      const cleanTitle =
        sheetTitle.trim() || `業主客戶導入前檢視表_${new Date().toISOString().slice(0, 10)}`;
      const res = await createCustomerStagingSpreadsheet(accessToken, cleanTitle, payload);
      setCreatedResult(res);
      onNotify?.(`✓ 已成功建立 Google 試算表「${res.title}」`);
    } catch (err: any) {
      if (err instanceof SheetsApiAuthError) {
        setNeedsAuth(true);
        setAccessToken(null);
      }
      setErrorMsg(err?.message || '建立 Google 試算表失敗，請稍後再試。');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDownloadCsvTab = (tabIndex: number) => {
    const tab = sheetData.tabValues[tabIndex];
    if (!tab) return;
    exportCsvFile({
      filename: `${tab.title}_${new Date().toISOString().slice(0, 10)}.csv`,
      headers: tab.values[0] || [],
      rows: tab.values.slice(1)
    });
    onNotify?.(`✓ 已下載 CSV：${tab.title}`);
  };

  const s = payload.summary;

  return (
    <div className="fixed inset-0 z-[1000005] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-6xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm truncate">
                客戶名單清洗檢視與 Google 試算表匯出（已導入業主名冊，有疑問項目依原始資料輸入）
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                來源：{payload.sourceFile} · 黃底＝經濟部查得、綠底＝反推推測、橘底＝住址不同註記、紅底＝高優先審查，12 欄原始資料保留不覆蓋
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* KPI Bar */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 shrink-0 text-center">
          {[
            { label: '拆分主檔', val: s.masterCount, cls: 'text-indigo-700' },
            { label: '純業主(非合作商)', val: s.newCustomerCount, cls: 'text-slate-800' },
            { label: '合作廠商重疊', val: s.upgradeBothCount, cls: 'text-amber-700' },
            { label: '原統編查得', val: s.registryMatchedByTaxCount, cls: 'text-sky-700' },
            { label: '網站補查(黃底)', val: s.registryMatchedByNameCount, cls: 'text-amber-700' },
            { label: '反推推測(綠底)', val: s.registryInferredCount, cls: 'text-emerald-700' },
            { label: '待確認(候選)', val: s.registryAmbiguousCount, cls: 'text-orange-700' },
            { label: '查無登記', val: s.registryNotFoundCount, cls: 'text-rose-700' }
          ].map(item => (
            <div
              key={item.label}
              className="px-2 py-1.5 rounded-lg bg-white border border-slate-200"
            >
              <div className="text-[10px] text-slate-500 font-bold">{item.label}</div>
              <div className={`font-mono font-bold text-sm ${item.cls}`}>{item.val}</div>
            </div>
          ))}
        </div>

        {/* Google Sheets Export Action Strip */}
        <div className="px-6 py-3 bg-emerald-50/70 border-b border-emerald-200 flex items-center justify-between gap-3 flex-wrap shrink-0">
          {createdResult ? (
            <div className="flex items-center justify-between gap-3 w-full flex-wrap">
              <div className="flex items-center gap-2 text-emerald-900">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div className="text-xs">
                  <span className="font-bold">已建立 Google 試算表：</span>
                  <span>{createdResult.title}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={createdResult.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <span>開啟 Google 試算表</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setCreatedResult(null)}
                  className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  再建立一份
                </button>
              </div>
            </div>
          ) : isCheckingAuth ? (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>正在檢查 Google 連線狀態...</span>
            </div>
          ) : needsAuth ? (
            <div className="flex items-center justify-between gap-3 w-full flex-wrap">
              <div className="text-xs text-slate-700">
                <span className="font-bold text-slate-900">建立 Google 試算表：</span>
                <span>登入 Google 帳號後，即可將以上 6 個工作表（含「問題項目逐一審查」）直接建立至您的 Google 試算表。</span>
              </div>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={handleGoogleSignIn}
                className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 shadow-2xs text-xs font-bold text-slate-800 cursor-pointer disabled:opacity-60"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 48 48"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{isSigningIn ? '登入中...' : 'Sign in with Google'}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 w-full flex-wrap">
              <div className="flex items-center gap-2 flex-1 min-w-[260px]">
                <label className="text-[11px] font-bold text-emerald-900 shrink-0">
                  試算表名稱：
                </label>
                <input
                  type="text"
                  value={sheetTitle}
                  onChange={e => setSheetTitle(e.target.value)}
                  className="flex-1 max-w-sm text-xs bg-white border border-emerald-300 rounded-lg px-2.5 py-1.5"
                />
                {user?.email && (
                  <span className="text-[10px] text-emerald-800 hidden md:inline">
                    已連線：{user.email}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => setIsConfirmOpen(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {isCreating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                  )}
                  <span>{isCreating ? '建立寫入中...' : '建立 Google 試算表'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoogleSignOut}
                  className="p-2 rounded-lg bg-white border border-slate-300 text-slate-600 hover:text-slate-900 cursor-pointer"
                  title="登出 Google 帳號"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Inline confirmation banner */}
        {isConfirmOpen && (
          <div className="px-6 py-3 bg-amber-50 border-b border-amber-300 flex items-center justify-between gap-3 flex-wrap shrink-0">
            <div className="flex items-start gap-2 text-xs text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>確認要在您的 Google 帳號建立新試算表「{sheetTitle.trim()}」？</strong>
                <div className="text-[11px] text-amber-800 mt-0.5">
                  將寫入 6 個工作表：總覽說明、業主主檔 ({s.masterCount} 筆)、多廠區地址 ({s.addressCount} 筆)、聯絡人窗口 ({s.contactCount} 筆)、重疊與待確認 ({s.reviewCount} 筆)、問題項目逐一審查 ({auditItems.length} 筆，內建審查下拉選單)。
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmCreateSheet}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                確認建立
              </button>
              <button
                type="button"
                onClick={() => setIsConfirmOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2 shrink-0">
            <span>❌ {errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-600 hover:text-rose-900 font-bold cursor-pointer"
            >
              關閉
            </button>
          </div>
        )}

        {/* Preview tabs + search + CSV backup */}
        <div className="px-6 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { key: 'MASTERS', label: `01 業主主檔 (${filteredMasters.length})` },
                { key: 'ADDRESSES', label: `02 多廠區地址 (${filteredAddresses.length})` },
                { key: 'CONTACTS', label: `03 聯絡人窗口 (${filteredContacts.length})` },
                { key: 'REVIEWS', label: `04 重疊與待確認 (${filteredReviews.length})` },
                { key: 'AUDIT', label: `05 問題逐一審查 (${filteredAuditItems.length})` }
              ] as const
            ).map(t => (
              <button
                key={t.key}
                type="button"
                onClick={() => setPreviewTab(t.key)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                  previewTab === t.key
                    ? t.key === 'AUDIT'
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-slate-900 text-white border-slate-900'
                    : t.key === 'AUDIT'
                    ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={keyword}
                onChange={e => setKeyword(e.target.value)}
                placeholder="搜尋名稱、統編、集團、備註..."
                className="pl-8 pr-2.5 py-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-lg w-52 focus:bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                handleDownloadCsvTab(
                  previewTab === 'MASTERS'
                    ? 1
                    : previewTab === 'ADDRESSES'
                    ? 2
                    : previewTab === 'CONTACTS'
                    ? 3
                    : previewTab === 'REVIEWS'
                    ? 4
                    : 5
                )
              }
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              title="下載目前分頁 CSV 備份檔"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Table preview */}
        <div className="flex-1 overflow-auto p-4 bg-slate-50">
          {previewTab === 'MASTERS' && (
            <>
              <div className="mb-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-[#FFF2A6] border border-amber-300" />
                  <span className="font-bold">黃底欄位</span>
                  <span>＝直接依經濟部商工登記填入或更正</span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-[#C6F6D5] border border-emerald-400" />
                  <span className="font-bold">綠底欄位</span>
                  <span>＝由原住址／負責人反推推測（請複核）</span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-[#FFEDD5] border border-orange-300" />
                  <span className="font-bold">橘底註記</span>
                  <span>＝聯絡通訊住址 ≠ 公司登記住址（兩筆皆分開登記）</span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-amber-100 border border-amber-300" />
                  <span>合作廠商重疊（升級雙重身分）</span>
                </div>
              </div>
              <table className="w-full min-w-[1780px] text-[11px] bg-white border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 text-slate-700 sticky top-0">
                  <tr>
                    <th className="p-2 text-left whitespace-nowrap">代碼</th>
                    <th className="p-2 text-left whitespace-nowrap">集團</th>
                    <th className="p-2 text-left whitespace-nowrap">原#</th>
                    <th className="p-2 text-left whitespace-nowrap">業主名稱</th>
                    <th className="p-2 text-left whitespace-nowrap">身分分類</th>
                    <th className="p-2 text-left whitespace-nowrap">型態</th>
                    <th className="p-2 text-left whitespace-nowrap">統一編號</th>
                    <th className="p-2 text-left whitespace-nowrap">負責人</th>
                    <th className="p-2 text-left whitespace-nowrap">聯絡人</th>
                    <th className="p-2 text-left whitespace-nowrap">聯絡通訊住址</th>
                    <th className="p-2 text-left whitespace-nowrap">公司登記住址(輔助)</th>
                    <th className="p-2 text-left whitespace-nowrap">住址比對註記</th>
                    <th className="p-2 text-left whitespace-nowrap">登記現況</th>
                    <th className="p-2 text-left whitespace-nowrap">待確認標記</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMasters.slice(0, 120).map(m => {
                    const meta = getMasterDisplayMeta(m);
                    const addrCmp = addrCmpByKey.get(m.importKey) || getAddressComparisonMeta(m);
                    const hl = meta.isInferred ? 'bg-[#C6F6D5]' : 'bg-[#FFF2A6]';
                    const prefix = meta.isInferred ? '【住址/負責人反推】' : '【經濟部登記】';
                    return (
                      <tr
                        key={m.importKey}
                        className={
                          m.roleAction === 'UPGRADE_BOTH'
                            ? 'bg-amber-50/50'
                            : m.groupCode
                            ? 'bg-violet-50/20'
                            : ''
                        }
                      >
                        <td className="p-2 font-mono text-slate-600 whitespace-nowrap">
                          {m.importKey}
                        </td>
                        <td className="p-2 font-mono text-violet-700 font-bold whitespace-nowrap">
                          {m.groupCode || '-'}
                        </td>
                        <td className="p-2 font-mono text-slate-500 whitespace-nowrap">
                          {m.origSeq}
                        </td>
                        <td
                          className={`p-2 font-bold text-slate-900 ${
                            meta.nameDiff ? hl : ''
                          }`}
                          title={
                            meta.nameDiff
                              ? `${prefix}原表：${m.name} ／ 登記全銜：${m.registryCompanyName}`
                              : m.name
                          }
                        >
                          {m.name}
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          {m.roleAction === 'UPGRADE_BOTH' ? (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                              合作廠商重疊({m.existingBpCode})
                            </span>
                          ) : (
                            <span className="text-slate-600">純業主(非合作商)</span>
                          )}
                        </td>
                        <td className="p-2 whitespace-nowrap">
                          {m.entityType === 'COMPANY' ? '公司/機構' : '自然人'}
                        </td>
                        <td
                          className={`p-2 font-mono whitespace-nowrap ${
                            meta.taxChanged ? `${hl} font-bold text-slate-900` : ''
                          }`}
                          title={
                            meta.taxChanged
                              ? `${prefix}原表統編：${m.taxId || '(空白)'} → 統編：${m.registryTaxId}（${meta.taxStatusLabel}）`
                              : meta.effectiveTaxId || ''
                          }
                        >
                          {meta.effectiveTaxId || '-'}
                        </td>
                        <td
                          className={`p-2 whitespace-nowrap ${
                            meta.repChanged ? `${hl} font-bold text-slate-900` : ''
                          }`}
                          title={
                            meta.repChanged
                              ? `${prefix}原表負責人：${m.representative || '(空白)'} → 登記負責人：${m.registryRepresentative}`
                              : meta.effectiveRep || ''
                          }
                        >
                          {meta.effectiveRep || '-'}
                        </td>
                        <td className="p-2 max-w-[200px] truncate" title={m.contactPersonSummary}>
                          {m.contactPersonSummary || '-'}
                        </td>
                        <td
                          className="p-2 max-w-[250px] truncate text-slate-900"
                          title={
                            m.primaryAddress
                              ? `【原表實際可聯絡通訊住址】${m.primaryAddress}`
                              : ''
                          }
                        >
                          {m.primaryAddress || '-'}
                        </td>
                        <td
                          className={`p-2 max-w-[260px] truncate ${
                            meta.hasRegistryAddress ? `${hl} text-slate-900` : ''
                          }`}
                          title={
                            meta.hasRegistryAddress
                              ? `${prefix}輔助核對用登記住址：${m.registryAddress}${addrCmp.isDifferent ? '（與聯絡通訊住址不同，兩筆已分開登記）' : ''}${m.registryNote ? `｜${m.registryNote}` : ''}`
                              : ''
                          }
                        >
                          {m.registryAddress || '-'}
                        </td>
                        <td
                          className={`p-2 whitespace-nowrap ${
                            addrCmp.isDifferent
                              ? 'bg-[#FFEDD5] text-orange-950 font-bold'
                              : addrCmp.status === 'FORMAT_DIFF'
                              ? 'text-sky-800'
                              : 'text-slate-500'
                          }`}
                          title={addrCmp.note}
                        >
                          {addrCmp.label}
                        </td>
                        <td
                          className={`p-2 whitespace-nowrap ${
                            meta.hasRegistryStatus ? hl : ''
                          }`}
                          title={m.registryNote || ''}
                        >
                          {m.registryStatus === 'MATCHED_BY_TAX' ? (
                            <span className="text-sky-800 font-bold">
                              {m.registryBusinessStatus || '統編查得'}
                            </span>
                          ) : m.registryStatus === 'MATCHED_BY_NAME' ? (
                            <span className="text-teal-800 font-bold">
                              {m.registryBusinessStatus || '網站補查'}
                            </span>
                          ) : m.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP' ? (
                            <span className="text-emerald-900 font-bold">
                              {m.registryBusinessStatus || '反推推測'}
                            </span>
                          ) : m.registryStatus === 'AMBIGUOUS' ? (
                            <span className="text-amber-700 font-bold">待確認</span>
                          ) : m.registryStatus === 'SKIPPED_NATURAL_PERSON' ? (
                            <span className="text-slate-400">自然人免查</span>
                          ) : (
                            <span className="text-slate-400">查無登記</span>
                          )}
                        </td>
                        <td className="p-2 text-slate-600">{m.reviewFlag || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}

          {previewTab === 'ADDRESSES' && (
            <>
              <div className="mb-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-white border border-slate-300" />
                  <span className="font-bold">白底「優先聯絡」</span>
                  <span>＝原表實際可聯絡通訊住址與廠區據點</span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-[#FFF2A6] border border-amber-300" />
                  <span className="font-bold">黃底「輔助核對」</span>
                  <span>＝經濟部商工登記住址（直接查得，僅作輔助）</span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-[#C6F6D5] border border-emerald-400" />
                  <span className="font-bold">綠底「輔助核對」</span>
                  <span>＝反推推測之公司登記住址（請複核）</span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded bg-[#FFEDD5] border border-orange-300" />
                  <span className="font-bold">橘底註記</span>
                  <span>＝住址不同（通訊與登記兩筆皆已分開登記）</span>
                </div>
              </div>
              <table className="w-full min-w-[1220px] text-[11px] bg-white border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 text-slate-700 sticky top-0">
                  <tr>
                    <th className="p-2 text-left whitespace-nowrap">代碼</th>
                    <th className="p-2 text-left whitespace-nowrap">業主名稱</th>
                    <th className="p-2 text-left whitespace-nowrap">據點</th>
                    <th className="p-2 text-left whitespace-nowrap">地址類型</th>
                    <th className="p-2 text-left whitespace-nowrap">用途優先序</th>
                    <th className="p-2 text-left whitespace-nowrap">住址比對註記</th>
                    <th className="p-2 text-left whitespace-nowrap">郵遞</th>
                    <th className="p-2 text-left whitespace-nowrap">完整地址</th>
                    <th className="p-2 text-left whitespace-nowrap">電話</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAddresses.slice(0, 120).map((a, idx) => {
                    const addrMeta = getAddressTypeMeta(a.addressType);
                    const master = masterByKey.get(a.importKey);
                    const addrCmp = master ? addrCmpByKey.get(master.importKey) : null;
                    const rowClass =
                      a.addressType === 'REGISTERED'
                        ? master?.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP'
                          ? 'bg-[#C6F6D5]/60'
                          : 'bg-[#FFF2A6]/60'
                        : '';
                    return (
                      <tr key={`${a.importKey}-${idx}`} className={rowClass}>
                        <td className="p-2 font-mono text-slate-600 whitespace-nowrap">
                          {a.importKey}
                        </td>
                        <td className="p-2 font-bold whitespace-nowrap">{a.companyName}</td>
                        <td className="p-2 whitespace-nowrap">{a.branchLabel}</td>
                        <td className="p-2 whitespace-nowrap">{addrMeta.label}</td>
                        <td className="p-2 whitespace-nowrap">
                          <span
                            className={
                              a.addressType === 'CONTACT'
                                ? 'font-bold text-slate-900'
                                : a.addressType === 'REGISTERED'
                                ? 'text-slate-700'
                                : 'text-slate-600'
                            }
                          >
                            {addrMeta.priority}
                          </span>
                        </td>
                        <td
                          className={`p-2 whitespace-nowrap ${
                            addrCmp?.isDifferent
                              ? 'bg-[#FFEDD5] text-orange-950 font-bold'
                              : addrCmp?.status === 'FORMAT_DIFF'
                              ? 'text-sky-800'
                              : 'text-slate-500'
                          }`}
                          title={addrCmp?.note || ''}
                        >
                          {addrCmp
                            ? addrCmp.isDifferent
                              ? '住址不同（分開登記）'
                              : addrCmp.label
                            : '-'}
                        </td>
                        <td className="p-2 font-mono whitespace-nowrap">
                          {a.postalCode || '-'}
                        </td>
                        <td className="p-2">{a.fullAddress}</td>
                        <td className="p-2 font-mono whitespace-nowrap">{a.phone || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}

          {previewTab === 'CONTACTS' && (
            <table className="w-full text-[11px] bg-white border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-100 text-slate-700 sticky top-0">
                <tr>
                  <th className="p-2 text-left">代碼</th>
                  <th className="p-2 text-left">業主名稱</th>
                  <th className="p-2 text-left">姓名</th>
                  <th className="p-2 text-left">角色</th>
                  <th className="p-2 text-left">職稱</th>
                  <th className="p-2 text-left">手機</th>
                  <th className="p-2 text-left">市話/分機</th>
                  <th className="p-2 text-left">備註</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredContacts.slice(0, 120).map((c, idx) => (
                  <tr key={`${c.importKey}-${idx}`}>
                    <td className="p-2 font-mono text-slate-600">{c.importKey}</td>
                    <td className="p-2 font-bold">{c.companyName}</td>
                    <td className="p-2 font-bold text-indigo-800">{c.name}</td>
                    <td className="p-2">{c.roleType}</td>
                    <td className="p-2">{c.title || '-'}</td>
                    <td className="p-2 font-mono">{c.mobile || '-'}</td>
                    <td className="p-2 font-mono">
                      {c.phone || '-'}
                      {c.extension ? ` #${c.extension}` : ''}
                    </td>
                    <td className="p-2 text-slate-600">{c.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {previewTab === 'REVIEWS' && (
            <table className="w-full text-[11px] bg-white border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-100 text-slate-700 sticky top-0">
                <tr>
                  <th className="p-2 text-left">原#</th>
                  <th className="p-2 text-left">代碼</th>
                  <th className="p-2 text-left">提醒類別</th>
                  <th className="p-2 text-left">對象名稱</th>
                  <th className="p-2 text-left">說明</th>
                  <th className="p-2 text-left">建議處理</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReviews.slice(0, 120).map((rv, idx) => (
                  <tr key={`${rv.importKey}-${idx}`}>
                    <td className="p-2 font-mono text-slate-500">{rv.origSeq}</td>
                    <td className="p-2 font-mono text-slate-600">{rv.importKey}</td>
                    <td className="p-2 whitespace-nowrap font-bold text-amber-900">{rv.category}</td>
                    <td className="p-2 font-bold">{rv.companyName}</td>
                    <td className="p-2 text-slate-700">{rv.detail}</td>
                    <td className="p-2 text-slate-600">{rv.suggestion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {previewTab === 'AUDIT' && (
            <>
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'ALL', label: `全部問題 (${auditItems.length})` },
                      { key: 'HIGH', label: `高：必須確認 (${auditCounts.high})` },
                      { key: 'MED', label: `中：建議複核 (${auditCounts.med})` },
                      { key: 'LOW', label: `低：提醒確認 (${auditCounts.low})` },
                      { key: 'ADDR_DIFF', label: `含住址不同 (${auditCounts.addrDiff})` }
                    ] as const
                  ).map(f => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setAuditFilter(f.key)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                        auditFilter === f.key
                          ? f.key === 'HIGH'
                            ? 'bg-rose-700 text-white border-rose-700'
                            : f.key === 'MED' || f.key === 'ADDR_DIFF'
                            ? 'bg-orange-600 text-white border-orange-600'
                            : 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] text-slate-500">
                  匯出 Google 試算表後，內建「審查狀態」與「住址處理確認」下拉選單供逐筆填寫
                </span>
              </div>
              <table className="w-full min-w-[1680px] text-[11px] bg-white border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 text-slate-700 sticky top-0">
                  <tr>
                    <th className="p-2 text-left whitespace-nowrap">序號</th>
                    <th className="p-2 text-left whitespace-nowrap">優先等級</th>
                    <th className="p-2 text-left whitespace-nowrap">問題類別彙整</th>
                    <th className="p-2 text-left whitespace-nowrap">代碼</th>
                    <th className="p-2 text-left whitespace-nowrap">業主名稱</th>
                    <th className="p-2 text-left whitespace-nowrap">統編比對</th>
                    <th className="p-2 text-left whitespace-nowrap">負責人比對</th>
                    <th className="p-2 text-left whitespace-nowrap">聯絡通訊住址</th>
                    <th className="p-2 text-left whitespace-nowrap">公司登記住址(輔助)</th>
                    <th className="p-2 text-left whitespace-nowrap">住址比對</th>
                    <th className="p-2 text-left whitespace-nowrap">登記現況</th>
                    <th className="p-2 text-left whitespace-nowrap">問題說明與建議</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAuditItems.map(it => (
                    <tr key={it.auditKey} className="align-top">
                      <td className="p-2 font-mono text-slate-500 whitespace-nowrap">
                        {it.auditKey}
                      </td>
                      <td
                        className={`p-2 whitespace-nowrap font-bold ${
                          it.priorityRank === 1
                            ? 'bg-[#FEE2E2] text-rose-900'
                            : it.priorityRank === 2
                            ? 'bg-[#FFEDD5] text-orange-950'
                            : 'text-slate-600'
                        }`}
                      >
                        {it.priority}
                      </td>
                      <td className="p-2 max-w-[220px] font-bold text-slate-800">
                        {it.tagsLabel}
                      </td>
                      <td className="p-2 font-mono text-slate-600 whitespace-nowrap">
                        {it.importKey}
                      </td>
                      <td className="p-2 font-bold whitespace-nowrap text-slate-900">
                        {it.name}
                      </td>
                      <td className="p-2 font-mono max-w-[170px] text-slate-700">
                        {it.taxCompare || '-'}
                      </td>
                      <td className="p-2 max-w-[150px] text-slate-700">
                        {it.repCompare || '-'}
                      </td>
                      <td className="p-2 max-w-[220px] text-slate-900">
                        {it.primaryAddress || '-'}
                      </td>
                      <td
                        className={`p-2 max-w-[220px] ${
                          it.registryAddress
                            ? it.registryStatus === 'INFERRED_BY_ADDRESS_OR_REP'
                              ? 'bg-[#C6F6D5] text-slate-900'
                              : 'bg-[#FFF2A6] text-slate-900'
                            : 'text-slate-400'
                        }`}
                      >
                        {it.registryAddress || '-'}
                      </td>
                      <td
                        className={`p-2 whitespace-nowrap ${
                          it.addrIsDifferent
                            ? 'bg-[#FFEDD5] text-orange-950 font-bold'
                            : 'text-slate-500'
                        }`}
                      >
                        {it.addrStatusLabel}
                      </td>
                      <td className="p-2 whitespace-nowrap text-slate-700">
                        {it.registryBusinessStatus || it.registryStatusLabel}
                      </td>
                      <td className="p-2 max-w-[340px] text-slate-700">
                        <div>{it.detail}</div>
                        <div className="text-slate-500 mt-0.5">建議：{it.suggestion}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <div className="text-[10px] text-slate-400 text-center pt-2">
            {previewTab === 'AUDIT'
              ? `已完整列出全部 ${filteredAuditItems.length} 筆問題項目；建立 Google 試算表後將附帶「審查狀態」與「住址處理確認」下拉選單。`
              : '預覽畫面僅顯示前 120 筆；建立 Google 試算表或下載 CSV 會完整包含全部資料。'}
          </div>
        </div>
      </div>
    </div>
  );
};
