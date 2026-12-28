# 客製化營造工程 ERP 系統

具備可攜式 SQLite 備份還原、全模組業務貫通、生命週期營運儀表與 PBAC 權限控管的營造工程管理系統。

完整架構說明、資料庫規格與開發規範請見 [`doc/README.md`](./doc/README.md)。

## 快速啟動（本機開發）

首次下載專案，以及每次 `git pull` 若有更新 `package.json`，請先安裝相依套件再啟動開發伺服器：

```bash
npm install
npm run dev
```

其他常用指令：

```bash
npm run build   # 建置正式版
npm run preview # 預覽建置結果（port 3000）
npm run lint    # TypeScript 型別檢查（tsc --noEmit）
```

## 常見問題排除

### 開啟「聯絡明細」出現 `Failed to resolve import "firebase/app"`

- **完整錯誤**：`[plugin:vite:import-analysis] Failed to resolve import "firebase/app" from "src/services/googleSheetsAuth.ts"`
- **原因**：「聯絡明細」會經由 `CustomerStagingSheetModal.tsx` 引用 `src/services/googleSheetsAuth.ts`（匯入 `firebase/app` 與 `firebase/auth`）。`package.json` 已包含 `"firebase": "^13.5.1"`，此錯誤代表本機 `node_modules` 尚未同步安裝該套件。
- **解法**：在專案根目錄執行 `npm install`，完成後重新啟動 `npm run dev` 即可恢復正常。
- **設定檔備註**：`.gitignore` 僅排除 `node_modules`，`firebase-applet-config.json` 已隨 Git 版控置於專案根目錄；若本機缺失該檔，請確認已完整 `git pull`。

## 文件索引

- [`doc/README.md`](./doc/README.md) — 技術文件總覽與協作須知
- [`doc/系統架構規劃方案.md`](./doc/系統架構規劃方案.md) — 系統宏觀架構與演進藍圖
- [`doc/開發注意事項.MD`](./doc/開發注意事項.MD) — 開發規範與內控手冊
- [`doc/ERP全模組資料庫欄位與用途總表.md`](./doc/ERP全模組資料庫欄位與用途總表.md) — 資料庫 Schema 單一事實來源 (SSoT)
- [`doc/模組拆分計畫與地圖/00-拆分總計畫與程式地圖規範.md`](./doc/模組拆分計畫與地圖/00-拆分總計畫與程式地圖規範.md) — 模組拆分歷程與程式地圖
