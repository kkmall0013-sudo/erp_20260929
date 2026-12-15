import React, { useEffect, useState, useCallback, Suspense, lazy } from 'react';
import { TopSubWindow } from './components/TopSubWindow';
import { LeftSubWindow, LeftNavId } from './components/LeftSubWindow';
import { RightSubWindow } from './components/RightSubWindow';
import { AuthProvider } from './context/AuthContext';

const DatabaseManagementModal = lazy(() =>
  import('./components/DatabaseManagementModal').then(m => ({ default: m.DatabaseManagementModal }))
);

import {
  getDatabase,
  subscribeToDatabase,
  getAllCompanies,
  getAllProjects,
  getAllAuditLogs,
  importSql,
  resetToSeedData,
  resetToCleanFactoryState
} from './db/sqlite';
import {
  downloadSqlDumpFile,
  downloadSqliteBinaryFile
} from './utils/sqliteBackupUtils';

import {
  Company,
  Project,
  AuditLog
} from './types/erp';

export const App: React.FC = () => {
  const [isDbReady, setIsDbReady] = useState(false);
  
  // 當前選取之左側導航功能 (預設為全帳號通用之個人工作儀表板 DASHBOARD)
  const [activeNavId, setActiveNavId] = useState<LeftNavId>('DASHBOARD');
  const [isLeftNavOpen, setIsLeftNavOpen] = useState(true);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');

  // 選取的當前案場 ID (供專案主檔切換測試)
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  // 核心資料狀態
  const [companies, setCompanies] = useState<Company[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // 浮動提示 Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // 資料庫管理與歷史封存中心彈窗
  const [isDbCenterOpen, setIsDbCenterOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  // 重新載入所有資料庫狀態
  const reloadData = useCallback(() => {
    const comps = getAllCompanies();
    const projs = getAllProjects();
    const audits = getAllAuditLogs();
    setCompanies(comps);
    setProjects(projs);
    setAuditLogs(audits);

    setSelectedCompanyId(prev => {
      if (comps.length === 0) return '';
      if (prev && comps.some(c => c.id === prev)) return prev;
      return comps.find(c => c.entityType === 'CORPORATION')?.id || comps[0].id;
    });

    setSelectedProjectId(prev => {
      if (projs.length === 0) return '';
      if (prev && projs.some(p => p.id === prev)) return prev;
      return projs[0].id;
    });
  }, []);

  // 初始化 SQLite 資料庫
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    getDatabase().then(() => {
      setIsDbReady(true);
      reloadData();
      unsubscribe = subscribeToDatabase(() => {
        reloadData();
      });
    }).catch(err => {
      console.error('SQLite 資料庫初始化失敗', err);
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [reloadData]);

  // 快捷匯出純文字 SQL 指令檔
  const handleQuickBackupSql = () => {
    try {
      downloadSqlDumpFile(`engineering_erp_dump_${new Date().toISOString().slice(0, 10)}.sql`);
      showToast('✅ 已成功匯出完整 SQLite SQL 備份指令檔');
    } catch (err) {
      console.error(err);
      showToast('❌ 匯出失敗：' + (err as Error).message);
    }
  };

  // 快捷備份 SQLite 二進位檔案
  const handleQuickBackupSqlite = () => {
    try {
      downloadSqliteBinaryFile(`engineering_erp_database_${new Date().toISOString().slice(0, 10)}.sqlite`);
      showToast('✅ 已成功下載 .sqlite 二進位資料庫備份檔案');
    } catch (err) {
      console.error(err);
      showToast('❌ 下載失敗：' + (err as Error).message);
    }
  };

  // 匯入 SQL 指令檔還原資料庫 (供測試人員或協作者一鍵同步)
  const handleImportSql = (sqlText: string) => {
    try {
      const res = importSql(sqlText);
      if (res.success) {
        reloadData();
        showToast('✅ 資料庫已成功由 SQL 指令檔匯入還原！');
      } else {
        showToast('❌ 匯入失敗: ' + res.message);
      }
    } catch (err) {
      console.error(err);
      showToast('❌ 匯入異常: ' + (err as Error).message);
    }
  };

  // 重設為初始預設種子資料庫
  const handleResetDatabase = () => {
    try {
      resetToSeedData();
      reloadData();
      showToast('🔄 資料庫已成功重設為系統初始範例種子狀態');
    } catch (err) {
      console.error(err);
      showToast('❌ 重設失敗: ' + (err as Error).message);
    }
  };

  // 保留程式設計師系統設定，清空全部使用者與測試資料庫資料並進入乾淨原廠模式
  const handleCleanFactoryReset = (operatorName?: string) => {
    try {
      resetToCleanFactoryState(operatorName);
      reloadData();
      showToast('🧹 已清空全部使用者資料庫資料並恢復乾淨原廠狀態，程式設計師系統設定已完整保留！');
    } catch (err) {
      console.error(err);
      showToast('❌ 恢復乾淨原廠設定失敗: ' + (err as Error).message);
    }
  };

  if (!isDbReady) {
    return (
      <div className="h-screen w-screen bg-slate-900 text-white flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        <div className="text-center">
          <h2 className="text-lg font-bold">載入 SQLite 本地資料庫引擎中...</h2>
          <p className="text-xs text-slate-400 mt-1">營造工程 ERP 企業架構引擎</p>
        </div>
      </div>
    );
  }

  return (
    <AuthProvider activeCompanyId={selectedCompanyId}>
      {/* ======================================================== */}
      {/* 父視窗：滿版 100vw × 100vh，外層無捲軸，嚴格切割為 3 個子視窗 */}
      {/* ======================================================== */}
      <div className="h-screen w-screen flex flex-col bg-[#eef1f5] overflow-hidden font-sans select-none">
        {/* 子視窗 1：[TOP 子視窗] 常駐頂部資訊與重要功能 (固定 48px，完全無捲軸) */}
        <TopSubWindow
          companies={companies}
          selectedCompanyId={selectedCompanyId}
          onSelectCompany={setSelectedCompanyId}
          onToggleLeftNav={() => setIsLeftNavOpen(prev => !prev)}
          onQuickBackupSql={handleQuickBackupSql}
          onQuickBackupSqlite={handleQuickBackupSqlite}
          onImportSql={handleImportSql}
          onResetDatabase={handleResetDatabase}
          onCleanFactoryReset={handleCleanFactoryReset}
          onOpenDatabaseCenter={() => setIsDbCenterOpen(true)}
        />

        {/* 下半部主體分割：LEFT 與 RIGHT 子視窗 */}
        <div className="flex-1 flex overflow-hidden relative">
          {/* 子視窗 2：[LEFT 子視窗] 緊湊功能導航欄 (固定 62px 寬，圖示上+文字下，完全不隨右側滾動) */}
          <LeftSubWindow
            activeId={activeNavId}
            onSelect={setActiveNavId}
            isOpen={isLeftNavOpen}
          />

          {/* 子視窗 3：[RIGHT 主工作子視窗] (自適應佔滿剩餘 95% 寬度，全視窗唯一擁有內部垂直滾動) */}
          <RightSubWindow
            activeNavId={activeNavId}
            onNavigateNav={setActiveNavId}
            projects={projects}
            selectedProjectId={selectedProjectId}
            onSelectProjectId={setSelectedProjectId}
            companies={companies}
            selectedCompanyId={selectedCompanyId}
            onSelectCompany={setSelectedCompanyId}
            onReloadData={reloadData}
            onOpenDatabaseCenter={() => setIsDbCenterOpen(true)}
            onCleanFactoryReset={handleCleanFactoryReset}
          />
        </div>

        {/* 資料庫管理與歷史封存中心 Modal */}
        {isDbCenterOpen && (
          <Suspense fallback={null}>
            <DatabaseManagementModal
              isOpen={isDbCenterOpen}
              onClose={() => setIsDbCenterOpen(false)}
              onDataChanged={reloadData}
              showToast={showToast}
            />
          </Suspense>
        )}

        {/* 浮動提示 Toast */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 bg-slate-900 text-white px-4 py-2 rounded-lg shadow-xl text-xs font-semibold z-50 animate-in fade-in">
            {toastMessage}
          </div>
        )}
      </div>
    </AuthProvider>
  );
};

export default App;
