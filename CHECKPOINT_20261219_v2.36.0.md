# AC Selection System — 開發進度存檔點 (CHECKPOINT v2.36.0)

- **存檔日期時間**：2026-12-19 17:29:00
- **專案版次**：`v2.36.0`（頂部徽章同步更新為 `v2.36.0 (2026/12/19)`）
- **同步目標**：
  - 前端（Vercel）：`https://ac-selection-system.vercel.app/`
  - 後端（Render）：`https://ac-selection-backend.onrender.com`

---

## 本次版次 (`v2.36.0`) 修改內容彙整

1. **全熱交換器（HRV）進階規格欄位同步隱藏**
   - 匯出「選機」分頁時，未勾選「耗電量 (`AX`)」、「電源 (`AY`)」、「尺寸 (`AZ`)」同步隱藏全熱對應欄位（前後端一致）。

2. **「系統套數」分頁拆分「室內機」與「分歧頭」雙欄清點**
   - `C 欄` 記室內機台數、`D 欄` 記分歧頭數量、室外機主列留空；右側 VRV 冷媒流程架構圖順移至 `F 欄` 避免重疊（前後端一致）。

3. **登入頁新增「🔑 忘記密碼？」6 位數 Email 驗證碼重設**
   - 新增 `password_reset_codes` 資料表（SQLite／PostgreSQL 雙相容）、`POST /api/auth/forgot-password` 與 `POST /api/auth/reset-password` API、以及 `send_password_reset_email` 寄信模板。
   - 支援 15 分鐘有效、最多嘗試 5 次、8 位強密碼檢核與 🙈／👁️ 眼睛切換，重設成功自動記錄 `RESET_PASSWORD` 審計日誌並清除舊 Session。

4. **手寫圖面 AI 辨識極速升級 ＋ 圖面「↻ 旋轉 90°」**
   - 新增「`↻ 旋轉 90°`」真實像素轉正按鈕（不影響參考尺寸／填滿／矩形／PLine 座標）。
   - 修復 `setPreviewImage` 未定義錯誤與 `handleAnalyze` 事件參數覆蓋檔案 Bug，並將前端解析逾時放寬為 75 秒。
   - `gemini_service.py` 升級為 1600px 高畫質純讀任意顏色手寫中文／數字與坪數模式（取消自動解析誤蓋舊範本色塊），將 `gemini-2.5-flash` 置於第一順位並設定 `thinking_budget=256` 與單模型 20 秒非阻塞超時防塞車備援。
