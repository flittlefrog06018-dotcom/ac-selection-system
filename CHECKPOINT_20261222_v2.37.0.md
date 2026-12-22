# AC Selection System — 開發進度存檔點 (CHECKPOINT v2.37.0)

- **存檔日期時間**：2026-12-22 23:34:00
- **專案版次**：`v2.37.0`（頂部徽章同步更新為 `v2.37.0 (2026/12/22)`）
- **同步目標**：
  - 前端（Vercel）：`https://ac-selection-system.vercel.app/`
  - 後端（Render）：`https://ac-selection-backend.onrender.com`
- **資安確認**：本次提交僅包含程式碼與版本文件，嚴格排除 `config.env` 與任何 API Key／密碼檔案。

---

## 本次版次 (`v2.37.0`) 修改內容彙整

1. **修正環境加成百分比偏置與特殊熱源未反映於匯出選機表問題（前後端同步）**
   - `frontend/src/App.jsx`（`exportExcelClientSideFallback` 與 `executeExportExcel`）：改將套用環境偏置（`-10% / -5% / +6% / +4% / +5%`）與特殊熱源後的實際每坪負荷 `Math.round(demandKcal / ping)` 寫入 `H 欄` 及 `final_suggested_kcal_per_ping`。
   - `backend/app/services/export_service.py`：優先採用 `final_suggested_kcal_per_ping` 寫入 `H 欄`，使 Excel 公式連動的 `I～M` 欄總熱負荷與網頁「總需求」完全一致。
