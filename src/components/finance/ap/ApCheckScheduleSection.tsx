// src/components/finance/ap/ApCheckScheduleSection.tsx
// 🧾 出納開票期票細節、三個月排程快選、畫線禁背與開票影本存查區塊（由 ApCashierPaymentModal 抽出）

import React from 'react';
import { Calendar, Eye, FileText, Trash2, Upload } from 'lucide-react';
import { StoredMediaFile } from '../../../types/erp';
import { computeTermsPaymentDate } from '../financeUtils';

interface ThreeMonthScheduleRow {
  offset: number;
  monthLabel: string;
  yearMonthLabel: string;
  items: { dayNum: number; ymd: string; label: string }[];
}

interface ApCheckScheduleSectionProps {
  payCheckNumber: string;
  onChangeCheckNumber: (val: string) => void;
  payCheckDueDate: string;
  onChangeCheckDueDate: (val: string) => void;
  payCheckIssueDate: string;
  onChangeCheckIssueDate: (val: string) => void;
  payCheckPayeeName: string;
  onChangeCheckPayeeName: (val: string) => void;
  payCheckIsCrossed: boolean;
  onChangeCheckIsCrossed: (val: boolean) => void;
  payCheckIsNonNegotiable: boolean;
  onChangeCheckIsNonNegotiable: (val: boolean) => void;
  payCheckFiles: StoredMediaFile[];
  onUploadCheckFiles: (files: FileList | null) => void;
  onRemoveCheckFile: (fileId: string) => void;
  onPreviewFile: (file: StoredMediaFile) => void;
  sourceLabel: string;
  threeMonthRows: ThreeMonthScheduleRow[];
  termOptions: number[];
  partnerTerm?: number;
}

export const ApCheckScheduleSection: React.FC<ApCheckScheduleSectionProps> = ({
  payCheckNumber,
  onChangeCheckNumber,
  payCheckDueDate,
  onChangeCheckDueDate,
  payCheckIssueDate,
  onChangeCheckIssueDate,
  payCheckPayeeName,
  onChangeCheckPayeeName,
  payCheckIsCrossed,
  onChangeCheckIsCrossed,
  payCheckIsNonNegotiable,
  onChangeCheckIsNonNegotiable,
  payCheckFiles,
  onUploadCheckFiles,
  onRemoveCheckFile,
  onPreviewFile,
  sourceLabel,
  threeMonthRows,
  termOptions,
  partnerTerm,
}) => {
  return (
    <div className="bg-amber-50/50 p-3.5 rounded-xl border border-amber-200 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-bold text-amber-900">支票票號 (可自由修正)</label>
            <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
              ✓ 本帳戶連續票號
            </span>
          </div>
          <input
            type="text"
            value={payCheckNumber}
            onChange={(e) => onChangeCheckNumber(e.target.value)}
            placeholder="CQ-2026001"
            className="w-full bg-white border border-amber-300 rounded-lg p-2 font-mono font-bold text-slate-900 outline-none"
          />
          <div className="text-[10px] text-slate-500 mt-1">
            預設帶入本帳戶連續下張票號，若跳號或人工填票可直接修改。
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-indigo-600" />
              <span>預計付款日／支票到期日</span>
            </label>
            <span
              className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 truncate max-w-[180px]"
              title={sourceLabel}
            >
              {sourceLabel}
            </span>
          </div>
          <input
            type="date"
            value={payCheckDueDate}
            onChange={(e) => onChangeCheckDueDate(e.target.value)}
            className="w-full bg-white border border-amber-300 rounded-lg p-2 font-mono font-bold text-slate-900 outline-none"
          />
          <div className="text-[10px] text-amber-800 mt-1">
            💡 入帳時先掛黃燈期票，到期兌現後才扣存摺真實餘額。
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-amber-200/80 p-3 space-y-1.5">
        {threeMonthRows.map(row => (
          <div key={row.offset} className="flex flex-wrap items-center gap-1.5">
            <span className="w-20 shrink-0 text-[10px] font-bold text-slate-500">
              {row.monthLabel} ({row.yearMonthLabel})
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {row.items.map(item => (
                <button
                  key={item.ymd}
                  type="button"
                  onClick={() => onChangeCheckDueDate(item.ymd)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono font-bold border transition-colors cursor-pointer ${
                    payCheckDueDate === item.ymd
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-dashed border-slate-200">
          <span className="w-20 shrink-0 text-[10px] font-bold text-amber-800">票期快選</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {termOptions.map(days => {
              const termDate = computeTermsPaymentDate(days);
              const isPartnerDefault = partnerTerm === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => onChangeCheckDueDate(termDate)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                    payCheckDueDate === termDate
                      ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                      : 'bg-amber-50/70 text-amber-900 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  {days === 0 ? '即期 (0天)' : `${days}天票`}
                  {isPartnerDefault ? ' · 廠商約定' : ''}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 票面細節：發票日、受款人抬頭、畫線與禁背獨立勾選、開票影本存查 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div>
          <label className="block text-[11px] font-bold text-amber-900 mb-1">
            票面發票日 (開票日)
          </label>
          <input
            type="date"
            value={payCheckIssueDate}
            onChange={e => onChangeCheckIssueDate(e.target.value)}
            className="w-full bg-white border border-amber-300 rounded-lg p-2 font-mono font-bold text-slate-900 outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-amber-900 mb-1">
            受款人抬頭
          </label>
          <input
            type="text"
            value={payCheckPayeeName}
            onChange={e => onChangeCheckPayeeName(e.target.value)}
            placeholder="廠商全銜或指定受款人"
            className="w-full bg-white border border-amber-300 rounded-lg p-2 font-semibold text-slate-900 outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2.5 rounded-xl border border-amber-200/80">
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={payCheckIsCrossed}
              onChange={e => onChangeCheckIsCrossed(e.target.checked)}
              className="rounded border-amber-400 text-indigo-600 w-4 h-4"
            />
            <span>═ 票面畫線（平行線，限存帳戶）</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={payCheckIsNonNegotiable}
              onChange={e => onChangeCheckIsNonNegotiable(e.target.checked)}
              className="rounded border-amber-400 text-amber-600 w-4 h-4"
            />
            <span>🔒 禁止背書轉讓</span>
          </label>
        </div>

        <label className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
          <Upload className="w-3 h-3" />
          <span>開票影本存查 ({payCheckFiles.length})</span>
          <input
            type="file"
            accept="image/*,application/pdf"
            multiple
            onChange={e => {
              onUploadCheckFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
        </label>
      </div>

      {payCheckFiles.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {payCheckFiles.map(file => {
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
                  onClick={() => onPreviewFile(file)}
                  className="text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  title="預覽"
                >
                  <Eye className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveCheckFile(file.id)}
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
  );
};
