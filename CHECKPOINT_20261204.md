# AC Selection System — 開發進度存檔點 (CHECKPOINT)

- **存檔日期時間**：2026-12-04 00:25:00
- **專案版次**：`v2.30.0`（前版：`v2.29.0`）
- **Git Commit**：`aa8eef6`（已同步推送至 GitHub `main` 與 Vercel `https://ac-selection-system.vercel.app/`）

---

## 本次修改內容總覽

### 1. 公司信箱權限申請與登入機制（`frontend/src/App.jsx`, `backend/app/services/auth_service.py`, `backend/app/api/routes.py`）
- 取代原本單純的靜態測試密碼鎖，改為完整帳號認證系統：
  - **申請條件**：強制綁定 `@hotaidev.com.tw` 公司 Email，填寫「申請人姓名」與「所屬單位」（完整納入 21 個單位下拉選單：`北一分公司` ～ `和泰服務行銷`）。
  - **狀態機控管**：
    - `pending`（審核中）：送出申請後畫面顯示審核中提示，無法登入系統。
    - `approved_wait_pw`（已核通，待設新密碼）：管理者點擊通過核准後，申請人於登入頁輸入 Email 即自動切換至「設定新密碼」畫面。
    - `approved`（已開通）：設定新密碼後立即開通並寫入登入紀錄。
    - `rejected`（已拒絕）：拒絕後無法登入。

### 2. 管理者 Gmail 一鍵審核機制（`backend/app/services/email_service.py`, `backend/config.env`）
- 管理者信箱設為 **`flittlefrog06018@gmail.com`**（含對應管理員登入帳號，預設密碼 `daikin2026`）。
- 申請送出時透過 Gmail SMTP 寄出含 HMAC 簽章的 HTML 審核信，內附：
  - 🟢 **通過核准**（點擊直接核通並通知申請人設定新密碼）
  - 🔴 **拒絕申請**（點擊直接拒絕申請）

### 3. 選機下載強制登記與下載紀錄（`frontend/src/App.jsx`, `backend/app/services/auth_service.py`）
- 匯出選機表確認彈窗新增強制驗證：
  - **案名**（必填）
  - **建物屬性**（必填，共 9 類：`住宅`、`飯店`、`辦公室`、`商業設施`、`工廠`、`醫院`、`學校`、`宗教關係`、`其他`）
- 確認匯出時同步呼叫 `POST /api/audit/log-download` 寫入 `download_logs` 資料表。

### 4. 管理者後台介面與三合一 Excel 紀錄匯出（`frontend/src/App.jsx`, `backend/app/api/routes.py`）
- 頂部工具列最左側（`💾 儲存專案` 左方）配置：
  - `👤 登入者姓名 · 單位`
  - `🛡️ 管理後台`（可於網頁查看待審核名單、帳號清冊、登入與下載日誌）
  - `📥 匯出紀錄總表`（一鍵下載含「帳號權限清冊」、「登入紀錄」、「下載紀錄」三合一 `.xlsx`）
