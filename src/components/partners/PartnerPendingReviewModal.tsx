import React, { useMemo, useState } from 'react';
import { useEscapeToClose } from './useEscapeToClose';
import { createPortal } from 'react-dom';
import {
  X,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  ThumbsUp,
  Image as ImageIcon,
  ArrowUpRight
} from 'lucide-react';
import { BusinessPartner, PartnerEvaluationEvent } from '../../types/erp';
import {
  getAllPartnerEvaluationEvents,
  reviewPartnerEvaluationEvent
} from '../../db/sqlite';
import { useAuth } from '../../context/AuthContext';
import { MediaPreviewItem } from '../widgets/MediaPreviewLightbox';
import {
  EVAL_DIMENSION_META,
  EVAL_SEVERITY_META,
  EVAL_STAGE_META,
  canApprovePartnerEvaluations
} from './partnerEvaluationUtils';

interface PartnerPendingReviewModalProps {
  isOpen: boolean;
  partners: BusinessPartner[];
  dbRevision: number;
  onClose: () => void;
  onOpenPartner: (partner: BusinessPartner) => void;
  onOpenLightbox?: (media: MediaPreviewItem) => void;
  onNotify?: (message: string) => void;
}

export const PartnerPendingReviewModal: React.FC<PartnerPendingReviewModalProps> = ({
  isOpen,
  partners,
  dbRevision,
  onClose,
  onOpenPartner,
  onOpenLightbox,
  onNotify
}) => {
  useEscapeToClose(isOpen, onClose);
  const { currentUser, isSuperadmin, isBoss, isAdmin } = useAuth();
  const canApprove = canApprovePartnerEvaluations({
    isSuperadmin,
    isBoss,
    isAdmin,
    currentUser
  });
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});

  const partnerMap = useMemo(() => {
    const map = new Map<string, BusinessPartner>();
    partners.forEach(p => map.set(p.id, p));
    return map;
  }, [partners]);

  const pendingEvents = useMemo<PartnerEvaluationEvent[]>(() => {
    if (!isOpen) return [];
    return getAllPartnerEvaluationEvents({ approvalStatus: 'PENDING' });
  }, [isOpen, dbRevision]);

  if (!isOpen) return null;

  const handleDecision = (eventId: string, decision: 'APPROVED' | 'REJECTED') => {
    if (!canApprove) return;
    try {
      reviewPartnerEvaluationEvent(eventId, decision, noteMap[eventId] || '', {
        id: currentUser?.id,
        name: currentUser?.fullName || '主管'
      });
      setNoteMap(prev => {
        const next = { ...prev };
        delete next[eventId];
        return next;
      });
      onNotify?.(
        decision === 'APPROVED'
          ? '✓ 已核准該廠商事件並重新計算分數'
          : '已退回該廠商事件（不計入分數）'
      );
    } catch (err: any) {
      onNotify?.(`❌ 審核失敗：${err?.message || '未知錯誤'}`);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold">
                廠商事件待審核佇列（{pendingEvents.length} 件）
              </h3>
              <p className="text-[11px] text-slate-300">
                現場人員與同仁提報之加扣分事件，須經主管核准後才會列入廠商分數計算。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-slate-50/50 text-xs">
          {pendingEvents.length === 0 ? (
            <div className="p-10 text-center bg-white rounded-xl border border-dashed border-slate-300 text-slate-500">
              目前沒有待主管審核的廠商事件紀錄 🎉
            </div>
          ) : (
            pendingEvents.map(ev => {
              const target = partnerMap.get(ev.partnerId);
              const sevMeta = EVAL_SEVERITY_META[ev.severity];
              return (
                <div
                  key={ev.id}
                  className="bg-white rounded-xl border border-amber-200 p-4 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {target ? (
                        <button
                          type="button"
                          onClick={() => onOpenPartner(target)}
                          className="font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>{target.name}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="font-bold text-slate-700">廠商 ID：{ev.partnerId}</span>
                      )}
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold inline-flex items-center gap-0.5 ${sevMeta.badgeClass}`}>
                        {ev.severity === 'POSITIVE' ? (
                          <ThumbsUp className="w-2.5 h-2.5" />
                        ) : ev.severity === 'MAJOR' ? (
                          <AlertTriangle className="w-2.5 h-2.5" />
                        ) : null}
                        <span>
                          {sevMeta.label} {ev.scoreDelta > 0 ? `+${ev.scoreDelta}` : ev.scoreDelta}
                        </span>
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                        {EVAL_STAGE_META[ev.stage]?.label || ev.stage}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                        {EVAL_DIMENSION_META[ev.dimension]?.shortLabel || ev.dimension}
                      </span>
                      {ev.workScope && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                          {ev.workScope}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-slate-500">
                      發生：{ev.occurredDate}
                    </span>
                  </div>

                  <div className="text-[11px] font-bold text-slate-800">
                    案場：{ev.projectName}
                  </div>
                  <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">{ev.summary}</p>

                  {ev.evidenceFiles && ev.evidenceFiles.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {ev.evidenceFiles.map((file, idx) => (
                        <button
                          key={file.id || idx}
                          type="button"
                          onClick={() =>
                            onOpenLightbox?.({
                              url: file.dataUrl,
                              title: `${ev.projectName} — ${file.name}`,
                              isPdf: file.fileType === 'PDF' || file.dataUrl.startsWith('data:application/pdf'),
                              sizeBytes: file.sizeBytes,
                              uploadedAt: file.uploadedAt
                            })
                          }
                          className="text-[10px] px-2 py-1 rounded bg-slate-50 hover:bg-indigo-50 border border-slate-200 text-indigo-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span className="max-w-[160px] truncate">{file.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-100">
                    <span className="text-[10px] text-slate-500">提報人：{ev.reportedByName}</span>

                    {canApprove ? (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <input
                          type="text"
                          value={noteMap[ev.id] || ''}
                          onChange={e =>
                            setNoteMap(prev => ({ ...prev, [ev.id]: e.target.value }))
                          }
                          placeholder="審核備註（選填）"
                          className="text-[11px] bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 w-44"
                        />
                        <button
                          type="button"
                          onClick={() => handleDecision(ev.id, 'APPROVED')}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          核准計分
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision(ev.id, 'REJECTED')}
                          className="px-3 py-1 rounded-lg bg-slate-600 hover:bg-slate-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          退回
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10px] text-amber-700 font-bold">
                        僅主管／管理員可執行審核
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
