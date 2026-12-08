# AC Selection System — 開發進度存檔點 (CHECKPOINT)

- **存檔日期時間**：2026-12-08 23:24:00
- **專案版次**：`v2.31.0`（前版：`v2.30.0`）
- **雲端架構**：
  - 前端（Vercel）：`https://ac-selection-system.vercel.app/`（已透過 `vercel.json` 代理 `/api/*`）
  - 後端（Render）：`https://ac-selection-backend.onrender.com`（已啟用 PostgreSQL `DATABASE_URL` 與 Gmail SMTP）

---

## 本次修改內容總覽

### 1. 共用室外機操作優化（`frontend/src/App.jsx`）
- 右鍵選單文字「將勾選空間併入同一台室外機」調整為 **「共用室外機」**。
- 於建議表上方「室外機型式」與「室外機電源」右手邊新增 **「🔗 共用室外機」** 快捷按鈕，免按右鍵即可直接拆分與合併群組。
- 修復行動版抽屜 (`mobileDrawerRowIndex`) 底部按鈕 JSX 結尾標籤遺漏之編譯問題。
- **嚴守核心原則**：圖面辨識與室內外機選機演算法 100% 未動。

### 2. 橫綱Y系列室內機型號修正（`frontend/src/constants/acConstants.js`）
- 依據後端 `EQUIPMENT_Data.xlsx` (`indoor_units` 分頁) 補齊 `EQUIPMENT_DB["RA"]` 中的 **橫綱Y系列** 壁掛式機型（`FTXM22YVLT` ~ `FTXM71YVLT` 共 7 款與正確單價），修正先前因缺少該系列資料而退回誤配 `FTHF20ZVLT` / `FTXV36UVLT` 的問題。

### 3. 下載紀錄升級（方案 B，維持 3 分頁）（`backend/app/services/auth_service.py`, `routes.py`, `App.jsx`）
- 維持原本乾淨的 3 個 Excel 分頁（`帳號權限清冊`、`登入紀錄`、`下載紀錄`）。
- 分頁 3 `下載紀錄` 新增記錄：**選用系統、選用系列別、室內機明細(型號×數量)與總台數、室外機明細與總台數、控制元件明細(集控+伶俐)與總數、全熱交換器明細與總台數**。
- 資料庫 `download_logs` 同步保存結構化 `equipment_json`，供日後自動統計各部門使用率、建物/圖面屬性與各機種設計台數。

### 4. 帳號權限、單位與雲端雙資料庫串接（`auth_service.py`, `email_service.py`, `vercel.json`, `requirements.txt`）
- 預設管理者密碼更新為 `$0168daikin2026`。
- 申請開通帳號之單位下拉選單新增 **「設計支援部」**。
- `auth_service.py` 升級支援雙資料庫自動切換（雲端環境有 `DATABASE_URL` 連 PostgreSQL，本機開發維持 SQLite `auth.db`）。
- `email_service.py` 改為背景非同步寄信，不阻塞申請畫面。
- `vercel.json` 與 `frontend/vercel.json` 新增 `/api/(.*)` 代理轉發至 `https://ac-selection-backend.onrender.com/api/$1`。
