import React from 'react';
import { Bot } from 'lucide-react';
import { isAutoDeliveryNote } from '../../db/sqlite';

export interface DeliveryNoteBadgeProps {
  deliveryNoteNumber?: string | null;
  emptyLabel?: string;
  compact?: boolean;
  className?: string;
}

export const DeliveryNoteBadge: React.FC<DeliveryNoteBadgeProps> = ({
  deliveryNoteNumber,
  emptyLabel = '待簽收自編',
  compact = false,
  className = '',
}) => {
  const raw = (deliveryNoteNumber || '').trim();
  if (!raw) {
    return (
      <span className={`text-[11px] text-slate-400 italic font-sans ${className}`}>
        {emptyLabel}
      </span>
    );
  }

  if (isAutoDeliveryNote(raw)) {
    return (
      <span className={`inline-flex items-center gap-1.5 flex-wrap ${className}`}>
        <span
          className={`font-mono font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded ${
            compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-1.5 py-0.5 text-xs'
          }`}
        >
          {raw}
        </span>
        <span
          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600/10 text-indigo-700 border border-indigo-300/80 text-[10px] font-sans font-bold whitespace-nowrap"
          title="簽收時未填送貨單號，由系統依建檔年月日自動產出流水號（非廠商紙本原單號）"
        >
          <Bot className="w-2.5 h-2.5 shrink-0" />
          <span>系統自編</span>
        </span>
      </span>
    );
  }

  return (
    <span
      className={`font-mono bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200 ${
        compact ? 'text-[11px]' : 'text-xs'
      } ${className}`}
    >
      {raw}
    </span>
  );
};
