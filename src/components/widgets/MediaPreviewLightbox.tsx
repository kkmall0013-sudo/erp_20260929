import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import * as pdfjsLib from 'pdfjs-dist';
import {
  X,
  Download,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FileText,
  FileCheck,
  FlipHorizontal,
  ChevronLeft,
  ChevronRight,
  Loader2
} from 'lucide-react';
import { dataURItoBlob, triggerDataUrlDownload } from '../../utils/mediaUtils';

// 使用 Vite 原生靜態資源解析設定 pdf.js Worker，確保沙盒 iframe 內直接於 Canvas 繪製 PDF 頁面不被瀏覽器阻擋
if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
}

export interface MediaPreviewItem {
  url: string;
  title: string;
  isPdf?: boolean;
  backUrl?: string;
  backIsPdf?: boolean;
  sizeBytes?: number;
  uploadedAt?: string;
}

export interface MediaPreviewLightboxProps {
  media: MediaPreviewItem | null;
  onClose: () => void;
}

function getExtensionFromDataUrl(dataUrl: string, isPdf: boolean): string {
  if (isPdf || dataUrl.startsWith('data:application/pdf')) return '.pdf';
  if (dataUrl.startsWith('data:image/webp')) return '.webp';
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return '.jpg';
  if (dataUrl.startsWith('data:image/svg')) return '.svg';
  return '.png';
}

/**
 * 📑 高解析多媒體/支票/名片正反面/PDF 預覽燈箱 (MediaPreviewLightbox)
 * 1. PDF 採用 pdfjs-dist 直接於 Canvas 渲染各頁內容（支援多頁翻頁、縮放、旋轉），徹底解決嵌套 iframe 預覽被瀏覽器安全政策封鎖問題
 * 2. 支援名片正反面切換檢視（預設正面，需要時一鍵翻至背面）
 * 3. 支援另開獨立分頁檢視與真實原檔下載
 */
export const MediaPreviewLightbox: React.FC<MediaPreviewLightboxProps> = ({
  media,
  onClose
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [activeSide, setActiveSide] = useState<'FRONT' | 'BACK'>('FRONT');

  // PDF Canvas 狀態
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pdfPage, setPdfPage] = useState<number>(1);
  const [pdfTotalPages, setPdfTotalPages] = useState<number>(0);
  const [pdfLoading, setPdfLoading] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [imgError, setImgError] = useState<boolean>(false);

  // 重設縮放與正反面狀態
  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setActiveSide('FRONT');
    setPdfPage(1);
    setPdfTotalPages(0);
    setPdfError(null);
    setImgError(false);
  }, [media]);

  const hasBack = Boolean(media?.backUrl);
  const showingBack = hasBack && activeSide === 'BACK';
  const activeUrl = showingBack ? (media?.backUrl || '') : (media?.url || '');
  const activeTitle = media
    ? hasBack
      ? `${media.title} (${showingBack ? '背面' : '正面'})`
      : media.title
    : '';

  useEffect(() => {
    setImgError(false);
  }, [activeUrl]);

  // 判定目前顯示面是否為 PDF
  const isPdf = useMemo(() => {
    if (!media || !activeUrl) return false;
    if (showingBack) {
      if (media.backIsPdf !== undefined) return media.backIsPdf;
      return activeUrl.startsWith('data:application/pdf') || activeUrl.toLowerCase().endsWith('.pdf');
    }
    if (activeUrl.startsWith('data:image/')) return false;
    if (media.isPdf) return true;
    return (
      activeUrl.startsWith('data:application/pdf') ||
      activeUrl.toLowerCase().endsWith('.pdf') ||
      media.title.toLowerCase().endsWith('.pdf')
    );
  }, [media, activeUrl, showingBack]);

  // 載入 PDF 二進位檔並解析頁數
  useEffect(() => {
    if (!media || !isPdf || !activeUrl) {
      setPdfDoc(null);
      setPdfTotalPages(0);
      setPdfError(null);
      setPdfLoading(false);
      return;
    }

    let cancelled = false;
    let loadedTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let currentDoc: pdfjsLib.PDFDocumentProxy | null = null;

    const loadPdf = async () => {
      setPdfLoading(true);
      setPdfError(null);
      setPdfDoc(null);
      setPdfPage(1);
      setPdfTotalPages(0);

      try {
        let bytes: Uint8Array;
        if (activeUrl.startsWith('data:')) {
          const blob = dataURItoBlob(activeUrl, 'application/pdf');
          const buf = await blob.arrayBuffer();
          bytes = new Uint8Array(buf);
        } else {
          const res = await fetch(activeUrl);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buf = await res.arrayBuffer();
          bytes = new Uint8Array(buf);
        }

        if (cancelled) return;
        loadedTask = pdfjsLib.getDocument({ data: bytes });
        const doc = await loadedTask.promise;
        if (cancelled) {
          loadedTask.destroy().catch(() => {});
          return;
        }
        currentDoc = doc;
        setPdfDoc(doc);
        setPdfTotalPages(doc.numPages);
        setPdfLoading(false);
      } catch (err: any) {
        if (cancelled) return;
        setPdfError(err?.message || 'PDF 檔案解析失敗');
        setPdfLoading(false);
      }
    };

    loadPdf();

    return () => {
      cancelled = true;
      if (currentDoc) {
        currentDoc.cleanup().catch(() => {});
      }
      if (loadedTask) {
        loadedTask.destroy().catch(() => {});
      }
    };
  }, [media, isPdf, activeUrl]);

  // 將指定頁面繪製到 Canvas
  useEffect(() => {
    if (!isPdf || !pdfDoc || !canvasRef.current) return;

    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      try {
        const safePageNum = Math.min(Math.max(1, pdfPage), pdfDoc.numPages);
        const page = await pdfDoc.getPage(safePageNum);
        if (cancelled || !canvasRef.current) return;

        const viewport = page.getViewport({ scale: 1.35 * zoom, rotation });
        const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas
        });
        await renderTask.promise;
      } catch (err: any) {
        if (cancelled || err?.name === 'RenderingCancelledException') return;
        setPdfError(err?.message || 'PDF 頁面繪製失敗');
      }
    };

    renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [isPdf, pdfDoc, pdfPage, zoom, rotation]);

  if (!media) return null;

  const handleOpenInNewTab = () => {
    if (!activeUrl) return;
    if (activeUrl.startsWith('data:')) {
      const blob = dataURItoBlob(activeUrl, isPdf ? 'application/pdf' : 'application/octet-stream');
      if (blob.size > 0) {
        const freshUrl = URL.createObjectURL(blob);
        window.open(freshUrl, '_blank', 'noopener,noreferrer');
        // 保留 60 秒讓新分頁完成載入再釋放記憶體，即使立刻關閉燈箱也不會變空白
        setTimeout(() => URL.revokeObjectURL(freshUrl), 60000);
        return;
      }
    }
    window.open(activeUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDownload = () => {
    if (!activeUrl) return;
    const ext = getExtensionFromDataUrl(activeUrl, isPdf);
    const baseTitle = media.title.replace(/^名片：/, '');
    const suffix = hasBack ? (showingBack ? '_背面' : '_正面') : '';
    const filename = baseTitle.includes('.')
      ? baseTitle
      : `${baseTitle}${suffix}${ext}`;

    if (activeUrl.startsWith('data:')) {
      const ok = triggerDataUrlDownload(
        activeUrl,
        filename,
        isPdf ? 'application/pdf' : undefined
      );
      if (ok) return;
    }

    const a = document.createElement('a');
    a.href = activeUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[1000020] flex items-center justify-center bg-slate-950/85 backdrop-blur-xs p-3 sm:p-6 animate-in fade-in"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] border border-slate-700">
        {/* 頂部操作列 */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0 gap-3 border-b border-slate-800 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            {isPdf ? (
              <div className="w-8 h-8 rounded-lg bg-red-500/20 text-red-400 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
                <FileCheck className="w-4 h-4" />
              </div>
            )}
            <div className="truncate">
              <h4 className="text-sm font-bold text-white truncate">{activeTitle}</h4>
              <p className="text-[11px] text-slate-400">
                {isPdf
                  ? `PDF 文件檔案${pdfTotalPages > 0 ? ` · 共 ${pdfTotalPages} 頁` : ''}`
                  : '高解析圖像檔案'}
                {media.uploadedAt && ` • 上傳於 ${media.uploadedAt.slice(0, 16).replace('T', ' ')}`}
              </p>
            </div>
          </div>

          {/* 工具按鈕組 */}
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {hasBack && (
              <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 mr-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSide('FRONT');
                    setZoom(1);
                    setRotation(0);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    activeSide === 'FRONT'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  正面
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSide('BACK');
                    setZoom(1);
                    setRotation(0);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                    activeSide === 'BACK'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <FlipHorizontal className="w-3 h-3" />
                  <span>背面</span>
                </button>
              </div>
            )}

            {isPdf && pdfTotalPages > 1 && (
              <div className="flex items-center gap-1 bg-slate-800 px-1.5 py-0.5 rounded-lg border border-slate-700 mr-1">
                <button
                  type="button"
                  disabled={pdfPage <= 1}
                  onClick={() => setPdfPage(p => Math.max(1, p - 1))}
                  className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
                  title="上一頁"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono text-slate-200 px-1 tabular-nums">
                  {pdfPage} / {pdfTotalPages}
                </span>
                <button
                  type="button"
                  disabled={pdfPage >= pdfTotalPages}
                  onClick={() => setPdfPage(p => Math.min(pdfTotalPages, p + 1))}
                  className="p-1 rounded text-slate-300 hover:text-white disabled:opacity-35 cursor-pointer"
                  title="下一頁"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setZoom(prev => Math.max(0.5, prev - 0.25))}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="縮小"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono text-slate-400 px-1 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom(prev => Math.min(3, prev + 0.25))}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="放大"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRotation(prev => (prev + 90) % 360)}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="旋轉 90 度"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <div className="w-px h-5 bg-slate-700 mx-1" />

            <button
              type="button"
              onClick={handleOpenInNewTab}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors border border-slate-700 cursor-pointer"
              title="在獨立瀏覽器分頁開啟以完整檢視"
            >
              <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">新分頁開啟</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              title="下載至本機電腦"
            >
              <Download className="w-3.5 h-3.5" />
              <span>下載檔案</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors ml-1 cursor-pointer"
              title="關閉預覽視窗"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 預覽主體展示區 */}
        <div className="p-4 bg-slate-950/95 flex-1 overflow-auto flex items-start justify-center min-h-[460px] max-h-[72vh] relative select-none">
          {isPdf ? (
            pdfLoading ? (
              <div className="w-full h-[64vh] flex flex-col items-center justify-center gap-3 text-slate-300">
                <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
                <span className="text-xs font-semibold">正在渲染 PDF 文件頁面...</span>
              </div>
            ) : pdfError ? (
              <div className="w-full h-[64vh] rounded-xl bg-slate-900 border border-slate-700 flex flex-col items-center justify-center p-6 text-center space-y-3">
                <FileText className="w-10 h-10 text-red-400" />
                <p className="text-xs text-slate-200 font-semibold">
                  PDF 預覽渲染異常：{pdfError}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenInNewTab}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer border border-slate-600"
                  >
                    新分頁開啟檢視
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                  >
                    直接下載檔案
                  </button>
                </div>
              </div>
            ) : (
              <div className="m-auto flex flex-col items-center gap-3 py-2">
                <canvas
                  ref={canvasRef}
                  className="bg-white rounded-lg shadow-2xl border border-slate-700 max-w-none"
                />
              </div>
            )
          ) : imgError ? (
            <div className="w-full h-[64vh] rounded-xl bg-slate-900 border border-slate-700 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <FileCheck className="w-10 h-10 text-amber-400" />
              <p className="text-xs text-slate-200 font-semibold">
                無法於燈箱內直接渲染此圖片格式，請改用新分頁開啟或下載原檔檢視
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleOpenInNewTab}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer border border-slate-600"
                >
                  新分頁開啟檢視
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  直接下載檔案
                </button>
              </div>
            </div>
          ) : (
            <div
              className="m-auto flex items-center justify-center transition-transform duration-150"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`
              }}
            >
              <img
                src={activeUrl}
                alt={activeTitle}
                onError={() => setImgError(true)}
                className="max-h-[68vh] max-w-full object-contain rounded-lg shadow-2xl border border-slate-800 bg-black/20"
              />
            </div>
          )}
        </div>

        {/* 底部資訊列 */}
        <div className="px-5 py-2.5 bg-slate-900 text-slate-400 text-xs flex items-center justify-between shrink-0 border-t border-slate-800">
          <span>
            {isPdf
              ? '💡 提示：已啟用內建 Canvas PDF 檢視器，可直接於視窗內翻頁、縮放與旋轉；如需系統列印請點選「新分頁開啟」'
              : hasBack
              ? '💡 提示：可於右上角切換名片「正面／背面」，並搭配縮放或旋轉按鈕檢視細節'
              : '💡 提示：使用上方縮放與旋轉工具，可清晰辨識支票印鑑、發票號碼與名片細節'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-slate-300 hover:text-white font-semibold underline cursor-pointer"
          >
            關閉預覽
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
