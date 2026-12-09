// src/components/finance/ap/ApReconciliationCompanySection.tsx
// 🏢 應付對帳單：立帳歸屬法人與交辦出納條件 ＋ 單一憑證發票字軌／手動稅額欄位

import React from 'react';
import { Building2 } from 'lucide-react';
import { Company } from '../../../types/erp';

interface ApReconciliationCompanySectionProps {
  isNoInvoiceMode: boolean;
  bossInvoicePolicy: 'STRICT_INVOICE_MATCH' | 'ALLOW_BOSS_ADVANCE';
  isBossAdvance: boolean;
  onToggleBossAdvance: (checked: boolean) => void;
  companyId: string;
  onChangeCompanyId: (companyId: string) => void;
  companies: Company[];
  paymentTermNotes: string;
  onChangePaymentTermNotes: (notes: string) => void;
}

export const ApReconciliationCompanySection: React.FC<ApReconciliationCompanySectionProps> = ({
  isNoInvoiceMode,
  bossInvoicePolicy,
  isBossAdvance,
  onToggleBossAdvance,
  companyId,
  onChangeCompanyId,
  companies,
  paymentTermNotes,
  onChangePaymentTermNotes,
}) => (
  <div className="bg-amber-50/40 p-4 rounded-xl border border-amber-200 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/60 pb-2">
      <div className="flex items-center gap-2">
        <Building2 className="w-4 h-4 text-amber-700" />
        <span className="font-bold text-slate-800 text-xs">
          立帳歸屬法人與交辦出納條件（付款方式、銀行帳戶、支票號碼與到期日由出納放款時選填）
        </span>
      </div>
      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-white border border-amber-200 text-amber-900">
        {isNoInvoiceMode
          ? '✓ 免用發票內帳（出納可選老闆私帳／現金）'
          : bossInvoicePolicy === 'ALLOW_BOSS_ADVANCE'
          ? '做法 2：以發票買受公司為主 + 可核可老闆代墊'
          : '做法 1：嚴格發票對應模式（僅限本法人帳戶或現金）'}
      </span>
    </div>

    {!isNoInvoiceMode && bossInvoicePolicy === 'ALLOW_BOSS_ADVANCE' && (
      <div className="bg-white/90 border border-amber-300 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-950 cursor-pointer">
          <input
            type="checkbox"
            checked={isBossAdvance}
            onChange={(e) => onToggleBossAdvance(e.target.checked)}
            className="rounded border-amber-400 text-amber-600"
          />
          <span>特例：核可由老闆私帳代墊（股東往來 — 出納放款時將解鎖老闆私人帳戶／私帳支票）</span>
        </label>
        {isBossAdvance && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
            已標記為老闆代墊
          </span>
        )}
      </div>
    )}

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div>
        <label className="block text-[11px] font-bold text-slate-700 mb-1">
          買受／立帳法人公司 (Company) <span className="text-rose-500">*</span>
        </label>
        <select
          value={companyId}
          onChange={(e) => onChangeCompanyId(e.target.value)}
          className="w-full bg-white border border-slate-300 rounded-lg p-2 font-bold text-slate-800 outline-none"
        >
          {companies.map(c => (
            <option key={c.id} value={c.id}>
              {c.name} {c.taxId ? `(統編: ${c.taxId})` : ''}
            </option>
          ))}
        </select>
        <div className="text-[10px] text-slate-500 mt-1">
          依發票買受人或內帳歸屬公司設定，後續出納將僅能由此公司名下帳戶付款。
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-bold text-slate-700 mb-1">
          給出納之對帳／付款條件備註 (Notes for Cashier)
        </label>
        <input
          type="text"
          value={paymentTermNotes}
          onChange={(e) => onChangePaymentTermNotes(e.target.value)}
          placeholder="例: 月結30天 / 工地完工結算 / 急件請優先安排"
          className="w-full bg-white border border-slate-300 rounded-lg p-2 text-slate-800 outline-none font-sans"
        />
        <div className="flex flex-wrap items-center gap-1 mt-1">
          {['月結30天', '依排程日開立期票', '工地現金結算'].map(preset => (
            <button
              key={preset}
              type="button"
              onClick={() => onChangePaymentTermNotes(preset)}
              className="px-2 py-0.5 bg-white border border-slate-200 hover:bg-slate-50 text-[10px] rounded text-slate-600 font-medium cursor-pointer"
            >
              {preset}
            </button>
          ))}
        </div>
      </div>
    </div>
  </div>
);

interface ApSingleVoucherFieldsProps {
  hasInvoice: boolean;
  onChangeHasInvoice: (hasInvoice: boolean) => void;
  invoiceNumber: string;
  onChangeInvoiceNumber: (val: string) => void;
  taxType: 'TAX_EXCLUSIVE' | 'TAX_INCLUSIVE' | 'TAX_EXEMPT';
  manualTax: string;
  onChangeManualTax: (val: string) => void;
  taxRatePct: number;
  taxTolerance: number;
  autoTax: number;
  finalTax: number;
  taxDiff: number;
  isTaxToleranceValid: boolean;
}

export const ApSingleVoucherFields: React.FC<ApSingleVoucherFieldsProps> = ({
  hasInvoice,
  onChangeHasInvoice,
  invoiceNumber,
  onChangeInvoiceNumber,
  taxType,
  manualTax,
  onChangeManualTax,
  taxRatePct,
  taxTolerance,
  autoTax,
  finalTax,
  taxDiff,
  isTaxToleranceValid,
}) => (
  <>
    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
      <div className="flex items-center justify-between mb-1">
        <label className="text-[11px] font-bold text-slate-700">發票字軌號碼</label>
        <label className="flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
          <input
            type="checkbox"
            checked={!hasInvoice}
            onChange={(e) => onChangeHasInvoice(!e.target.checked)}
          />
          <span>免用發票 / 無發票</span>
        </label>
      </div>
      <input
        type="text"
        disabled={!hasInvoice}
        value={invoiceNumber}
        onChange={(e) => onChangeInvoiceNumber(e.target.value.toUpperCase())}
        placeholder={hasInvoice ? '例如: TC-88992211' : '免用統一發票'}
        className="w-full bg-white border border-slate-300 rounded-lg p-2 font-mono font-bold text-slate-800 outline-none disabled:bg-slate-100 disabled:text-slate-400"
      />
      <span className="text-[10px] text-slate-400 mt-1 block">
        {hasInvoice ? '台灣發票字軌 (英文2碼 + 8碼數字)' : '若當期未取具發票，標記為免票或下期補票'}
      </span>
    </div>

    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
      <div className="flex items-center justify-between mb-1">
        <label className="text-[11px] font-bold text-slate-700">
          發票手動稅額 (容差 ±{taxTolerance} 元)
        </label>
        {manualTax.trim() !== '' && taxType !== 'TAX_EXEMPT' && (
          <button
            type="button"
            onClick={() => onChangeManualTax('')}
            className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
          >
            重設為試算稅額
          </button>
        )}
      </div>
      <input
        type="number"
        disabled={taxType === 'TAX_EXEMPT'}
        value={taxType === 'TAX_EXEMPT' ? '0' : manualTax}
        onChange={(e) => onChangeManualTax(e.target.value)}
        placeholder={`系統試算 (${taxRatePct}%): NT$ ${autoTax}`}
        className={`w-full bg-white border rounded-lg p-2 font-mono font-bold outline-none disabled:bg-slate-100 disabled:text-slate-400 ${
          !isTaxToleranceValid ? 'border-rose-500 text-rose-600 ring-1 ring-rose-500' : 'border-slate-300 text-slate-800'
        }`}
      />
      <span className={`text-[10px] mt-1 block ${!isTaxToleranceValid ? 'text-rose-600 font-bold' : 'text-slate-400'}`}>
        {taxType === 'TAX_EXEMPT'
          ? '免稅 / 免用發票模式：營業稅固定為 NT$ 0'
          : !isTaxToleranceValid
          ? `⚠️ 差異 NT$ ${taxDiff} 超出全域容差 ±${taxTolerance} 元！`
          : `系統試算 NT$ ${autoTax} · 實際採用 NT$ ${finalTax}`}
      </span>
    </div>
  </>
);
