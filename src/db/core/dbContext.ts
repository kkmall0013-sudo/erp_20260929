import type { Database, SqlJsStatic } from 'sql.js';

declare global {
  interface Window {
    initSqlJs?: (config?: { locateFile?: (file: string) => string }) => Promise<SqlJsStatic>;
  }
}

let sqlJsEngine: SqlJsStatic | null = null;
let dbInstance: Database | null = null;
const listeners = new Set<() => void>();

export function getSqlJsEngine(): SqlJsStatic | null {
  return sqlJsEngine;
}

export function setSqlJsEngine(engine: SqlJsStatic | null): void {
  sqlJsEngine = engine;
}

export function getDbInstance(): Database | null {
  return dbInstance;
}

export function setDbInstance(db: Database | null): void {
  dbInstance = db;
}

export function notifyListeners(): void {
  listeners.forEach(fn => fn());
}

export function subscribeToDatabase(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const sub = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, Array.from(sub));
    }
    return `b64:${btoa(binary)}`;
  }
  return JSON.stringify(Array.from(bytes));
}

// 儲存資料庫狀態至 localStorage（採用精簡 Base64 避免大筆數廠商資料超出瀏覽器配額）
export function saveDatabaseSnapshot(): void {
  if (!dbInstance) return;
  if (typeof localStorage === 'undefined') return;
  try {
    const binary = dbInstance.export();
    localStorage.setItem('engineering_erp_sqlite_db', encodeBytesToBase64(binary));
  } catch (e) {
    console.error('儲存本機 SQLite 快照失敗', e);
  }
}

export function parseJsonArraySafe<T>(raw: any): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function formatLocalDateIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 判斷目前資料庫是否處於「乾淨原廠模式（保留程式設計師設定、清空業務資料、禁止自動補植範例種子）」
export function isFactoryCleanMode(db?: Database): boolean {
  const targetDb = db || dbInstance;
  if (!targetDb) return false;
  try {
    const res = targetDb.exec(
      `SELECT configValue FROM app_configs WHERE configKey = 'APP_FACTORY_CLEAN_MODE' AND isDeleted = 0 LIMIT 1;`
    );
    if (res.length > 0 && res[0].values.length > 0) {
      return String(res[0].values[0][0]) === 'true';
    }
  } catch {
    // 初始化早期 app_configs 可能尚未建立
  }
  return false;
}
