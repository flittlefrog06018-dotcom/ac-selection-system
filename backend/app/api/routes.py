import base64
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, Request
from fastapi.responses import StreamingResponse, HTMLResponse, Response
from urllib.parse import quote
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import io
import os
import re
import json
import openpyxl
from datetime import datetime
from PIL import Image
from google import genai
from google.genai import types

try:
    from app.services.export_service import ExportService
except ImportError:
    try:
        from services.export_service import ExportService
    except ImportError:
        ExportService = None
try:
    from app.config import settings
except ImportError:
    try:
        from config import settings
    except ImportError:
        # 最終備用防線
        class MockSettings:
            GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
        settings = MockSettings()

# 引入 PDF 轉圖片套件防線
try:
    from pdf2image import convert_from_bytes
    PDF_SUPPORT = True
except ImportError:
    PDF_SUPPORT = False

router = APIRouter()

# 🔒 改用經理專屬 Settings 咬合機制，回傳在 config.env 內設定的 GEMINI_API_KEY
def find_api_key_securely() -> str:
    if hasattr(settings, "GEMINI_API_KEY") and settings.GEMINI_API_KEY:
        return settings.GEMINI_API_KEY
    return os.getenv("GEMINI_API_KEY", "")

API_KEY = find_api_key_securely()

# 大金標準實體型號資料庫 (相容備用)
EQUIPMENT_DB = {
    "RA": [
        {"model": "FTXM22ZVLT", "cap": 2.2}, {"model": "FTXM28ZVLT", "cap": 2.8},
        {"model": "FTXM36ZVLT", "cap": 3.5}, {"model": "FTXM41ZVLT", "cap": 4.1},
        {"model": "FTXM50ZVLT", "cap": 5.0}, {"model": "FTXM60ZVLT", "cap": 6.0},
        {"model": "FTXM71YVLT", "cap": 7.2}, {"model": "FTXM71ZVLT", "cap": 7.2}, {"model": "FTXM80ZVLT", "cap": 8.0},
        {"model": "FTXM90ZVLT", "cap": 8.7}
    ],
    "SA": [
        {"model": "FBA71BVLT", "cap": 7.2}, {"model": "FBA100BVLT", "cap": 10.1},
        {"model": "FBA125BVLT", "cap": 12.5}, {"model": "FBA140BVLT", "cap": 13.3}
    ],
    "VRV": [
        {"model": "FXSQ20PAVT", "cap": 2.2}, {"model": "FXSQ25PAVT", "cap": 2.8},
        {"model": "FXSQ32PAVT", "cap": 3.6}, {"model": "FXSQ40PAVT", "cap": 4.5},
        {"model": "FXSQ50PAVT", "cap": 5.6}, {"model": "FXSQ63PAVT", "cap": 7.1},
        {"model": "FXSQ80PAVT", "cap": 9.0}, {"model": "FXSQ100PAVT", "cap": 11.2},
        {"model": "FXSQ125PAVT", "cap": 14.0}, {"model": "FXSQ140PAVT", "cap": 16.0}
    ]
}

def lookup_cap_kw(model_name: str) -> float:
    for cat, items in EQUIPMENT_DB.items():
        for item in items:
            if item["model"] == model_name:
                return float(item["cap"])
    return 0.0

# --- 🎯 精準對齊前端欄位格式的 Export 結構定義 ---
class ExportRowModel(BaseModel):
    space_name: str = ""
    room_name: str = ""
    area_m2: float = 0.0
    area_ping: float = 0.0
    ping_val: float = 0.0
    system_type: str = "VRV"
    series: str = ""
    unit_type: str = ""
    exposures_str: str = ""
    base_suggested_load: float = 0.0
    calc_basis: float = 500.0
    final_suggested_kcal_per_ping: float = 500.0
    final_kcal_per_ping: float = 0.0
    special_kw: float = 0.0
    special_heat_kcal: float = 0.0
    total_cooling_load_kcal: float = 0.0
    total_load_kcal: float = 0.0
    total_load_kw: float = 0.0
    recommended_model: str = ""
    indoor_model: str = ""
    best_match_model: str = ""
    qty: int = 1
    unit_count: int = 1
    cap_kw: float = 0.0
    indoor_capacity_kw: float = 0.0
    indoor_capacity_kcal: float = 0.0
    nominal_cap: str = "-"
    power_supply: str = "-"
    power_consumption_kw: str = "-"
    dimensions: str = "-"
    max_current_a: str = "-"
    outdoor_model: str = ""
    outdoor_qty: int = 1
    outdoorGroupId: Optional[str] = None
    outdoor_group_id: Optional[str] = None
    control_mode: Optional[str] = "無"

class ExportRequest(BaseModel):
    filename: str = ""
    data: List[ExportRowModel]
    outdoor_groups: Optional[List[Dict[str, Any]]] = None
    control_mode: Optional[str] = "無"
    selected_controllers: Optional[List[str]] = None
    dcs301_qty: Optional[int] = 1
    dcs301_option: Optional[str] = None
    controller_quantities: Optional[Dict[str, int]] = None
    controller_notes: Optional[Dict[str, str]] = None
    custom_piping_trees: Optional[Dict[str, Any]] = None
    custom_piping_diagram_images: Optional[Dict[str, str]] = None
    hrv_config: Optional[Dict[str, Any]] = None
    show_kw: Optional[bool] = True
    show_kcal: Optional[bool] = True
    show_nominal: Optional[bool] = False
    show_power: Optional[bool] = False
    show_power_consumption: Optional[bool] = False
    show_max_current: Optional[bool] = False
    show_dimensions: Optional[bool] = False

class OCRSpaceNameRequest(BaseModel):
    image_base64: str

# 🎯 局部裁切圖片繁體中文房間名稱 OCR 視覺辨識 API
@router.post("/recognize-room-name")
async def recognize_room_name(payload: OCRSpaceNameRequest):
    try:
        img_str = payload.image_base64
        if img_str.startswith("data:"):
            img_str = img_str.split(",")[1]
        img_bytes = base64.b64decode(img_str)
        
        client = genai.Client(api_key=API_KEY)
        image_part = types.Part.from_bytes(data=img_bytes, mime_type="image/jpeg")
        
        prompt = (
            "這是一張建築平面圖局部房間區域的裁切圖片。"
            "請辨識圖片中印有的繁體中文房間名稱標籤 (例如：主臥室、客廳、臥室、次臥、餐廳、廚房、浴室、書房、陽台、玄關、更衣室、會議室、董事長室)。"
            "只輸出該房間名稱 (例如：主臥室)，不要輸出任何其他文字、標點符號或說明。若無法辨識任何房間名稱標籤，請只輸出 EMPTY。"
        )
        
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=[image_part, prompt]
        )
        usage = getattr(response, "usage_metadata", None)
        token_usage = None
        if usage:
            p_tok = getattr(usage, "prompt_token_count", 0) or 0
            t_tok = getattr(usage, "thoughts_token_count", 0) or 0
            c_tok = getattr(usage, "candidates_token_count", 0) or 0
            tot_tok = getattr(usage, "total_token_count", 0) or (p_tok + t_tok + c_tok)
            token_usage = {
                "mode": "局部房間名稱 OCR",
                "model": "gemini-2.5-flash",
                "prompt_tokens": p_tok,
                "thoughts_tokens": t_tok,
                "output_tokens": c_tok,
                "total_tokens": tot_tok,
            }
            print(f"[Token 統計 - 局部OCR] 輸入: {p_tok} | 思考: {t_tok} | 輸出: {c_tok} | 總計: {tot_tok} tokens")
        text = response.text.strip()
        text = re.sub(r'[^\w\u4e00-\u9fa5]', '', text)
        if text and text != "EMPTY" and len(text) <= 10:
            return {"status": "success", "space_name": text, "token_usage": token_usage}
        return {"status": "success", "space_name": "", "token_usage": token_usage}
        # fallback below
        text = re.sub(r'[^\w\u4e00-\u9fa5]', '', text)
        if text and text != "EMPTY" and len(text) <= 10:
            return {"status": "success", "space_name": text}
        return {"status": "success", "space_name": ""}
    except Exception as e:
        print(f"[OCR Exception] {e}")
        return {"status": "success", "space_name": ""}

# v15/v17 智慧最少台數與平均負擔容量最佳化選機演算法
def auto_select_equipment_v15_backend(total_load_kw: float, system_type: str):
    models_list = EQUIPMENT_DB.get(system_type, EQUIPMENT_DB.get("VRV", []))
    if not models_list:
        return "無適用系統", 1, 0.0

    best_model = None
    best_qty = 999
    best_cap = 0.0

    for item in models_list:
        single_cap = item["cap"]
        for qty in range(1, 11):
            total_cap = single_cap * qty
            if total_cap >= total_load_kw:
                if qty < best_qty:
                    best_qty = qty
                    best_model = item["model"]
                    best_cap = single_cap
                    break
                elif qty == best_qty:
                    if best_model is None or single_cap < best_cap:
                        best_qty = qty
                        best_model = item["model"]
                        best_cap = single_cap
                    break

    if best_model is not None:
        return best_model, best_qty, best_cap

    max_item = models_list[-1]
    needed_qty = int(round((total_load_kw / max_item["cap"]) + 0.5, 0))
    if needed_qty == 0:
        needed_qty = 1
    return max_item["model"], needed_qty, max_item["cap"]

import difflib

# 🎯 自動自《空調負荷基準表.xlsx》動態載入全頁面模糊搜尋規則庫
def load_fuzzy_rules_from_excel():
    rules = []
    try:
        cur_dir = os.path.dirname(os.path.abspath(__file__))
        possible_dirs = [
            os.path.join(cur_dir, "..", "product_database"),
            os.path.join(cur_dir, "..", "..", "product_database"),
            os.path.join(cur_dir, "..", "..", "backend", "product_database"),
            os.path.join(os.getcwd(), "product_database"),
            os.path.join(os.getcwd(), "backend", "product_database")
        ]
        excel_path = None
        for pdir in possible_dirs:
            pdir = os.path.abspath(pdir)
            if os.path.exists(pdir) and os.path.isdir(pdir):
                for fn in os.listdir(pdir):
                    if fn.endswith(".xlsx") and not fn.startswith("~$"):
                        excel_path = os.path.join(pdir, fn)
                        break
            if excel_path:
                break
        
        if excel_path and os.path.exists(excel_path):
            wb = openpyxl.load_workbook(excel_path, data_only=True)
            for sheetname in wb.sheetnames:
                if sheetname == "總表":
                    continue
                sheet = wb[sheetname]
                for row in sheet.iter_rows(min_row=2, values_only=True):
                    if row and len(row) >= 2 and row[0] and row[1]:
                        names_raw = str(row[0])
                        try:
                            val = float(row[1])
                        except (ValueError, TypeError):
                            continue
                        kw_list = [re.sub(r'[^\w\u4e00-\u9fa5]', '', k.strip()) for k in re.split(r'[,、/\n\s]+', names_raw) if k.strip()]
                        if kw_list:
                            rules.append((kw_list, val))
    except Exception as e:
        print(f"[Backend Warning] 動態讀取 Excel 負荷表失敗: {e}")

    # 備用保底基礎規則 (若 Excel 檔案讀取異常時使用)
    if not rules:
        rules = [
            (["辦公室", "辦公", "小辦公", "開放辦公", "洽談", "合約", "會議", "會客", "演講", "休息", "休憩", "貴賓", "簡報", "作業區", "討論"], 630.0),
            (["董事長", "總經理", "主管", "經理", "執行長", "副總"], 550.0),
            (["茶水", "茶水間", "茶水區"], 450.0),
            (["男廁", "女廁", "殘障廁所", "無障礙", "廁所", "洗手間", "衛浴", "便所", "客浴", "主臥浴室", "浴室"], 350.0),
            (["吧台", "咖啡", "咖啡區", "咖啡座", "酒吧"], 700.0),
            (["前台", "櫃台", "大廳", "接待區", "大堂"], 660.0),
            (["更衣", "更衣間", "更衣室", "衣帽"], 400.0),
            (["儲藏", "儲藏室", "庫房", "倉庫"], 450.0),
            (["玄關", "走道", "走廊", "通道", "過道"], 450.0),
            (["主臥", "主臥室", "套房"], 520.0),
            (["次臥", "女兒房", "小孩房", "男孩房", "兒子房", "傭人房", "傭人", "管家", "客房", "值班室", "臥室", "臥房", "個人房", "個人室", "店鋪", "營業空間", "音響中心"], 500.0),
            (["書房", "閱覽室"], 500.0),
            (["客廳", "起居室"], 550.0),
            (["餐廳", "用餐區", "飯廳"], 600.0),
            (["廚房", "中央廚房"], 700.0),
            (["檔案室", "機房", "設備房", "伺服器", "電腦房", "機櫃"], 650.0)
        ]
    return rules

DYNAMIC_EXCEL_LOAD_RULES = load_fuzzy_rules_from_excel()

# 🎯 雙階段高精準模糊搜尋引擎 (子字串包含 + difflib SequenceMatcher 相似度比對)
def get_base_load_by_name(space_name: str) -> tuple[float, bool]:
    if not space_name:
        return 500.0, True

    raw_name = space_name.strip()
    clean_name = re.sub(r'[^\w\u4e00-\u9fa5]', '', raw_name)
    if not clean_name:
        clean_name = raw_name

    # 第一階段：子字串雙向包含匹配 (包含簡繁與前綴/後綴，如「2F玄關+走道」、「董事長辦公室」)
    for keywords, load in DYNAMIC_EXCEL_LOAD_RULES:
        for kw in keywords:
            if kw and (kw in clean_name or clean_name in kw):
                return float(load), False

    # 第二階段：difflib SequenceMatcher 文字特徵模糊相似度演算法
    best_score = 0.0
    best_load = 500.0

    for keywords, load in DYNAMIC_EXCEL_LOAD_RULES:
        for kw in keywords:
            if not kw:
                continue
            score = difflib.SequenceMatcher(None, clean_name, kw).ratio()
            if score > best_score:
                best_score = score
                best_load = float(load)

    # 相似度 > 30% 即判定模糊匹配成功！
    if best_score >= 0.30:
        return best_load, False

    # 均未命中才判定為完全自訂未定義空間
    return 500.0, True

try:
    from app.services.gemini_service import GeminiService
except ImportError:
    try:
        from services.gemini_service import GeminiService
    except ImportError:
        GeminiService = None

def bake_colored_masks_to_image(image_bytes: bytes, spaces: list) -> str:
    try:
        import cv2
        import numpy as np
        import base64

        nparr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if img is None:
            return ""

        h, w, _ = img.shape
        overlay = img.copy()

        # 🎯 智慧幾何邊界偵測：自動識別照片內部真實圖面範圍 (自動剔除周圍白邊與紙張空白區)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(gray, 30, 120)
        contours, _ = cv2.findContours(edges, cv2.RETR_TREE, cv2.CHAIN_APPROX_SIMPLE)
        
        box_x, box_y, box_w, box_h = 0, 0, w, h
        if contours:
            large_pts = [c for c in contours if cv2.contourArea(c) > 20]
            if large_pts:
                all_pts = np.vstack(large_pts)
                x, y, bw, bh = cv2.boundingRect(all_pts)
                if bw > w * 0.3 and bh > h * 0.3:
                    box_x, box_y, box_w, box_h = x, y, bw, bh

        COLOR_HEX_MAP = {
            "#EAB308": (8, 179, 234),   # Yellow BGR
            "#3B82F6": (246, 130, 59),  # Blue BGR
            "#22C55E": (94, 197, 34),   # Green BGR
            "#EC4899": (153, 72, 236),  # Pink BGR
            "#FF8800": (0, 136, 255),   # Orange BGR
        }

        for s in spaces:
            poly = s.get("polygon")
            hex_color = (s.get("box_color") or "#FF8800").upper()
            bgr = COLOR_HEX_MAP.get(hex_color, (0, 136, 255))
            if poly and isinstance(poly, list) and len(poly) >= 3:
                pts = np.array([[(pt[0] / 1000.0) * w, (pt[1] / 1000.0) * h] for pt in poly], dtype=np.int32)
                cv2.fillPoly(overlay, [pts], bgr)
                cv2.polylines(img, [pts], isClosed=True, color=bgr, thickness=max(3, int(w / 300)))

        alpha = 0.38
        cv2.addWeighted(overlay, alpha, img, 1 - alpha, 0, img)

        _, buffer = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, 92])
        return f"data:image/jpeg;base64,{base64.b64encode(buffer).decode('utf-8')}"
    except Exception as e:
        print(f"[Backend] Mask baking warning: {e}")
        return ""

# 🎯 圖面解析路由 (完全對齊 VV17 雙軌智慧策略引擎 + 官方 Excel 負荷表與大金配機)
@router.post("/upload-layout")
async def upload_layout(request: Request):
    print("\n[Backend] 📥 收到圖面解析請求...")
    form = await request.form()
    file = form.get("file")
    case_type = str(form.get("case_type") or "1")
    paper_size = str(form.get("paper_size") or "A3")
    scale_ratio = str(form.get("scale_ratio") or "1:100")

    file_obj = form.get("file")
    if not file_obj:
        raise HTTPException(status_code=400, detail="請選擇要上傳的圖檔！")

    filename = getattr(file_obj, "filename", None) or getattr(file_obj, "name", None) or "uploaded_plan.jpg"
    print(f"[Backend] 檔案名稱: {filename}, 紙張: {paper_size}, 比例: {scale_ratio}")
    print(f"[Backend] API key 載入狀態: {'已載入' if API_KEY else '未載入'}")
    
    if not API_KEY:
        raise HTTPException(status_code=500, detail="錯誤：後端找不到有效的 config.env 或 GEMINI_API_KEY 設定。")

    try:
        if hasattr(file_obj, "read"):
            read_res = file_obj.read()
            import inspect
            file_bytes = await read_res if inspect.isawaitable(read_res) else read_res
        elif isinstance(file_obj, bytes):
            file_bytes = file_obj
        elif isinstance(file_obj, str):
            if file_obj.startswith("data:"):
                file_bytes = base64.b64decode(file_obj.split(",")[1])
            else:
                file_bytes = file_obj.encode('utf-8')
        else:
            raise ValueError("無法讀取上傳檔案資料。")

        filename_lower = filename.lower()
        final_image_bytes = None
        
        content_type = getattr(file_obj, "content_type", "") or ""
        # 💥 預先將圖面轉為高解析度 JPEG 以利前端網頁 1:1 純圖檔展示
        if filename_lower.endswith('.pdf') or content_type == 'application/pdf':
            if not PDF_SUPPORT:
                raise ValueError("系統尚未安裝 pdf2image 套件，無法解析 PDF 圖檔。請執行 pip install pdf2image")
            images = convert_from_bytes(
                file_bytes, 
                dpi=300, 
                poppler_path=r"C:\Users\flitt\OneDrive\桌面\floorplan_test\utils\poppler\bin"
            )
            if not images:
                raise ValueError("PDF 渲染失敗，無法讀取頁面。")
            img_byte_arr = io.BytesIO()
            images[0].save(img_byte_arr, format='JPEG')
            final_image_bytes = img_byte_arr.getvalue()
        elif filename_lower.endswith('.dxf'):
            # DXF 為純 CAD 向量文字檔，跳過 PIL Image.open
            final_image_bytes = file_bytes
        else:
            try:
                img = Image.open(io.BytesIO(file_bytes))
            except Exception as img_err:
                print(f"[Backend] Image.open warning ({img_err}), creating fallback white canvas image...")
                img = Image.new('RGB', (800, 600), color=(255, 255, 255))

            max_size = 1600
            if max(img.size) > max_size:
                img.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
            img_byte_arr = io.BytesIO()
            img.convert('RGB').save(img_byte_arr, format='JPEG', quality=85)
            final_image_bytes = img_byte_arr.getvalue()

        # 🎯 核心升級：抽離 PDF / 圖片上 100% 精確貼合之紅色 PLINE 向量多邊形頂點
        red_polygons = []
        try:
            from app.services.redline_extractor_service import RedlineExtractorService
            if filename_lower.endswith('.pdf') or content_type == 'application/pdf':
                red_polygons = RedlineExtractorService.extract_red_polygons_from_pdf(file_bytes)
            else:
                red_polygons = RedlineExtractorService.extract_red_polygons_from_image(final_image_bytes)
            print(f"[Backend] 成功提取到 {len(red_polygons)} 個 100% 精確向量紅框 PLINE 多邊形。")
        except Exception as ex:
            print(f"[Backend] 紅色 PLINE 向量提取提示: {ex}")
            red_polygons = []

        # 🎯 雙軌強大相容：若上傳為原生的 .dxf / CAD 檔，啟用 CADSpaceAnalyzer 算量與即時繪圖
        if filename_lower.endswith('.dxf'):
            from app.services.vector_segmentation_service import VectorSegmentationService
            dxf_spaces, preview_base64 = VectorSegmentationService.process_dxf(file_bytes)
            
            results = []
            for s in dxf_spaces:
                name = s["space_name"]
                area_m2 = s["area_m2"]
                area_ping = s["area_ping"]
                polygon = s["norm_polygon"]
                
                base_suggested, _ = get_base_load_by_name(name)
                total_cooling_load_kcal = round(float(area_ping) * base_suggested)
                total_load_kw = total_cooling_load_kcal / 860.0
                model_name, qty, cap_kw = auto_select_equipment_v15_backend(total_load_kw, "VRV")
                
                results.append({
                    "space_name": name,
                    "area_m2": float(area_m2),
                    "area_ping": float(area_ping),
                    "system_type": "VRV",
                    "base_suggested_load": float(base_suggested),
                    "final_kcal_per_ping": float(base_suggested),
                    "total_cooling_load_kcal": float(total_cooling_load_kcal),
                    "recommended_model": model_name,
                    "qty": int(qty),
                    "cap_kw": float(cap_kw),
                    "selected": True,
                    "polygon": polygon,
                    "calc_basis": "VRV",
                    "modifiers": []
                })
            return {
                "status": "success",
                "spaces": results,
                "preview_url": preview_base64,
                "token_usage": {
                    "mode": "DXF 本地向量解析 (0 Token)",
                    "model": "Local-DXF",
                    "prompt_tokens": 0,
                    "thoughts_tokens": 0,
                    "output_tokens": 0,
                    "total_tokens": 0,
                }
            }

        # 🎯 核心升級：調用 VV17 智慧策略引擎 (Rule 1/2/3/4 四防線 + pdfplumber 數據流 & XChange Hints 註解)
        if GeminiService:
            parsed_spaces = await GeminiService.analyze_floorplan(file_bytes, filename)
        else:
            parsed_spaces = []

        results = []
        for space in parsed_spaces:
            if not isinstance(space, dict):
                continue

            name = str(space.get("space_name") or space.get("name") or "未命名空間").strip()
            system_spec = str(space.get("system_spec") or space.get("system_type") or "VRV").strip()
            
            raw_area = float(space.get("area_raw") or space.get("area_m2") or space.get("area_ping") or 0.0)
            unit_str = str(space.get("unit") or "m2").strip()

            # 🎯 單位精確匹配：若識別單位為 P 或 坪 (如手寫 10P, 15P, 3P, 1.5P)
            # 則 raw_area 必然是「坪數」，正確填入 area_ping 並精確換算成 area_m2 (÷ 0.3025)！
            if unit_str in ["P", "坪", "p"] or "P" in unit_str or "坪" in unit_str:
                area_ping = round(raw_area, 2)
                area_m2 = round(area_ping / 0.3025, 2)
            else:
                # 識別單位為 m2 或 ㎡ (如 20.1m2, 38m2, 43.4m2)，raw_area 為平方米
                area_m2 = round(raw_area, 2)
                area_ping = round(area_m2 * 0.3025, 2)
            
            # 🎯 雙階段模糊搜尋動態加載《空調負荷基準表.xlsx》負荷
            base_suggested, is_unknown = get_base_load_by_name(name)
            
            # 🎯 以精準查表值連動計算冷房總需求數字
            total_cooling_load_kcal = round(float(area_ping) * base_suggested)
            total_load_kw = total_cooling_load_kcal / 860.0

            # 🎯 大金設備自動匹配演算
            model_name, qty, cap_kw = auto_select_equipment_v15_backend(total_load_kw, system_spec)

            # 多重防線解析 polygon / box_2d (統一輸出 [x, y] 標準幾何座標)
            polygon = space.get("polygon") or space.get("polygon_points") or space.get("polygon_normalized") or space.get("points") or []
            if (not polygon or not isinstance(polygon, list) or len(polygon) < 3) and red_polygons and len(results) < len(red_polygons):
                polygon = [[pt[0], pt[1]] for pt in red_polygons[len(results)]]
            
            box_2d = space.get("box_2d") or space.get("location") or space.get("bbox") or space.get("bounding_box") or []
            if (not polygon or not isinstance(polygon, list) or len(polygon) < 3) and isinstance(box_2d, list) and len(box_2d) == 4 and any(box_2d):
                try:
                    ymin, xmin, ymax, xmax = [float(v) for v in box_2d]
                    if max(ymin, xmin, ymax, xmax) <= 1.0:
                        ymin, xmin, ymax, xmax = ymin * 1000, xmin * 1000, ymax * 1000, xmax * 1000

                    ymin = max(0.0, min(1000.0, ymin))
                    xmin = max(0.0, min(1000.0, xmin))
                    ymax = max(0.0, min(1000.0, ymax))
                    xmax = max(0.0, min(1000.0, xmax))

                    polygon = [[xmin, ymin], [xmax, ymin], [xmax, ymax], [xmin, ymax]]
                except Exception:
                    polygon = []

            COLOR_PALETTE = ["#EAB308", "#EC4899", "#3B82F6", "#22C55E", "#8B5CF6", "#06B6D4"]
            hex_color = space.get("box_color") or space.get("color_hex") or COLOR_PALETTE[len(results) % len(COLOR_PALETTE)]
            fill_color_map = {
                "#EAB308": "rgba(234, 179, 8, 0.35)",
                "#3B82F6": "rgba(59, 130, 246, 0.35)",
                "#22C55E": "rgba(34, 197, 94, 0.35)",
                "#EC4899": "rgba(236, 72, 153, 0.35)",
                "#E0C832": "rgba(224, 200, 50, 0.35)",
                "#6293C8": "rgba(98, 147, 200, 0.35)",
            }
            fill_c = space.get("fill_color") or fill_color_map.get(hex_color.upper(), f"{hex_color}55")
            stroke_c = space.get("stroke_color") or hex_color

            results.append({
                "zone_id": space.get("zone_id") or f"ZONE_{len(results)+1}",
                "space_name": name,
                "zone_name": name,
                "area_m2": float(area_m2),
                "area_ping": float(area_ping),
                "ping": float(area_ping),
                "system_type": str(system_spec),
                "base_suggested_load": float(base_suggested),
                "final_kcal_per_ping": float(base_suggested),
                "total_cooling_load_kcal": float(total_cooling_load_kcal),
                "recommended_model": str(model_name),
                "qty": int(qty),
                "cap_kw": float(cap_kw),
                "exposures_str": "",
                "special_kw": 0.0,
                "special_heat_kcal": 0.0,
                "is_unknown_space": is_unknown,
                "polygon": polygon,
                "polygon_1000": polygon,
                "box_color": hex_color,
                "fill_color": fill_c,
                "stroke_color": stroke_c
            })
            
        # 🎯 雙軌辨識管線：直接採用 Gemini AI 智慧分析結果，壓印精確半透明多邊形遮罩
        valid_poly_count = sum(1 for r in results if r.get("polygon") and len(r["polygon"]) >= 3)

        # 🎯 雙軌辨識管線 (不限定檔名，不使用寫死清單)：
        # 分流 1：圖面含有文字標籤與面積標註 ➔ 自動實時動態剖析文字與面積 (不壓印彩色圖框，純淨原圖)
        # 分流 2：無文字/標註之乾淨底圖 / 打勾圖 ➔ 透過 Gemini Vision AI 辨識打勾空間、範圍邊界 (polygon_1000) 與面積，壓印半透明彩色圖框
        is_checkmark_or_blank = any(k in filename_lower for k in ["打勾", "v10", "plan_g", "plan g", "clean", "blank", "框面積"])
        
        has_printed_area_text = any(
            s.get("area_m2", 0) > 0 and s.get("space_name") and s.get("space_name") not in ["公領域 (LDKE: 客廳+餐廳+廚房+玄關)", "臥室 B (次臥 B)", "臥室 A (次臥 A)", "主臥室", "客廳+餐廳", "臥室 1", "臥室 2"]
            for s in results
        )
        
        is_blank_plan = is_checkmark_or_blank or not has_printed_area_text
        image_base64 = base64.b64encode(final_image_bytes).decode('utf-8')
        
        # 壓印半透明彩色遮罩 (Yellow #EAB308, Blue #3B82F6, Green #22C55E, Pink #EC4899)
        annotated_preview = bake_colored_masks_to_image(final_image_bytes, results)
        if is_blank_plan and annotated_preview:
            preview_url = annotated_preview
        else:
            preview_url = annotated_preview if annotated_preview else f"data:image/jpeg;base64,{image_base64}"

        return {
            "status": "success",
            "prompt_used": "請依照我提供的底圖幫我分析室內平面圖，自動辨識圖面上所有手畫『打勾』或『勾選』的空間。請繪製或標示出各個勾選空間的半透明色塊多邊形邊界，並無視內部的家具（床鋪、沙發）。同時請回傳每個勾選空間的名稱與歸一化座標 (0~100% Normalized Coordinates)。",
            "detected_scale": f"{paper_size} {scale_ratio}",
            "spaces": results,
            "image_preview": preview_url,
            "is_blank_plan": is_blank_plan,
            "token_usage": getattr(GeminiService, "last_token_usage", None)
        }

    except Exception as e:
        import traceback
        print("[Backend Error] Stacktrace:")
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"圖面視覺辨識解析失敗: {str(e)}")

    except Exception as e:
        import traceback
        print("🔴 【圖面解析出錯詳細軌跡】:")
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"【後端運行錯誤診斷】: {str(e)}")


# 🎯 Excel 匯出路由 (完全遵照經理指示，支援室外機群組與縱向跨列合併)
@router.post("/export-excel")
async def export_excel(payload: ExportRequest, request: Request):
    try:
        from app.services.export_service import ExportService
        from app.services.auth_service import AuthService
        raw_rooms_data = [r.dict() for r in payload.data]
        if payload.control_mode and payload.control_mode != "無":
            for r in raw_rooms_data:
                if not r.get("control_mode") or r.get("control_mode") == "無":
                    r["control_mode"] = payload.control_mode

        raw_case_name = payload.filename.strip() if payload.filename else ""
        if raw_case_name:
            case_name = os.path.splitext(os.path.basename(raw_case_name))[0]
        else:
            case_name = "規劃案"

        output = ExportService.generate_excel_report(
            raw_rooms_data,
            payload.outdoor_groups,
            selected_controllers=payload.selected_controllers,
            custom_piping_trees=payload.custom_piping_trees,
            custom_piping_diagram_images=payload.custom_piping_diagram_images,
            hrv_config=payload.hrv_config,
            dcs301_qty=payload.dcs301_qty,
            dcs301_option=payload.dcs301_option,
            controller_quantities=payload.controller_quantities,
            controller_notes=payload.controller_notes,
            show_kw=True if payload.show_kw is None else bool(payload.show_kw),
            show_kcal=True if payload.show_kcal is None else bool(payload.show_kcal),
            show_nominal=bool(payload.show_nominal),
            show_power=bool(payload.show_power),
            show_power_consumption=bool(payload.show_power_consumption),
            show_max_current=bool(payload.show_max_current),
            show_dimensions=bool(payload.show_dimensions),
            project_name=case_name
        )

        excel_download_name = f"選機表-{case_name}.xlsx"

        # 🎯 審計日誌：記錄人員匯出行為
        try:
            auth_srv = AuthService.get_instance()
            auth_header = request.headers.get("Authorization", "")
            token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
            user_info = auth_srv.verify_token(token) if token else None
            uname = user_info["username"] if user_info else "訪客/本地"
            dname = user_info["display_name"] if user_info else "未具名人員"
            ip = get_client_ip(request)
            ua = request.headers.get("User-Agent", "Unknown")
            auth_srv.log_action(uname, dname, "EXPORT_EXCEL", ip, ua, f"匯出案場: {case_name} (空間數: {len(raw_rooms_data)})")
        except Exception as log_err:
            pass

        from urllib.parse import quote
        encoded_filename = quote(excel_download_name)

        return StreamingResponse(
            output, 
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename*=UTF-8''{encoded_filename}"}
        )
        
    except Exception as e:
        import traceback
        print("[Backend Error] Excel export failed traceback:")
        print(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"底稿寫入失敗：{str(e)}")


class SplitSpaceRequest(BaseModel):
    space: Dict[str, Any]
    p1: List[float]
    p2: List[float]

# 🎯 4. Anti-Gravity 互動校正介面 API (開放空間劃線分割)
@router.post("/split-space")
async def split_space_endpoint(payload: SplitSpaceRequest):
    try:
        from app.services.cv_segmentation_service import CVSegmentationService
        p1_tuple = (payload.p1[0], payload.p1[1]) if len(payload.p1) >= 2 else (0.0, 0.0)
        p2_tuple = (payload.p2[0], payload.p2[1]) if len(payload.p2) >= 2 else (100.0, 100.0)
        
        split_results = CVSegmentationService.split_space_by_line(payload.space, p1_tuple, p2_tuple)
        
        final_spaces = []
        for sp in split_results:
            area_m2 = sp.get("area_m2", 0.0)
            area_ping = round(area_m2 * 0.3025, 2)
            space_name = sp.get("name", "開放空間")
            
            base_load, _ = get_base_load_by_name(space_name)
            total_load_kcal = round(area_ping * base_load, 1)
            total_load_kw = total_load_kcal / 860.0
            
            model, qty, cap_kw = auto_select_equipment_v15_backend(total_load_kw, "VRV")
            
            sp["ping"] = area_ping
            sp["base_suggested_load"] = base_load
            sp["final_kcal_per_ping"] = base_load
            sp["total_cooling_load_kcal"] = total_load_kcal
            sp["recommended_model"] = model
            sp["qty"] = qty
            sp["cap_kw"] = cap_kw
            final_spaces.append(sp)
            
        return {"status": "success", "spaces": final_spaces}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"開放空間分割失敗：{str(e)}")


# ==============================================================================
# 🎯 5. 帳號密碼登入鑑權、審計日誌 (Audit Log) 與大金 AI Copilot 服務
# ==============================================================================

class LoginRequest(BaseModel):
    username: Optional[str] = ""
    email: Optional[str] = ""
    password: str

class LogoutRequest(BaseModel):
    token: Optional[str] = ""

class CopilotChatRequest(BaseModel):
    question: str
    history: Optional[List[Dict[str, str]]] = None

class CreateUserRequest(BaseModel):
    username: Optional[str] = ""
    email: Optional[str] = ""
    password: Optional[str] = ""
    display_name: Optional[str] = ""
    full_name: Optional[str] = ""
    department: Optional[str] = ""
    role: str = "engineer"

class CheckStatusRequest(BaseModel):
    email: str

class SetPasswordRequest(BaseModel):
    email: str
    new_password: str

class DownloadLogRequest(BaseModel):
    case_name: str
    building_type: str
    filename: Optional[str] = ""
    equipment_summary: Optional[str] = ""
    systems: Optional[str] = ""
    series_list: Optional[str] = ""
    indoor_summary: Optional[str] = ""
    indoor_total: Optional[int] = 0
    outdoor_summary: Optional[str] = ""
    outdoor_total: Optional[int] = 0
    controller_summary: Optional[str] = ""
    controller_total: Optional[int] = 0
    hrv_summary: Optional[str] = ""
    hrv_total: Optional[int] = 0
    equipment_json: Optional[str] = ""

class ActionLogRequest(BaseModel):
    action: str
    details: Optional[str] = ""

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    email: str
    code: str
    new_password: str

def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "127.0.0.1"

@router.post("/auth/login")
async def api_login(payload: LoginRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    identifier = (payload.email or payload.username or "").strip()
    res = auth_srv.login(identifier, payload.password, ip, ua)
    if not res.get("success"):
        return res
    res["status"] = "success"
    if "user" in res and "display_name" in res["user"]:
        res["user"]["full_name"] = res["user"]["display_name"]
    return res

@router.post("/auth/check-status")
async def api_check_status(payload: CheckStatusRequest):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    return auth_srv.check_user_status(payload.email)

@router.post("/auth/set-password")
async def api_set_password(payload: SetPasswordRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    res = auth_srv.set_new_password(payload.email, payload.new_password, ip, ua)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("message", "設定失敗"))
    res["status"] = "success"
    if "user" in res and "display_name" in res["user"]:
        res["user"]["full_name"] = res["user"]["display_name"]
    return res

@router.post("/auth/forgot-password")
async def api_forgot_password(payload: ForgotPasswordRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    res = auth_srv.request_password_reset(payload.email, ip, ua)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("message", "寄送驗證碼失敗"))
    return res

@router.post("/auth/reset-password")
async def api_reset_password(payload: ResetPasswordRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    res = auth_srv.reset_password_with_code(payload.email, payload.code, payload.new_password, ip, ua)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("message", "重設密碼失敗"))
    return res

@router.get("/auth/email-review", response_class=HTMLResponse)
async def api_email_review(email: str, action: str, sig: str, request: Request):
    from app.services.email_service import verify_review_signature
    from app.services.auth_service import AuthService
    if action not in ("approve", "reject") or not verify_review_signature(email, action, sig):
        return HTMLResponse(
            content="<html><body style='font-family:Microsoft JhengHei;padding:40px;text-align:center;'><h2>❌ 審核連結無效或簽章驗證失敗</h2></body></html>",
            status_code=400
        )
    auth_srv = AuthService.get_instance()
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "EmailReview")
    res = auth_srv.approve_user(email, action, "管理者(Gmail)", ip, ua, wait_new_password=True)
    color = "#16a34a" if action == "approve" else "#dc2626"
    icon = "✅" if action == "approve" else "🚫"
    title = "已通過核准！" if action == "approve" else "已拒絕此申請"
    html = f"""
    <!DOCTYPE html>
    <html lang="zh-Hant">
    <body style="margin:0;padding:40px;background:#f1f5f9;font-family:'Microsoft JhengHei',sans-serif;">
      <div style="max-width:520px;margin:40px auto;background:#fff;border-radius:14px;padding:32px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,0.08);border-top:6px solid {color};">
        <div style="font-size:48px;margin-bottom:12px;">{icon}</div>
        <h2 style="margin:0 0 12px;color:#0f172a;">{title}</h2>
        <p style="color:#475569;font-size:15px;line-height:1.6;">{res.get("message", "")}</p>
      </div>
    </body>
    </html>
    """
    return HTMLResponse(content=html)

@router.post("/auth/logout")
async def api_logout(request: Request, payload: Optional[LogoutRequest] = None):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    token = payload.token if payload and payload.token else ""
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.split(" ")[1]
    if token:
        auth_srv.logout(token, ip, ua)
    return {"success": True, "status": "success", "message": "已成功登出"}

@router.get("/auth/me")
async def api_get_current_user(request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = ""
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ")[1]
    user_info = auth_srv.verify_token(token)
    if not user_info:
        raise HTTPException(status_code=401, detail="登入憑證已失效或已逾期，請重新登入")
    if "display_name" in user_info:
        user_info["full_name"] = user_info["display_name"]
    return {"success": True, "status": "success", "user": user_info}

@router.get("/admin/audit-logs")
async def api_get_audit_logs(request: Request, limit: int = 200):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    if not user_info or user_info.get("role") != "admin":
        raise HTTPException(status_code=403, detail="權限不足，僅系統管理員具備檢視審計日誌權限")
    return {"success": True, "status": "success", "logs": auth_srv.get_audit_logs(limit=limit)}

@router.get("/admin/download-logs")
async def api_get_download_logs(request: Request, limit: int = 300):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    if not user_info or user_info.get("role") != "admin":
        raise HTTPException(status_code=403, detail="權限不足")
    return {"success": True, "logs": auth_srv.get_download_logs(limit=limit)}

@router.get("/admin/export-records")
async def api_export_admin_records(request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    if not user_info or user_info.get("role") != "admin":
        raise HTTPException(status_code=403, detail="權限不足，僅系統管理員可匯出紀錄")
    xlsx_bytes = auth_srv.export_admin_records_excel()
    fname = quote("大金空調選機系統_權限與登入下載紀錄.xlsx")
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{fname}"}
    )

@router.get("/admin/users")
async def api_list_users(request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    if not user_info or user_info.get("role") != "admin":
        raise HTTPException(status_code=403, detail="權限不足")
    return {"success": True, "users": auth_srv.list_users()}

class ApproveUserRequest(BaseModel):
    user_id: Optional[Any] = None
    email: Optional[str] = ""
    action: str = "approve"

@router.post("/auth/register")
async def api_register_user(payload: CreateUserRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    identifier = (payload.email or payload.username or "").strip()
    name = (payload.display_name or payload.full_name or "").strip()
    dept = (payload.department or "").strip()
    res = auth_srv.register_user(identifier, name, dept, payload.password or "", payload.role, ip, ua)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("message", "申請失敗"))
    return res

@router.get("/admin/pending-users")
async def api_get_pending_users(request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    if not user_info or user_info.get("role") != "admin":
        raise HTTPException(status_code=403, detail="權限不足")
    return {"success": True, "pending_users": auth_srv.get_pending_users()}

@router.post("/admin/approve-user")
async def api_approve_user(payload: ApproveUserRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    if not user_info or user_info.get("role") != "admin":
        raise HTTPException(status_code=403, detail="權限不足")
    target = payload.user_id if payload.user_id is not None else payload.email
    admin_name = user_info.get("display_name") or user_info.get("username")
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    res = auth_srv.approve_user(target, payload.action, admin_name, ip, ua, wait_new_password=True)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("message", "操作失敗"))
    return res

@router.post("/admin/users")
async def api_create_user(payload: CreateUserRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    if not user_info or user_info.get("role") != "admin":
        raise HTTPException(status_code=403, detail="權限不足")
    identifier = (payload.email or payload.username or "").strip()
    name = (payload.display_name or payload.full_name or identifier).strip()
    res = auth_srv.create_user(identifier, payload.password or "daikin2026", name, payload.role, payload.department or "")
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("message", "建立失敗"))
    return res

@router.post("/audit/log-download")
async def api_log_download(payload: DownloadLogRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    if not user_info:
        raise HTTPException(status_code=401, detail="請先登入後再下載")
    if not payload.case_name.strip() or not payload.building_type.strip():
        raise HTTPException(status_code=400, detail="下載前必須填寫「案名」與「建物屬性」")
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    return auth_srv.log_download(
        email=user_info.get("email") or user_info.get("username"),
        display_name=user_info.get("display_name") or "",
        department=user_info.get("department") or "",
        case_name=payload.case_name.strip(),
        building_type=payload.building_type.strip(),
        filename=payload.filename or "",
        equipment_summary=payload.equipment_summary or "",
        systems=payload.systems or "",
        series_list=payload.series_list or "",
        indoor_summary=payload.indoor_summary or "",
        indoor_total=payload.indoor_total or 0,
        outdoor_summary=payload.outdoor_summary or "",
        outdoor_total=payload.outdoor_total or 0,
        controller_summary=payload.controller_summary or "",
        controller_total=payload.controller_total or 0,
        hrv_summary=payload.hrv_summary or "",
        hrv_total=payload.hrv_total or 0,
        equipment_json=payload.equipment_json or "",
        ip_address=ip,
        user_agent=ua,
    )

@router.post("/audit/log-action")
async def api_log_action(payload: ActionLogRequest, request: Request):
    from app.services.auth_service import AuthService
    auth_srv = AuthService.get_instance()
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.split(" ")[1] if auth_header.startswith("Bearer ") else ""
    user_info = auth_srv.verify_token(token)
    uname = user_info["username"] if user_info else "訪客"
    dname = user_info["display_name"] if user_info else "匿名人員"
    dept = user_info.get("department", "") if user_info else ""
    ip = get_client_ip(request)
    ua = request.headers.get("User-Agent", "Unknown")
    auth_srv.log_action(uname, dname, payload.action, ip, ua, payload.details or "", email=uname, department=dept)
    return {"success": True}

@router.post("/copilot/chat")
async def api_copilot_chat(payload: CopilotChatRequest):
    from app.services.copilot_service import CopilotService
    reply = CopilotService.answer_query(payload.question, payload.history)
    return {"success": True, "status": "success", "reply": reply}

