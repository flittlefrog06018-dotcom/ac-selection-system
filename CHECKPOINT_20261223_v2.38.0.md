# AC Selection System — 開發進度存檔點 (CHECKPOINT v2.38.0)

- **存檔日期時間**：2026-12-23 23:40:14
- **專案版次**：`v2.38.0`（頂部徽章同步更新為 `v2.38.0 (2026/12/23)`）
- **同步目標**：
  - 前端（Vercel）：`https://ac-selection-system.vercel.app/`
  - 後端（Render）：`https://ac-selection-backend.onrender.com`
- **資安確認**：本次提交僅包含程式碼與版本文件，嚴格排除 `config.env` 與任何 API Key／密碼檔案。

---

## 本次版次 (`v2.38.0`) 修改內容彙整

1. **第四步「室外機選用」不同室外機系統分色與邊界高辨識化**
   - `frontend/src/App.jsx`：
     - 擴充並強化 `GROUP_COLOR_PALETTE` 為 8 組高對比深色系（天空藍、翡翠綠、琥珀金、紫羅蘭、玫瑰紅、青碧色、活力橘、靛藍紫），各自配置 `bg`、`outdoorBg`、`solidBg` 與 `border`。
     - 改以表格內實際出現的室外機群組順序（`orderedGroupIds`）決定色票，避免合併／拆分群組後撞色。
     - 修正左側固定欄（勾選框與空間名稱）因透明度查表失效全部退回深藍底的問題，讓整列與右側 `rowSpan` 室外機合併區塊呈現一致色系，並在不同室外機系統之間加上 `2px` 彩色上邊線區隔（系統內部維持無隔線）。
   - 不更動任何圖面辨識、比例校正與設備選機邏輯。
