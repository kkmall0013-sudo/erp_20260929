import { useEffect } from 'react';

/**
 * 統一彈窗 Esc 關閉行為：彈窗開啟時按 Esc 觸發 onClose。
 * 供聯絡明細各主要彈窗共用，避免各彈窗行為不一致。
 */
export function useEscapeToClose(isOpen: boolean, onClose: () => void): void {
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);
}
