# ERP 全模組資料庫欄位與用途總表

> 依「模組」資料夾內規格的 Prisma Schema、Zod 與業務需求整理。以下以正式模組名稱為章節，不以 Phase 編號作標題。
>
> **範圍說明：**收錄規格中明確定義的 Prisma 實體純量欄位。`items`、`company` 等 Prisma relation 屬性是 ORM 關聯而非實體資料欄位，因此不列；其外鍵欄位會列出。另有規格提到、但模型範本未定義者，獨立標為「規格提及、模型待補」。

## 全域參數與數據防禦

### DocumentSequenceRule｜單據編碼規則主檔 (`document_sequence_rules`)

| 欄位 | 用途 |
|---|---|
| `moduleKey` | 業務模組鍵值主鍵，例如 `AP` (應付)、`AR` (應收)、`PO` (採購)、`QUO` (報價)、`VL` (估驗)、`CK` (票據)、`PRJ` (專案)、`SC` (分包)、`INV` (發票庫存)。 |
| `moduleName` | 業務單據中文名稱全銜。 |
| `prefix` | 單據編號業務前綴代碼（如 `AP`、`PO`、`QUO`、`CQ` 等）。 |
| `dateFormat` | 日期格式段（`YYYYMM` 西元年月份、`YYYY` 西元年份、`YYYYMMDD` 年月日、`NONE` 無日期段）。 |
| `delimiter` | 符號分隔符（預設為破折號 `-`，亦可設為無分隔符或底線 `_`）。 |
| `serialLength` | 流水號碼長度（2 碼、3 碼 `001`、4 碼 `0001`、6 碼 `000001`）。 |
| `resetFrequency` | 自動歸零重設週期（`MONTHLY` 每月歸零重設、`YEARLY` 每年歸零重設、`NEVER` 永久累計）。 |
| `description` | 單據用途說明。 |
| `updatedAt` | 規則最後維護時間戳記。 |

> **🛡️ 前綴全域唯一性鎖定與變更安全防線 (Prefix Conflict Prevention & Security Safeguard)**：
> 1. **全域唯一性校驗 (`validateDocumentPrefixConflict`)**：各業務模組前綴必須全域唯一（例如 `AP` 屬應付帳款，嚴禁 `AR` 或其他模組重疊使用）。系統在前端與後端雙層嚴格攔截，徹底杜絕單號跨表重疊與會計科目混淆。
> 2. **前綴變更平滑過渡原則**：若業務前綴變更（例如 `AP` 變更為 `PP`），歷史開立之單據（如 `AP-202603-001`）作為法定會計傳票**永久保留原樣、絕不竄改**；變更生效後新建立之單據自動以新前綴（`PP-202610-001`）第一號接續開單，保障法律與審計憑證完整性。
> 3. **格式強規範防呆**：強制 1~8 碼大寫英數字，禁止空格與破折號（分隔符由專用欄位 `delimiter` 定義），杜絕 SQL 注入與字元解析異常。

### DocumentSequence｜單據跳號計數器指針主表 (`document_sequences`)

| 欄位 | 用途 |
|---|---|
| `prefix` | 單據編號前綴及流水號分組鍵，例如當期 `AP-202610`、`PO-202610` 或歷史 `AP-202603`。 |
| `currentVal` | 該前綴已使用的最新流水號，透過資料庫交易與原子更新防重號。 |
| `updatedAt` | 流水號最近跳號、產號或校正時間戳記。 |

> **🎭 雙角色架構分流與單據產號六大核心原則 (Role-Differentiated Sequencing & DR Discipline)**：
> 1. **全自動循序配號 · 日常作業 100% 免手動設定**：日常同仁在任何模組（應付、採購、報價、估驗等）新增單據時，系統全自動依照模組規則與開單日期配發單號（例如 `AP-202610-001`）。使用者專注業務數據輸入，**完全無需、亦禁止手動指定或跳號**！
> 2. **業務主管視角 (Admin View) 極簡化**：業務管理員僅需設定公司單據代號、碼長、日期格式與分隔符，並即時查看下筆產號預覽。**全面隱藏底層資料庫計數器、SQL 診斷與 10 年歷史封存抽屜**，徹底去除無效技術雜訊。
> 3. **程式設計師視角 (Superadmin View) 深度治理**：提供「底層指針即時監控」、「全域單號智能巡檢自癒」、「歷史期別舊單匯入防撞審計」與「災難備份還原一致性保障」四大專屬工具，兼具底層掌控與一鍵切換 Admin 視角能力。
> 4. **歷史過往月份嚴格鎖定 (Historical Closed Lock & Migration Audit)**：過往月份單據業已入帳結算，屬法定不可竄改憑證，系統自動鎖定。在 Superadmin 歷史審計視圖中，提供外部舊資料匯入之最大單號參考，杜絕舊系統舊帳轉移時之主鍵重號衝突。
> 5. **次月預開單獨立整備機制 (Next-Month Reservation)**：針對跨月預備開單需求，系統獨立預備次月起號指針（如 `AP-202611-001`），開立次月單據時自動啟用獨立計數器，絕不干擾當月作業。
> 6. **災難復原與備份還原全域指針重置 (Post-Restore Re-seed Protocol)**：當系統自 SQL Dump、SQLite Binary 或年度快照還原時，Superadmin 可執行 `reseedDocumentSequences()` 一鍵重新掃描全庫實體單據主表，將計數器強制對齊至真實最大流水號，**100% 杜絕資料庫還原後開立新單撞號之隱患**！各業務主表（`purchase_orders.poNumber`, `accounts_payable.apNumber`, `valuations.valuationNumber`, `quotations.quoteNumber`, `receipts.receiptNumber`, `client_billing_records.billNumber`, `subcontracts.subcontractCode`）均標配 `UNIQUE NOT NULL` 物理鐵壁。

### 🛡️ 全系統欄位重複性審核與既有欄位重用對照總表 (Field Deduplication & Reuse Audit)

為確保單一真實來源（SSoT）並杜絕「同義不同名」或「功能重疊之冗餘欄位」，全系統資料庫經全面盤點與審核後，強制執行以下**欄位整併與既有欄位重用規範**：

| 模組／資料表 | 原先潛在重複或雙重定義欄位 | 審核後唯一採用標準欄位 (SSoT) | 審核決策與既有欄位重用說明 |
|---|---|---|---|
| **User (`users`)** | `name` vs `fullName` | **`fullName`** | 統一使用 `fullName` 儲存同仁真實中文全名，廢除 `name` 別名，避免與 `username`（登入帳號）混淆。 |
| **User (`users`)** | `deleteStage` vs `isDeleted` vs `isGhost` | **`deleteStage`** + **`status`** | 以 `deleteStage`（`ACTIVE` 正常在職、`PENDING_DELETE` 7日待刪除回收站、`ARCHIVED` 深度封存區）完整涵蓋軟刪除與幽靈封存三態，進入非 `ACTIVE` 時自動同步 `status = 'DISABLED'`，**不另設冗餘之 `isDeleted` 或 `isGhost` 欄位**。 |
| **User (`users`)** | `groupId` vs `groupIds` | **`groupIds`**（主）+ **`groupId`**（索引同步） | `groupIds` 為多重業務群組 JSON 陣列（PBAC 聯集計算來源）；`groupId` 固定自動同步為 `groupIds[0]` 作為主群組快速索引與向下相容欄位，不另建中介關聯表。 |
| **權限角色模型** | `Role`、`UserCompanyAccess` vs `UserGroup`、`GroupModulePermission` | **`user_groups`** + **`group_module_permissions`** + **`users.allowedCompanies`** | 舊版 `Role` 與 `UserCompanyAccess` 已由「三層身分 (`users.role`) ＋ 跨法人授權陣列 (`users.allowedCompanies`) ＋ 業務群組 (`user_groups`) ＋ 13大模組權限矩陣 (`group_module_permissions`)」完全取代，**廢除舊表避免權限雙軌衝突**。 |
| **群組匯出權限** | `user_groups.canExport` vs `group_module_permissions.canExport` | **兩者分層協同（非重複）** | `user_groups.canExport` 為「群組建立與快速套用之預設匯出總開關」；`group_module_permissions.canExport` 為「13 大模組個別細粒度匯出權限開關（PBAC 實質攔截依據）」。 |
| **AuditLog (`audit_logs`)** | `userId` vs `performedBy`；`targetTable` vs `tableName`；`targetId` vs `recordId`；`beforeJson`/`afterJson` vs `maskedPayload` | **`userId`、`userName`、`action`、`targetTable`、`targetId`、`beforeJson`、`afterJson`** | **全面重用既有 `audit_logs` 欄位**，廢除憲法草案重複定義之 `performedBy`、`tableName`、`recordId`、`maskedPayload`：`userId` 存操作者權限身分中文名稱、`userName` 存操作者姓名、`targetTable` 存模組中文名稱、`targetId` 存目標對象中文名稱、`beforeJson`/`afterJson` 僅記錄有實際修改之欄位純中文差異對照。 |
| **SystemConfig (`system_configs`)** | `createdBy` vs `updatedBy` | **`updatedBy`** + **`description`** | 系統參數為預設種子初始化後由授權管理員動態調校，直接重用 `updatedBy` 記錄最近修改參數之管理員姓名，並增補 `description` 儲存參數中文用途說明，不另設冗餘之 `createdBy`。 |
| **Project (`projects`)** | `name` vs `contractName` / `internalName`；`contractAmount` vs `managementContractAmount` | **`name`**、**`contractAmount`**、**`budgetAmount`** | 實體 SQLite 主表統一使用 `name`（專案工程全銜）與 `contractAmount`（合約總額）、`budgetAmount`（核定預算總額），不重複切分多欄造成統計分歧。 |
| **軟體程式設定 vs 公司法規設定 vs 管理工具** | `app_configs` vs `system_configs`；`COMPANY`、`USERS`、`MINI_APPS`、`ROADMAP` 分散選單 | **`SystemHubWorkspace` (五合一系統管理中樞)**：<br>• `system_configs` / `companies` (Tab 1 營運基本資料)<br>• `users` / `user_groups` (Tab 2 帳號與權限)<br>• `app_configs` (Tab 3 軟體程式設定)<br>• 小程式庫 (Tab 4 常用小程式庫：含全國 414 家金融機構速查)<br>• 藍圖與規約 (Tab 5 藍圖總綱) | **【五合一系統中樞與 9+1 左側選單大整併】**<br>1. **左側選單減負至 9+1**：左側垂直選單由 16 項精簡為「9 大業務常用模組（營運儀表 ➔ 案場 ➔ 聯絡明細 ➔ 報價 ➔ 進貨 ➔ 估驗 ➔ 財務 ➔ 保險箱 ➔ 戰情）」＋「1 個底層系統中樞 (`SETTINGS`)」，採視覺分隔線清晰隔離。<br>2. **五合一分頁授權**：將管理項全數整合至 `SystemHubWorkspace`，依角色 (Superadmin / BOSS / Admin / User) 自動過濾 Tabs。<br>3. **業務流程去裝飾化回歸實戰**：全面卸除頂部「業務流程」按鈕與彈窗，儀表板僅保留俐落的 1~7 節點快速穿透卡片，教育訓練規劃為未來專屬獨立模組。 |

---

### AppConfig｜軟體程式設定 (`app_configs`)

> **架構定位**：**【Superadmin 唯一專屬權限】**。專門設定「這個程式軟體本身」的系統層級資訊，與任何客戶公司的具體營運事務完全解耦。Admin 與一般同仁登入後連此選單與設定資料皆不可見。

| 欄位 | 用途 |
|---|---|
| `id` | 軟體設定識別碼（如 `APP-CFG-01`）。 |
| `configKey` | 程式設定唯一鍵名：<br>• `APP_BRAND_NAME`：軟體品牌主名稱（如「田頭」，即時同步至頂欄與系統各處）。<br>• `APP_SUB_TITLE`：軟體副標題／產品代號（如「營造工程管理雲」）。<br>• `APP_VERSION`：系統版本號標記（如「v2.5.0-PRO」）。<br>• `APP_HTML_TITLE`：瀏覽器分頁標題（如「客製化營造工程 ERP 系統」）。<br>• `APP_WELCOME_BANNER`：儀表板首頁歡迎標語與公告文字。<br>• `APP_FOOTER_COPYRIGHT`：系統頁腳版權宣告字串。<br>• `APP_GLOBAL_ANNOUNCEMENT`：頂欄全域緊急公告／維護廣播跑馬燈字串。<br>• `APP_ANNOUNCEMENT_ENABLED`：全域緊急公告啟用開關（`BOOLEAN`）。<br>• `APP_ENABLED_MODULES`：全系統開放業務模組授權清單（`JSON` 陣列，控制哪些模組對全系統開放）。<br>• `APP_MAINTENANCE_MODE`：全系統維護模式／唯讀鎖定開關（`BOOLEAN`）。<br>• `APP_LOGO_MODE`：標誌顯示模式（`TEXT` 純文字 / `DEFAULT` 預設圖標 / `CUSTOM` 自訂圖示）。<br>• `APP_LOGO_URL`：自訂標誌圖片或圖示 URL（選填）。<br>• `APP_CUSTOMER_BILLING_MODE`：對外客戶請款／對帳明細表權限流程模式（`FINANCE_ONLY` 會計統一處理 / `PROJECT_FIRST_HANDOFF` 工務對客明細送審 ➔ 會計立帳決定開票 / `PROJECT_AND_FINANCE` 雙軌各自調用）。<br>• `APP_TEST_SANDBOX_PUBLIC`：開發中「測試區 (`TEST_SANDBOX`)」對全體帳號開放開關（`BOOLEAN`，預設 `'false'`；**僅限 `Superadmin` 可切換控制**。關閉時僅 `Superadmin` 本人可見；開啟時全體啟用帳號可進入唯讀測試區進行跨角色權限驗證）。<br>• `APP_FACTORY_CLEAN_MODE`：乾淨原廠狀態鎖（`BOOLEAN`，預設 `'false'`；執行 `resetToCleanFactoryState()` 一鍵清空全部業務與使用者測試資料時自動設為 `'true'`，完整保留程式設計師系統設定 `app_configs`／`system_configs`／`Superadmin` 帳密／標準群組與編碼規則，並攔截啟動自動補種子邏輯；執行 `resetToSeedData()` 時回復為 `'false'`）。<br>• `APP_TIANTAO_1112_ENTITIES_APPLIED`：測試用公司 11-12 月營運法人單次初始化旗標（`STRING`：`'true'` 已寫入 / `'SKIPPED'` 示範種子或潔淨原廠模式不自動補寫，避免覆寫使用者後續編修或原廠重置狀態）。<br>• `APP_TIANTAO_PARTNERS_APPLIED`：正式「廠商及客戶」連絡明細名冊單次初始化旗標（`STRING`：`'true'` 已寫入 / `'SKIPPED'` 示範種子或潔淨原廠模式不自動補寫，避免覆寫使用者編修或原廠重置狀態）。<br>• `APP_TIANTAO_PARTNERS_1217_V2`：1217 查核版專業分類（17×70）與 576 筆合作廠商清冊單次重建旗標（`STRING`：`'true'` / `'SKIPPED'`）。<br>• `APP_TIANTAO_PARTNERS_ADD_89291255`：補建金大祥鋼鐵（`89291255`）與鈺山鋼鐵（`22538700`）關聯企業單次旗標（`STRING`）。<br>• `APP_TIANTAO_CUSTOMERS_IMPORT_V1`：業主客戶名冊單次導入旗標（新建 428 筆純業主，其中疑問項目 230 筆嚴格採原始資料；14 筆重疊合作廠商原地升級 `BOTH` 雙重身分）。<br>• `APP_PARTNER_PAY_METHOD_UNSPECIFIED_V1`：單次安全修正旗標，將先前自動預設寫入 `TRANSFER` 且無銀行帳號、無付款備註、無人工新增／修改紀錄的夥伴改回 `UNSPECIFIED`（未指定），完整保留使用者已編輯或已填寫之付款設定。 |
| `configValue` | 設定值，以純文字保存並依 `valueType` 解析。 |
| `description` | 軟體設定項目中文用途說明。 |
| `valueType` | 數值型別：`STRING`、`NUMBER`、`BOOLEAN`、`JSON`。 |
| `isDeleted` | 軟刪除標記（預設 `0`）。 |
| `version` | 樂觀鎖版本號（預設 `1`，更新自動 `+1`）。 |
| `updatedBy` | 最近修改設定之 Superadmin 姓名（如「黃副總經理」）。 |
| `createdAt`、`updatedAt` | 建立及最近更新日期時間。 |

---

### TaiwanPostalCity｜臺灣縣市主表 (`taiwan_postal_cities`)

> **架構定位**：臺灣行政區郵遞區號母子關聯主表（縣市層級 SSoT）。將「縣市」抽離為獨立母表後，若未來行政區升格或更名（例如「臺北縣 ➔ 新北市」），僅需修改母表 `cityName` 並保留歷史別名於 `aliases`，所有子表鄉鎮與跨模組檢索即自動連動，不需逐筆人工更正；歷史已過帳單據文字快照則維持原樣不被竄改。

| 欄位 | 用途 |
|---|---|
| `id` | 縣市主鍵識別碼（如 `CITY-01`）。 |
| `cityName` | 現行標準縣市名稱（`UNIQUE NOT NULL`，如 `臺北市`、`新北市`）。 |
| `aliases` | 歷史舊稱／異體字別名 JSON 陣列（如 `["臺北縣","台北縣","台北市"]`）。 |
| `isActive` | 啟用狀態（`1` 啟用 / `0` 停用，預設 `1`）。 |
| `note` | 縣市升格或更名備註。 |
| `sortOrder` | 縣市排序權重（預設依臺灣郵遞區號北至南區段排列）。 |
| `updatedAt` | 最近更新日期時間。 |

### TaiwanPostalCode｜臺灣鄉鎮市區郵遞區號表 (`taiwan_postal_codes`)

> **架構定位**：全國 368 鄉鎮市區郵遞區號子表（郵局牆上分區表）。透過 `cityId` 外鍵關聯 `taiwan_postal_cities.id`，前端選單與目錄一律依 **`postalCode` 數值由小到大升冪排列**（即使刪除行政區後重新新增，仍自動回歸正確郵遞區號順序）。

| 欄位 | 用途 |
|---|---|
| `id` | 郵遞區號項目主鍵（如 `POST-001`）。 |
| `cityId` | 外鍵關聯 `taiwan_postal_cities.id`，隨母表縣市更名自動連動更新 `city`。 |
| `city` | 縣市名稱快照／同步欄位（供單表快速查詢與向下相容）。 |
| `district` | 鄉鎮市區名稱（如 `中正區`）。 |
| `postalCode` | 中華郵政 3 碼標準郵遞區號（如 `100`、`220`）。 |
| `isActive` | 啟用狀態（`1` 現行有效 / `0` 停用或已裁撤，預設 `1`）。 |
| `aliases` | 行政區舊稱或別名 JSON 陣列。 |
| `replacedByCity` | 若改制整併，對應之新縣市名稱。 |
| `replacedByDistrict` | 若改制整併，對應之新鄉鎮市區名稱。 |
| `note` | 備註說明。 |
| `sortOrder` | 補助排序權重。 |
| `updatedAt` | 最近更新日期時間。 |

---

### SystemConfig｜營運法規與內控參數 (`system_configs`)

> **架構定位**：**【Admin 營運法規中樞】**。專門設定與公司業務經營、政府各項法規、工程合約慣例相關之參數。由 Admin 於「基本資料 (SETTINGS)」中自主維護，法令變更時隨改隨生效，絕不需求助 Superadmin 更改程式碼。

| 欄位 | 用途 |
|---|---|
| `id` | 參數資料列識別碼（如 `CFG-01`）。 |
| `configKey` | 參數唯一鍵名，依業務分為四大分類：<br>**【一、法定稅制與健保勞動規章】**：<br>• `TAX_RATE`：法定營業稅率（預設 5%，支持小數 `0.05` 或百分比 `5` 動態正規化讀取）。<br>• `FIN_TAX_TOLERANCE`：發票稅額尾差容許值（新台幣元，預設 5 元）。<br>• `NHI_RATE`：二代健保補充保費法定扣繳費率（預設 2.11%）。<br>• `MINIMUM_WAGE`：法定最低基本工資（預設 28,590 元 / 時薪 190 元，供人事薪資、勞健保底線與未來法規調整預備）。<br>• `STAMP_DUTY_RATE`：法定印花稅率（預設 0.1% 或 0.4%）。<br>**【二、工程合約與財務出納內控慣例】**：<br>• `DEFAULT_RETENTION_RATE`：工程估驗預設保留款扣留比例（預設 5% 或 10%）。<br>• `PROJECT_LOCK_MODE`：案場超支預算防呆模式（`STRICT` 嚴格阻擋 / `WARN` 警示放行）。<br>• `DEFAULT_PAYMENT_TERMS_DAYS` / `PAYMENT_TERM_DAYS`：預設付款與請款票期天數（支援輸入天數，或開關切換為 `0` / `DISABLED` 關閉票期，代表「無票期 · 即期付款 / 現金電匯」）。<br>• `PAYMENT_SCHEDULE_DAYS`：預設每月固定開票／付款日規則（多日以逗號分隔，預設 `7,17,27`，作為系統全域預設供法人與銀行專戶繼承覆寫）。<br>• `BOSS_ACCOUNT_INVOICE_POLICY`：有發票單據是否允許老闆私帳代墊政策（`STRICT_INVOICE_MATCH` 嚴格防呆：有發票禁止選老闆私帳 / `ALLOW_BOSS_ADVANCE` 特例代墊：會計或出納可勾選特例以老闆私帳墊付並轉股東往來）。<br>• `DEFAULT_WARRANTY_MONTHS` / `WARRANTY_MONTHS`：預設工程合約保固期（月數，預設 12 個月）。 |
| `configValue` | 參數值，以字串保存並依 `valueType` 轉換。 |
| `description` | 參數中文名稱與用途說明（供基本資料控制台與純中文審計日誌直接顯示）。 |
| `valueType` | 值型別：`STRING`、`NUMBER`、`BOOLEAN`、`JSON`。 |
| `validFrom` | 參數生效起始日期。 |
| `validTo` | 參數生效結束日期（選填，支援歷史時點查詢）。 |
| `isDeleted` | 軟刪除標記（預設 `0`）。 |
| `version` | 樂觀鎖版本號（預設 `1`，每次更新自動 `+1`）。 |
| `updatedBy` | 最近更新此參數之 Admin 姓名快照。 |
| `createdAt`、`updatedAt` | 建立及最近更新日期時間。 |

---

### RegulatorySchedule｜營運法規未來預約生效排程 (`regulatory_schedules`)

> **架構定位**：**【法規公布預先輸入 · 時間到達自動無痛平滑切換】**。專門解決政府法規（如基本工資由 28,590 調整至新版、二代健保費率調整）皆事先公告、於未來指定時點（如 2027/01/01 00:00）才正式施行的痛點。Admin 接獲消息可提前登錄排程，系統時間到達自動生效，完全無需管理人員於當天凌晨手動熬夜修改！

| 欄位 | 用途 |
|---|---|
| `id` | 排程識別碼（如 `SCH-REG-20270101-01`）。 |
| `configKey` | 目標參數唯一鍵名（如 `MINIMUM_WAGE`、`NHI_RATE`、`TAX_RATE`、`DEFAULT_RETENTION_RATE`）。 |
| `configLabel` | 目標參數中文顯示名稱快照（與現行 SQLite 欄位一致）。 |
| `scheduledValue` | 預約生效之新設定值（如 `29500`、`2.5%`）。 |
| `effectiveDate` | 預定實施生效日期／時間戳記（如 `2027-01-01` 或 `YYYY-MM-DD HH:mm:ss`）。 |
| `status` | 排程執行狀態（預設 `SCHEDULED`）：<br>• `SCHEDULED`：已預約，等待實施時間到達。<br>• `APPLIED`：已到達生效時間，系統已自動無痛切換過帳。<br>• `CANCELLED`：因政令取消或人工作廢。 |
| `createdBy` | 排程建立者 Admin 姓名快照。 |
| `createdAt` | 排程建立時間。 |
| `appliedAt` | 系統自動套用生效之實際執行時間戳記（未生效為 `NULL`）。 |
| `notes` | 法規排程緣由與備註說明（如「依勞動部公告 2027/01/01 起實施新最低基本工資調漲」）。 |

### AuditLog｜全域安全審計日誌 (`audit_logs`)

> **審核整併說明**：已將原第零章 `AuditLog` 與憲法草案 `PaaS 加密審計契約` 整併為單一實體表 `audit_logs`。全面重用既有欄位儲存**「純中文、無系統代號、僅記錄實際修改差異（Before ➔ After）」**之高可讀性日誌，不另新增 `tableName`、`recordId`、`performedBy`、`maskedPayload` 等重複欄位。

| 欄位 | 用途 |
|---|---|
| `id` | 審計紀錄識別碼（如 `LOG-1712345678-123`）。 |
| `userId` | **【重用既有欄位】** 執行操作者之權限身分中文名稱（如 `最高管理者`、`系統管理員`、`一般同仁`，不顯示英文代號）。 |
| `userName` | 操作者真實中文姓名快照（如 `黃副總經理`、`陳資訊主任`）。 |
| `action` | 純中文操作事件類型（如 `登入系統`、`切換身分`、`新增資料`、`修改資料`、`重設密碼`、`個人密碼變更`、`移入回收站`、`復原帳號`、`移入封存區`、`終極救回帳號`、`永久物理清除`、`單據過帳`）。 |
| `targetTable` | **【重用既有欄位】** 被操作的業務模組中文名稱（如 `同仁帳號`、`權限群組`、`集團與公司設定`、`系統參數`、`專案主檔`、`採購單`、`估驗計價單`）。 |
| `targetId` | **【重用既有欄位】** 被操作對象之中文識別名稱（如同仁姓名 `王採購專員`、群組名稱 `採購發包組`、參數名稱 `法定營業稅率`，絕不顯示內部 ID 代碼）。 |
| `beforeJson` | **【僅記錄修改差異】** 修改前之欄位中文鍵值 JSON（僅包含本次實際發生異動的欄位，未修改欄位一律不寫入；新增或登入時為 `NULL`）。 |
| `afterJson` | **【僅記錄修改差異】** 修改後之欄位中文鍵值 JSON（與 `beforeJson` 一對一精準對應，呈現「修改前 ➔ 修改後」純中文差異）。 |
| `ipAddress` | 操作來源環境描述或內網位置（如 `公司內網`、`工地內網`）。 |
| `createdAt` | 審計事件發生時間戳記（`YYYY-MM-DD HH:mm:ss`）。 |

### SysReportSnapshot｜PaaS 全域報表快照

| 欄位 | 用途 |
|---|---|
| `id` | 快照識別碼。 |
| `reportType` | 報表類型。 |
| `periodYear`、`periodMonth` | 快照所屬年度及月份。 |
| `dimension` | 報表維度，如單一專案或集團總覽。 |
| `isDirty` | 髒標記；資料異動後需重算。 |
| `lastGeneratedAt` | 最近產製時間。 |
| `vaultFileId` | 歷史報表檔案在 Vault 的 ID。 |
| `requestedBy` | 發起產製的使用者 ID。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### AnnualArchiveSnapshot｜年度唯讀封存快照 (`annual_archive_snapshots`)

> **架構定位**：每年底系統結算後產出之獨立 SQLite 唯讀封存切片（如 `ERP_ARCHIVE_2025.sqlite`）。平時主庫保留完整資料，此快照檔案供：① 免啟動主系統之靜態離線查閱；② 新機遷移選擇性載入指定年份；③ 災難復原基底。

| 欄位 | 用途 |
|---|---|
| `id` | 封存紀錄識別碼 (UUID)。 |
| `archiveYear` | 封存之所屬西元年份（例如 `2025`）。 |
| `archiveFileName` | 封存檔案實體名稱（例如 `ERP_ARCHIVE_2025.sqlite`）。 |
| `relativePath` | 檔案存放相對路徑（例如 `archives/ERP_ARCHIVE_2025.sqlite`）。 |
| `recordCount` | 該年度封存之資料總列數（涵蓋案場、單據、發票、支票等）。 |
| `fileSizeBytes` | 封存檔案實體大小（位元組）。 |
| `fileHash` | SHA-256 雜湊碼指紋，用於去重與防止離線檔案遭受竄改。 |
| `isSealed` | 唯讀鎖死標記（固定為 `1`，表示歷史死資料，禁止任何寫入）。 |
| `sealedAt` | 封存鎖死建立完成時間戳記（毫秒級 ISO-8601）。 |
| `sealedBy` | 執行封存授權操作之最高管理員 ID。 |
| `description` | 封存備註說明（如「2025 年度完工驗收與已結算單據封存」）。 |

> **🏛️ 基本資料中樞「資料庫安全與歸檔備份」實體化渲染規範 (Database Hub UI Full Embedding)**：
> - 基本資料營運法規中樞之「資料庫安全與歸檔備份」分頁，**嚴格禁止僅放空按鈕或空跳轉卡片**！
> - 該分頁必須直接內嵌實體渲染以下三大區塊：
>   1. **全系統 12 大模組即時健康度與資料量看板**：動態列出專案、商業夥伴、報價、採購單、估驗計價、財務會計、系統參數各表即時資料筆數與儲存水位。
>   2. **歷年唯讀封存快照實體清冊 (Annual Archives Registry)**：完整列出 2010～2026 年（及後續各年）之封存快照紀錄（年度、檔名、封存時間、記錄總筆數、SHA-256 指紋、狀態「已鎖定封存」、一鍵檢視與獨立下載）。
>   3. **模組化時段選擇性備份面板 (Time-Filtered Modular Backup)**：支援勾選模組，並提供「全部歷史 / 指定單一年份 / 自訂日期區間」時段過濾，匯出獨立 `.json` 備份包，並支援冪等狀態機還原。

### 全系統通用實體規範：三柱版本與毫秒時間戳記 (Idempotent Standard)

全系統所有資料表（含單據、主檔、明細）除自身業務欄位外，**強制標配以下底層欄位**：
1. `id`：全域唯一主鍵（UUID v4 或毫秒業務流水碼，如 `TX-20261005095200-832-A1`）。
   - **實體身分獨立防衝突**：同一毫秒內產生的兩筆同額支出（如兩筆 5,000 元），其 `id` 絕對不同，系統視為合法獨立實體，絕不誤判或誤刪。
2. `version`：整數版次號（樂觀鎖，初始為 1，每次更新累加 +1）。
3. `createdAt`：毫秒級時間戳記（ISO-8601，如 `2026-10-05T09:52:00.832Z`）。
4. `updatedAt`：毫秒級最後更新時間戳記。
5. **資料庫還原狀態機判定**：
   - `id` 不存在 ➔ `INSERT` 新增。
   - `id` 已存在且備份檔 `version == 主庫 version` ➔ `SKIP` 跳過不重複寫入。
   - `id` 已存在且備份檔 `version > 主庫 version` ➔ `UPDATE` 覆蓋更新（修正版）。
   - `id` 已存在且備份檔 `version < 主庫 version` ➔ `IGNORE` 略過（主庫資料更新）。

### 憲法 FileUploadMetaSchema｜附件上傳驗證輸入（非持久化模型）

| 欄位 | 用途 |
|---|---|
| `originalName` | 上傳原始檔名。 |
| `mimeType` | 上傳檔案 MIME 類型，用於影像壓縮判斷。 |
| `sizeBytes` | 檔案大小；API 範本限制 50 MB。 |
| `targetTable` | 附件關聯目標模型名稱。 |
| `targetId` | 附件關聯目標資料列 ID。 |
| `requiresWebpCompression` | 驗證後依影像類型計算出的轉檔旗標；不是 SystemFile 欄位。 |

### ExampleTransactionDocument｜交易單據共用範本

| 欄位 | 用途 |
|---|---|
| `id` | 單據識別碼。 |
| `documentCode` | 由跳號引擎產生的單據編號。 |
| `status` | 單據狀態，如草稿、簽核、過帳、作廢。 |
| `companyId` | 單據歸屬法人。 |
| `isIntercompany` | 集團內部交易標記，供合併報表沖銷。 |
| `currency` | 單據幣別，預設新台幣。 |
| `netAmount` | 未稅金額。 |
| `taxAmount` | 稅額。 |
| `totalAmount` | 單據總金額。 |
| `discountAmount` | 折讓額；以正數保存並由公式扣除。 |
| `retentionDeductionAmount` | 本期扣留保留款；以正數保存並依交易公式處理。 |
| `postedTaxRate` | 過帳時稅率快照，避免參數變更改寫舊單。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdBy` | 建立者 ID。 |
| `onBehalfOf` | 代理操作所代表的使用者 ID。 |
| `updatedBy` | 最近更新者 ID。 |
| `createdAt` | 建立時間。 |
| `updatedAt` | 最近更新時間。 |

### ExamplePurchaseOrder｜憲法示範採購單

這是全域憲法中的示範交易模型，不等同採購模組的 `PurchaseOrder` Schema；欄位命名與用途應作為共用單據範本參考。

| 欄位 | 用途 |
|---|---|
| `id` | 範例採購單識別碼。 |
| `poNumber` | 採購單編號。 |
| `companyId`、`projectId`、`vendorId` | 法人、專案及供應商識別。 |
| `netAmount`、`taxAmount`、`totalAmount` | 未稅額、稅額及總額。 |
| `discountAmount`、`retentionDeductionAmount` | 折讓及本期保留款扣留額，以正數存放並由公式扣減。 |
| `postedTaxRate` | 過帳時稅率快照。 |
| `counterpartyNameSnapshot`、`counterpartyTaxIdSnapshot` | 過帳時對手方名稱及統編快照。 |
| `projectNameSnapshot` | 過帳時專案名稱快照。 |
| `status` | 草稿、已過帳或作廢狀態。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdBy`、`updatedBy` | 建立及最近更新者。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

全域參數字典中列出的鍵名（屬於 `configKey` 值，不是額外欄位）：`TAX_RATE`（法定營業稅率）、`FIN_TAX_TOLERANCE`（營業稅容差）、`DEFAULT_RETENTION_RATE`（預設保留款率）、`NHI_RATE`（健保費率）、`STAMP_DUTY_CONTRACT_RATE`（承攬契據稅率）、`STAMP_DUTY_ASSET_SALE`（動產買賣契據稅額）、`STAMP_DUTY_RECEIPT`（銀錢收據稅率）、`TRASH_RETENTION_DAYS`（附件垃圾桶保留天數）、`PROJECT_LOCK_MODE`（專案鎖定模式）、`VALUATION_ATTACHMENT_MODE`（估驗附件要求模式）、`MAINTENANCE_MODE`（系統維護模式）。

## 核心架構與資安防禦

### Company｜公司法人與集團實體 (`companies`)

> 支援「集團母體（GROUP）＋子公司法人（CORPORATION）＋老闆私人資金帳戶（PERSONAL）」之母子樹狀架構。
> **個人實體規則：** 
> - 用於內部股東借貸、墊款調度與損益核算。
> - **身分驗證防呆**：個人實體驗證台灣身分證字號（`nationalId`，首字大寫英文字母＋9 碼數字，含縣市碼加權模數 10 防呆檢核）。
> - **欄位自動收折**：個人實體自動收折免填公司法人專屬欄位（統編 `taxId`、工商登記地址 `registeredAddress`、通訊聯絡地址 `contactAddress`、登記資本額 `capitalAmount`、法人代表 `representative` 等）。

| 欄位 | 用途 |
|---|---|
| `id` | 法人／實體識別碼（主鍵）。 |
| `companyCode` | 主體代碼，例如集團 `GRP-01`、公司 `COMP-01`、老闆帳號 `BOSS-01`。 |
| `name` | 主體完整名稱，例如「潤泰營造工程股份有限公司」或「林董事長私人資金帳戶」。 |
| `shortName` | 顯示簡稱，供選單與報表抬頭使用，如「潤泰營造」、「林董」。 |
| `entityType` | 主體類型：`GROUP`（集團母體）、`CORPORATION`（公司法人）、`PERSONAL`（個人實體／老闆私帳）。 |
| `parentId` | 上層母體／所屬集團 ID；拉取集團資料時自動合併彙總其名下所有公司與個人實體。 |
| `taxId` | 法人統一編號（8 碼加權邏輯檢核，採財政部 112/4/1 新版除以 5 整除規則，相容舊制 10 整除與第 7 碼為 7 雙重校驗，公司法人必填；**個人實體免填**）。 |
| `nationalId` | 個人身分證字號（首字大寫英文字母＋9 碼數字加權模數檢核；**個人實體專用，公司法人免填**）。 |
| `representative` | 負責人／法定代表人（重要人物，如董事長姓名；個人實體免填）。 |
| `keyPersonnel` | 公司架構重要人物清單 JSON（如 `[{"title":"董事長","name":"林大巨","phone":"0910-123456"},{"title":"總經理","name":"陳建華","phone":"0920-654321"}]`）。 |
| `documentPrefix` | 表單編號前綴（如 `RT-`、`BOSS-`），供後續採購、估驗、借貸跳號使用。 |
| `paymentScheduleDays` | 本法人公司預設每月固定開票／付款日規則（如 `7,17,27`；留空則繼承系統中樞 `PAYMENT_SCHEDULE_DAYS`，下層銀行專戶可再個別覆寫）。 |
| `phones` | 動態電話列表 JSON（支援多筆區別，如 `[{"type":"市話","number":"02-27001234"},{"type":"傳真","number":"02-27005678"},{"type":"工務專線","number":"0910-123456"}]`）。 |
| `email` | 官方對外電子郵件（具備格式檢核）。個人實體選填。 |
| `registeredAddress` | 公司工商登記地址。個人實體免填。 |
| `contactAddress` | 通訊聯絡／工務總部地址。個人實體免填。 |
| `capitalAmount` | 登記資本額（新台幣，純正數）。個人實體免填。 |
| `baseCurrency` | 法人本位幣，預設新台幣（TWD）。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本，防止並行覆寫。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### User｜使用者帳號主檔 (`users`)

> **欄位審核重點**：
> - 統一採用 **`fullName`** 作為使用者姓名欄位（廢除重複的 `name` 寫法）。
> - 統一採用 **`deleteStage`**（`ACTIVE` / `PENDING_DELETE` / `ARCHIVED`）搭配 **`status`**（`ACTIVE` / `DISABLED`）控管帳號三階段刪除與停權生命週期，**不重複設置 `isDeleted` 或 `isGhost`**，確保狀態機唯一且無衝突。

| 欄位 | 用途 |
|---|---|
| `id` | 使用者唯一識別碼（如 `USR-001`）。 |
| `username` | 登入帳號名稱（唯一不重複）。 |
| `fullName` | **【唯一標準欄位】** 使用者真實中文全名（供單據經辦快照與純中文審計日誌顯示）。 |
| `title` | 職務職稱，如「工務主任」、「財務會計處副理」。 |
| `email` | 登入或公務聯絡 Email。 |
| `passwordHash` | 密碼雜湊或加密字串。 |
| `isPasswordReset` | 是否為管理員重設後之初始預設密碼標記（`0` 或 `1`）。 |
| `role` | 四層式企業治理身分架構：`SUPERADMIN`（系統最高架構師 / 程式設計者，極致隱身）、`BOSS`（企業最高統裁 / 集團董事長，金身護體）、`ADMIN`（系統管理員 / 各部門主管）、`USER`（業務群組同仁）。 |
| `canManageUsers` | **【Superadmin 與 BOSS 特許帳號管理專人授權】** 是否開放此特定 Admin 進入帳號管理模組，並具備同仁帳號維護與重設他人密碼之專人權限（預設 `0`；未獲授權者選單完全隱藏）。 |
| `canManageSystemConfigs` | **【Superadmin 與 BOSS 特許核心授權】** 是否開放此特定 Admin 帳號修改全域核心參數（預設 `0`）。 |
| `canManageAdmins` | **【Superadmin 與 BOSS 特許同階管理授權】** 是否開放此特定 Admin 帳號新增、編輯、重設密碼與停用/刪除同階 Admin 帳號（預設 `0`）。 |
| `canManageAllCompanies` | **【Superadmin 與 BOSS 特許全集團跨法人管理授權】** 是否開放此特定 Admin 帳號具備跨所有法人管理與存取之權力（預設 `0`；未獲授權之 Admin 僅能存取 `allowedCompanies` 內之法人）。 |
| `groupId` | 主要業務權限群組代碼（對應 `user_groups.id`，自動同步為 `groupIds[0]` 供快速索引與向下相容）。 |
| `groupIds` | **【多重群組主欄位】** 多重業務權限群組矩陣 JSON（例如 `["GRP-ENG","GRP-PROC"]`，採 PBAC 權限聯集計算）。 |
| `companyGroupAssignments` | **【跨法人業務授權矩陣】** 跨法人獨立分權指派 JSON 陣列（`CompanyGroupAssignment[]`，格式為 `[{"companyId":"COMP-01","groupIds":["GRP-ACC"]},{"companyId":"COMP-02","groupIds":["GRP-PROC"]}]`）。支援依據不同法人公司獨立指派業務模組群組（例如：員工 A 在大巨管財務、在宏達管採購），徹底打破傳統跨公司權限統包限制。 |
| `allowedCompanies` | **【取代 UserCompanyAccess】** 授權可切換與操作之營運法人 ID 清單 JSON（例如 `["COMP-01","COMP-02"]`）。 |
| `defaultCompanyId` | 預設登入進入之營運法人 ID。 |
| `status` | 帳號啟用狀態：`ACTIVE`（正常啟用）、`DISABLED`（停用凍結，立即攔截所有模組操作）。 |
| `lastLoginAt` | 最近一次登入或切換進入系統之時間戳記。 |
| `deleteStage` | **【取代傳統 isDeleted / isGhost】** 帳號刪除生命週期三態：`ACTIVE`（正常在職主檔）、`PENDING_DELETE`（第一階段：7日待刪除冷卻回收站）、`ARCHIVED`（第二階段：Superadmin 深度封存區）。 |
| `stageDeletedAt` | 進入冷卻期或封存狀態之時間戳記 (ISO-8601)。 |
| `purgeDueAt` | 7 天冷卻期預計屆滿截止時間 (ISO-8601)。 |
| `deletedBy` | 執行第一階段刪除或移交封存之操作人員中文姓名。 |
| `stageNotes` | 刪除或封存之事由備註說明。 |
| `version` | 樂觀鎖版本號（預設 `1`）。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

> **規格預留擴充欄位（目前由前端 Session 與群組權限承載，不重複建欄）：** `employeeId`（員工編號，目前與 `id`/`username` 共用）、`tokenVersion`、`maxConcurrentSessions`、`allowedIpRanges`、`dailyExportLimit`（由群組與模組 `canExport` 控管）、`resignedAt`/`reinstatedAt`（由 `stageDeletedAt` 與審計日誌承載）、`delegateToId`/`delegateScope`/`delegateFrom`/`delegateUntil`。

> **四層企業治理架構與特許核心設定規則（憲法補充）：**
> 1. **Superadmin 極致隱身防護 (Stealth Mode)**：系統最高架構師（程式設計者）帳號具備極致隱身防護。**除非 Superadmin 本人登入，否則在所有同仁清單、身分切換器選單、總人數統計卡片與 KPI 看板中 100% 完全隱形隱身**（就當沒有這個人）。架構師切換為其他身分時，可點擊頂部版本標籤 (`v2.5.0-PRO`) 輸入驗證碼安全回歸。
> 2. **企業最高統裁 (BOSS) 金身護體與行政授權下放**：
>    - **公開透明與金身防禦**：企業最高統裁（集團董事長 `林大巨 董事長`）位於帳號主檔最頂端，標配 `👑 企業最高統裁 (BOSS)` 金色徽章。具備金身防護，一般 Admin 嚴禁編輯、停用、刪除或重設其密碼。
>    - **自主下放 4 大特許**：BOSS 擁有完整人事特許任命權，可直接在介面中勾選指派或收回 Admin 的 4 大特許（`canManageUsers` 帳號專人、`canManageSystemConfigs` 核心參數、`canManageAdmins` 同階管理、`canManageAllCompanies` 全集團法人）。**當人事異動、主任換人時，BOSS 可自主建立新帳號並下放權限，完全無需尋求程式設計師介入**。
>    - **無限額審批與全模組穿透**：無限額審核（`Infinity`），跨全集團所有法人，業務功能全開。
> 3. **Admin 帳號管理專人特許 (`canManageUsers`)**：由 Superadmin 或 BOSS 指定專人 Admin 負責。未獲指定之 Admin 在左側導航選單中**完全隱藏「帳號管理」入口**，且無權重設他人密碼。
> 4. **Admin 全域參數特許 (`canManageSystemConfigs`)**：由 Superadmin 或 BOSS 開放特許之 Admin 帳號始可協同維護全域系統核心參數。
> 5. **Admin 同階管理特許 (`canManageAdmins`)**：依階層原則，獲指定管理帳號之專人 Admin 預設只能管理下一階層（User）。唯有經 Superadmin 或 BOSS 授權開啟 `canManageAdmins` 之專人 Admin，始具備管理同階 Admin 帳號之特許權力（但依然嚴禁異動或刪除 BOSS 與 Superadmin）。
> 6. **同仁自主密碼維護**：所有同仁皆可於頂部個人帳號區自主變更個人密碼，需驗證目前原始密碼並二次確認。
> 7. **User 業務多重矩陣**：User 身分必須指派至少一個業務群組，多群組時權限為聯集生效。
> 8. **Admin 降級 User 自動收回特許**：Admin 帳號被調整/降級為 User 時，後端資料庫層級自動執行原子交易收回並歸零所有進階特許項目（`canManageUsers=0, canManageSystemConfigs=0, canManageAdmins=0, canManageAllCompanies=0`），並自動預指派業務群組（如工務組）。
> 9. **置中防呆刪除確認與 10 秒一鍵復原**：刪除同仁帳號採用系統內建置中防呆確認視窗（Centered Modal），徹底排除沙盒環境攔截阻斷問題；刪除後系統提供 10 秒倒數一鍵復原（Undo Restore）Toast。
> 10. **階梯式三態刪除與純淨單據血緣保護**：
>     - **第一階段（待刪除回收站，7日冷卻）**：點選刪除後，同仁自主檔移除並停用登入，移入「待刪除回收站」享有 7 天冷卻保護期。管理員可於冷卻期內隨時一鍵復原，或提前手動二次刪除送往封存區。
>     - **第二階段（Superadmin 深度封存區）**：滿 7 天未復原或經提前二次刪除者，自動移交 Superadmin 深度封存區，一般 Admin 視角徹底隱藏。唯有 Superadmin 擁有「終極救回復原」與輸入安全驗證詞進行物理抹除之權限。
>     - **純淨單據血緣原則**：歷史專案、合約、發包、計價與審計日誌中，**一律不添加「[已刪除]」或離職等干擾性標籤**，純淨保留當時經辦人姓名純文字快照，即便帳號物理清除亦永不留白、不破壞外鍵血緣。
> 11. **看板隱私與高可讀性操作稽核日誌 (Audit Log)**：
>     - **身分卡片隱私控制**：Superadmin 架構師卡片僅 Superadmin 本人可見；其餘身分登入時 Overview 看板僅呈現「企業最高統裁 (BOSS)」、「系統管理員」與「一般業務同仁」三大卡片，Superadmin 100% 隱蔽。
>     - **全域操作與登入日誌查詢**：Superadmin 專屬擁有「系統操作與登入稽核日誌」獨立檢視分頁。底層 SQLite 資料庫自動記錄所有帳號之登入、身分切換、帳號增刪改查、階梯式刪除與單據過帳歷程。
>     - **純中文無代號與僅記錄修改差異原則**：審計日誌全面採用「純中文、不顯示英文或系統代號」之高可讀性格式；且在修改資料時，系統**僅記錄有實際發生變更的欄位（修改前 ➔ 修改後）**，未變動的欄位一概不冗餘寫入。
> 12. **禁止停用自身帳號與停權身分防提權保護**：
>     - **禁止自殺式停權**：無論 Superadmin 或具備帳號維護權限之專人 Admin，系統全面禁止將當前正在登入操作中之自身帳號設為停用（DISABLED）。介面點擊時觸發置頂防呆警示視窗，後端資料庫亦具備不可逾越之操作者身分阻擋檢核。
>     - **停權狀態不可竄升提權**：當同仁帳號遭其他管理員停權時，前端驗證核心嚴禁靜默降級或回退至唯一最高 Superadmin；該帳號將如實維持停權狀態並全面封鎖所有 13 大模組的操作與審批權限，杜絕藉由停權換取最高管理者特權之資安漏洞。
> 13. **跨法人業務授權矩陣 (Company-Business Authorization Matrix) 與環境隔絕**：
>     - **權力歸屬**：依集團內控，最高負責人（老闆 / 董事長 / Superadmin）擁有新增與管理法人主檔之權限，同時擁有最高人事任命與矩陣配置權限。
>     - **獨立分權非統包**：同仁帳號提供「全域群組模式（統包）」與「跨法人業務矩陣（獨立分權）」兩種維護路徑。在矩陣模式下，可精準指派同仁在公司甲管「財務會計組」、在公司乙管「採購發包組」。
>     - **環境動態隔離**：在系統頂部切換法人時，權限檢查引擎 `can(moduleKey, action, companyId?)` 與審核額度 `approvalLimit` 即時切換為該法人對應群組之職能；左側導航選單動態隱藏無權限模組，絕不越權統包。
> 14. **新模組權限預先埋設與全自動聯動擴充機制 (Automatic Module Cascade)**：
>     - **預先鋪設**：底層預先定義 13 大核心模組之 `ModuleKey` 與系統內建群組權限矩陣。
>     - **自動擴充**：當新增業務模組時，同仁帳號因與業務群組解耦，新模組自動呈現在「13 大模組權限矩陣」中供管理員微調，現有隸屬於該群組之同仁（包含跨法人指派之同仁）即刻自動連動獲得新模組對應權限，徹底免除逐一修改所有同仁帳號的維護負擔。

### UserGroup｜業務權限群組主檔 (`user_groups`)

> **審核增補說明**：取代舊版單層 `Role` 表，除原有四大核心群組（工務組 `GRP-ENG`、財務會計兼出納組 `GRP-ACC`、採購發包組 `GRP-PROC`、專案業務組 `GRP-SALES`）外，另內建 **「專職會計組 (`GRP-PURE-ACC`)」**、**「專職出納組 (`GRP-CASHIER`)」** 與 **「廠長／管理查帳組（財務唯讀 `GRP-AUDIT-READ`）」** 三大系統受保護分權群組；除支援「一人會計兼出納 ⇄ 會計只管帳／出納只管錢」雙軌切換外，亦讓廠長或查帳主管可於財務收支及聯絡明細「資金往來」中僅做唯讀查閱而嚴禁異動。
> **標準財務與查帳測試帳號種子 (`users`)**：`USR-ACC-A` (`acc_a` / `A會計` / `GRP-PURE-ACC`)、`USR-CASHIER-B` (`cashier_b` / `B出納` / `GRP-CASHIER`)、`USR-FIN-C` (`fin_c` / `C會計出納` / `GRP-ACC`)、`USR-PLANT-MGR` (`plant_mgr` / `王廠長（查帳唯讀）` / `GRP-AUDIT-READ`)，預設密碼皆為 `888888` 並動態授予所有啟用中法人存取權。

| 欄位 | 用途 |
|---|---|
| `id` | 權限群組識別碼（如 `GRP-ENG`、`GRP-ACC`、`GRP-PURE-ACC`、`GRP-CASHIER`、`GRP-AUDIT-READ`）。 |
| `groupCode` | 群組唯一業務代碼（如 `SITE_ENG`、`FIN_ACC`、`FIN_ACC_ONLY`、`FIN_CASHIER`、`FIN_AUDIT_READ`）。 |
| `groupName` | 群組中文名稱（如 `工務組`、`財務會計組`、`專職會計組（僅管帳：對帳／發票）`、`專職出納組（僅管錢：放款／支票）`、`廠長／管理查帳組（財務唯讀）`）。 |
| `description` | 群組職責範圍與權限說明。 |
| `isSystem` | 是否為系統內建核心群組標記（`1` 為系統內建，受憲法保護禁止刪除；`0` 為自訂群組）。 |
| `approvalLimit` | 該群組同仁之單筆簽核金額上限（新台幣元；`-1` 或 `>= 999999999` 代表無限額；多群組同仁取最大值；查帳組為 `0`）。 |
| `canExport` | 群組層級預設匯出報表總開關（`0` 或 `1`，作為新模組預設值與群組層級快速識別）。 |
| `version` | 樂觀鎖版本號（預設 `1`）。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### GroupModulePermission｜群組 13 大模組 PBAC 權限矩陣 (`group_module_permissions`)

> **審核增補說明**：將原本濃縮在 `Role.permissions` JSON 字串中的權限拆解為結構化關聯表，針對全系統 13 大業務模組（含進貨簽收 `INBOUND_RECEIPTS`）個別控管「讀 (`canRead`)、寫 (`canWrite`)、審 (`canApprove`)、出 (`canExport`)」四維權限，並內建讀寫連動防呆（開啟寫/審/出自動開啟讀；關閉讀自動關閉寫/審/出）。其中專職會計 (`GRP-PURE-ACC`) 僅開 `FINANCE_AP`/`FINANCE_AR`/`INBOUND_RECEIPTS(r,e)` 而關閉 `BANK_CHECKS`；專職出納 (`GRP-CASHIER`) 僅開 `BANK_CHECKS` 而關閉 `FINANCE_AP`/`FINANCE_AR`；查帳唯讀 (`GRP-AUDIT-READ`) 開啟 `FINANCE_AP`/`FINANCE_AR`/`BANK_CHECKS` 之 `canRead=1, canExport=1` 但關閉所有 `canWrite`/`canApprove`，藉以控管商業夥伴「資金往來」之雙層權限（無任何財務讀取權者完全隱藏、唯讀查帳者只看明細且鎖定財務跳轉入口）。

| 欄位 | 用途 |
|---|---|
| `id` | 權限矩陣項目識別碼（格式：`PERM-{groupId}-{moduleKey}`）。 |
| `groupId` | 所屬業務權限群組 ID（對應 `user_groups.id`）。 |
| `moduleKey` | 13 大業務模組鍵名：`COMPANIES`、`PROJECTS`、`PARTNERS`、`QUOTATIONS`、`INBOUND_RECEIPTS`、`PURCHASE_ORDERS`、`SUBCONTRACTS`、`VALUATIONS`、`FINANCE_AP`、`FINANCE_AR`、`BANK_CHECKS`、`SYSTEM_CONFIGS`、`AUDIT_LOGS`。 |
| `canRead` | 讀取／進入模組權限（`0` 攔截並顯示無權限閘門；`1` 放行檢視）。 |
| `canWrite` | 新增／編輯／刪除草稿權限（`0` 唯讀鎖定；`1` 允許寫入）。 |
| `canApprove` | 單據核准／過帳權限（`0` 禁止簽核；`1` 允許於 `approvalLimit` 額度內執行簽核過帳）。 |
| `canExport` | 模組單據／報表匯出權限（`0` 鎖定匯出；`1` 允許匯出 CSV/PDF/SQL）。 |
| `version` | 樂觀鎖版本號（預設 `1`）。 |
| `updatedAt` | 權限矩陣最近更新時間。 |

### 舊版 Role 與 UserCompanyAccess｜【已整併淘汰，由上述模型重用取代】

- **原 `Role` 表 (`id, roleName, permissions`)**：已由 `UserGroup` (`user_groups`) 與 `GroupModulePermission` (`group_module_permissions`) 結構化資料表完全取代，不再重複建立 `roles` 表。
- **原 `UserCompanyAccess` 表 (`id, userId, companyId, roleId`)**：已由 `User.allowedCompanies`（跨法人授權 JSON 陣列）、`User.defaultCompanyId`（預設法人）與 `User.groupIds`（多重業務群組 JSON 陣列）直接重用取代，免除多表 JOIN 冗餘。

API／權限結構中另有非資料表欄位：`sub`（JWT 使用者 ID）、`act`（代理行為者 ID）、`currentCompanyId`（當前法人）、`canReadOwn`（讀本人／負責資料）、`canReadAll`（讀全法人資料）、`canWrite`（寫入權）、`canApprove`（核准權）、`approvalLimit`（核准金額上限）、`maskedFields`（需遮蔽欄位清單）。

API 回應封裝（非資料表）：`success`（請求是否成功）、`data`（成功資料）、`error.code`／`error.message`（錯誤代碼及訊息）、`error.latestData`（樂觀鎖衝突時的最新資料）。

## 專案與案場管理

### Project｜專案案場主檔 (`projects`)

> **實務架構規範**：
> - 專案代碼一律依據 `document_sequence_rules` 自動配號，禁止手動跳號或改號。
> - 法人支援未定（`companyId` 可為空字串／`NULL`），待後續合約簽約或請款時指定。
> - 建造建物類型與承攬工項支援兩階層分類（大項分群、強制僅選第二階小項，避免雜訊）。
> - 起造人（建照法定主體 A）與合約甲方（發票買受人抬頭 B）支援分離指定，落實營造業真實稅務合約架構。
> - **單一內部成本中心專案 (`PRJ-INTERNAL`) 與防幽靈案場憲法**：
>   - 系統常駐一筆不可刪除之單一內部成本專案 `id: 'PRJ-INTERNAL'`、`projectCode: 'PRJ-INTERNAL'`、`name: '廠內自用 (廠務/公共備料/機具車輛)'`。
>   - **嚴禁幽靈案場污染**：進貨打單、車輛保養維修（如公務貨車 `358-AB`、吊車 `776`）、廠內修繕或儲備物料點收時，一律外鍵收斂至 `PRJ-INTERNAL`，絕不可在背景私自呼叫 `quickCreateProject()` 建立虛假專案。具體車輛或資產全銜儲存於單據快照 `projectNameSnapshot`。

| 欄位 | 用途 |
|---|---|
| `id` | 專案唯一識別碼（如 `PRJ-01`，或內部成本中心固定為 `PRJ-INTERNAL`）。 |
| `projectCode` | 專案正式代碼（依編碼規則自動配號，如 `PRJ-2026-001`，唯讀主鍵）。 |
| `name` | 專案案場工程全銜（如「台北信義 A21 頂級商辦大樓新建工程」）。 |
| `ownerName` | 合約發票甲方全銜／發票買受人全銜（開立發票抬頭 B）。 |
| `ownerTaxId` | 業主統一編號（8 碼加權模數檢驗，採財政部 112/4/1 新版除以 5 整除規則，調用共用小程式即時驗證）。 |
| `buildingType` | 建造建物類型（關聯兩階層分類字典 `BUILDING_CATEGORY_TREE`，強制選第二階小項，如「鐵皮倉庫」、「鋼構建築」、「風雨球場」等）。 |
| `workScope` | 工作內容／承攬性質（如「統包新建工程」、「主體結構工程」、「精裝修工程」等）。 |
| `contractAmount` | 合約承攬總額（含稅，新台幣元）。 |
| `budgetAmount` | 目標工程預算（新台幣元，供成本控管與執行率計算）。 |
| `committedCost` | 累計已承諾／發包成本。 |
| `actualCost` | 累計已發生成本（進料簽收過帳與工程款累計支出）。 |
| `startDate` | 開工日期（`YYYY-MM-DD`）。 |
| `endDate` | 完工日期（進行中為空字串）。 |
| `status` | 工程狀態：`PLANNING`（規劃籌備）、`ACTIVE`（施工中）、`COMPLETED`（已完工驗收）、`LOCKED`（已結算封存）。 |
| `isLocked` | 是否結算封存鎖定（`0` 或 `1`）。 |
| `companyId` | 所屬簽約承攬公司法人 ID（乙方，支援尚未確定 `NULL`）。 |
| `isDeleted` | 軟刪除標記（`0` 或 `1`）。 |
| `version` | 樂觀鎖版本號（預設 `1`，異動自動 `+1`）。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

---

### ProjectSite｜工區現地與執照法定主體主檔 (`project_sites`)

| 欄位 | 用途 |
|---|---|
| `id` | 現地工區識別碼（如 `SITE-01`）。 |
| `projectId` | 所屬專案案場 ID（外鍵關聯 `projects.id`）。 |
| `siteName` | 工區別名／現地名稱（預設同工程全銜）。 |
| `address` | 施工現址（工區工地真實地址）。 |
| `contactPerson` | 工地主任姓名。 |
| `contactPhone` | 工地現場聯絡電話。 |
| `permitNumber` | 建造執照字號（如「(114)北市建字第00234號」）。 |
| `developerName` | 執照法定起造人全銜（建物所有權／投資地主 A）。 |
| `architect` | 設計監造人（建築師事務所／結構技師全銜）。 |
| `constructor` | 承造人（營造廠全銜／專任工程人員）。 |
| `shopDrawingVendorId` | 專業拆圖協力廠商 ID（向下相容商業夥伴）。 |
| `shopDrawingVendorName` | 拆圖協力廠商名稱快照（結構大樣圖、鋼筋拆圖）。 |
| `landNumber` | 基地座落地號（如「南港段一小段 123-1 地號等 3 筆」）。 |

---

### ProjectWbs｜工程 WBS 預算節點 (`project_wbs`)

| 欄位 | 用途 |
|---|---|
| `id` | 節點識別碼。 |
| `projectId` | 所屬專案案場 ID。 |
| `nodeCode`、`nodeName` | WBS 階層節點代碼與名稱。 |
| `parentId` | 上層父節點 ID（頂層為 `NULL`）。 |
| `budgetAmount`、`committedAmount`、`actualAmount` | 核定預算金額、已發包承諾金額與實際發生成本金額。 |

---

### ProjectBudgetPartner｜專案預計協力廠商與發包預算清冊 (`project_budget_partners`)

> **架構定位**：**【叫料預算掛載 ＆ 進貨請款對帳連動水池】**。
> - 案場確認後叫料時將協力廠商掛上，支援多筆資料（例如：甲廠商 300 萬、乙廠商 50 萬、丙廠商 80 萬）。
> - **二階段式選單**：第一階為工料類別（鋼材、混凝土、拆圖等），第二階為公司名稱（中鋼、東和、台泥等），僅需公司名稱，不需填寫繁複細節。
> - **懸浮式 Portal 選單**：選單獨立掛載至 `document.body`，徹底根除被表格橫向捲動截斷的問題。
> - **進貨請款連動防漏**：唯讀安全調取該案場之材料進貨簽收單與計價單，即時呈現「預估金額、累計進貨、已請款金額、⚠️ **待請款差額（已進貨未請款）**、已支付金額」，直接解決協力廠商忘記請款與查帳困難之痛點！

| 欄位 | 用途 |
|---|---|
| `id` | 預計協力廠商記錄識別碼（如 `PBP-01`）。 |
| `projectId` | 所屬專案案場 ID（外鍵關聯 `projects.id`，複合索引）。 |
| `partnerId` | 商業夥伴主檔 ID（選填，若有綁定主檔）。 |
| `partnerName` | 協力廠商公司名稱（第二階公司名稱，如「中鋼」、「東和」、「台泥」）。 |
| `workScope` | 承攬工料內容／工項（第一階工料類別，如「鋼材」、「混凝土」、「拆圖」）。 |
| `estimatedAmount` | 案場預估發包／採購金額（新台幣元）。 |
| `notes` | 備註說明（發包階段、叫料批次說明等）。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間戳記。 |

> **索引規範**：`CREATE INDEX IF NOT EXISTS idx_budget_partners_project ON project_budget_partners (projectId, estimatedAmount DESC);`

---

### BuildingCategoryTree & SubcontractorCategoryTree｜自訂階層字典設定 (`system_configs`)

1. **`BUILDING_CATEGORY_TREE`**：
   - 建造物與承攬工作內容自訂兩階層字典（大項 ➔ 小項）。
   - 預設包含【建物類】（鐵皮倉庫、鋼構建築、農業設施、風雨球場）與【其他】（鋼梯、屋頂浪板）。
   - 支援專屬管理介面自由增刪、修改、啟用/停用；選單以 `<optgroup>` 強制限制僅能選第二階小項。
2. **`SUBCONTRACTOR_CATEGORY_TREE`**：
   - 協力廠商二階段階層字典（第一階工料大類 ➔ 第二階已建檔合作廠商）。
   - **工料大項字典**：鋼材、屋頂浪板、螺絲五金、混凝土、拆圖、鋼構吊裝、門窗五金、機電消防、泥作裝修、其他協力。
   - **實名建檔綁定（SSoT 單一事實來源）**：右側廠商清單嚴格自 `business_partners WHERE isVendor = 1` 動態查詢，絕不預載或顯示使用者未建檔之虛假公司（如未往來之中鋼、東和等）。
   - **叫料料件／規格備註 (`categorySub`)**：針對叫貨需求（例如欲叫 H 型鋼需找有製作 H 型鋼的廠商），直接在廠商記錄中註記專供料件（如「專供 H 型鋼、C 型鋼、板材裁切加工」），並支援在管理字典與案場選單中即時搜尋叫料關鍵字。
   - 懸浮式 Portal 即時二階點選，支援跨案場依類別或料件快速檢索。

## 合作夥伴、料件與防弊內控（聯絡明細模組）

### BusinessPartner｜商業夥伴與聯絡明細 (`business_partners`)

> **模組重構定位**：原「廠商工班」模組全面正名為 **「聯絡明細 (Business Partners)」**。整合 CRM 業主客戶與 SRM 協力廠商名冊，提供業主名冊與合作廠商名冊雙頁籤切換檢視。
> - **業主 vs 合作廠商版面與連續存檔流**：業主編輯器自動隱藏「多元工種服務」、「金融帳戶與存摺」，而「資金往來（唯讀）」對雙邊夥伴僅在登入者具備任一財務模組讀取權限 (`FINANCE_AP` / `FINANCE_AR` / `BANK_CHECKS`) 時才顯示。點擊「儲存此夥伴主檔」時保持編輯視窗開啟（搭配時間戳與「剛儲存」提示），支援邊編邊存習慣。
> - **同集團／關聯體系企業串聯與詳情切換 (`partnerGroupId` / `PartnerDetailModal`)**：支援多統編子公司／兄弟公司即時搜尋並一鍵「加入同體系」；未儲存新公司先暫存待綁定清單（儲存後正式建立雙向關聯），綁定至既有體系時自動保留對方既有體系名稱不覆蓋。詳情檢視視窗提供「管理／新增關聯」快捷按鈕，並支援切換「僅看本家公司」或「合併全部體系往來」。
> - **業主客戶名冊導入與雙軌地址留存 (`tiantaoCustomersPreset.ts`)**：自 Google 試算表查核匯入（含 `05_問題項目逐一審查` 分頁），428 筆新建純業主（疑問項目 230 筆嚴格採原始資料）、14 筆重疊合作廠商原地升級為 `BOTH` 雙重身分並保留原有廠商資料；聯絡通訊住址與公司登記住址（輔助）分開儲存並註記差異。
> - **合作廠商雙軌排序與柔和粉彩區塊辨識**：清單支援「主要業務分類排序（大區塊柔和低飽和粉彩色背景維持高可讀對比）」與「編號／建立順序排序（全白底避免視覺疲勞）」。
> - **個人業主身分驗證友善化與電話儲存正規化**：自然人自建業主免強制填統編/身分證；所有電話欄位透過 `phoneFormat.ts` 在 UI 自動排版呈現（如 `0953-513597`），寫入資料庫時正規化存純數字字串以利搜尋與撥號一致。
> - **業主轉合作廠商 (`ClientUpgradeVendorModal`) ＆ 雙階專業工項 (`SUBCONTRACTOR_CATEGORY_TREE`) ＆ 批次 CSV 匯入/UTF-8 BOM 匯出**：維持 SSoT 不重複建檔。

| 欄位 | 用途 |
|---|---|
| `id` | 商業夥伴識別碼（如 `BP-123456`）。 |
| `bpCode` | 夥伴編號（客戶 `CUST-0001`、廠商 `VEND-0001`）。 |
| `isCustomer`、`isVendor` | 是否具有客戶（業主）及／或供應商（廠商）身分。支援雙頁籤切換檢視。 |
| `isIndividual` | **【個人業主專用標記】** 是否為自然人/個人自建自住戶（`1` 或 `0`）。當為個人時，統一編號/身分證字號改為選填，非強制必填。 |
| `convertedFromVendorId` | 若此業主是由合作廠商「一鍵引薦轉換加入變業主」，記錄來源廠商 ID，維持 SSoT 不重複建檔。 |
| `partnerGroupId`、`partnerGroupName` | 所屬關聯企業集團／多統編體系識別碼與集團名稱，供即時搜尋一鍵綁定、`PartnerDetailModal` 合併彙總體系往來與快速切換姐妹公司。 |
| `categoryMain` | **【工程案場模組對齊欄位】** 第一階主要工料/專業大類（如「鋼材」、「混凝土」、「拆圖」、「泥作裝修」），供清單分類分群與案場發包關聯。 |
| `categorySub` | **【工程案場模組對齊欄位】** 第二階細部工種/承攬項目名稱（專供料件／承作項目規格備註）。 |
| `categoryTags` | 多工項分類標籤 JSON 陣列 (`[]`)，支援一廠商跨足多專業類別篩選。 |
| `serviceCategoryMain`、`serviceCategorySub`、`serviceCategories` | 廠商服務主大類、次子類及多元工種服務 JSON 陣列（相容擴充）。 |
| `internalCompanyId` | 集團內部夥伴對應的子公司法人 ID。 |
| `name` | 夥伴名稱；規格要求唯一，廠區可用名稱後綴或 `partner_addresses` 分區管理。個人業主為自然人姓名。 |
| `taxId` | 統一編號（公司 8 碼，採財政部 112/4/1 新版除以 5 整除規則並相容舊制 10 整除及第 7 碼為 7）或身分證字號（自然人 10 碼）；**個人業主免強制填寫，可留空**。 |
| `entityType` | 實體組織型態：`CORPORATION`（公司法人）或 `NATURAL_PERSON`（自然人）。 |
| `representative` | 負責人姓名 / 業主聯絡代表姓名。 |
| `ownerIdNumber` | 負責人身分證字號；防換殼／黑名單比對。 |
| `contactPerson`、`fax`、`phone`、`email`、`address` | 主檔聯絡代表、傳真、聯絡電話（UI 格式化・DB 純數字正規化）、Email 與主要地址。 |
| `bankCode`、`bankName`、`branchCode`、`branchName` | 主要結算銀行 3 碼總行代碼＋名稱、4 碼分行代碼＋名稱（支援 7 碼匯款雙向反查同步寫入）。 |
| `bankAccount`、`bankAccountName` | 主要金融存摺帳號與戶名。 |
| `preferredPaymentMethod`、`paymentMethodNotes` | 偏好收付款方式（`UNSPECIFIED` 未指定［**預設**，匯款／支票／現金／混合皆可］／`TRANSFER` 匯款轉帳／`CHECK` 支票／`CASH` 現金）與預設付款備註說明；僅在明確選用 `TRANSFER` 時啟用匯費設定。 |
| `paymentTermsDays` | 付款/請款條件天數（票期），如 `-1` 未指定、`0` 天即期、`30`/`45`/`60`/`90` 天。 |
| `hasInvoice` | 是否可開立發票。 |
| `parentBpId` | 母公司／上層商業夥伴 ID。 |
| `bankFeePayer` | 匯費與郵費負擔方（僅於 `preferredPaymentMethod = 'TRANSFER'` 時適用）：預設為 `COMPANY`（公司吸收，工程實務請款 100 全額給付 100 不內扣）。 |
| `vendorKind` | 合作型態：`COMPANY`（公司行號）、`INDIVIDUAL_LABOR`（點工／零工）、`CREW_TEAM`（工班／班頭）。 |
| `businessItems` | 主要營業項目／供應產品明細（搜尋與清單輔助辨識）。 |
| `status` | 營運／往來狀態：`ACTIVE`、`WARNING`、`SUSPENDED`（解散／廢止／停業灰底封存）或 `PAYMENT_LOCKED`。 |
| `archiveReason`、`predecessorPartnerId`、`successorPartnerId` | 封存事由與沿革承接鏈 ID；舊公司保留於清單並顯示引導牌跳轉新公司。 |
| `isHighRisk`、`riskReason` | 高風險關聯標記與管制事由，供採購及報價警示。 |
| `isFavorite` | 是否標記為常用廠商（`1` / `0`），供列表星號快速篩選與排序。 |
| `cooperationTier` | 合作分級：`PREFERRED`（主力推薦）、`STANDARD`（一般往來）、`TRIAL`（觀察中）、`CAUTION`（謹慎使用）、`AVOID`（不建議合作）。 |
| `fitTags` | 合作特性與注意事項標籤 JSON 陣列（如 `品質穩定`、`價格合理`、`文件／材證須複核`）。 |
| `scoreBase` | 評分基礎分數（預設 `85` 分）。 |
| `currentScore` | 廠商評鑑分數快照（由已核准事件重算，範圍 `0..100`）；前身舊公司承接欄位統一採用上列實作欄位 `predecessorPartnerId`。 |
| `createdBy`、`updatedBy` | 建立者及最近更新者。 |
| `isDeleted`、`version`、`createdAt`、`updatedAt` | 憲法標準軟刪除、樂觀鎖版本與時間戳欄位。 |

### PartnerEvaluationEvent｜廠商案場事件評鑑履歷 (`partner_evaluation_events`)

> **簡化固定加減分 ＋ 主管審核制**：全員皆可填報事件（預設 `PENDING` 不影響分數）；主管（`BOSS`、`SUPERADMIN`、`ADMIN` 或具備 `canManageSystemConfigs`）核准（`APPROVED`）後才重算更新 `business_partners.currentScore`（基礎 `85` 分，夾限 `0..100`）。

| 欄位 | 用途 |
|---|---|
| `id` | 評鑑事件識別碼（如 `PEV-...`）。 |
| `partnerId` | 所屬合作廠商 ID（對應 `business_partners.id`）。 |
| `projectId`、`projectName` | 關聯系統案場 ID（選填）與案場名稱（支援挑選系統案場或手動輸入舊案名稱）。 |
| `workScope` | 影響之工項或料件範圍（選填，如「H型鋼」「組立」「代工」）。 |
| `stage` | 發現階段：`QUOTING`、`DELIVERY`、`FABRICATION`、`ERECTION`、`DOCUMENT`、`WARRANTY`。 |
| `dimension` | 評估面向：`DELIVERY_ACCURACY`（供料準確）、`QUALITY`（加工／施工品質）、`DOCUMENT_COMPLIANCE`（文件／材證）、`RESPONSIVENESS`（配合度／應變）。 |
| `severity`、`scoreDelta` | 事件等級與固定加減分：`POSITIVE` (`+5`)、`MINOR` (`-2`)、`MODERATE` (`-5`)、`MAJOR` (`-15`)。 |
| `summary` | 白話事件說明（記錄發生情況與後續處理）。 |
| `evidenceFiles` | 佐證照片／PDF JSON 陣列（相容 `StoredMediaFile`）。 |
| `occurredDate` | 實際發生／發現日期（`YYYY-MM-DD`）。 |
| `reportedById`、`reportedByName` | 提報人 ID 與姓名。 |
| `approvalStatus` | 審核狀態：`PENDING`（待審核）、`APPROVED`（已採計）、`REJECTED`（已退回）。 |
| `reviewedById`、`reviewedByName`、`reviewedAt`、`reviewNote` | 主管審核者、時間與備註。 |
| `isDeleted`、`createdAt`、`updatedAt` | 軟刪除與時間戳欄位。 |

### BPCompanyOverride｜法人別夥伴設定

| 欄位 | 用途 |
|---|---|
| `id` | 法人別設定識別碼。 |
| `bpId` | 商業夥伴 ID。 |
| `companyId` | 此設定適用的法人 ID。 |
| `paymentTermsDays` | 此法人約定的付款天數。 |
| `creditLimit` | 此法人給予夥伴的信用額度。 |

### BPBankAccount｜夥伴銀行帳戶 (`bp_bank_accounts`)

| 欄位 | 用途 |
|---|---|
| `id` | 銀行帳戶識別碼。 |
| `bpId` | 帳戶所屬夥伴 ID。 |
| `bankCode` | 銀行機構代碼（3 碼，如 `005` 臺灣土地銀行），與 `branchCode` 組成匯款單所需 **7 碼金融機構代號**（`TaiwanBankPickerWidget` 雙向模糊檢索自動寫入）。 |
| `bankName` | 銀行中文名稱（如「臺灣土地銀行」）。 |
| `branchCode` | 分行代碼（4 碼，如 `0121`），各分行獨立代號以利銀行人員跨行匯款作業。 |
| `branchName` | 分行中文名稱（如「虎尾分行」）。 |
| `accountNumber` | 銀行帳號；異動觸發付款鎖及雙重覆核。 |
| `accountName` | 銀行帳戶戶名。 |
| `isPrimary` | 是否為主要付款帳戶。 |
| `passbookFileId`、`passbookFileData`、`passbookFiles` | 存摺封面圖片或 PDF 憑據（支援行內縮圖即時預覽、燈箱放大、補分類與歷史檔案清理遷移）。 |
| `isDeleted` | 軟刪除標記。 |

### PartnerAddress｜夥伴多廠區與分址主檔 (`partner_addresses`)

> **操作設計規範**：新增／編輯廠區一律透過彈出式小視窗 (`PartnerAddressesContactsTab`) 輸入結構化郵遞縣市與電話傳真資料，確認後隨即以 **1～2 行高密度緊湊清單列** 呈現於上方（適應多達 10 個以上廠區情境免除大面積留白）；支援歷史舊廠址封存標記 (`isHistorical`)。

| 欄位 | 用途 |
|---|---|
| `id` | 地址／廠區識別碼。 |
| `partnerId` | 所屬夥伴 ID。 |
| `addressType` | 地址類型：`COMMUNICATION`（通訊地址）、`REGISTERED`（登記地址）、`FACTORY`（廠區／分公司）、`SITE`（工務所／工區）等。 |
| `label` | 廠區／據點簡稱（如「總公司」、「雲林虎尾二廠」、「南科工務所」）。 |
| `postalCode`、`city`、`district`、`streetAddress` | 結構化臺灣郵遞區號、縣市、行政區與街道門牌欄位（串接 `TaiwanAddressPicker`）。 |
| `fullAddress` | 自動組裝之完整地址（作為清單高密度展示與匯出快照）。 |
| `phone`、`fax` | 該廠區／據點專屬市話與傳真（儲存純數字、介面格式化呈現，供聯絡人新增選取廠區時自動帶入公司電話）。 |
| `contactPerson`、`notes` | 該廠區窗口聯絡人姓名與廠區補充備註（如收貨時間、大車動線限制）。 |
| `isHistorical`、`archivedAt`、`archiveNote` | 舊址／已遷廠歷史封存標記、封存時間與搬遷備註。 |
| `isDeleted` | 軟刪除標記。 |

### PartnerContact｜夥伴聯絡人名冊 (`partner_contacts`)

> **廠區電話聯動規範**：新增聯絡人選取所屬廠區 (`addressId`) 時，系統自動預帶該廠區之公司總機電話 (`phone`)，使用者可直接手動修改或直接在 `#` 欄位填入分機號碼 (`extension`)；行動電話 (`mobile`) 依實務提供選填；`notes` 專門記錄聯絡人主要負責業務或互動注意事項。

| 欄位 | 用途 |
|---|---|
| `id` | 聯絡人識別碼。 |
| `partnerId` | 所屬夥伴 ID。 |
| `contactType` | 財務、工務、業務或採購等聯絡用途。 |
| `addressId`、`branchLabel` | 所屬廠區／分部關聯 ID（對應 `partner_addresses.id`）與廠區名稱快照；選取時自動預帶該廠區總機電話。 |
| `name` | 聯絡人姓名。 |
| `title` | 職位職稱。 |
| `phone`、`extension` | 聯絡公司電話（選填廠區自動帶入，可覆寫）與 `#` 分機號碼。 |
| `mobile` | 行動電話（手機，視實務有無提供選填，UI 自動格式化、`phoneFormat.ts` 去符號存儲）。 |
| `email` | 聯絡 Email。 |
| `notes` | 聯絡人負責業務範圍與注意狀況備註（如「專責鋼材對帳與請款聯絡，下午外出工地」）。 |
| `isDeleted` | 軟刪除標記。 |

### PartnerChequeRecord｜夥伴支票往來舊表與「資金往來」唯讀 SSoT 轉型 (`partner_cheque_records` · 已降級為歷史相容)

> **⚠️ 架構重大演進（2026-12 定案：禁止於聯絡明細直接寫入資金或票據，全面改為財務 SSoT 唯讀聚合 ＋ 雙層 PBAC 控管）**：
> - 原「支票往來」分頁正式正名為 **「資金往來 (唯讀總覽)」**，涵蓋與該商業夥伴間所有 **電匯 (`TT`)、支票 (`CHECK`)、現金 (`CASH`)** 之收付款紀錄，徹底取代過去在聯絡明細手動登記支票造成「帳務污染與收發方向混淆」之痛點（舊測試髒資料亦已隨升級清空 `DELETE`）。
> - **單一事實來源 (SSoT) 鐵律**：`聯絡明細` 不再允許直接新增、修改或變更支票／資金狀態（原 `PartnerChequeModal.tsx` 已不再自聯絡明細工作台掛載）；所有收付款與支票均必須回到「財務收支 (`FinanceCashierWorkspace`)」作業，`聯絡明細` 僅透過 `partnerFundsUtils.ts` 即時唯讀聚合 `fin_payment_records`、`fin_ar_collections`、`fin_project_advances` 與 `bank_checks`（並可依體系設定彙總同集團企業往來）。
> - **雙層 PBAC 權限門禁 (`resolvePartnerFundsAccess`)**：① 第一層檢視權（須具備 `FINANCE_AP`、`FINANCE_AR` 或 `BANK_CHECKS` 任一 `read` 權限，一般員工完全不顯示頁籤與資金統計）；② 第二層處理入口（須具備任一財務模組 `write` 或 `approve` 權限，會計／出納可點擊次要捷徑「前往財務收支處理 ↗」，而廠長／查帳組 `GRP-AUDIT-READ` 僅見唯讀明細並顯示鎖定提示）。
> - *（註：資料表 `partner_cheque_records` 與相容型別仍暫予保留以維持既有備份包結構向後相容，新流程不再寫入。）*

| 欄位 | 用途 |
|---|---|
| `id` | 支票紀錄識別碼 *(舊版相容欄位；新資料改寫入 `bank_checks`)*。 |
| `partnerId` | 所屬商業夥伴 ID。 |
| `direction` | 支票收發方向：`RECEIPT`（收受支票）或 `PAYMENT`（開出支票）。 |
| `bankCode`、`bankName`、`branchName` | 付款金融機構代碼、名稱及分行名稱。 |
| `accountNumber`、`checkNumber` | 支票支存帳號與支票號碼。 |
| `receivedDate`、`issueDate`、`dueDate`、`statutoryExpiryDate` | 收到／交付日、發票日、到期日與法定追索時效日。 |
| `amount`、`payeeName`、`isNonNegotiable` | 票面金額、受款人抬頭與禁止背書轉讓標記。 |
| `chequeFileId`、`chequeFileData`、`chequeFiles` | 支票影本或 PDF 掃描檔。 |
| `status`、`notes`、`createdAt`、`updatedAt` | 支票狀態、備註及時間戳。 |

### PartnerBusinessCard｜商業夥伴名片往來 (`partner_business_cards`)

| 欄位 | 用途 |
|---|---|
| `id` | 名片紀錄識別碼。 |
| `partnerId` | 所屬商業夥伴 ID。 |
| `name` | 名片姓名（稱謂）。 |
| `title` | 職稱／業務角色。 |
| `companyName` | 名片公司名稱。 |
| `phone` | 總機／市話。 |
| `mobile` | 行動電話（手機）。 |
| `email` | 電子郵件信箱。 |
| `address` | 名片地址。 |
| `exchangeDate` | 交換名片日期 (YYYY-MM-DD)。 |
| `cardFrontUrl` | 名片正面圖檔或 PDF 掃描檔 Data URL。 |
| `cardBackUrl` | 名片背面圖檔。 |
| `cardFileType` | 檔案類型：`IMAGE` 或 `PDF`。 |
| `notes` | 名片往來備註。 |
| `createdAt` | 建立時間。 |

### PartnerRelationship｜夥伴關係／介紹分潤

| 欄位 | 用途 |
|---|---|
| `id` | 關係識別碼。 |
| `sourcePartnerId`、`targetPartnerId` | 關係起點及對象夥伴 ID。 |
| `relationType` | 關係類型，如介紹人或保證人。 |
| `commissionRate` | 介紹人抽成比例。 |
| `createdAt` | 關係建立時間。 |

### BPScorecardLog｜廠商缺失記點

| 欄位 | 用途 |
|---|---|
| `id` | 記點紀錄識別碼。 |
| `bpId` | 被評鑑夥伴 ID。 |
| `projectId` | 發生缺失的專案 ID。 |
| `scoreDelta` | 本次評分變化；扣分以負數記錄。 |
| `reason` | 扣分／評鑑原因。 |
| `createdAt` | 記點時間。 |

### Item｜料件及服務工項

| 欄位 | 用途 |
|---|---|
| `id` | 料件／工項識別碼。 |
| `itemCode` | 料件或工項代碼。 |
| `name` | 品名或工項名稱。 |
| `itemType` | 材料或服務，決定庫存處理方式。 |
| `baseUnit` | 基本計量單位。 |
| `expenseCodeId` | 服務工項所屬費用科目碼。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### VendorItemUoM｜供應商專屬單位換算

| 欄位 | 用途 |
|---|---|
| `id` | 換算設定識別碼。 |
| `vendorId` | 供應商 ID。 |
| `itemId` | 料件 ID。 |
| `vendorUomName` | 供應商採購單位，如箱、桶。 |
| `conversionRate` | 供應商單位換算為基本單位的倍率。 |

非資料表驗證欄位：`inputTaxId`、`inputBankAccount` 是智慧洗滌輸入；`isAccountantConfirmed` 是會計確認洗滌結果的畫押狀態。扣繳服務另提及 `calculatedTax`、`netPayableAmount` 及人工覆寫狀態，尚未放進上述模型。

**欄位同步狀態：**Project 模組已加入 `shipToId`、`billToId`、`payerId` 四方欄位，第三篇憲法亦已列出；商業夥伴全域名稱統一為 `BusinessPartner.name`，不另存 `globalName`。`BPCompanyOverride.paymentTermsDays` 已統一為可空，空值時回退全域預設付款條件。

## 報價與銷售

### Quotation｜報價單

| 欄位 | 用途 |
|---|---|
| `id` | 報價單識別碼。 |
| `quotationNumber` | 報價單編號，與版次組成唯一值。 |
| `versionNumber` | 報價版次。 |
| `lockVersion` | 樂觀鎖版本，避免並行修改覆寫。 |
| `projectId` | 所屬專案 ID。 |
| `companyId` | 報價歸屬法人。 |
| `customerId` | 客戶 ID。 |
| `validUntil` | 報價有效期限，逾期阻擋簽約／轉合約。 |
| `pricingMode` | 表頭折讓、單價微調或影子均攤議價模式。 |
| `customDiscountText` | 協議價格等列印用文字。 |
| `agreedTotalAmount` | 影子均攤模式的協議總價。 |
| `netAmount`、`discountAmount`、`taxAmount`、`totalAmount` | 報價未稅額、折讓、稅額及總額。 |
| `lossReasonCode`、`lossRemarks` | 未得標原因代碼及補充說明。 |
| `status` | 草稿、待核准、已核准、被取代、已轉合約或未得標等狀態。 |
| `parentQuotationId` | 上一版報價 ID，建立版本歷史鏈。 |
| `isDeleted` | 軟刪除標記。 |
| `createdBy`、`updatedBy` | 建立及最近更新者。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### QuotationItem｜報價明細 (`quotation_items`)

| 欄位 | 用途 |
|---|---|
| `id` | 明細識別碼。 |
| `quotationId` | 所屬報價單 ID。 |
| `itemType` | 一般加項或追減／折讓減項；減項仍存正數。 |
| `isOptional` | 選配項目標記；彙總報價時排除選配項。 |
| `itemName` | 工項名稱。 |
| `quantity` | 報價數量。 |
| `quotedUnitPrice` | 對外列印的報價單價。 |
| `estimatedUnitCost` | 預估成本，簽約時凍結作為成本基準。 |
| `lineAmount` | 明細金額。 |
| `effectiveUnitPrice` | 折讓後有效單價，作為後續追減退款基準。 |
| `isAwarded` | 部分得標時標示是否得標。 |
| `lostReason` | 未得標原因。 |

**非資料表輸入欄位：**Zod 範本中的 `remarks` 是明細備註輸入；目前 Prisma 明細模型未持久化此欄位。

### ProjectContract｜銷售合約

| 欄位 | 用途 |
|---|---|
| `id` | 合約識別碼。 |
| `companyId` | 合約歸屬法人。 |
| `projectId` | 所屬專案 ID。 |
| `contractNumber` | 合約編號。 |
| `originalTotalAmount`、`currentTotalAmount` | 原始簽約總額及已計入核准變更後的目前總額。 |
| `isStampDutyRequired` | 是否需計算／申報印花稅。 |
| `stampDutyRuleId` | 使用的印花稅規則 ID。 |
| `isTaxExclusive` | 合約是否為未稅金額。 |
| `originalCopiesCount` | 合約正本份數。 |
| `stampDutyShare` | 本方負擔印花稅比例。 |
| `stampDutyAmount` | 印花稅金額。 |
| `stampDutyVoucherNo` | 大額總繳銷印憑證號。 |
| `isStampDutyPaid` | 是否已完成印花稅繳納／銷印。 |
| `status` | 草稿、生效、完成或終止狀態。 |
| `overrideReason` | 特權略過驗證的原因。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### SalesChangeOrder｜銷售追加減變更單

| 欄位 | 用途 |
|---|---|
| `id` | 變更單識別碼。 |
| `contractId` | 所屬銷售合約 ID。 |
| `coNumber` | 變更單編號。 |
| `itemType` | 加項／減項類型；減項以正數存放。 |
| `changeAmount` | 變更金額。 |
| `reason` | 變更原因。 |
| `isApproved` | 是否核准。 |
| `createdAt` | 建立時間。 |

**規格提及、模型待補：**`refundUnitPrice`（追減退款單價，不得高於 `effectiveUnitPrice`）有規則要求，但尚未定義為 Prisma 欄位；印花稅特權使用的 `canOverrideValidation` 是權限欄位，不屬於合約資料欄位。

### ClauseTemplate｜動態條款母庫

| 欄位 | 用途 |
|---|---|
| `id` | 條款範本識別碼。 |
| `clauseCode` | 條款代碼。 |
| `title` | 條款標題。 |
| `content` | 條款範本文字。 |
| `triggerTag` | 自動掛載條款的條件標籤。 |
| `isActive` | 範本是否啟用。 |
| `createdAt` | 範本建立時間。 |

### QuotationClause｜報價條款快照

| 欄位 | 用途 |
|---|---|
| `id` | 報價條款快照識別碼。 |
| `quotationId` | 所屬報價 ID。 |
| `clauseCode` | 條款代碼快照。 |
| `title` | 條款標題快照。 |
| `frozenContent` | 過帳時凍結的條款文字，避免範本修改影響舊報價。 |

### QuotationBillingMilestone｜報價請款里程碑 (`quotation_billing_milestones`)

| 欄位 | 用途 |
|---|---|
| `id` | 里程碑識別碼。 |
| `quotationId` | 所屬報價 ID。 |
| `stageIndex` | 里程碑期數順序。 |
| `stageName` | 里程碑名稱，如簽約訂金、進場點收。 |
| `percentage` | 該期請款比例；各期加總應為 100%。 |
| `estimatedDate` | 預計里程碑日期。 |

**欄位同步狀態：**模組與第四篇憲法已統一 `quotationNumber`、`versionNumber`、`lockVersion`、`parentQuotationId`、`quotedUnitPrice`、`estimatedUnitCost`、`isOptional` 及 `lineAmount`。`refundUnitPrice` 仍只有規則敘述，未見 Prisma 欄位。

**現行 SQLite 補充表 `quotation_revisions`（報價版本快照）：**`id`, `quotationId`, `revisionCode`, `netAmount`, `taxAmount`, `totalAmount`, `isWinning`, `lostReason`, `createdAt`, `pricingMode`, `discountAmount`。

## 採購與發包

### PurchaseOrder｜採購單

| 欄位 | 用途 |
|---|---|
| `id` | 採購單識別碼。 |
| `poNumber` | 採購單號。 |
| `purchasingCompanyId` | 名義發單法人。 |
| `isIntercompany` | 是否集團內部交易。 |
| `projectId` | 所屬專案；也可由明細指定案場。 |
| `vendorId` | 供應商商業夥伴 ID。 |
| `counterpartyNameSnapshot`、`counterpartyTaxIdSnapshot` | 過帳時供應商名稱及統編快照。 |
| `projectNameSnapshot` | 過帳時專案名稱快照。 |
| `postedAt` | 採購單過帳時間。 |
| `status` | 草稿、待覆核、核准、過帳或作廢狀態。 |
| `netAmount`、`taxAmount`、`totalAmount` | 採購未稅額、稅額及總額。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### PurchaseOrderItem｜採購明細 (`purchase_order_items`)

| 欄位 | 用途 |
|---|---|
| `id` | 明細識別碼。 |
| `purchaseOrderId` | 所屬採購單 ID。 |
| `projectId` | 此列成本所屬專案；專案採購明細必填，同一單多案場時拆成多筆明細。 |
| `productId` | 對應料件／產品 ID。 |
| `description` | 品名或明細說明，亦支援一次性雜項。 |
| `itemType` | 材料或服務；服務免庫存並需指定費用碼。 |
| `expenseCodeId` | 服務明細的費用科目碼。 |
| `quantity` | 採購數量。 |
| `unitPrice` | 單價；可空以支援現場盲收。 |
| `lineAmount` | 明細金額。 |
| `isPrepaidDeduction` | 是否以預付備料扣抵。 |
| `isDeleted` | 軟刪除標記。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### InboundReceipt｜進貨簽收單 (`inbound_receipts` / 原 `goods_receipts`)

> **架構定位**：**【現場進貨簽收主表 · A 模式直入案場成本 · 與會計大水池無縫對接】**。
> 專責記錄材料送達現場之點收事實，直接歸戶案場成本（A 模式）。落實職責分離（Separation of Concerns）：**進貨嚴格不碰發票號碼、不做折讓扣款、不排定付款日**；單據過帳後自動以 `PENDING_BILLING` 狀態沉澱於廠商帳款大水池，待會計月底拉單勾稽。
> 支援「極速打單工作台 (Excel-like Grid)」、「多草稿抽屜隨時切換與轉正」、「輸入失焦強制正規化 (onBlur Normalization)」，並徹底落實「防幽靈案場污染憲法」。

| 欄位 | 用途 |
|---|---|
| `id` | 進貨簽收單識別碼 (UUID)。 |
| `receiptNumber` | 進貨單號（編碼規範: `INB-YYYYMM-0001`，具備 `UNIQUE NOT NULL` 物理鐵壁）。 |
| `companyId` | **開票／歸屬營運法人 ID**：進貨時可選填已知開票公司，或維持預設 `'UNASSIGNED'`（`⏳ 尚未指定開票公司`），保留案場真實歸屬不失真；未定公司單據於所有子公司應付對帳水池皆可檢視並選入，待會計應付對帳單 `APPROVED` 且為單一買受法人時自動回寫正式 `companyId`。 |
| `projectId` | **歸屬工區案場 ID (A 模式)**：材料送達現場即直接歸戶該專案成本，免去中心庫存倉庫與領料調撥手續。<br>• **廠內自用收斂**：若為公務車輛維修、廠務修繕、公共常備備料，固定指向單一內部成本中心 `PRJ-INTERNAL`，絕不污染專案主檔。 |
| `projectNameSnapshot` | **案場工程或廠內資產全銜快照**：若為工程案場則儲存案場全銜（如「3310新建工程」）；若為廠內資產/修繕/備料，儲存標準全銜快照（如「廠內貨車 [358-AB]」、「廠房修繕 (屋頂翻修/地坪/水電)」、「廠內公共儲備庫存 (常備用料)」）。 |
| `vendorId` | 合作廠商／供應商商業夥伴 ID (Vendor BP ID)。 |
| `vendorNameSnapshot` | 廠商名稱全銜快照（如「中國鋼鐵股份有限公司」，輸入簡稱失焦自動正規化後寫入）。 |
| `vendorTaxIdSnapshot` | 廠商統一編號快照（8 碼）。 |
| `deliveryNoteNumber` | **廠商送貨單號／簽收單號**：現場紙本簽收單之單據號碼，供月底對帳核對憑據。<br>• **打單預設與自動補號**：極速打單工作台與單筆彈窗預設**絕對留空**；草稿 (`DRAFT`) 允許留空，正式過帳 (`POSTED`) 時若仍未填寫紙本單號，系統自動配發 **`SYS-AUTO-YYYYMMDD-0001`** 順序編碼（介面以 `🤖 系統自編` 專屬徽章區分真實單號）。 |
| `receivedDate` | 現場實收簽收日期 (YYYY-MM-DD)。 |
| `receivedBy` | 現場點收人／簽收同仁姓名快照（如「王主任」）。 |
| `totalAmount` | 進貨未稅總金額（明細小計合計，作為會計核算基準）。 |
| `billingStatus` | 請款對帳狀態：<br>• `PENDING_BILLING`：待對帳請款（貨已進、簽收無誤，於廠商大水池中沉澱）。<br>• `BILLED`：已對帳請款（會計已勾選納入應付對帳單）。 |
| `reconciliationId` | **會計對帳單勾稽外鍵 (Hook)**：未請款為 `NULL`；未來會計對帳單過帳時自動回填所屬 `reconciliationId`，實現雙模組乾淨對接。 |
| `reconciliationNumber` | 會計對帳單單號快照（未對帳為 `NULL`，對帳過帳後快照保留）。 |
| `purchaseOrderId` | 對應採購單 ID（選填；首階段優先獨立運作，未來擴充採購模組時無縫關聯）。 |
| `status` | 單據狀態：`DRAFT`（草稿抽屜暫存）、`POSTED`（已正式過帳入水池）、`VOIDED`（作廢）。 |
| `attachmentFileId` | 現場簽收單拍照圖檔／PDF 掃描檔 ID（調用 Vault 附件庫，供會計遠端查核紙本筆跡）。 |
| `attachmentFileName` | 現場簽收單拍照圖檔原始檔名快照。 |
| `notes` | 進貨簽收備註（包含拆單原因／備註說明）。 |
| `parentReceiptId`、`parentReceiptNumber` | **明細層拆單血緣欄位**：若本單由他單拆出，記錄母單 ID 與母單號（如 `INB-202612-0004`）；本單單號自動採後綴流水編碼（如 `INB-202612-0004-1`、`-2`）。 |
| `splitGroupTag` | *(歷史相容欄位)* 舊版預分組標籤欄位保留 Schema 相容性；現行工作流已移除 UI 預設假標籤，拆單時改填寫「分拆原因／備註」與選填真實開票公司。 |
| `isDeleted` | 軟刪除標記（預設 `0`）。 |
| `version` | 樂觀鎖版本號（預設 `1`）。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

> **🛡️ 職責分離憲法鐵律 (Separation of Concerns Safeguard)**：
> 1. 進貨單嚴格不儲存 `invoiceNumber`（發票號碼）、`taxAmount`（營業稅）、`discountAmount`（折讓金額）、`paymentDueDate`（預計付款日）或票據欄位。
> 2. 上述財務與發票欄位嚴格歸屬於會計模組之 `AccountsPayableReconciliation`（應付對帳單），確保現場打單最精簡、財務對帳最精確。
> 3. **防幽靈案場憲法 (Anti-Ghost-Project Constitution)**：極速打單工作台全面禁止呼叫 `quickCreateProject()`。未建檔之新案場必須引導回「案場工程模組」由主管核定建檔；廠內車輛與資產一律收斂至 `PRJ-INTERNAL`。
> 4. **多草稿抽屜生命週期**：工作台支援儲存多份獨立草稿（`status = 'DRAFT'`），草稿載入編輯後正式過帳立即轉換為 `status = 'POSTED'` 並自動清空工作台，防止歷史單據殘留與重複開單。

### InboundReceiptItem｜進貨明細 (`inbound_receipt_items` / 原 `goods_receipt_items`)

| 欄位 | 用途 |
|---|---|
| `id` | 進貨明細識別碼 (UUID)。 |
| `receiptId` | 所屬進貨簽收單 ID (`InboundReceipt.id`)。 |
| `itemCode` | 料件或工項代碼（選填，支援一次性或自訂品項）。 |
| `itemName` | 材料品名全銜（如「國產實業 4000psi 預拌混凝土」、「環球石膏板 12mm」）。 |
| `spec` | 規格型號／尺寸（如「抗滲型」、「3x6 台尺」）。 |
| `unit` | 計量單位（如「包」、「m³」、「噸」、「才」、「塊」、「式」）。 |
| `quantity` | 現場實收數量。 |
| `unitPrice` | 約定進貨單價（最多 2 位小數）。 |
| `lineTotal` | 行金額小計（`quantity * unitPrice`）。 |
| `notes` | 單列備註。 |
| `projectId` | **【方案二】明細級歸屬案場／廠內資產 ID**：允許一張送貨單涵蓋不同案場料件，各明細獨立指向所屬案場（留空時自動回退至單頭 `InboundReceipt.projectId`）。 |
| `projectNameSnapshot` | 明細級案場／廠內資產名稱快照。 |
| `projectCodeSnapshot` | 明細級案場代碼／資產編號快照。 |
| `billingOwnership` | **明細帳務歸屬（預設 `SELF`／底層相容欄）**：極速與單筆打單 UI 預設一律寫入 `SELF`（計入我方案場進貨成本與應付帳款，協力直付切帳統一由會計端 `ap_reconciliation_splits` 處理）；底層仍保留 `PARTNER_DIRECT` 相容識別供歷史紀錄讀取備查（不計入我方應付與案場 `actualCost`）。 |
| `directPayPartnerId` | 歷史／底層協力廠商直付對象夥伴 ID（僅當相容紀錄為 `billingOwnership = 'PARTNER_DIRECT'` 時使用）。 |
| `directPayPartnerNameSnapshot` | 協力廠商直付對象名稱快照。 |
| `isDeleted` | 軟刪除標記。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### AccountsPayableReconciliation｜會計廠商應付對帳單 (`ap_reconciliations`)

> **架構定位**：**【會計對帳水池核心 · 會計管帳／出納管錢之雙向交接單據 · 防重複鎖定】**。
> - 每逢月底月初，會計拉出廠商大水池中所有 `PENDING_BILLING` 進貨簽收單勾選核對；無論存為草稿 (`DRAFT`)、退回重算 (`RETURNED`)、核准送出納 (`APPROVED`) 或已放款 (`PAID`)，只要尚未作廢 (`VOIDED`)，所勾選之進貨單一律鎖定為 `BILLED`，徹底杜絕同一進貨單重複建立請款。
> - **職能分離**：會計僅核對買受/立帳法人 (`companyId`)、折讓 (`discountAmount`)、動態稅率營業稅 (`taxType`/`taxAmount`) 與發票字軌，**不指定付款方式／銀行／支票日期**；核准後抛轉出納挑選專戶、付款方式與票據到期日，出納亦可退回 (`RETURNED`) 交由會計重算。

| 欄位 | 用途 |
|---|---|
| `id` | 應付對帳單識別碼。 |
| `reconciliationNumber` | 對帳單號（編碼規範: `REC-YYYYMM-0001`，`UNIQUE NOT NULL`）。 |
| `companyId` | 本期入帳／稅務申報（買受人）法人公司 ID。 |
| `vendorId` | 廠商商業夥伴 ID。 |
| `vendorName` | 廠商名稱快照。 |
| `billingPeriod` | 對帳期別（如 `2026-10`）。 |
| `inboundTotalAmount` | 本期勾選進貨單之原始金額總和。 |
| `discountAmount` | **折讓金額（粉紅扣款，以正數儲存）**：如領現金折讓、議價零頭扣減。 |
| `taxType` | 稅額計算模式（`TAX_EXCLUSIVE` 外加稅率 / `TAX_INCLUSIVE` 內含反推 / `TAX_EXEMPT` 免稅；稅率動態讀取 `TAX_RATE`）。 |
| `taxAmount` | 本期營業稅額（免稅強制為 0；支援尾差容差微調）。 |
| `netPayableAmount` | 本期應付淨額（外加：`本金 - 折讓 + 稅額`；內含：`本金 - 折讓`；免稅：`本金 - 折讓`）。 |
| `invoiceNumber` | 本期發票號碼（多發票以逗號分隔或關聯發票主表；免用發票註記 `NONE`；跨期補票註記 `PENDING_NEXT`）。 |
| `hasInvoice` | 本期是否具備發票（`BOOLEAN`）。 |
| `paymentDueDate` | **預計付款日 / 約定到期參考日**（出納開立支票或電匯放款時可動態覆寫實際付款日）。 |
| `designatedPaymentMethod` | 出納放款方式快照或預填註記（`CHECK` / `TT` / `CASH`）。 |
| `designatedBankAccountId` | 指定或實際出款銀行帳戶 ID。 |
| `designatedBankAccountName` | 出款銀行帳戶名稱快照。 |
| `designatedCheckNumber` | 預定／關聯支票號碼快照。 |
| `paymentTermNotes` | 會計交付給出納之付款條件或協議提醒備註（供出納審核放款參考）。 |
| `isBossAdvance` | 特例標記：有發票時允許由老闆私帳代墊（受 `BOSS_ACCOUNT_INVOICE_POLICY` 控制）。 |
| `bouncedCheckNumber` | 曾發生退票之原支票號碼（退票重付警訊用）。 |
| `bouncedReason` | 退票／跳票原因說明。 |
| `bouncedAt` | 退票記錄時間戳記。 |
| `returnedReason` | **【雙向退回閉環】** 出納退回會計重算之具體原因（例如稅額、發票、折讓或買受法人誤植）。 |
| `returnedBy` | 執行退回操作之出納人員姓名快照。 |
| `returnedAt` | 退回會計時間戳記。 |
| `partnerDirectCostAdjustmentsJson` | **協力直付轉出案場成本扣減快照 (JSON)**：當 AP 對帳拆列包含 `PARTNER_DIRECT`（月底拆帳轉由協力廠商直付）且核准立帳 (`APPROVED`/`PAID`) 時，記錄已依案場比例自 `projects.actualCost` 扣除之 `{ projectId: amount }` 映射，退回/作廢/重算時據此精準還原。 |
| `status` | 對帳單狀態五態機：`DRAFT`（會計草稿）、`RETURNED`（出納退回重算）、`APPROVED`（會計核准立帳／已送出納待放款）、`PAID`（已放款沖銷完工）、`VOIDED`（作廢並釋放進貨單回大水池）。 |
| `reconciledBy` | 對帳會計人員姓名。 |
| `approvedBy` | 覆核送單人員姓名。 |
| `disbursedAt` | 實際出納放款日期／時間戳記。 |
| `notes` | 對帳備註說明。 |
| `receiptIds` | 勾稽綁定之進貨簽收單 ID 清冊 JSON 陣列（例如 `["INB-01","INB-02"]`）。 |
| `isDeleted`、`version`、`createdAt`、`updatedAt` | 憲法標準欄位。 |

### ApReconciliationInvoiceSplit｜應付對帳單多發票／跨法人／混合現金拆帳明細表 (`ap_reconciliation_splits`)

> **架構定位（雙層拆帳機制 — 第一層總額／多發票／協力直付拆帳）**：解決單次向廠商進貨需「開立多張較小金額發票（避開單張鉅額發票查稅風險）」、「跨不同法人（甲／乙公司）各別領取發票並各自以自身公司銀行戶出金（禁止法人間代墊）」、「部分未稅現金無發票 ＋ 部分開立含稅發票」或「代叫料月底對帳時拆分一部分由協力廠商直接付款 (`PARTNER_DIRECT`)」之混合請款需求。會計於對帳單核對 `SUM(netAmount) === inboundTotalAmount - discountAmount`，並由系統依各列 `buyerCompanyId` 同步寫入 `fin_invoices`（`PARTNER_DIRECT` 列強制 `hasInvoice = 0`、`taxAmount = 0`、`totalAmount = 0`，不入我方發票、不出現於出納代付與總應付統計，並按比例自對應案場 `actualCost` 扣除該直付淨額）；出納工作台依每列我方應付 `APPROVED` 拆帳項目獨立開票／電匯／現金放款，各法人僅能操作自己權限與銀行專戶，全數 Active 非直付拆帳列皆 `PAID` 時母對帳單始轉為 `PAID`。

| 欄位 | 用途 |
|---|---|
| `id` | 拆帳明細列識別碼 (`APS-...`)。 |
| `reconciliationId` | 所屬母應付對帳單 ID (`ap_reconciliations.id`)。 |
| `seqIndex` | 拆帳序號（`1, 2, 3...`，出納卡片顯示 `#1`、`#2`）。 |
| `splitMode` | 拆帳模式：`INVOICE`（正常發票拆列）、`NO_INVOICE_CASH`（無發票現金價）、`PARTNER_DIRECT`（協力廠商直付轉出備查，不入我方應付）。 |
| `buyerCompanyId` | 本列發票買受與實際出款法人 ID（如甲公司、乙公司；`PARTNER_DIRECT` 僅留歸屬識別不出款）。 |
| `directPayPartnerId`、`directPayPartnerName` | 當 `splitMode = 'PARTNER_DIRECT'` 時紀錄直接付款之協力廠商夥伴 ID 與名稱快照。 |
| `hasInvoice` | 是否開立發票（`1` = 開立營業稅發票；`0` = 免用發票／現金價或 `PARTNER_DIRECT`，稅額強制為 `0`）。 |
| `invoiceNumber`、`invoiceDate` | 本列發票字軌號碼與發票日期（無發票或 `PARTNER_DIRECT` 留空）。 |
| `taxType` | 計稅方式（有發票為 `TAX_EXCLUSIVE` 外加稅；現金免票／協力直付為 `TAX_EXEMPT`）。 |
| `netAmount`、`taxAmount`、`totalAmount` | 本列未稅本金（參與平帳驗證）、發票稅額（`PARTNER_DIRECT` 強制 `0`）與含稅實付應付額（`PARTNER_DIRECT` 強制 `0`）。 |
| `isBossAdvance` | 特例標記：該有發票拆帳列是否核准由老闆私帳代墊。 |
| `status` | 該拆帳列獨立狀態（`DRAFT` / `RETURNED` / `APPROVED` / `PAID` / `VOIDED`；`PARTNER_DIRECT` 核准後直接免出金標為 `PAID`）。 |
| `paymentId`、`disbursedAt` | 該拆帳列放款後綁定之付款單 ID (`fin_payment_records.id`) 與放款時間戳記。 |
| `notes`、`createdAt`、`updatedAt` | 本列備註（如「甲公司第一張 60 萬支票」、「協力廠水電工程行直付轉出」）及時間戳記。 |

供應商預付備料不另建 `PrepaidMaterialLedger`；採購端使用財務模組的共用 `PrepaymentLedger`，以 `partnerId`、`itemId`、`unitPrice`、`remainingQty` 及 `balanceAmount` 查詢對應預付批次。

### InternalVirtualCashPool｜內部虛擬資金池

| 欄位 | 用途 |
|---|---|
| `id` | 虛擬資金交易識別碼。 |
| `transactionDate` | 資金交易日期。 |
| `amount` | 收支金額；規格允許正負數表示流入／流出。 |
| `description` | 資金用途說明。 |
| `createdBy` | 操作者 ID，限授權管理者。 |
| `isDeleted` | 軟刪除標記。 |
| `createdAt` | 建立時間。 |

**規格提及、模型待補：**異常暫存的尾差調整額、調整原因及覆核人尚無專用欄位；Landed Cost 分攤模式及金額尚無資料模型。發票法人歸戶由共用 Invoice 的 `taxReportingCompanyId` 負責，不放在進貨或採購單；發票勾稽狀態由 `AccountsPayableReconciliation` 與 `BillingInvoiceMapping` 推導，不在 `InboundReceipt` 重複存發票號碼與 `isBilled`。

## 發包合約與估驗計價

### Subcontract｜發包合約 (`subcontracts`)

| 欄位 | 用途 |
|---|---|
| `id` | 發包合約識別碼。 |
| `companyId` | 合約歸屬法人。 |
| `projectId`、`subcontractorId` | 所屬專案及下包商 ID（含 `projectName`、`subcontractorName` 快照）。 |
| `contractCode` | 合約編號（`SC` 自動跳號，具 `UNIQUE NOT NULL` 約束）。 |
| `contractName` | 合約名稱。 |
| `contractType` | 合約計價方式：`LUMP_SUM`（總價承攬）或 `UNIT_PRICE`（單價實作實算）。 |
| `isTaxExclusive` | 是否開立 5% 營業稅發票 (`1`)；為 `0` 時代表免稅工班（估驗稅額強制鎖定 `0`）。 |
| `originalAmount` | 簽約原始總金額（啟用後封印唯讀，增減一律經變更單處理）。 |
| `totalAmount` | 目前合約天花板總額 (`originalAmount + 已核准加項 - 已核准追減`)。 |
| `retentionMethod` | 保留款扣留模式（`MANUAL` 手動 / `PER_PERIOD` 按期比例試算 / `NONE` 無保留款）。 |
| `retentionRate` | 保留款扣留參考百分比（預設 `10`）。 |
| `prepaidAmount`、`prepaidRemaining` | 合約期初預付款總額與尚未沖抵之預付款餘額。 |
| `startDate`、`endDate`、`notes` | 工期起訖日與備註條款。 |
| `status` | 合約狀態：`ACTIVE`（生效執行中）、`CLOSED`（最後一期過帳自動結案）、`TERMINATED`（終止）。 |
| `isDeleted`、`createdAt`、`updatedAt` | 軟刪除旗標與建立／最近更新時間。 |

### SubcontractChangeOrder｜發包追加減變更單 (`subcontract_change_orders`)

| 欄位 | 用途 |
|---|---|
| `id` | 變更單識別碼。 |
| `subcontractId` | 所屬發包合約 ID。 |
| `coNumber` | 變更單號（`CO` 自動跳號）。 |
| `itemType` | `NORMAL`（追加工程）或 `DEDUCTION`（追減扣項；一律以正數儲存並套用粉紅 UI）。 |
| `amount` | 變更金額（恆為正數）。 |
| `reason` | 變更設計或現場追加減原因說明。 |
| `status` | 簽核狀態：`PENDING`（待審核，戰情列為風險提示）、`APPROVED`（核准並即時重算合約天花板與案場承諾成本）、`REJECTED`（駁回）。 |
| `createdBy`、`createdAt`、`approvedAt`、`isDeleted` | 建單人、建檔日期、核准日期與軟刪除旗標。 |

### Valuation｜下包估驗計價單 (`valuations`)

| 欄位 | 用途 |
|---|---|
| `id` | 估驗單識別碼。 |
| `valuationNumber` | 估驗單號（`VL` 自動跳號，具 `UNIQUE NOT NULL` 約束）。 |
| `subcontractId`、`projectId`、`subcontractorId`、`companyId` | 所屬分包合約、案場、下包商與應付歸屬法人。 |
| `periodIndex`、`periodName`、`billingPeriod` | 估驗期數序號、期別摘要名稱、歸屬帳期 (`YYYY-MM`)。 |
| `previousCumulativeAmount`、`cumulativeProgressPct` | 本期前歷次累計毛額快照與本次累計進度百分比。 |
| `grossAmount` | 本期請款毛額（`isFinalPeriod = 1` 時強制鎖定合約尚未請領餘額）。 |
| `retentionDeductionAmount` | 本期扣留保留款金額。 |
| `prepaidDeductionAmount` | 本期預付款沖抵金額（上限為合約 `prepaidRemaining`）。 |
| `otherDeductionAmount` | 本期粉紅扣款／罰款扣減總額（資料庫存正數）。 |
| `netPayableAmount` | 扣減後未稅計稅基準 (`gross - retention - prepaid - otherDeduction`)。 |
| `isTaxExclusive`、`taxRate`、`taxAmount` | 本期是否外加營業稅、稅率（預設 `0.05`；免稅鎖 `0`）與計算稅額。 |
| `totalAmount` | 本期實付含稅總額 (`netPayableAmount + taxAmount`)。 |
| `isFinalPeriod` | 最後一期結案硬鎖閘門 (`1` 時強制結清合約餘額並於過帳後結案合約)。 |
| `overrideReason` | 超越合約天花板之特簽核准理由（或作廢原因紀錄）。 |
| `apId`、`reconciliationId`、`approvedBy` | 過帳拋轉生成之 `accounts_payable` ID、`ap_reconciliations` ID 與核准主管快照。 |
| `status` | 狀態機：`DRAFT`、`SUBMITTED`、`PENDING_OVERRIDE`（超額待特簽）、`APPROVED`、`POSTED`（已過帳入 AP）、`VOIDED`。 |
| `counterpartyNameSnapshot`、`projectNameSnapshot` | 過帳／鎖定實體名稱快照。 |
| `isDeleted`、`version`、`createdAt`、`updatedAt` | 軟刪除旗標、樂觀鎖版次與時間戳。 |

### ValuationItem｜下包估驗工項明細 (`valuation_items`)

| 欄位 | 用途 |
|---|---|
| `id` | 明細識別碼。 |
| `valuationId` | 所屬估驗單 ID。 |
| `itemType` | `NORMAL`（施工計價工項）或 `DEDUCTION`（粉紅扣款減項；一律以正數儲存）。 |
| `itemName`、`unit` | 工項／扣款項目說明與計量單位。 |
| `contractQuantity`、`contractUnitPrice`、`previousQty`、`currentQty` | 合約數量／單價、前期累計量與本期估驗數量。 |
| `currentAmount` | 本列估驗或扣款金額（恆存正數）。 |
| `remark` | 明細備註說明。 |

## 財務會計與金流

### PrepaymentLedger｜預付款／預收款共用台帳

| 欄位 | 用途 |
|---|---|
| `id` | 預付款／預收款台帳識別碼。 |
| `companyId` | 資金所屬法人。 |
| `partnerId` | 供應商或客戶商業夥伴 ID。 |
| `advanceDirection` | 區分供應商預付款與客戶預收款。 |
| `sourceDocumentType`、`sourceDocumentId` | 原始付款、收款或合約來源。 |
| `transactionDate` | 預付款／預收款發生日期。 |
| `itemId` | 供應商預購料件；一般客戶預收款可空。 |
| `unitPrice` | 供應商預購價格批次。 |
| `originalQty`、`remainingQty` | 原始預購數量及尚未領用數量。 |
| `originalAmount` | 原始預付／預收金額。 |
| `appliedAmount` | 已沖抵金額。 |
| `balanceAmount` | 尚未沖抵餘額。 |
| `currency` | 資金幣別。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### RetentionLedger｜應收／應付保留款台帳

| 欄位 | 用途 |
|---|---|
| `id` | 保留款事件識別碼。 |
| `companyId` | 保留款所屬法人。 |
| `direction` | `AR` 業主應收或 `AP` 下包應付。 |
| `contractId` | 業主或發包合約 ID。 |
| `sourceDocumentType`、`sourceDocumentId` | 產生扣留／釋放的估驗或來源單據。 |
| `retentionDeductionAmount` | 本次新增扣留額。 |
| `retentionReleaseAmount` | 本次釋放額。 |
| `balanceAmount` | 本事件後尚未釋放餘額。 |
| `transactionDate` | 扣留／釋放事件日期。 |
| `currency` | 保留款幣別。 |
| `createdAt` | 台帳事件建立時間。 |

### Invoice｜共用發票主檔 (`fin_invoices`)

> **設立緣由（雙向發票集中管理中心）**：解決營造業常發生「一張發票對應多張進貨/對帳單，或一張估驗/對帳單分期補多張發票（多對多）」、以及「進貨現場法人與實際開票/申報稅務法人分離」的痛點。將所有進項 (`INPUT`) 與銷項 (`OUTPUT`) 發票統一收斂於發票主檔，依 `(taxReportingCompanyId, issuerTaxId, invoiceNumber)` 強制去重防呆。

| 欄位 | 用途 |
|---|---|
| `id` | 發票識別碼。 |
| `invoiceType` | `INPUT`（進項發票）或 `OUTPUT`（銷項發票）。 |
| `invoiceNumber` | 發票字軌號碼（與申報法人、開立方統編構成唯一鍵）。 |
| `invoiceDate` | 發票開立日期。 |
| `taxReportingCompanyId` | 本系統負責申報／入帳的法人（進項為買受公司、銷項為開立公司）。 |
| `issuerTaxId`、`issuerName` | 發票開立方統一編號及名稱快照。 |
| `buyerTaxId`、`buyerName` | 發票買受方統一編號及名稱快照。 |
| `netAmount`、`taxAmount`、`totalAmount` | 未稅銷售額、營業稅額及含稅總額。 |
| `status` | `VALID`（有效）、`VOIDED`（作廢）或 `CREDITED`（折讓）。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### BillingInvoiceMapping｜發票與來源單據勾稽 (`fin_billing_invoice_mappings`)

| 欄位 | 用途 |
|---|---|
| `id` | 勾稽識別碼。 |
| `invoiceId` | 共用 Invoice ID。 |
| `sourceDocumentType`、`sourceDocumentId` | 被勾稽的 `AP` / `AR` / `INBOUND` / `PROGRESS_BILLING` 等來源單據。 |
| `mappedAmount` | 此發票分配到來源單據的金額，支援多對多及跨月勾稽。 |
| `createdAt` | 勾稽建立時間。 |

### CompanyBankAccount｜公司銀行帳戶與支票簿主檔 (`company_bank_accounts`)

> **架構定位**：依公司法人嚴格隔離可出款專戶（大巨營造不可誤用宏達機電銀行戶出金），整合支票簿字軌與跳號計數、可用支付方式旗標 (`supportsCheck` / `supportsTransfer`)，以及專戶覆寫級每月開票付款日 (`paymentScheduleDays`)。老闆私人代墊專戶以 `isVirtualAccount = 1` / `companyId = 'BOSS-01'` 隔離識別。

| 欄位 | 用途 |
|---|---|
| `id` | 銀行帳戶識別碼（如 `BANK-01`、`BANK-BOSS`）。 |
| `companyId` | 所屬公司法人 ID（或老闆私帳 `BOSS-01`）。 |
| `bankCode`、`bankName`、`branchName` | 金融機構代碼、銀行名稱與分行名稱。 |
| `accountNumber`、`accountName` | 銀行帳號與戶名。 |
| `isVirtualAccount` | 是否為虛擬代墊專戶（`1` 表老闆私帳／虛擬口袋，預設對有發票交易隔離）。 |
| `initialBalance`、`currentBalance` | 期初餘額與即時帳面餘額（電匯放款/支票綠燈兌現時自動扣減）。 |
| `currency`、`status` | 幣別（預設 `TWD`）與啟用狀態（`ACTIVE` / `DISABLED`）。 |
| `checkPrefix` | 支票簿字軌前綴（如 `TW`、`CT`、`ES`、`CQ`）。 |
| `nextCheckNumber` | 下一張支票連續流水號（開票時自動預填並可人工修改，開票過帳後自動 `+1`）。 |
| `checkDigits` | 支票流水號碼位數（預設 `6`）。 |
| `supportsCheck` | 是否支援開立支票（`1` / `0`，作為出納選單支票選項防呆依據）。 |
| `supportsTransfer` | 是否支援銀行轉帳／電匯（`1` / `0`）。 |
| `paymentScheduleDays` | 此銀行專戶專屬之每月固定付款日規則（如 `7,17,27`；留空則回退繼承法人與全域設定）。 |

### PaymentRecord｜出納放款／資金收支主檔 (`fin_payment_records`)

| 欄位 | 用途 |
|---|---|
| `id` | 付款紀錄識別碼。 |
| `companyId` | 付款所屬法人。 |
| `currency` | 幣別，預設新台幣（`TWD`）。 |
| `paymentNo` | 付款單號（`PAY-YYYYMM-0001`，`UNIQUE NOT NULL`）。 |
| `bankAccountId`、`bankAccountName` | 出款銀行帳戶 ID（現金無帳戶時為 `CASH`）與帳戶名稱快照。 |
| `targetBankAccountId` | 內部資金調撥時的轉入銀行帳戶。 |
| `partnerId`、`partnerName`、`customVendorName` | 受款商業夥伴 ID、名稱快照或未建檔零星廠商名稱。 |
| `paymentMethod` | 實際支付方式：`CHECK`（開立期票支票）、`TT`（銀行電匯轉帳）、`CASH`（零用金現金）。 |
| `isReversal` | 是否為退匯、退票等迴轉單。 |
| `documentDate` | 發票或原始憑證實際發生日。 |
| `postingDate` | 會計入帳日，受期間關帳限制。 |
| `totalAmount` | 實付付款單總額。 |
| `status` | `DRAFT`、`PENDING_APPROVAL`、`POSTED`、`VOIDED`、`DISPUTED`。 |
| `isReconciled`、`reconciledAt` | 是否已完成銀行調節及完成時間。 |
| `isBossAdvance` | 是否為老闆私帳特例代墊（計入股東往來）。 |
| `voidReason`、`notes` | 作廢原因（含退票回滾自動寫入說明）與付款備註。 |
| `isDeleted`、`version`、`createdAt`、`updatedAt` | 憲法標準欄位。 |

### PaymentLineItem｜付款沖銷明細 (`fin_payment_line_items`)

| 欄位 | 用途 |
|---|---|
| `id` | 付款明細識別碼。 |
| `paymentId` | 所屬付款單 ID。 |
| `sourceType`、`sourceId`、`sourceNumber` | 來源單據類型（`AP`/`PO`/`SUB`/`EXP`）、來源單據 ID 及單號快照。 |
| `itemType` | `STANDARD`（常規加項）或 `DEDUCTION`（粉紅代扣減項；減項以正數保存）。 |
| `appliedAmount` | 本次實際沖抵應付金額。 |
| `feeAmount`、`isFeeAbsorbedByCompany` | 銀行手續費及是否由公司外加吸收（不內扣廠商貨款）。 |
| `discountAmount` | 廠商尾數折讓／抹零額。 |
| `offsetExpenseId` | 被沖銷的專案代墊費用 ID。 |
| `withholdingTaxAmt`、`nhiAmt` | 代扣所得稅與二代健保補充保費。 |
| `splitId` | 若本次付款為多發票／跨法人拆帳對帳單之單一拆帳列，記錄對應之 `ap_reconciliation_splits.id`。 |
| `projectId`、`notes` | 成本歸屬專案與明細備註。 |

### BankCheck / CheckDetail｜銀行應收付支票台帳 (`bank_checks`)

> **架構定位**：支票三燈號生命週期中心：`ISSUED`（🟡 黃燈已開立未兌現，不扣實體存款但計入資金負債）➔ `DEPOSITED`（🔵 已託收）／ `CLEARED`（🟢 綠燈存摺兌現扣款） / `BOUNCED`（🔴 紅燈退票跳票，觸發付款單作廢與應付對帳單 `REPAY` 或 `REBILL` 回滾） / `VOIDED`（作廢）。結合 `TaiwanBankChequeRow` 精簡單行票據表單（自動組合「銀行＋分行」、帳號、票號、金額、開票/到期日、是否畫線 `isCrossed`、是否禁背 `isNonNegotiable` 與系統推算方向狀態，免去手動誤選收發狀態風險）。

| 欄位 | 用途 |
|---|---|
| `id` | 支票明細識別碼。 |
| `checkNumber` | 支票號碼（`UNIQUE NOT NULL`）。 |
| `type` | 票據方向（由系統依開票放款或收款沖銷作業情境自動決定）：`PAYABLE`（應付開出支票）或 `RECEIVABLE`（應收收受支票）。 |
| `companyId` | 所屬公司法人 ID。 |
| `counterpartyName` | 受款人／發票人對象名稱快照。 |
| `amount` | 票面金額。 |
| `issueDate` | 發票／開票日期。 |
| `dueDate` | 約定票面到期／預計兌現日期（支票雷達主要過濾排序鍵）。 |
| `bankCode`、`bankName`、`branchName`、`drawerBank` | 承辦／付款金融機構 3 碼代碼、銀行名稱、分行名稱與合併顯示付款行名稱（如「臺灣銀行 虎尾分行」）。 |
| `accountNumber`、`payeeName` | 支存帳號與受款人抬頭（支援一鍵帶入公司或夥伴名稱）。 |
| `isCrossed`、`isNonNegotiable` | 支票面額控管防呆：是否畫線（平行線限存帳戶，`DEFAULT 1`）與是否禁止背書轉讓（`DEFAULT 1`）。 |
| `chequeFiles` | 支票正反面圖檔／PDF 掃描檔清單 JSON（供燈箱與檢視視窗預覽）。 |
| `paymentId` | 對應付款單 ID（關聯 `fin_payment_records.id`）。 |
| `expectedClearanceDate` | 預計兌現日期，供每日資金負載試算與現金流預測。 |
| `actualClearanceDate` | 實際兌現日期，供存摺調節對帳。 |
| `status` | 支票狀態（系統依作業流轉控制）：`ISSUED`（黃燈）、`DEPOSITED`（已託收）、`CLEARED`（綠燈）、`BOUNCED`（紅燈退票）、`VOIDED`（作廢）。 |
| `replacesCheckNumber` | 退票／作廢後補開新票時，記錄所替代之原支票號碼以維繫血緣。 |
| `reconciledApId`、`reconciledArId` | 關聯之應付對帳單 ID (`ap_reconciliations.id`) 或應收帳款 ID (`accounts_receivable.id`)，支援出納手動重連與「聯絡明細 ➔ 資金往來」唯讀同步。 |
| `voidReason`、`notes` | 退票／作廢事由與備註（含自動標記換補票提示）。 |

### SuspenseReceipt｜未知款項暫收池 (`fin_suspense_receipts`)

> **設立緣由（先收錢・後歸戶認領與稅務防誤報）**：營造實務常有銀行帳戶突然收到一筆匯款（出納看存摺確定有入帳，但匯款人寫家屬名、簡稱或未註明案場/工期，會計尚未查明是哪個業主或哪期款項）。**先由出納掛入暫收池讓銀行帳實相符，暫不認列營業稅與銷項發票；待向業主/工務查證確認歸屬案場後，再一鍵認領沖銷對應應收帳款 (`accounts_receivable`) 並觸發開立銷項發票**。

| 欄位 | 用途 |
|---|---|
| `id` | 暫收款紀錄識別碼。 |
| `companyId` | 暫收款歸屬法人。 |
| `bankAccountId`、`bankAccountName` | 實際匯入的銀行帳戶 ID 與帳戶名稱快照。 |
| `amount` | 暫收金額。 |
| `receivedDate` | 款項入帳日期。 |
| `payerInfo` | 銀行存摺顯示之匯入來源戶名／附言摘要（供會計與工務查證比對）。 |
| `isAllocated` | 是否已釐清並認領至應收帳款（`0` 待認領 / `1` 已認領；認領時才觸發發票與稅務認列）。 |
| `allocatedAmount`、`remainingAmount` | 支援分批拆沖認領：已認領累積金額及尚餘待認領金額。 |
| `allocatedToArId` | 認領後對應沖銷之應收帳款 ID（`accounts_receivable.id`）。 |
| `notes`、`createdAt` | 查證備註說明及建立時間。 |

### AccountReceivable｜業主應收帳款主檔 (`accounts_receivable`)

| 欄位 | 用途 |
|---|---|
| `id`、`arNumber` | 應收帳款識別碼及單號（`UNIQUE NOT NULL`）。 |
| `projectId`、`projectName` | 關聯工程案場 ID 與案場名稱快照。 |
| `customerId`、`customerName` | 業主夥伴 ID 與名稱快照。 |
| `companyId` | 應收歸屬／預計開票法人公司 ID（工務送審時可為待會計指定）。 |
| `title`、`lineItemsJson` | 本期請款摘要標題及多筆請款明細列 JSON（含各行未稅／內含／免稅設定）。 |
| `netAmount`、`taxType`、`taxAmount` | 未稅金額、計稅方式（`TAX_EXCLUSIVE` / `TAX_INCLUSIVE` / `TAX_EXEMPT`）、營業稅額。 |
| `amount`、`appliedAmount`、`remainingAmount` | 應收總額、已收沖抵金額、尚未收款餘額。 |
| `hasInvoice`、`invoiceFormat`、`invoiceIssueMode` | 是否開立發票、發票聯式（`THREE_PART` 三聯式 / `TWO_PART` 二聯式）、開立方式（`DELIVERED` 交付業主 / `SELF_RETAINED` 公司自主開立留存繳稅）。 |
| `invoiceNumber`、`invoiceDate` | 對應銷項發票字軌號碼與發票日期。 |
| `dueDate`、`status`、`notes` | 預計收款日、狀態（`OPEN` / `PARTIAL` / `COLLECTED` / `VOIDED`）與備註（工務模式 B 送審帶 `[工務對客明細送審]` 標記）。 |
| `bouncedCheckNumber`、`bouncedReason`、`bouncedAt` | 業主客票退票追蹤資訊。 |
| `createdBy`、`createdAt`、`updatedAt` | 建立人員、建立時間與更新時間。 |

### ArCollection｜業主應收收款沖銷紀錄 (`fin_ar_collections`)

| 欄位 | 用途 |
|---|---|
| `id`、`arId`、`arNumber` | 收款單識別碼、對應應收帳款 ID 及單號。 |
| `companyId`、`collectionMethod` | 收款歸屬法人及收款方式（`TT` 電匯、`CHECK` 客票、`CASH` 現金、`ADVANCE_OFFSET` 預收沖抵）。 |
| `bankAccountId`、`bankAccountName` | 實際入帳之公司銀行專戶或老闆私帳識別碼與名稱快照。 |
| `amount`、`feeAmount`、`overpaymentAmount`、`netReceivedAmount` | 實收金額、內扣手續費、溢收差額與實際入庫淨額。 |
| `checkNumber`、`checkIssueDate`、`checkDueDate` | 收受業主支票之票號、發票日與預計兌現日。 |
| `drawerBank`、`drawerBranch`、`drawerAccountNumber` | 業主客票付款銀行、付款分行與開票支存帳號（透過 `TaiwanBankChequeRow` 單行快選寫入）。 |
| `payeeName`、`isCrossed`、`isNonNegotiable` | 受款人抬頭、是否畫線（`DEFAULT 1`）與是否禁止背書轉讓（`DEFAULT 1`）。 |
| `receivedDate`、`suspenseId`、`status` | 實際收款日、若來自未知暫收認領則紀錄 `suspenseId`、狀態（`POSTED` / `PENDING_CLEARANCE` / `BOUNCED` / `VOIDED`）。 |
| `notes`、`createdBy`、`createdAt` | 備註、登錄人及建立時間。 |

### ProjectAdvance｜已知案場預收／貸款直掛帳戶 (`fin_project_advances`)

> **設立緣由（與未知暫收池徹底分流）**：已知案場的業主因銀行貸款先撥款，於尚未正式請款前先匯整筆款項，或實收溢付於該案場時，直接掛入該案場借貸預收帳，不混入未知暫收池，供後續對客對帳總表扣減與應收直接沖抵。

| 欄位 | 用途 |
|---|---|
| `id`、`projectId`、`projectName` | 預收紀錄 ID、關聯案場 ID 與名稱快照。 |
| `customerId`、`customerName`、`companyId` | 業主夥伴 ID/名稱及入帳法人 ID。 |
| `bankAccountId`、`bankAccountName`、`collectionMethod` | 入帳銀行帳戶／私帳 ID、名稱快照與收款方式。 |
| `amount`、`receivedDate`、`sourceType` | 預收／溢收金額、實際入帳日及來源類型（`EARLY_LOAN` 貸款先撥、`OVERPAYMENT` 溢收直轉）。 |
| `sourceArId`、`sourceCheckNumber` | 若來自某筆請款溢收或客票，紀錄來源 ID／票號。 |
| `notes`、`createdBy`、`createdAt` | 備註、經辦人及建立時間。 |

### PlannedInvoice｜401 預計請款與模擬開票表 (`fin_planned_invoices`)

| 欄位 | 用途 |
|---|---|
| `id`、`companyId`、`taxPeriod` | 模擬紀錄 ID、稅務申報法人 ID 與雙月稅期（如 `2026_01-02`）。 |
| `invoiceType`、`invoiceCategory`、`invoiceFormat`、`invoiceIssueMode` | 進/銷項別、401 類別、二/三聯式、交付或自主留存模式（尚未開立，不押發票號碼）。 |
| `partnerName`、`partnerTaxId`、`linkedProjectId`、`linkedArId` | 交易對象名稱/統編及關聯案場/AR。 |
| `netAmount`、`taxAmount`、`totalAmount` | 預計未稅金額、預估營業稅與總額。 |
| `status`、`convertedInvoiceId` | 狀態（`PLANNED` 試算中 / `CONVERTED` 已正式開票轉入 `fin_invoices` / `DEFERRED` 順延下期）及轉正後發票 ID。 |
| `notes`、`createdBy`、`createdAt`、`updatedAt` | 備註、建立人與時間戳記。 |

### CompanyTaxSetting｜各公司年度留抵稅額與常用費用預設 (`fin_company_tax_settings`)

| 欄位 | 用途 |
|---|---|
| `id`、`companyId`、`taxYear` | 設定 ID、法人 ID 與西元年度（`UNIQUE(companyId, taxYear)`）。 |
| `priorYearCreditTax` | 去年期初結轉留抵稅額（之後各期依上月應繳負數自動結轉，正數歸零）。 |
| `phonePresetsJson`、`electricityPresetsJson`、`personalVoucherLabel` | 該公司常用手機電信費與台電電號快捷設定 JSON，以及老闆個人支出標籤設定。 |
| `updatedAt` | 最後維護時間。 |

### 憲法版 OverpaymentPool｜溢付款池補充契約

| 欄位 | 用途 |
|---|---|
| `id` | 溢付款紀錄識別碼。 |
| `partnerId` | 發生溢付的商業夥伴 ID。 |
| `amount` | 溢付金額。 |
| `isResolved` | 是否已退款或轉為貸項通知。 |
| `resolvedBy` | 處理方式，例如 `REFUND` 或 `CREDIT_MEMO`。 |
| `createdAt` | 紀錄建立時間。 |

此憲法簡化模型與業主營運模組的 `OverpaymentPool` 不同：後者另有 `companyId`、`sourceValuationId`、`availableAmount`、`isFullyApplied`、`updatedAt`。兩者需確認是同一資金池的不同版本，還是收款端與業主 AR 的不同用途。

### BillingInvoiceMapping｜發票與請款勾稽

| 欄位 | 用途 |
|---|---|
| `mappedAmount` | 一張發票與請款單之間實際勾稽的金額，支援多對多及分次／跨月勾稽。 |

原憲法最初只明確提到 `mappedAmount` 及發票唯一範圍；模組與第五篇財務憲法現已同步加入 Invoice 與 BillingInvoiceMapping 欄位模型。

財務 Zod 另使用 `invoiceNumber`（發票字軌）、`reasonCode`（差異原因：無、容差沖銷、爭議短付、呆帳沖銷）、`expectedTotalAP`（預期應付總額）作驗證輸入；`CheckVoidSchema.checkId` 是作廢請求中的支票 ID，`voidReason` 對應付款單作廢原因。這些欄位並非全數在 PaymentLineItem 上持久化。

## 業主合約與營運進帳

### OwnerContract｜業主合約

| 欄位 | 用途 |
|---|---|
| `id` | 合約識別碼。 |
| `companyId`、`projectId` | 合約歸屬法人及專案 ID。 |
| `contractNo` | 合約編號。 |
| `contractType` | 主約或 VO 子合約。 |
| `pricingType` | 總價或單價承攬。 |
| `parentId` | VO 所屬主合約 ID。 |
| `currency` | 合約幣別。 |
| `contractAmount` | 合約總額。 |
| `targetMargin` | 目標毛利率警戒線。 |
| `clientId`、`shipToId`、`billToId`、`payerId` | 簽約業主、收貨方、發票方及實際付款方 ID。 |
| `recoupmentMode` | 預付款扣回模式：獨立流或預收池沖抵。 |
| `retentionMethod` | 保留款扣留方式。 |
| `retentionRate`、`retentionCapAmount` | 合約保留款比例及累計上限。 |
| `retentionInvoiceMode` | 保留款發票模式：全額或淨額。 |
| 預收款餘額 | 由共用 `PrepaymentLedger.balanceAmount` 彙總，不在合約重複保存。 |
| `taxToleranceAmount` | 合約層級稅額／平帳容差。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### ContractItem｜合約工項

| 欄位 | 用途 |
|---|---|
| `id` | 工項識別碼。 |
| `contractId` | 所屬合約 ID。 |
| `itemCode` | 工項代碼。 |
| `description` | 工項說明。 |
| `itemType` | 一般加項或追減項；減項以正數保存。 |
| `quantity`、`unitPrice` | 合約數量及單價。 |
| `lineAmount` | 工項合約金額。 |
| `cumulativeBilledQty`、`cumulativeBilledAmount` | 歷次累計計價數量及金額，用於超請檢查。 |

### BillingValuation｜業主估驗計價單

| 欄位 | 用途 |
|---|---|
| `id` | 計價單識別碼。 |
| `companyId`、`contractId` | 本期計價法人及所屬合約 ID。 |
| `periodName` | 估驗期別名稱。 |
| `isFinalPeriod` | 是否最後一期或提早結案期。 |
| `isReversal` | 是否紅字迴轉單，仍以正數輸入。 |
| `documentDate` | 憑證實際發生日。 |
| `postingDate` | 會計入帳日。 |
| `grossAmount` | 本期估驗總額。 |
| `retentionDeductionAmount` | 本期扣留保留款。 |
| `retentionReleaseAmount` | 本期請回／釋放保留款。 |
| `prepaymentAppliedAmount` | 本期沖抵業主預收款。 |
| `adminChargeOffAmt` | 管理者特批壞帳／折讓金額。 |
| `receivableAmount` | 計算後應收金額，供財務承接。 |
| `status` | 草稿、過帳、部分收款、已收款、爭議或作廢等狀態。 |
| `counterpartyNameSnapshot`、`counterpartyTaxIdSnapshot` | 過帳時業主名稱及統編快照，保留歷史憑證內容。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### BillingLineItem｜業主計價明細

| 欄位 | 用途 |
|---|---|
| `id` | 明細識別碼。 |
| `valuationId` | 所屬計價單 ID。 |
| `contractItemId` | 對應合約工項 ID。 |
| `billedQuantity` | 本期計價數量。 |
| `lineAmount` | 本期計價金額。 |

### OverpaymentPool｜業主溢付款池 (`fin_overpayment_pools`)

> **現行 SQLite 實作對照備註**：實際建表名稱為 `fin_overpayment_pools`，欄位為 `id`, `companyId`, `partnerId`, `partnerName`, `amount`, `resolvedBy`, `isResolved`, `notes`, `createdAt`（下表保留 Phase 8 擴充草案供未來演進參考，未經遷移切勿強行改寫）。

| 欄位 | 用途 |
|---|---|
| `id` | 溢付款資料識別碼。 |
| `companyId`、`partnerId` | 溢付款法人及業主夥伴 ID；以業主法人為跨專案資金池維度。 |
| `sourceValuationId` | 產生溢付款的來源計價單 ID。 |
| `balanceAmount` | 可跨案場扣抵的溢付款餘額。 |
| `isFullyApplied` | 是否已全數扣抵。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

**規格提及、模型待補：**`taxTolerance` 是驗證輸入，對應資料模型為 `OwnerContract.taxToleranceAmount`；`VALUATION_ATTACHMENT_MODE`、`hasAttachments` 是附件驗證條件而非計價單欄位；未定義溢付款跨案場扣抵明細模型。

## 通用附件與無紙化歸檔

### SystemFile｜Vault 實體檔案 (`system_files`)

> **檔案與資料庫分離鐵律**：
> - 資料庫內嚴禁以 BLOB 二進位欄位儲存任何大檔案，確保資料庫本體永遠維持數十 MB 極速運行。
> - 資料庫僅存放中繼資料 (Metadata)、SHA-256 完整性雜湊值與**相對存放路徑 (`storagePath`)**。
> - 搬案移機時，僅需複製程式根目錄下之 `storage/` 資料夾，所有相對路徑 100% 保持有效。

| 欄位 | 用途 |
|---|---|
| `id` | 檔案識別碼 (UUID)。 |
| `companyId` | 檔案歸屬法人。 |
| `originalName`、`savedName` | 原始檔名及實體儲存名；後者 UUID 化且唯一。 |
| `fileHash` | SHA-256 指紋，用於防篡改校驗及實體去重（同雜湊檔案不重複佔用空間）。 |
| `mimeType` | 實際 MIME 類型，用於檔案安全檢查。 |
| `sizeBytes`（SQLite 實作：`fileSizeBytes`） | 檔案大小（位元組）。 |
| `storagePath` | **實體相對路徑**（如 `storage/public_docs/2026/10/uuid.pdf` 或 `storage/secure_vault/2026/10/uuid.enc`）。 |
| `isEncrypted` | **機敏文件加密標記**（`BOOLEAN`；`true` 表示敏感文件，採 AES-256-GCM 實體加密存放，讀取時串流解密；`false` 則依分類存放於公開/非敏感目錄）。 |
| `parentFileId` | 前一版本檔案 ID，建立版本堆疊。 |
| `isObsolete` | 舊版或作廢附件標記。 |
| `status` | 檔案健康狀態，例如正常或遺失。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間（毫秒級 ISO-8601）。 |

### ExternalFolderLink｜Workspace 外部資料夾 (`external_folder_links`)

| 欄位 | 用途 |
|---|---|
| `id` | 外部資料夾連結識別碼。 |
| `companyId` | 法人隔離欄位。 |
| `projectId`、`partnerId` | 專案及夥伴授權錨點。 |
| `targetTable`、`targetId` | 連結目標模型名稱及資料列 ID。 |
| `nasFolderPath` | NAS 上 CAD／DWG 等外部資料夾路徑。 |
| `description` | 資料夾用途說明。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### FileLink｜多型附件關聯 (`file_links`)

| 欄位 | 用途 |
|---|---|
| `id` | 附件關聯識別碼。 |
| `fileId` | 關聯的 Vault 檔案 ID。 |
| `companyId` | 法人隔離授權錨點（**現行 SQLite 已實作**）。 |
| `projectId`、`partnerId`、`userId` | 專案、廠商及人資資料的授權穿透錨點。 |
| `targetTable`、`targetId` | 附件所屬模型名稱及資料列 ID。 |
| `isDeleted` | 軟刪除標記。 |
| `version` | 樂觀鎖版本。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

**已對齊狀態：**現行 SQLite `file_links` 已具備 `companyId`、`createdAt`、`updatedAt` 欄位，符合跨法人附件權限檢核。

**路徑名稱差異：**PaaS 規格提及附件路徑欄位 `nasPath`；SystemFile 模型使用 `storagePath`，ExternalFolderLink 使用 `nasFolderPath`。應確認 Vault 實體檔與 Workspace 資料夾是否刻意分欄，或需要統一路徑欄位命名。

上傳／ZIP API 的非持久化輸入欄位：`targetTable`、`targetId`（指定附件目標）、`originalName`（原始檔名）、`mimeType`（上傳格式）、`sizeBytes`（檔案大小，API 限制 50 MB）、`companyId`、`projectId`、`partnerId`（授權條件）、`fileCountEstimate`（ZIP 預估檔數）、`totalSizeEstimateBytes`（ZIP 預估容量）。`sizeBytes` 同時也是 SystemFile 的實體欄位；上傳 schema 的同名值是請求輸入。

## 營運戰情室與決策支援

### CommandDashboardConfig｜個人化戰情看板

| 欄位 | 用途 |
|---|---|
| `id` | 看板設定識別碼。 |
| `companyId`、`userId` | 法人及使用者隔離／歸屬。 |
| `dashboardName` | 看板名稱。 |
| `visibleMetrics` | JSON 指標清單，決定顯示項目。 |
| `refreshInterval` | 背景更新間隔秒數。 |
| `isDeleted` | 軟刪除標記。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

戰情室查詢條件（非持久化欄位）：`companyId`（法人，空值表示集團總覽）、`dateFrom`／`dateTo`（查詢期間）、`projectId`（專案篩選）、`viewMode`（管理視角按 `documentDate`、稅務視角按 `postingDate` 彙總）。

## 商業級報表

### ReportJobTask｜報表背景工作

| 欄位 | 用途 |
|---|---|
| `id` | 報表工作識別碼。 |
| `requestedBy` | 請求者 ID，用於權限、DLP 額度及檔案歸屬。 |
| `reportType` | 專案損益、WIP、帳齡、稅務或年度總表等類型。 |
| `viewMode` | 現場管理或稅務報表視角。 |
| `parameters` | 查詢條件 JSON 快照。 |
| `status` | 待處理、處理中、完成或失敗。 |
| `progress` | 產製進度百分比。 |
| `vaultFileId` | 產出報表在 Vault 的檔案 ID。 |
| `expiresAt` | 下載連結／產出檔案到期時間。 |
| `errorMessage` | 產製失敗訊息。 |
| `createdAt`、`completedAt` | 工作建立及完成時間。 |

### ProjectReportSnapshot｜專案報表快照

| 欄位 | 用途 |
|---|---|
| `projectId` | 快照所屬專案 ID。 |
| `reportType` | 快照對應報表類型。 |
| `isDirty` | 資料變更髒標記；為真時需重算。 |
| `lastGeneratedAt` | 最近產製時間。 |
| `vaultFileId` | 快照檔案在 Vault 的 ID。 |
| `updatedAt` | 快照狀態最近更新時間。 |

### ReportSnapshot｜憲法版期間報表快照

憲法 BI 範本以期間及維度作唯一鍵，與模組中的專案快照 `ProjectReportSnapshot` 互補，並非相同模型。

| 欄位 | 用途 |
|---|---|
| `id` | 期間報表快照識別碼。 |
| `reportType` | 報表類型。 |
| `periodYear`、`periodMonth` | 快照所屬年度及月份。 |
| `dimension` | 報表維度，如全集團或特定專案。 |
| `isDirty` | 是否需重新計算。 |
| `lastGeneratedAt` | 最近計算時間。 |
| `vaultFileId` | 快照報表檔案在 Vault 的 ID。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

### ReportAuditLog｜報表調閱稽核

| 欄位 | 用途 |
|---|---|
| `id` | 報表調閱稽核識別碼。 |
| `userId` | 查詢或匯出的使用者 ID。 |
| `actionType` | 行為類型，如檢視戰情室或匯出 Excel。 |
| `queryParameters` | JSON 查詢條件快照，記錄查詢範圍。 |
| `ipAddress` | 操作者來源 IP。 |
| `createdAt` | 調閱／匯出時間。 |

### BI／財務計算及查詢輸入（非持久化欄位）

| 欄位 | 用途 |
|---|---|
| `v1Budget` | BvA 原始預算輸入。 |
| `approvedVOBudget` | 已核准 VO 追加預算輸入。 |
| `actualCost`、`committedCost` | 已過帳實際成本及已承諾未請款成本輸入。 |
| `dynamicTotalBudget`、`remainingBudget`、`isOverBudget` | 由 BvA 公式計算的總預算、剩餘額及超支旗標。 |
| `currentBankBalance`、`projectedAR`、`projectedAP` | 現有銀行餘額、預測應收及預測應付。 |
| `unclearedChecks` | 尚未兌現票據金額。 |
| `estimatedVAT` | 預測營業稅金額。 |
| `recurringExpenses` | 薪資、租金等固定支出預測。 |
| `projectedNetCash` | 由現金雷達公式算出的預測淨現金。 |
| `dateFrom`、`dateTo`、`companyId` | 報表匯出期間及法人篩選條件。 |
| `isVipBypass` | 是否要求 SuperAdmin 即時串流匯出。 |

報表請求的非持久化欄位：`reportType`、`viewMode`、`isVipBypass`（SuperAdmin 即時串流要求）、`filters.projectId`、`filters.companyId`、`filters.year`、`dailyExportLimit`（從使用者權限讀取的每日匯出上限）。

**快照差異：**PaaS 的 `SysReportSnapshot`、BI 憲法的 `ReportSnapshot`、報表模組的 `ProjectReportSnapshot` 具有不同識別鍵與維度，須決定其責任邊界；不可只因皆有 `isDirty`、`vaultFileId` 就直接合併。

## 共用欄位與命名決議

> 本節是本欄位總表採用的共用欄位契約。前文保留原模型的欄位用途及位置；已決議欄位名稱已同步到對應模組／憲法的 Prisma 範本。此處不代表已執行實際資料庫 migration。

### 法人、交易對象與專案歸屬

| 標準欄位 | 定義與使用規則 | 原欄位／處理 |
|---|---|---|
| `purchasingCompanyId` | 採購單的名義發單法人，記錄由哪家公司向供應商下單。 | 沿用採購模組欄位。 |
| `buyerCompanyId` | 發票買受方為本集團法人時所引用的公司 ID；進項發票通常使用。 | 共用 Invoice 主檔中表達買受方法人；原規格的 `invoiceCompanyId` 在進項情境對應此欄位。 |
| `taxReportingCompanyId` | 本系統負責申報／入帳該張發票的法人；進項通常等於 `buyerCompanyId`，銷項通常等於 `issuerCompanyId`。 | 共用 Invoice 的法人歸戶欄位，不依發票方向改變語意。 |
| `companyId` | 單一法人所屬交易、付款或帳務資料的法人範圍。已歸戶 AP／付款應與所引用發票的 `taxReportingCompanyId` 一致；不可拿來代替採購下單法人。 | 維持既有通用欄位，但各模型需註明所代表的法人角色。 |
| `vendorId` | 供應商／下包商商業夥伴 ID。 | 沿用既有欄位。 |
| `customerId` | 客戶商業夥伴 ID。 | 報價模組沿用；合約角色採更明確的四方欄位。 |
| `clientId` | 簽約業主商業夥伴 ID。 | Project／OwnerContract 的簽約角色。 |
| `shipToId` | 收貨方商業夥伴 ID。 | 保留為獨立交易角色。 |
| `billToId` | 發票抬頭對象 ID。 | 保留為交易對象角色；Invoice 以 `buyerPartnerId` 或 `buyerCompanyId` 表示買受方，申報法人另用 `taxReportingCompanyId`。 |
| `payerId` | 實際付款方商業夥伴 ID。 | 保留為獨立交易角色，不與簽約方合併。 |
| `projectId` | 專案／案場歸屬。採購成本歸屬以採購明細為準。 | 採購單頭可有預設專案；每筆 `PurchaseOrderItem.projectId` 為成本歸屬依據。 |

### 發票主檔與請款勾稽

發票是共用憑證資料，不由付款、採購、估驗等模組各自重複輸入一份。發票主檔記錄發票事實；請款／應付單記錄業務與應付事實；兩者透過勾稽資料連結。

#### Invoice｜共用發票主檔欄位

| 標準欄位 | 用途 |
|---|---|
| `id` | 發票識別碼，供各模組引用。 |
| `invoiceType` | 發票方向／用途，例如進項或銷項。 |
| `invoiceNumber` | 發票字軌號碼。 |
| `invoiceDate` | 發票開立日期。 |
| `taxReportingCompanyId` | 本系統負責申報／入帳該張發票的法人；進項通常等於買受方法人，銷項通常等於開立方法人。 |
| `issuerCompanyId` | 本集團法人為發票開立方時的公司 ID；銷項發票通常使用。 |
| `issuerPartnerId` | 外部供應商等商業夥伴開立發票時的夥伴 ID；與 `issuerCompanyId` 依方向擇用。 |
| `buyerCompanyId` | 本集團法人為發票買受方時的公司 ID；進項發票通常使用。 |
| `buyerPartnerId` | 外部客戶／夥伴為發票買受方時的夥伴 ID；與 `buyerCompanyId` 依方向擇用。 |
| `issuerTaxId` | 開立方統編快照；用於發票查核及唯一性檢查。 |
| `buyerTaxId` | 買受方統編快照；保留發票當時抬頭資料。 |
| `netAmount` | 發票未稅金額。 |
| `taxAmount` | 發票稅額。 |
| `totalAmount` | 發票含稅總額，應等於未稅額加稅額並依稅務規則驗證。 |
| `currency` | 發票幣別。 |
| `status` | 發票狀態，例如有效、作廢或折讓處理中。 |
| `createdAt`、`updatedAt` | 建立及最近更新時間。 |

唯一性建議以 `(taxReportingCompanyId, issuerTaxId, invoiceNumber)` 為範圍，避免不同法人帳務範圍或開立方的號碼混淆。原憲法使用 `(companyId, vendorTaxId, invoiceNumber)`；整理後 `vendorTaxId` 改為較通用的 `issuerTaxId`，Invoice 的法人唯一範圍改為方向中立的 `taxReportingCompanyId`。原規格中的 `invoiceCompanyId` 在進項發票表示買受方法人，對應 `buyerCompanyId`。

#### BillingInvoiceMapping｜發票與來源單據勾稽

| 標準欄位 | 用途 |
|---|---|
| `id` | 勾稽資料識別碼。 |
| `invoiceId` | 共用發票主檔 ID。 |
| `sourceDocumentType` | 來源單據類型，例如 AP 請款、業主 AR 計價或其他憑證。 |
| `sourceDocumentId` | 來源請款／應付／應收單據 ID。 |
| `mappedAmount` | 此發票分配至該來源單據的勾稽金額；一張發票可對多張單據，一張單據亦可由多張發票勾稽。 |
| `createdAt` | 建立勾稽時間。 |

`ProgressBilling.invoiceNumber` 與付款請求中的 `invoiceNumber` 是原規格的輸入方式；整理後應改為引用 `invoiceId` 或透過 `BillingInvoiceMapping` 查詢，不在各模組重複保存一份發票主檔資料。付款記錄沖抵的是 AP／請款單，不直接把發票總額當成付款金額。

### 金額欄位統一命名

下列名稱代表不同財務事實，不可互相覆蓋；各單據依需要使用，不要求所有模型都配置全部欄位。

| 標準欄位 | 固定語意 | 原欄位／需調整處 |
|---|---|---|
| `netAmount` | 單據或發票未稅金額。 | 保留既有名稱；確認均不表示應付／應收淨額。 |
| `managementContractAmount` | Project 管理帳的真實合約總額。 | 對應 Project 原 `managementAmount`。 |
| `taxInvoiceAmount` | Project 稅務帳的官方開票總額。 | 對應 Project 原 `taxAmount`；避免與稅額本身混淆。 |
| `taxAmount` | 稅額本身。 | 發票及交易單據使用；不可用來表示官方開票總額。 |
| `totalAmount` | 該文件本身的含稅／總金額；Invoice 上明確為發票含稅總額。 | 不代表合約上限、付款淨額或單一付款分配額。 |
| `lineAmount` | 一筆明細列的金額。 | 採購 `subtotal`、合約工項 `amount`、收款計價明細等同義用途可採此名；特有歷史欄位可在映射表保留。 |
| `contractAmount` | 合約核定金額。 | `originalAmount` 等原始合約值可保留其原始／目前狀態語意。 |
| `contractCeilingAmount` | 累計變更後可請款的合約天花板。 | Subcontract 的 `currentAmount` 改用此名稱。 |
| `periodAmount` | 本期估驗／請款金額。 | ProgressBilling 的 `currentAmount` 改用此名稱。 |
| `cumulativeAmount` | 截至本期的累計請款金額。 | 保留明確的累計語意，不以 `totalAmount` 代替。 |
| `payableAmount` | 應付供應商／下包商的金額。 | AP 方向使用，不與 AR 共用 `netPayable`。 |
| `receivableAmount` | 應收客戶／業主的金額。 | AR 方向使用，不與 AP 共用 `netPayable`。 |
| `paidAmount` | 已實際支付／收取的累計金額。 | 不等於應付／應收，也不等於單次沖抵。 |
| `balanceAmount` | 仍未清償的餘額。 | 由來源應收付金額及已沖銷交易計算／維護。 |
| `appliedAmount` | 本次付款或收款實際沖抵來源應收付單據的金額。 | 保留 PaymentLineItem 現有明確名稱。 |
| `prepaymentAppliedAmount` | 本張估驗／計價單由預付款台帳扣抵的金額。 | 來源台帳以 `appliedAmount` 記錄已沖抵累計；單據欄位只記錄本次扣回值。 |
| `prepaidAmount` | 預付款／預收款的原始金額。 | 對應 PrepaymentLedger 的 `originalAmount`；供應商品項批次價格與數量存於同一台帳明細。 |
| `retentionDeductionAmount` | 本期扣留的保留款。 | `retentionAmount` 或 `retainageDeduction` 依原模型語意映射至此。 |
| `retentionReleaseAmount` | 本期釋放／請回的保留款。 | BillingValuation 的 `retentionReleaseAmt` 改用此名稱。 |
| `retentionBalanceAmount` | 尚未釋放的累計保留款餘額。 | 不與本期扣留或本期釋放金額混用。 |
| `retentionMethod` | 合約保留款計算方式，統一列舉為 `PER_PERIOD`、`FINAL_MILESTONE`、`MANUAL`、`NONE`。 | Project 原 `retentionType=PERCENTAGE` 映射為 `PER_PERIOD` 並搭配 `retentionRate`；`MANUAL`、`NONE` 原值沿用。不得與 `retentionRate` 比例欄位混用。 |

原模組名稱 `currentAmount` 有兩種完全不同的意思：發包合約的目前上限及估驗單的本期金額。因此不能全域沿用；分別以 `contractCeilingAmount` 和 `periodAmount` 表達。

### 預付款及保留款共用資料

#### PrepaymentLedger｜預付款／預收款交易台帳欄位

| 標準欄位 | 用途 |
|---|---|
| `id` | 預付款交易識別碼。 |
| `companyId` | 該筆預付款所屬法人。 |
| `partnerId` | 收款／付款對象。 |
| `advanceDirection` | 明確區分付給供應商的預付款，或收到客戶的預收款。 |
| `sourceDocumentType`、`sourceDocumentId` | 原始付款、收款或合約來源。 |
| `transactionDate` | 預付款實際發生日期。 |
| `originalAmount` | 原始預付／預收金額。 |
| `appliedAmount` | 已沖抵金額。 |
| `balanceAmount` | 尚未沖抵餘額。 |
| `currency` | 幣別。 |

供應商備料的 `itemId`、`unitPrice`、`remainingQty` 與金額餘額統一存於 PrepaymentLedger 明細，不再另建 VendorItemWallet 或 PrepaidMaterialLedger 維護重複餘額。業主預收款餘額由同一台帳依 `advanceDirection` 彙總，不在 OwnerContract 重複保存。

合約的 `retentionRate` 與 `retentionMethod` 是設定值；各期扣留、釋放事件由共用台帳保存，單據以來源關聯，不另維護互相獨立的累計餘額。

#### RetentionLedger｜應收／應付保留款台帳欄位

| 標準欄位 | 用途 |
|---|---|
| `id` | 保留款事件識別碼。 |
| `companyId` | 該筆保留款所屬法人。 |
| `direction` | `AR` 表示業主應收保留款，`AP` 表示下包應付保留款。 |
| `contractId` | 對應業主合約或發包合約。 |
| `sourceDocumentType`、`sourceDocumentId` | 產生本次扣留或釋放的估驗／付款來源單據。 |
| `retentionDeductionAmount` | 本次新增扣留金額。 |
| `retentionReleaseAmount` | 本次釋放金額。 |
| `balanceAmount` | 本事件後尚未釋放的保留款餘額。 |
| `transactionDate` | 本次扣留／釋放事件日期。 |
| `currency` | 保留款幣別。 |
| `createdAt` | 台帳事件建立時間。 |

來源單據上的原保留款欄位是原規格現況；整理後以單據關聯 RetentionLedger 作為共用記錄來源，避免另外維護一份不一致的總餘額。

### 主檔名稱與歷史快照

| 用途 | 標準欄位 | 使用規則 |
|---|---|---|
| 商業夥伴現行名稱 | `BusinessPartner.name` | 主檔唯一標準名稱；憲法版 `globalName` 視為同一概念，不另存第二份名稱。 |
| 過帳時對象名稱 | `counterpartyNameSnapshot` | 保存該張歷史單據過帳時的對象名稱。 |
| 過帳時對象統編 | `counterpartyTaxIdSnapshot` | 保存該張歷史單據過帳時的對象統編。 |
| 專案歷史名稱 | `projectNameSnapshot` | 若憑證依法需固定列印當時專案名稱，過帳時保存快照。 |

快照是歷史憑證資料，不是另一份可編輯主檔；原 `postedClientName`、`vendorSnapshotName`、`postedClientTaxId`、`vendorSnapshotTaxId` 等欄位歸入快照語意，實際資料表可依交易方角色保留具體欄位名。

### 專案成本歸屬規則

採購案場成本歸屬以 `PurchaseOrderItem.projectId` 為準；專案採購明細過帳時此欄必填，草稿階段可暫缺。若同一品項需供不同案場使用，輸入時拆為多筆明細，例如 20kg 拆成 A 案 15kg、B 案 5kg；數量總和仍為 20kg。`GoodsReceiptItem.poItemId` 關聯回採購明細以承接案場，不在付款明細重複輸入專案。付款沖抵來源 AP 單據後沿來源追溯成本歸屬，因此整理後的付款明細不需要額外 `projectId` 分攤欄位。中央庫存或未指定案場的進貨不在本次既定流程範圍；此階段不建立專案分攤表。

### 日期欄位維持用途區分

| 欄位 | 用途 | 規則 |
|---|---|---|
| `invoiceDate` | 發票開立日期。 | 發票主檔專用。 |
| `documentDate` | 一般交易憑證／來源單據發生日。 | 若已知是發票，優先使用 `invoiceDate`。 |
| `postingDate` | 會計認列入帳日期。 | 供關帳及稅務視角查詢，不與發生日合併。 |
| `receivedDate` | 貨物實際收貨日期。 | 收貨事件日期。 |
| `issueDate` | 支票開立日期。 | 票據生命週期日期。 |
| `expectedClearanceDate` | 預計兌現日期。 | 現金流預測日期。 |
| `actualClearanceDate` | 實際兌現日期。 | 銀行對帳日期。 |

## 跨模組重複欄位索引

下表標示同名欄位的使用位置；同名不代表語意或來源完全相同，應依各模型定義解讀。

| 欄位 | 使用模組／模型 | 用途 |
|---|---|---|
| `id` | 全域參數與數據防禦、核心架構與資安、專案與案場、合作夥伴與料件、報價與銷售、採購與發包、發包合約與估驗、財務會計與金流、業主合約與營運、附件歸檔、營運戰情室、商業級報表 | 各資料列識別碼。 |
| `companyId` | 交易範本、使用者法人關聯、夥伴法人覆寫、Quotation、Subcontract、ProgressBilling、附件檔案／資料夾、戰情看板、付款、暫收款、業主合約／計價、溢付款池、報表篩選 | 法人歸屬；採購下單角色用 `purchasingCompanyId`，發票申報法人用 `taxReportingCompanyId`。已歸戶 AP／付款的 `companyId` 應與所勾稽發票法人一致。 |
| `projectId` | 專案主檔／成員／預算、合作夥伴記點、報價、採購單／明細、發包合約、業主合約／附件、戰情查詢、報表快照 | 專案歸屬、授權及成本／報表彙總；付款沖抵沿來源 AP 追溯，不重複輸入分攤欄位。付款明細版 `projectId` 是憲法候選欄位，不採為本次標準必要欄位。 |
| `taxReportingCompanyId` | Invoice | 本系統負責申報／入帳的法人；進項通常是買受法人，銷項通常是開立法人。 |
| `buyerCompanyId`、`issuerCompanyId` | Invoice | 本集團公司作為發票買受方或開立方時的公司 ID。 |
| `buyerPartnerId`、`issuerPartnerId` | Invoice | 外部商業夥伴作為發票買受方或開立方時的夥伴 ID。 |
| `invoiceCompanyId` | 原採購／進項規格欄位 | 進項情境代表發票買受法人，對應標準 `buyerCompanyId`；不可作為進項與銷項共用的申報法人欄位。 |
| `purchasingCompanyId` | PurchaseOrder | 名義發單法人，可與發票買受法人不同。 |
| `invoiceId` | BillingInvoiceMapping 及引用發票的 AP／AR 單據 | 共用發票主檔識別碼；其他模組引用，不複製發票資料。 |
| `invoiceNumber` | 共用 Invoice；部分 API 仍可能以號碼作查找輸入 | 持久化欄位只在 Invoice；請款／付款單以發票 ID 及勾稽資料關聯，不在單據重複保存。 |
| `invoiceDate` | 共用 Invoice | 發票開立日期；與一般憑證日期及會計入帳日分開。 |
| `issuerTaxId`、`buyerTaxId` | 共用 Invoice | 發票雙方統編快照；`issuerTaxId` 取代僅供供應商方向使用的 `vendorTaxId`。 |
| `mappedAmount` | BillingInvoiceMapping | 發票與 AP／AR 來源單據間的勾稽金額，不等同發票總額或付款額。 |
| `invoiceType` | Invoice | 區分進項／銷項等發票方向。 |
| `userId` | UserCompanyAccess、ProjectMember、AuditLog、FileLink、CommandDashboardConfig、ReportAuditLog | 使用者身分、專案成員歸屬、操作審計或附件權限。 |
| `bpId` | BPCompanyOverride、BPBankAccount、BPScorecardLog | 商業夥伴主檔的覆寫設定、銀行帳戶或評鑑紀錄外鍵。 |
| `vendorId` | 商業夥伴關聯、VendorItemUoM、採購單、預付備料帳、發包合約、廠商錢包 | 供應商或下包商識別。 |
| `partnerId` | 夥伴法人覆寫、附件授權、付款、溢付款池、外部資料夾 | 商業夥伴識別；溢付款池中代表業主法人。 |
| `itemId` | VendorItemUoM、PrepaymentLedger | 供應商單位換算及供應商預購台帳所指向的料件。 |
| `quotationId` | QuotationItem、QuotationClause、QuotationBillingMilestone | 明細、條款快照及請款里程碑所屬的報價單。 |
| `contractId` | SalesChangeOrder、ContractItem、BillingValuation | 銷售變更單或業主合約工項／估驗單所屬合約。各模型的合約類型不同。 |
| `paymentId` | PaymentLineItem、CheckDetail | 付款明細及支票生命週期所屬付款單。 |
| `parentId` | Project、OwnerContract | 分別建立 WBS 專案階層及 VO 主約／子約關係。 |
| `status` | User、BusinessPartner、Project、Quotation、PurchaseOrder、GoodsReceipt、Subcontract、ChangeOrder、ProgressBilling、PaymentRecord、CheckDetail、BillingValuation、SystemFile、ReportJobTask | 各模型各自的狀態機，狀態值不可跨模型直接假設相同。 |
| `isDeleted` | SystemConfig、交易範本、Company、User、Role、Project／成員／預算、BusinessPartner、地址／聯絡人、Item、PO／明細／收貨／預付帳、Quotation、PaymentRecord、OwnerContract、BillingValuation、SystemFile、ExternalFolderLink、FileLink、CommandDashboardConfig | 軟刪除及查詢過濾，不等同單據作廢狀態。 |
| `version` | SystemConfig、交易範本、Company、User、Role、Project／成員／預算、BusinessPartner、Item、PO、預付備料帳、Quotation、PaymentRecord、OwnerContract、BillingValuation、附件模型 | 樂觀鎖；CPQ 憲法版另稱 `lockVersion`；並非每個明細模型都有此欄位。 |
| `createdAt` | 多數主檔、單據及關聯紀錄 | 建立時間。 |
| `updatedAt` | 多數具維護生命週期的主檔、單據、設定及快照 | 最近更新時間；純新增型明細不一定配置。 |
| `createdBy` | SystemConfig、ExampleTransactionDocument、BusinessPartner、Quotation 憲法版、InternalVirtualCashPool | 建立者追蹤。 |
| `updatedBy` | SystemConfig、ExampleTransactionDocument、BusinessPartner、Quotation 憲法版 | 最近更新者追蹤。 |
| `documentDate` | PaymentRecord、BillingValuation、戰情室及報表視角 | 單據實際發生日；管理視角彙總基準。 |
| `postingDate` | PaymentRecord、BillingValuation、戰情室及報表視角 | 會計入帳日；稅務視角及關帳依據。 |
| `isIntercompany` | ExampleTransactionDocument、PurchaseOrder、Subcontract、PaymentRecord | 集團內部交易標記及合併抵銷依據。 |
| `isReversal` | PaymentRecord、BillingValuation | 標示付款迴轉單或業主計價迴轉單。 |
| `isTaxExclusive` | ProjectContract、Subcontract、ProgressBilling | 標示合約或本期估驗金額的稅額計價方式。 |
| `itemType` | QuotationItem、PurchaseOrderItem、ChangeOrder、ProgressBillingItem、ContractItem、PaymentLineItem | 各模型用於區分加減項或材料／服務；列舉語意依模型而異。 |
| `quantity` | QuotationItem、PurchaseOrderItem、ContractItem | 報價、採購及業主合約工項數量；收貨及估驗另保留 `receivedQuantity`、`billedQuantity` 表示各自事件數量。 |
| `unitPrice` | PurchaseOrderItem、PrepaymentLedger、ContractItem | 一單位價格；CPQ 對外報價明確使用 `quotedUnitPrice`，成本使用 `estimatedUnitCost`。 |
| `amount` | ChangeOrder、InternalVirtualCashPool、憲法版 OverpaymentPool | 發包變更額、內部資金收支額或溢付款額，語意依模型而異。 |
| `currency` | ExampleTransactionDocument、PaymentRecord、OwnerContract | 交易單據、付款及業主合約的幣別。 |
| `netAmount` | Invoice、ExampleTransactionDocument、Quotation、PurchaseOrder | 未稅金額；標準語意固定為稅前金額。 |
| `managementContractAmount` | Project | 管理帳真實合約總額；對應原 `managementAmount`。 |
| `taxInvoiceAmount` | Project | 稅務帳官方開票總額；對應原 Project `taxAmount`，與稅額本身分開。 |
| `taxAmount` | Invoice、ExampleTransactionDocument、Quotation、PurchaseOrder、ProgressBilling | 稅額本身；Project 原欄位表示官方開票總額，整理後改稱 `taxInvoiceAmount`。 |
| `totalAmount` | Invoice、ExampleTransactionDocument、Quotation、PurchaseOrder | 文件總額；OwnerContract 使用 `contractAmount`，預付款使用 `originalAmount`／`balanceAmount`。 |
| `lineAmount` | 採購、報價、合約及計價明細 | 單筆明細金額；對照舊 `subtotal`、`amount`、`totalPrice`、`billedAmount` 時須確認同為該列最終金額。 |
| `periodAmount` | ProgressBilling | 本期請款金額；對應原 `currentAmount`。 |
| `contractCeilingAmount` | Subcontract | 已計入變更單的合約請款上限；對應原 `currentAmount`，與本期金額分開。 |
| `payableAmount` | AP／供應商付款來源單據 | 應付方向金額，取代模糊的通用淨額名稱。 |
| `receivableAmount` | AR／業主計價來源單據 | 應收方向金額，取代模糊的通用淨額名稱。 |
| `paidAmount`、`balanceAmount` | 應收付台帳／付款收款彙總 | 分別表示已收付累計及未清償餘額；不與應付／應收原額或單次沖抵額共用。 |
| `appliedAmount` | PaymentLineItem／收款沖銷明細 | 本次實際沖抵金額；保留既有明確語意。 |
| `retentionDeductionAmount` | ProgressBilling、BillingValuation | 本期扣留保留款；合約 `retentionRate` 是規則，不與此交易金額混用。 |
| `retentionReleaseAmount` | BillingValuation 及下包估驗 | 本期釋放／請回保留款；對應原 `retentionReleaseAmt`。 |
| `retentionBalanceAmount` | 保留款台帳／合約彙總 | 累計尚未釋放餘額。 |
| `retentionMethod` | Project／各類合約 | 保留款計算模式；原 `retentionType` 對應統一列舉。 |
| `advanceDirection` | PrepaymentLedger | 區分供應商預付款與客戶預收款方向。 |
| `counterpartyNameSnapshot`、`counterpartyTaxIdSnapshot` | 過帳交易／發票 | 對手方名稱及統編的過帳時快照，不取代可變更的 BusinessPartner 主檔。 |
| `netPayable` | ProgressBilling、BillingValuation | 原模組中 AP 與 AR 共用的名稱；整理後分別採 `payableAmount` 與 `receivableAmount`。 |
| `isFinalPeriod` | ProgressBilling、BillingValuation | 分別代表下包估驗、業主計價的最後一期。 |
| `prepaidAmount`、`appliedAmount`、`balanceAmount` | PrepaymentLedger | 原始預付／預收額、已沖抵額及未沖抵餘額；共用台帳依方向區分供應商預付與客戶預收。 |
| `isPrepaidDeduction` | PurchaseOrderItem、ProgressBillingItem | 原始欄位標記明細是否使用預付款；若有扣抵交易，金額與來源應以台帳勾稽為準，旗標不作餘額來源。 |
| `vaultFileId` | SysReportSnapshot、ReportJobTask、ProjectReportSnapshot、ReportSnapshot | 報表實體檔在 Vault 的識別碼。 |
| `reportType` | SysReportSnapshot、ReportJobTask、ProjectReportSnapshot、ReportSnapshot | 指定快照或背景工作的報表種類。 |
| `isDirty` | SysReportSnapshot、ProjectReportSnapshot、ReportSnapshot | 標示報表快照是否因來源資料異動而需重算。 |
| `periodYear`、`periodMonth` | SysReportSnapshot、ReportSnapshot | 期間型報表快照的年度及月份。 |
| `dimension` | SysReportSnapshot、ReportSnapshot | 快照彙總維度，如個別專案或全集團。 |
| `lastGeneratedAt` | SysReportSnapshot、ProjectReportSnapshot、ReportSnapshot | 快照最近產製時間。 |
| `requestedBy` | SysReportSnapshot、ReportJobTask | 報表快照或背景產製工作的請求者。 |
| `targetTable`、`targetId` | FileLink、ExternalFolderLink、附件上傳／ZIP 請求 | 多型附件或資料夾關聯目標。 |

## 檢查後確認的待建模需求

下列不是已定義的 Prisma 欄位，而是原始需求明確要求、但尚無完整資料模型或欄位契約的項目。建議在正式建表前先確認責任模組及欄位名稱。

| 所屬模組 | 尚未完整落模的資料需求 |
|---|---|
| 專案與案場管理 | 收入 SOV、支出 Cost WBS、兩者的比例映射、預算流用單、資金帳及差額科目、保固成本明細仍待定義模型。保留款欄位已同步至 Project／合約模型並由 RetentionLedger 記錄事件。 |
| 合作夥伴、料件與防弊內控 | 公司別預設付款帳戶／預設帳戶覆寫、替代受款人及拆分付款資料；現有 `BPCompanyOverride` 只有付款天數及信用額度欄位。 |
| 採購與發包 | GR/IR 暫估欠款及發票後轉 AP 的資料模型、尾差人工覆核紀錄、Landed Cost 分攤資料仍待建模。採購列依確認規則以必填 `PurchaseOrderItem.projectId` 歸案並以明細拆分跨案，不建付款分攤表；發票法人由 Invoice 歸戶，收貨狀態以勾稽資料推導。 |
| 財務會計與金流 | Invoice、BillingInvoiceMapping、PrepaymentLedger、RetentionLedger 已加入模組與財務憲法欄位契約。貸／借項通知、分錄、超齡暫估結案、固定支出排程、預測 VAT 與 GR/IR Liability 尚無完整 Prisma 模型；財務及 AR 兩種 OverpaymentPool 欄位形態仍需決定是否合併。 |
| 營運戰情室與決策支援 | 機具內部日租及調度成本、總部管理費分攤、pending CO、各日資金預測事件等需求尚未定義可持久化模型；目前多為計算規則或顯示需求。 |
| 通用附件與無紙化歸檔 | `FileLink.companyId` 被規則要求但 Schema 漏列；Vault 的 `storagePath`、Workspace 的 `nasFolderPath` 與規格中的 `nasPath` 命名／責任邊界待統一。 |
| 報表與快照 | `SysReportSnapshot`、`ReportSnapshot`、`ProjectReportSnapshot` 的主鍵、期間、維度及更新責任不同，需決定是否為三種用途或歷史版本；不應僅憑欄位相似而合併。 |

## 整理範圍備註

1. 前文模型欄位保留原始規格名稱供追溯；「共用欄位與命名決議」列出整理後標準名稱及映射，兩者不可誤認為原始 Prisma 已完成改名。
2. 不推定所有模型都具有 `isDeleted`、`version`、`createdAt` 或 `updatedAt`；僅按原範本實際欄位列出。
3. 業務敘述或 Zod 中出現、但不是 Prisma 實體欄位的驗證輸入，標示為非持久化資料或待補模型欄位。