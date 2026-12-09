import { StoredMediaFile } from '../types/erp';

/** 將上傳圖片壓縮至指定寬度以內，避免 localStorage / SQLite Base64 體積過大 */
export function compressImageFile(file: File, maxWidth = 1200, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** 讀取檔案為 Data URL (支援 PDF 與圖片) */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/** 批次處理上傳圖檔或 PDF，回傳標準化 StoredMediaFile 陣列 */
export async function processUploadedMediaFiles(
  files: FileList | null,
  onError?: (fileName: string, err: unknown) => void
): Promise<StoredMediaFile[]> {
  if (!files || files.length === 0) return [];
  const uploadedList: StoredMediaFile[] = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
    try {
      const dataUrl = isPdf ? await readFileAsDataUrl(f) : await compressImageFile(f);
      uploadedList.push({
        id: `FILE-${Date.now()}-${i}-${Math.random().toString(36).substring(2, 6)}`,
        name: f.name,
        dataUrl,
        fileType: isPdf ? 'PDF' : 'IMAGE',
        sizeBytes: f.size,
        uploadedAt: new Date().toISOString()
      });
    } catch (err) {
      onError?.(f.name, err);
    }
  }

  return uploadedList;
}

/** 將任意 Blob / File 轉為 Base64 Data URL（可強制指定正確 MIME，避免瀏覽器回傳空 mimeType） */
export function readBlobAsDataUrl(blob: Blob, overrideMimeType?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      let result = String(reader.result || '');
      if (overrideMimeType && result.startsWith('data:')) {
        const commaIdx = result.indexOf(',');
        if (commaIdx > 0) {
          result = `data:${overrideMimeType};base64,${result.slice(commaIdx + 1)}`;
        }
      }
      resolve(result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** 將 Data URL 安全轉換為含正確 MIME 類型的 Blob（支援 PDF、WebP、圖片與一般文件） */
export function dataURItoBlob(dataURI: string, fallbackMime: string = 'application/octet-stream'): Blob {
  try {
    if (!dataURI || !dataURI.startsWith('data:')) {
      return new Blob([], { type: fallbackMime });
    }
    const commaIdx = dataURI.indexOf(',');
    if (commaIdx < 0) return new Blob([], { type: fallbackMime });

    const header = dataURI.slice(0, commaIdx);
    const body = dataURI.slice(commaIdx + 1);
    const headerMimeMatch = header.match(/^data:([^;,]+)/i);
    const detectedMime = headerMimeMatch?.[1] || fallbackMime;
    const effectiveMime =
      fallbackMime && fallbackMime !== 'application/octet-stream' && detectedMime === 'application/octet-stream'
        ? fallbackMime
        : detectedMime || fallbackMime;

    if (header.includes(';base64')) {
      const byteString = atob(body);
      const ab = new ArrayBuffer(byteString.length);
      const ia = new Uint8Array(ab);
      for (let i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i);
      }
      return new Blob([ab], { type: effectiveMime });
    }

    const decoded = decodeURIComponent(body);
    return new Blob([decoded], { type: effectiveMime });
  } catch {
    return new Blob([], { type: fallbackMime });
  }
}

/** 將儲存於金庫中的 Data URL 觸發為真實本機檔案下載 */
export function triggerDataUrlDownload(dataUrl: string, fileName: string, mimeType?: string): boolean {
  if (!dataUrl || !dataUrl.startsWith('data:')) return false;
  const blob = dataURItoBlob(dataUrl, mimeType || 'application/octet-stream');
  if (blob.size === 0) return false;
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
  return true;
}

