import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Trash2,
  AlertTriangle,
  ThumbsUp,
  Image as ImageIcon
} from 'lucide-react';
import { PartnerEvaluationEvent } from '../../../types/erp';
import { MediaPreviewItem } from '../../widgets/MediaPreviewLightbox';
import {
  EVAL_APPROVAL_META,
  EVAL_DIMENSION_META,
  EVAL_SEVERITY_META,
  EVAL_STAGE_META
} from '../partnerEvaluationUtils';

interface PartnerEvaluationEventListProps {
  events: PartnerEvaluationEvent[];
  totalEventsCount: number;
  canApprove: boolean;
  currentUserId?: string;
  onReview: (eventId: string, decision: 'APPROVED' | 'REJECTED', note: string) => void;
  onDelete: (eventId: string) => void;
  onOpenLightbox?: (media: MediaPreviewItem) => void;
}

export const PartnerEvaluationEventList: React.FC<PartnerEvaluationEventListProps> = ({
  events,
  totalEventsCount,
  canApprove,
  currentUserId,
  onReview,
  onDelete,
  onOpenLightbox
}) => {
  const [reviewingEventId, setReviewingEventId] = useState<string | null>(null);
  const [reviewNoteMap, setReviewNoteMap] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (events.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-[11px] text-slate-500">
        {totalEventsCount === 0
          ? '目前尚無案場事件紀錄。若有漏料、加工錯誤、材證延誤或急件表現優良，歡迎點上方「補記事件（加扣分）」留存紀錄。'
          : '此篩選條件下無符合之事件紀錄。'}
      </div>
    );
  }

  return (
    <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
      {events.map(ev => {
        const sevMeta = EVAL_SEVERITY_META[ev.severity];
        const appMeta = EVAL_APPROVAL_META[ev.approvalStatus];
        const isPending = ev.approvalStatus === 'PENDING';
        const canDeleteThis =
          canApprove || (isPending && ev.reportedById && ev.reportedById === currentUserId);

        return (
          <div
            key={ev.id}
            className={`p-3 rounded-xl border space-y-2 ${
              ev.approvalStatus === 'REJECTED'
                ? 'bg-slate-50/70 border-slate-200 opacity-75'
                : isPending
                ? 'bg-amber-50/40 border-amber-200'
                : ev.severity === 'MAJOR'
                ? 'bg-rose-50/40 border-rose-200'
                : ev.severity === 'POSITIVE'
                ? 'bg-emerald-50/35 border-emerald-200'
                : 'bg-slate-50/60 border-slate-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-bold inline-flex items-center gap-0.5 ${sevMeta.badgeClass}`}
                >
                  {ev.severity === 'POSITIVE' ? (
                    <ThumbsUp className="w-2.5 h-2.5" />
                  ) : ev.severity === 'MAJOR' ? (
                    <AlertTriangle className="w-2.5 h-2.5" />
                  ) : null}
                  <span>
                    {sevMeta.label} {ev.scoreDelta > 0 ? `+${ev.scoreDelta}` : ev.scoreDelta}
                  </span>
                </span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${appMeta.badgeClass}`}>
                  {appMeta.label}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-bold">
                  {EVAL_STAGE_META[ev.stage]?.label || ev.stage}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                  {EVAL_DIMENSION_META[ev.dimension]?.shortLabel || ev.dimension}
                </span>
                {ev.workScope && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                    {ev.workScope}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-[10px] text-slate-500 font-mono">
                <span>發生：{ev.occurredDate}</span>
                {canDeleteThis &&
                  (confirmDeleteId === ev.id ? (
                    <span className="inline-flex items-center gap-1 font-sans">
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(ev.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
                      >
                        確認刪
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-bold cursor-pointer"
                      >
                        取消
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(ev.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="刪除此紀錄"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ))}
              </div>
            </div>

            <div className="text-[11px] font-bold text-slate-800">案場：{ev.projectName}</div>
            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">{ev.summary}</p>

            {ev.evidenceFiles && ev.evidenceFiles.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap pt-0.5">
                {ev.evidenceFiles.map((file, idx) => (
                  <button
                    key={file.id || idx}
                    type="button"
                    onClick={() =>
                      onOpenLightbox?.({
                        url: file.dataUrl,
                        title: `${ev.projectName} — ${file.name}`,
                        isPdf:
                          file.fileType === 'PDF' ||
                          file.dataUrl.startsWith('data:application/pdf'),
                        sizeBytes: file.sizeBytes,
                        uploadedAt: file.uploadedAt
                      })
                    }
                    className="text-[10px] px-2 py-1 rounded bg-white hover:bg-indigo-50 border border-slate-200 text-indigo-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ImageIcon className="w-3 h-3" />
                    <span className="max-w-[160px] truncate">{file.name}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap text-[10px] text-slate-500 pt-1 border-t border-slate-200/70">
              <div>
                提報：{ev.reportedByName}
                {ev.reviewedByName && (
                  <span className="ml-2">
                    · 審核：{ev.reviewedByName}
                    {ev.reviewNote ? `（${ev.reviewNote}）` : ''}
                  </span>
                )}
              </div>

              {isPending && canApprove && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {reviewingEventId === ev.id ? (
                    <>
                      <input
                        type="text"
                        value={reviewNoteMap[ev.id] || ''}
                        onChange={e =>
                          setReviewNoteMap(prev => ({ ...prev, [ev.id]: e.target.value }))
                        }
                        placeholder="審核備註（選填）"
                        className="text-[10px] bg-white border border-slate-300 rounded px-2 py-1 w-40"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onReview(ev.id, 'APPROVED', reviewNoteMap[ev.id] || '');
                          setReviewingEventId(null);
                          setReviewNoteMap(prev => {
                            const next = { ...prev };
                            delete next[ev.id];
                            return next;
                          });
                        }}
                        className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        核准計分
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onReview(ev.id, 'REJECTED', reviewNoteMap[ev.id] || '');
                          setReviewingEventId(null);
                          setReviewNoteMap(prev => {
                            const next = { ...prev };
                            delete next[ev.id];
                            return next;
                          });
                        }}
                        className="px-2 py-1 rounded bg-slate-600 hover:bg-slate-700 text-white font-bold inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        退回
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewingEventId(null)}
                        className="px-1.5 py-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        取消
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReviewingEventId(ev.id)}
                      className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      審核事件
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
