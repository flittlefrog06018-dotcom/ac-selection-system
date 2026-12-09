# AC Selection System — 開發進度存檔點 (CHECKPOINT v2.33.0)

- **存檔日期時間**：2026-12-09 23:30:00
- **專案版次**：`v2.33.0`（頂部徽章同步更新為 `v2.33.0 (2026/12/09)`）
- **同步目標**：
  - 前端（Vercel）：`https://ac-selection-system.vercel.app/`
  - 後端（Render）：`https://ac-selection-backend.onrender.com`

---

## 本次版次 (`v2.33.0`) 修改內容彙整

1. **修復 Vercel 線上匯出缺少「設備報價單」分頁問題**
   - 原因：`App.jsx` 的 `buildClientSideQuotationSheet` 漏宣告 `let totalHrvAirflow = 0;`，導致 Vercel 純前端 `ExcelJS` 匯出在執行該函式時拋出 `ReferenceError` 並被 `catch` 吞掉，僅產出「選機」與「系統套數」。
   - 修復：補上變數宣告，使 Vercel 線上版與本機版皆可完整匯出「選機」、「設備報價單」、「系統套數」三分頁。

2. **新版 `選機表-.xlsx` 範本與公式全面同步**
   - 同步 `backend/product_database/選機表-.xlsx` 至全專案 `template_excel.xlsx` 與 `選機表-.xlsx`。
   - 前後端全面寫入 `K / L / M / W / X / AA / AB / AC / AD` 動態公式。

3. **下載前負荷顯示單位切換 (`kW` / `kcal/hr`)**
   - 匯出確認彈窗新增「📐 選機表顯示單位」複選框（`kW` / `kcal/hr`），未勾選之單位欄位自動隱藏（僅勾 `kcal/hr` 時保留 `Q` 與 `X`）。

4. **設備報價單排序優化 & 系統套數簡化**
   - 報價單順序：`RA 家用1對1` ➔ `家用多聯` ➔ `商用(SA)` ➔ `VRV`（同系統內先室外機再室內機）。
   - 移除 `PM2.5濾網` 備註中的 `(EQUIPMENT_Data第10列)`。
   - `系統套數` 移除右側「大金 VRV 冷媒管路水平示意架構圖 (橫式管路配置與管徑標註)」。

5. **多邊形 `PLine` 滑鼠接回起點閉合**
   - 達 3 點以上滑鼠靠近起點時，起點放大變亮綠點並提示「🔗 點擊接回起點閉合」，點擊左鍵直接完成閉合（圖面辨識、比例辨識與選機邏輯 100% 維持不變）。

6. **設備報價單項目與備註精簡**
   - `Daikin Mobile Controller APP 智慧遠端控制卡 (型號)` 統一改為 `APP 智慧遠端轉接卡 (型號)`。
   - 移除多餘備註：`智慧手機雲端遠端開關與定時`、`大金原廠伶俐智能管理【...】`、`室內機單機`。
   - 空調設備「設備項目與型號」欄去除與「系統類別」重複之前綴名稱。
