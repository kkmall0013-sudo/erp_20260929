import React from 'react';
import {
  Wallet,
  ArrowUpRight,
  Lock,
  Contact,
  FolderLock,
  FileText
} from 'lucide-react';
import {
  BusinessPartner,
  PartnerBusinessCard,
  PartnerChequeRecord,
  SystemFile
} from '../../../types/erp';
import { formatTaiwanPhoneInput } from '../../../utils/phoneFormat';
import { MediaPreviewItem } from '../../widgets/MediaPreviewLightbox';
import {
  mapBankCheckToPartnerChequeRecord,
  PartnerFundTransaction
} from '../partnerFundsUtils';

interface PartnerFundsCardsVaultPanelProps {
  partner: BusinessPartner;
  shouldMergeGroup: boolean;
  canViewChecks: boolean;
  canViewVault: boolean;
  effectiveCanNavigateToFinance: boolean;
  onNavigateToFinance?: () => void;
  onCloseModal: () => void;
  fundsWithEntity: PartnerFundTransaction[];
  cards: PartnerBusinessCard[];
  vaultFiles: SystemFile[];
  onSelectChequeDetail?: (cheque: PartnerChequeRecord) => void;
  onOpenLightbox?: (media: MediaPreviewItem) => void;
}

export const PartnerFundsCardsVaultPanel: React.FC<PartnerFundsCardsVaultPanelProps> = ({
  partner,
  shouldMergeGroup,
  canViewChecks,
  canViewVault,
  effectiveCanNavigateToFinance,
  onNavigateToFinance,
  onCloseModal,
  fundsWithEntity,
  cards,
  vaultFiles,
  onSelectChequeDetail,
  onOpenLightbox
}) => {
  if (!canViewChecks && !canViewVault && cards.length === 0) return null;

  return (
    <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-2xs">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h4 className="font-bold text-slate-900 flex items-center gap-1.5 text-xs">
          <Wallet className="w-4 h-4 text-indigo-600" />
          <span>
            {canViewChecks && canViewVault
              ? '資金往來（唯讀）、名片與無紙化金庫'
              : canViewChecks
              ? '資金往來（唯讀）與名片資料'
              : canViewVault
              ? '名片與無紙化金庫'
              : '聯絡名片'}
          </span>
        </h4>
        <div className="flex items-center gap-2 text-[11px] flex-wrap">
          {canViewChecks && (
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
              資金往來 {fundsWithEntity.length} 筆
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
            名片 {cards.length} 張
          </span>
          {canViewVault && (
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
              金庫附件 {vaultFiles.length} 份
            </span>
          )}
          {canViewChecks && effectiveCanNavigateToFinance && onNavigateToFinance ? (
            <button
              type="button"
              onClick={() => {
                onCloseModal();
                onNavigateToFinance();
              }}
              className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-0.5 cursor-pointer"
              title="具財務收支編修權限之會計／出納專用快捷入口"
            >
              <span>前往財務收支處理</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          ) : canViewChecks ? (
            <span
              className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-bold inline-flex items-center gap-1"
              title="僅具財務唯讀查帳權限，不可進入財務收支編輯異動"
            >
              <Lock className="w-3 h-3 text-slate-500" />
              <span>唯讀查帳模式</span>
            </span>
          ) : null}
        </div>
      </div>

      {canViewChecks && fundsWithEntity.length > 0 && (
        <div className="space-y-1.5">
          {fundsWithEntity.slice(0, 6).map(tx => (
            <div
              key={tx.id}
              onClick={() => {
                if (tx.linkedBankCheck && onSelectChequeDetail) {
                  onSelectChequeDetail(
                    mapBankCheckToPartnerChequeRecord(tx.linkedBankCheck, tx.partnerId)
                  );
                }
              }}
              className={`w-full p-2.5 rounded-lg bg-indigo-50/40 border border-indigo-200/70 flex items-center justify-between gap-3 text-left transition-colors ${
                tx.linkedBankCheck && onSelectChequeDetail
                  ? 'hover:bg-indigo-50 cursor-pointer'
                  : ''
              }`}
            >
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                {shouldMergeGroup && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-200 font-bold">
                    {tx.entityName}
                  </span>
                )}
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                    tx.direction === 'RECEIPT'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-blue-100 text-blue-800'
                  }`}
                >
                  {tx.direction === 'RECEIPT' ? '收款' : '付款'}
                </span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-700 font-bold">
                  {tx.method === 'CHECK' ? '支票' : tx.method === 'CASH' ? '現金' : '匯款'}
                </span>
                <span className="font-mono font-bold text-indigo-700">{tx.referenceNo}</span>
                <span className="text-slate-600">{tx.bankLabel}</span>
                <span className="text-[11px] text-slate-400">
                  {tx.dueDate ? `到期 ${tx.dueDate}` : tx.date}
                </span>
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-semibold">
                  {tx.statusLabel}
                </span>
              </div>
              <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                NT$ {Number(tx.amount || 0).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}

      {cards.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {cards.map(card => {
            const frontUrl = card.cardFrontUrl || card.cardBackUrl;
            const frontIsPdf = card.cardFrontUrl
              ? card.cardFileType === 'PDF' || card.cardFrontUrl.startsWith('data:application/pdf')
              : Boolean(card.cardBackUrl?.startsWith('data:application/pdf'));
            const hasBothSides = Boolean(card.cardFrontUrl && card.cardBackUrl);

            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  if (frontUrl && onOpenLightbox) {
                    onOpenLightbox({
                      url: frontUrl,
                      title: `名片：${partner.name} - ${card.name}`,
                      isPdf: frontIsPdf,
                      backUrl: card.cardFrontUrl ? card.cardBackUrl : undefined,
                      backIsPdf: Boolean(card.cardBackUrl?.startsWith('data:application/pdf'))
                    });
                  }
                }}
                className="px-3 py-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 flex items-center gap-2.5 text-left cursor-pointer"
              >
                {frontUrl && !frontIsPdf ? (
                  <div className="w-11 h-7 rounded overflow-hidden border border-slate-300 relative shrink-0 bg-white">
                    <img src={frontUrl} alt={card.name} className="w-full h-full object-cover" />
                    {hasBothSides && (
                      <span className="absolute bottom-0 right-0 px-0.5 bg-slate-900/75 text-white text-[8px] font-bold leading-tight">
                        正反
                      </span>
                    )}
                  </div>
                ) : (
                  <Contact className="w-4 h-4 text-indigo-600 shrink-0" />
                )}
                <div>
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <span>{card.name}</span>
                    {hasBothSides && frontIsPdf && (
                      <span className="text-[9px] px-1 py-0.2 rounded bg-indigo-100 text-indigo-700 font-bold">
                        正反兩面
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono">
                    {[card.title, formatTaiwanPhoneInput(card.mobile || card.phone || '')]
                      .filter(Boolean)
                      .join(' · ') || '點擊預覽'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {canViewVault && vaultFiles.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {vaultFiles.slice(0, 6).map(file => {
            const canPreview = Boolean(file.fileData && onOpenLightbox);
            const isPdf =
              file.mimeType.includes('pdf') ||
              file.fileName.toLowerCase().endsWith('.pdf') ||
              Boolean(file.fileData?.startsWith('data:application/pdf'));

            return (
              <button
                key={file.id}
                type="button"
                disabled={!canPreview}
                onClick={() => {
                  if (!file.fileData || !onOpenLightbox) return;
                  onOpenLightbox({
                    url: file.fileData,
                    title: file.originalName || file.fileName,
                    isPdf,
                    sizeBytes: file.fileSizeBytes,
                    uploadedAt: file.uploadTime
                  });
                }}
                title={canPreview ? '點擊預覽金庫檔案' : '舊版索引資料（未含實體檔案內容）'}
                className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 text-[11px] text-slate-700 ${
                  canPreview
                    ? 'bg-slate-50 hover:bg-indigo-50 border-slate-200 hover:border-indigo-300 cursor-pointer'
                    : 'bg-slate-50 border-slate-200 opacity-75 cursor-default'
                }`}
              >
                <FolderLock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                <span className="truncate max-w-[180px]">{file.fileName}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
