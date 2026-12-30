import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  FileText,
  Save,
  RefreshCw,
  Building2,
  HardHat
} from 'lucide-react';
import { BusinessPartner } from '../../types/erp';
import { batchImportBusinessPartners, getAllBusinessPartners, rebuildTiantaoPartnersFromPreset } from '../../db/sqlite';
import { useEscapeToClose } from './useEscapeToClose';
import { exportCsvFile } from '../../utils/csvExport';
import { readFileAsText } from '../../utils/fileIO';

interface PartnerImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  currentUser?: any;
}

interface ParsedPartnerRow {
  name: string;
  type: 'CUSTOMER' | 'VENDOR' | 'SUBCONTRACTOR' | 'BOTH';
  vendorKind?: 'COMPANY' | 'INDIVIDUAL_LABOR' | 'CREW_TEAM';
  isIndividual: boolean;
  taxId: string;
  phone: string;
  contactPerson: string;
  email: string;
  address: string;
  categoryMain: string;
  categorySub: string;
  businessItems: string;
  bankName: string;
  bankCode: string;
  bankAccount: string;
  bankAccountName: string;
  paymentTermsDays: number;
  isValid: boolean;
  error?: string;
  /** CSV 檔案中的實際列號（含表頭為第 1 列） */
  lineNo: number;
  /** 預覽判定：將新增 / 將更新（統編或名稱已存在）/ 已略過（錯誤列或檔內重複） */
  action: 'CREATE' | 'UPDATE' | 'SKIP';
  existingName?: string;
  skipReason?: string;
}

// 簡單安全 CSV 欄位剖析器 (支援引號內逗號)
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export const PartnerImportModal: React.FC<PartnerImportModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  currentUser
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parsedRows, setParsedRows] = useState<ParsedPartnerRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [importSummary, setImportSummary] = useState<{ imported: number; updated: number; errors: string[] } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmPresetRebuild, setConfirmPresetRebuild] = useState(false);

  useEscapeToClose(isOpen, onClose);

  if (!isOpen) return null;

  const handleRebuildFrom1217Preset = () => {
    setIsProcessing(true);
    try {
      const operator = currentUser?.fullName || '系統管理員';
      const ok = rebuildTiantaoPartnersFromPreset(operator);
      if (ok) {
        setImportSummary({ imported: 576, updated: 0, errors: [] });
        setErrorMessage(null);
        setConfirmPresetRebuild(false);
        onSuccess();
      } else {
        setErrorMessage('重建 1217 合作廠商清冊失敗，請稍後重試。');
      }
    } catch (err: any) {
      setErrorMessage('重建失敗：' + (err?.message || '未知錯誤'));
    } finally {
      setIsProcessing(false);
    }
  };

  // 下載標準 CSV 匯入範本
  const handleDownloadTemplate = () => {
    const headers = [
      '夥伴名稱/公司全銜 (必填)',
      '業務型態 (業主/廠商/點工/工班/雙重)',
      '是否為個人 (是/否)',
      '統一編號或身分證號',
      '聯絡電話',
      '主要聯絡人',
      '電子信箱',
      '通訊地址',
      '第一階專業大類 (如: 鋼鐵/五金/土木營造)',
      '第二階專業子分類 (如: 鋼鐵材料/加工)',
      '銀行代碼 (3碼)',
      '銀行名稱',
      '銀行帳號',
      '戶名',
      '付款天數 (天)',
      '營業項目 / 供應產品明細'
    ];

    const sampleRows = [
      [
        '【範例】富鼎置地開發建設股份有限公司',
        '業主',
        '否',
        '87654322', // 範例統編（通過檢核），匯入前請刪除範例列
        '02-2788-9900',
        '王經理',
        'contact@fuding.com.tw',
        '臺北市南港區經貿二路100號',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        ''
      ],
      [
        '【範例】林文華 (自建自住地主)',
        '業主',
        '是',
        '', // 個人業主身分證免強制填寫
        '0912-345-678',
        '林文華',
        'lin@gmail.com',
        '新北市板橋區縣民大道二段50號',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        ''
      ],
      [
        '【範例】正偉鋼鐵工業股份有限公司',
        '廠商',
        '否',
        '11223345', // 範例統編（通過檢核），匯入前請刪除範例列
        '05-597-1122',
        '陳經理',
        'sales@zhengwei.com.tw',
        '雲林縣斗南鎮延平路二段100號',
        '鋼鐵',
        '鋼鐵材料/加工',
        '012',
        '台北富邦銀行',
        '012001998877',
        '正偉鋼鐵工業股份有限公司',
        '30',
        'C型鋼、浪板、鋼板批發零售'
      ],
      [
        '【範例】王師傅點工團隊',
        '工班',
        '是',
        '',
        '0933-112-233',
        '王班頭',
        '',
        '雲林縣虎尾鎮光復路88號',
        '土木營造',
        '泥作/磁磚工程',
        '004',
        '臺灣銀行',
        '',
        '王班頭',
        '0',
        '廠房地坪泥作及零星修繕工班'
      ]
    ];

    exportCsvFile({
      filename: `商業夥伴與通訊錄匯入標準範本_${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows: sampleRows
    });
  };

  // 處理上傳檔案
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setImportSummary(null);
    setErrorMessage(null);

    try {
      const text = await readFileAsText(file, 'utf-8');
      const lines = text.split(/\r?\n/).filter(line => line.trim().length > 0);
      if (lines.length <= 1) {
        setErrorMessage('CSV 檔案內無有效資料行');
        return;
      }

      // 跳過第一行表頭
      // 預覽比對現有主檔：統編優先、名稱次之（與 batchImportBusinessPartners 寫入邏輯一致），
      // 逐列標示將新增／將更新，避免使用者誤以為會建出重複主檔。
      const existingAll = getAllBusinessPartners();
      const existingByTaxId = new Map<string, BusinessPartner>();
      const existingByName = new Map<string, BusinessPartner>();
      for (const ep of existingAll) {
        if (ep.taxId) existingByTaxId.set(ep.taxId.trim(), ep);
        existingByName.set(ep.name.trim().toLowerCase(), ep);
      }
      const seenInFile = new Map<string, number>(); // 檔內重複偵測：key -> 首次出現列號

      const rows: ParsedPartnerRow[] = [];
      for (let i = 1; i < lines.length; i++) {
        const lineNo = i + 1; // 含表頭的實際列號
        const cols = parseCsvLine(lines[i]);
        const name = (cols[0] || '').trim();

        const typeStr = (cols[1] || '廠商').trim();
        let type: 'CUSTOMER' | 'VENDOR' | 'SUBCONTRACTOR' | 'BOTH' = 'VENDOR';
        let vendorKind: 'COMPANY' | 'INDIVIDUAL_LABOR' | 'CREW_TEAM' | undefined = 'COMPANY';
        if (typeStr.includes('雙重')) {
          type = 'BOTH';
        } else if (typeStr.includes('業主') || typeStr.includes('客戶')) {
          type = 'CUSTOMER';
          vendorKind = undefined;
        } else if (typeStr.includes('點工') || typeStr.includes('零工') || typeStr.includes('協力人員')) {
          type = 'VENDOR';
          vendorKind = 'INDIVIDUAL_LABOR';
        } else if (typeStr.includes('工班') || typeStr.includes('班頭')) {
          type = 'VENDOR';
          vendorKind = 'CREW_TEAM';
        }

        const isIndStr = (cols[2] || '').trim();
        const isIndividual = isIndStr === '是' || isIndStr.toLowerCase() === 'true' || isIndStr === '1';

        const taxId = (cols[3] || '').trim();
        const phone = (cols[4] || '').trim();
        const contactPerson = (cols[5] || '').trim();
        const email = (cols[6] || '').trim();
        const address = (cols[7] || '').trim();
        const categoryMain = (cols[8] || '').trim();
        const categorySub = (cols[9] || '').trim();
        const bankCode = (cols[10] || '').trim();
        const bankName = (cols[11] || '').trim();
        const bankAccount = (cols[12] || '').trim();
        const bankAccountName = (cols[13] || '').trim() || name;
        const rawTerms = (cols[14] || '').trim();
        const businessItems = (cols[15] || '').trim();
        const paymentTermsDays =
          rawTerms === '未指定'
            ? -1
            : rawTerms !== '' && Number.isFinite(Number(rawTerms))
            ? Number(rawTerms)
            : 30;

        // 驗證檢查與預覽判定（將新增／將更新／已略過）
        let error = '';
        let action: ParsedPartnerRow['action'] = 'CREATE';
        let existingName: string | undefined;
        let skipReason: string | undefined;

        if (!name) {
          // 錯誤列不得靜默丟棄：保留在預覽中標示列號與原因，確認匯入時不寫入
          action = 'SKIP';
          skipReason = `第 ${lineNo} 列：名稱空白，已略過`;
        } else {
          const dupKey = taxId ? `tax:${taxId}` : `name:${name.toLowerCase()}`;
          const firstSeenLine = seenInFile.get(dupKey);
          if (firstSeenLine !== undefined) {
            action = 'SKIP';
            skipReason = `第 ${lineNo} 列：與第 ${firstSeenLine} 列${taxId ? '統編' : '名稱'}重複，已略過`;
          } else {
            seenInFile.set(dupKey, lineNo);
            const existing =
              (taxId ? existingByTaxId.get(taxId) : undefined) ||
              existingByName.get(name.toLowerCase());
            if (existing) {
              action = 'UPDATE';
              existingName = existing.name;
            }
          }
        }

        // 合作廠商需有分類提示
        if (action !== 'SKIP' && type !== 'CUSTOMER' && !categoryMain) {
          error = '建議填寫第一階專業大類';
        }

        rows.push({
          name,
          type,
          vendorKind,
          isIndividual,
          taxId,
          phone,
          contactPerson,
          email,
          address,
          categoryMain,
          categorySub,
          businessItems,
          bankName,
          bankCode,
          bankAccount,
          bankAccountName,
          paymentTermsDays,
          isValid: action !== 'SKIP',
          error,
          lineNo,
          action,
          existingName,
          skipReason
        });
      }

      setParsedRows(rows);
    } catch (err: any) {
      setErrorMessage('解析 CSV 失敗：' + (err.message || '請確認檔案格式是否正確'));
    }
  };

  // 執行批次匯入
  const importableRows = parsedRows.filter(r => r.action !== 'SKIP');
  const createCount = parsedRows.filter(r => r.action === 'CREATE').length;
  const updateCount = parsedRows.filter(r => r.action === 'UPDATE').length;
  const skipCount = parsedRows.filter(r => r.action === 'SKIP').length;

  const handleExecuteImport = () => {
    if (importableRows.length === 0) return;
    setIsProcessing(true);

    try {
      const operator = currentUser?.fullName || '系統管理員';
      const partnersToImport: Partial<BusinessPartner>[] = importableRows.map((r, idx) => {
        const isCust = r.type === 'CUSTOMER' || r.type === 'BOTH';
        const isVend = r.type === 'VENDOR' || r.type === 'SUBCONTRACTOR' || r.type === 'BOTH';
        const mainCat = r.categoryMain || (isVend ? '生活服務/其他' : undefined);
        const subCat = r.categorySub || (isVend && !r.categoryMain ? '個人/其他聯絡' : '');

        return {
          id: `BP-IMP-${Date.now().toString().slice(-6)}-${idx + 1}`,
          bpCode: isCust ? `CUST-${Date.now().toString().slice(-4)}-${idx + 1}` : `VEND-${Date.now().toString().slice(-4)}-${idx + 1}`,
          name: r.name,
          taxId: r.taxId,
          entityType: r.isIndividual ? 'NATURAL_PERSON' : 'CORPORATION',
          vendorKind: isVend ? (r.vendorKind || (r.isIndividual ? 'INDIVIDUAL_LABOR' : 'COMPANY')) : undefined,
          isIndividual: r.isIndividual,
          type: r.type,
          isCustomer: isCust,
          isVendor: isVend,
          contactPerson: r.contactPerson || r.name,
          phone: r.phone,
          email: r.email,
          address: r.address,
          serviceCategoryMain: mainCat,
          serviceCategorySub: subCat || undefined,
          categoryMain: mainCat,
          categorySub: subCat || undefined,
          categoryTags: mainCat ? [mainCat] : [],
          serviceCategories: mainCat
            ? [{ id: `SC-IMP-${Date.now()}-${idx + 1}`, main: mainCat, sub: subCat, isPrimary: true }]
            : [],
          businessItems: r.businessItems || undefined,
          bankName: r.bankName,
          bankCode: r.bankCode,
          bankAccount: r.bankAccount,
          bankAccountName: r.bankAccountName || r.name,
          paymentTermsDays: r.paymentTermsDays,
          status: 'ACTIVE'
        };
      });

      const result = batchImportBusinessPartners(partnersToImport, operator);
      setImportSummary(result);
      setErrorMessage(null);
      setIsProcessing(false);
      onSuccess();
    } catch (err: any) {
      setIsProcessing(false);
      setErrorMessage('批次匯入失敗：' + (err.message || '未知錯誤'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-800">
                  批次匯入聯絡名冊 (CSV 試算表)
                </h2>
                <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-2 py-0.5 rounded-full border border-indigo-200">
                  支援業主與廠商批次匯入
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                可快速將營造公司既有成百上千筆客戶與廠商名冊一次性匯入系統
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 內容區塊 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* 1217 查核版合作廠商清冊快速清空重建卡片 */}
          <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-bold text-amber-950 flex items-center gap-1.5 text-xs">
                <RefreshCw className="w-4 h-4 text-amber-600" />
                <span>一鍵清空聯絡明細並重建「1217 查核版合作廠商清冊 (576 筆)」</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                將清除目前所有業主與合作廠商測試資料，重置為 17 大分類 × 70 子分類，並匯入查核後的 576 筆合作廠商（含公司行號、工班、點工、金大祥／鈺山關聯企業與更名封存引導紀錄，不含任何業主）。
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!confirmPresetRebuild ? (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => setConfirmPresetRebuild(true)}
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shadow-2xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  清空並重建 576 筆廠商
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={handleRebuildFrom1217Preset}
                    className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-2xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    確認清空並匯入
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setConfirmPresetRebuild(false)}
                    className="px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold cursor-pointer whitespace-nowrap"
                  >
                    取消
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 下載範本與上傳卡片 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 卡片 1: 下載標準範本 */}
            <div className="p-4 bg-indigo-50/60 border border-indigo-200 rounded-xl space-y-2.5 flex flex-col justify-between">
              <div>
                <div className="font-bold text-indigo-950 flex items-center gap-1.5 text-xs">
                  <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                  <span>步驟 1：下載標準 CSV 匯入範本</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  包含業主與合作廠商示範資料（名稱以【範例】開頭，統編為通過檢核的範例碼），匯入前請先刪除範例列。個人自然人業主免強制填寫身分證，廠商則示範第一階工料分類與銀行帳號欄位。
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white text-indigo-700 border border-indigo-300 hover:bg-indigo-50 font-bold rounded-lg shadow-2xs transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>下載標準 CSV 範本檔案</span>
              </button>
            </div>

            {/* 卡片 2: 選擇/拖曳檔案上傳 */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 flex flex-col justify-between">
              <div>
                <div className="font-bold text-slate-800 flex items-center gap-1.5 text-xs">
                  <Upload className="w-4 h-4 text-slate-600" />
                  <span>步驟 2：選擇欲匯入的 CSV 檔案</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  請將填寫好的 CSV 檔案上傳（支援 UTF-8 編碼），系統將即時解析預覽。
                </p>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 text-white font-bold rounded-lg hover:bg-indigo-700 shadow-2xs transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                <span>{fileName ? `重新選擇檔案 (${fileName})` : '選擇 CSV 檔案上傳'}</span>
              </button>
            </div>
          </div>

          {/* 錯誤提醒 Banner (取代原生 alert) */}
          {errorMessage && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 flex items-center justify-between gap-2">
              <div className="font-bold flex items-center gap-1.5 text-xs">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-rose-500 hover:text-rose-700 p-1 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 匯入完成成功通知 Banner */}
          {importSummary && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>✓ 批次匯入完成！新增 {importSummary.imported} 筆、更新 {importSummary.updated} 筆資料</span>
              </div>
              {importSummary.errors.length > 0 && (
                <div className="text-[11px] text-amber-700 pt-1">
                  注意事項：{importSummary.errors.join('、')}
                </div>
              )}
            </div>
          )}

          {/* 預覽解析表格 */}
          {parsedRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-bold text-slate-800 flex items-center gap-1.5 text-xs">
                  <span>檔案預覽確認：共解析出 <strong className="text-indigo-600">{parsedRows.length}</strong> 筆聯絡名冊</span>
                </div>
                <span className="text-[11px] font-bold text-slate-600">
                  將新增 <strong className="text-emerald-600">{createCount}</strong> 筆、
                  將更新 <strong className="text-amber-600">{updateCount}</strong> 筆
                  {skipCount > 0 && (
                    <>、已略過 <strong className="text-rose-600">{skipCount}</strong> 筆</>
                  )}
                </span>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead className="bg-slate-100 text-slate-600 sticky top-0 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3">#</th>
                      <th className="py-2 px-3">名稱 / 公司全銜</th>
                      <th className="py-2 px-3">型態</th>
                      <th className="py-2 px-3">統編 / 身分證</th>
                      <th className="py-2 px-3">電話</th>
                      <th className="py-2 px-3">第一階工料類別</th>
                      <th className="py-2 px-3">銀行帳戶</th>
                      <th className="py-2 px-3 text-center">狀態</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {parsedRows.map((row, idx) => (
                      <tr key={idx} className={row.action === 'SKIP' ? 'bg-rose-50/60' : row.action === 'UPDATE' ? 'bg-amber-50/60' : 'hover:bg-slate-50'}>
                        <td className="py-1.5 px-3 text-slate-400">{row.lineNo}</td>
                        <td className="py-1.5 px-3 font-sans font-bold text-slate-800">
                          {row.name || <span className="text-rose-500">（名稱空白）</span>}
                        </td>
                        <td className="py-1.5 px-3 font-sans">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            row.type === 'CUSTOMER'
                              ? 'bg-indigo-50 text-indigo-700'
                              : row.type === 'BOTH'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}>
                            {row.type === 'CUSTOMER' ? '業主客戶' : row.type === 'BOTH' ? '雙重身分' : '合作廠商'}
                          </span>
                        </td>
                        <td className="py-1.5 px-3 text-slate-600">
                          {row.taxId || (row.isIndividual ? <span className="text-slate-400 italic">個人免填</span> : '-')}
                        </td>
                        <td className="py-1.5 px-3 text-slate-600">
                          {row.phone || '-'}
                        </td>
                        <td className="py-1.5 px-3 font-sans text-slate-700">
                          {row.categoryMain || '-'}
                        </td>
                        <td className="py-1.5 px-3 text-slate-600 truncate max-w-xs">
                          {row.bankAccount ? `${row.bankName || ''} (${row.bankAccount})` : '-'}
                        </td>
                        <td className="py-1.5 px-3 text-center font-sans">
                          {row.action === 'SKIP' ? (
                            <span className="text-[10px] text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded font-bold" title={row.skipReason}>
                              ✕ 已略過
                            </span>
                          ) : row.action === 'UPDATE' ? (
                            <span className="text-[10px] text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded font-bold" title={`已存在：${row.existingName}，匯入將更新既有主檔，不會新增重複筆數`}>
                              將更新（已存在：{row.existingName}）
                            </span>
                          ) : (
                            <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-bold">
                              將新增
                            </span>
                          )}
                          {row.error && (
                            <span className="ml-1 text-[10px] text-amber-600 bg-amber-50 px-1 rounded" title={row.error}>
                              ⚠️ 提醒
                            </span>
                          )}
                          {row.skipReason && (
                            <div className="text-[10px] text-rose-600 mt-0.5">{row.skipReason}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 flex items-center justify-between bg-slate-50">
          <span className="text-[11px] text-slate-400">
            {parsedRows.length > 0
              ? `新增 ${createCount} 筆、更新 ${updateCount} 筆${skipCount > 0 ? `、已略過 ${skipCount} 筆` : ''}；更新列將覆寫既有主檔，不產生重複筆數`
              : '匯入後將自動寫入資料庫並於全模組與案場工程立即可選'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200/60 transition-colors cursor-pointer"
            >
              關閉
            </button>
            <button
              type="button"
              disabled={importableRows.length === 0 || isProcessing}
              onClick={handleExecuteImport}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 transition-colors shadow-xs cursor-pointer"
            >
              {isProcessing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{isProcessing ? '正在匯入中...' : `確認匯入 ${importableRows.length} 筆資料`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
