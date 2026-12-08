# AC Selection System — 開發進度存檔點 (CHECKPOINT)

- **存檔日期時間**：2026-12-09 00:17:00
- **專案版次**：`v2.32.0`（頂部徽章同步更新為 `v2.32.0 (2026/12/09)`）
- **雲端正式網址**：
  - 前端（Vercel）：`https://ac-selection-system.vercel.app/`
  - 後端（Render）：`https://ac-selection-backend.onrender.com`（PostgreSQL + Google Apps Script Webhook 寄信）

---

## 本次版次 (`v2.32.0`) 完整修改與新增內容彙整

### 1. 權限申請、Gmail 核通與強密碼安全規則
- **綁定公司信箱與單位**：強制使用 `@hotaidev.com.tw` 申請，填寫姓名與 22 個單位下拉選單（含「設計支援部」）。
- **Gmail 一鍵審核（HTTPS Webhook）**：透過 Google Apps Script Webhook 繞過 Render Free SMTP 埠封鎖，信件內含 HMAC 簽章的 🟢【通過核准】與 🔴【拒絕申請】按鈕，並將全站連結導向 `https://ac-selection-system.vercel.app` 消除誤判警告，時間統一採用台灣時間（UTC+8）。
- **8 位強密碼規範與眼睛切換**：
  - 核通後設定新密碼強制要求至少 8 位字元，並包含英文大寫、英文小寫、數字及特殊符號。
  - 為「登入密碼」、「設定新密碼」、「再次確認新密碼」加上「🙈 / 👁️」明碼顯示切換按鈕。
- **管理者權限**：預設帳號 `flittlefrog06018@gmail.com`（密碼 `$0168daikin2026`），工具列左側配置 `🛡️ 管理後台` 與 `📥 匯出紀錄總表`。

### 2. 雲端雙資料庫持久化架構
- `auth_service.py` 支援自動偵測 `DATABASE_URL` 切換雲端 PostgreSQL（`psycopg2-binary`）與本機 SQLite（`auth.db`），並修正 PostgreSQL `approve_user` 整數 `id` 查詢型別相容性。

### 3. 下載紀錄升級（方案 B，維持 3 分頁）
- 匯出選機表強制填寫「案名」與 9 類「建物屬性」。
- `下載紀錄` 分頁完整記錄：`選用系統`、`選用系列別`、`室內機明細(型號×數量)與總台數`、`室外機明細與總台數`、`控制元件明細(集控+伶俐)與總數`、`全熱交換器明細與總台數`，並於資料庫保留結構化 `equipment_json`。

### 4. 介面優化與資料庫修正（圖面辨識與選機演算法 100% 保留）
- **共用室外機**：右鍵選單改名為「共用室外機」，並於「室外機型式 / 電源」右手邊新增「🔗 共用室外機」快捷按鈕；修復行動版抽屜 JSX 結尾標籤。
- **橫綱Y系列修正**：依據 `EQUIPMENT_Data.xlsx` 補齊 `acConstants.js` 中 `橫綱Y系列`（`FTXM22YVLT` ~ `FTXM71YVLT`）7 款壁掛式機型與單價。
- **版本徽章同步**：頂部系統版本徽章與 `package.json` 同步更新至 `v2.32.0 (2026/12/09)`。
