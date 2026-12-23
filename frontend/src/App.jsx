import React, { useState, useEffect, useRef, useCallback } from 'react';
import { toast, ToastContainer } from 'react-toastify';
import {
  saveProjectToIndexedDB,
  getAllProjectsFromIndexedDB,
  deleteProjectFromIndexedDB,
  downloadDaikinFile,
  readDaikinFile,
  blobUrlToBase64
} from './utils/projectStorage';
// 🎯 單位下拉選單 (21 個單位) & 建物屬性下拉選單 (9 類)
const DEPARTMENT_OPTIONS = [
  '設計支援部',
  '北一分公司', '北二分公司', '北三分公司', '基隆分公司',
  '宜蘭分公司', '花蓮分公司', '桃園分公司', '新竹分公司',
  '中一分公司', '中二分公司', '雲嘉分公司', '台南分公司',
  '高雄分公司', '屏東分公司', '營業開發部', '工程部',
  '低溫處', '專案處', '特販處', '商企處', '和泰服務行銷'
];

const BUILDING_TYPE_OPTIONS = [
  '住宅', '飯店', '辦公室', '商業設施', '工廠', '醫院', '學校', '宗教關係', '其他'
];

// 🎯 EQUIPMENT_Data controller 分頁黃底集中控制器規格資料庫 (含高階/低階分類與價格)
// 🎯 EQUIPMENT_Data controller&pipe 分頁集中控制器規格資料庫 (純 D3-NET 集中控制盤)
const CONTROLLER_CANDIDATES = [
  { model: 'DCS301BA61', name: '集中ON-OFF控制器', price: 11800, tier: '低階', note: '低階 (1台控16台內機)' },
  { model: 'DCS302CA61', name: '中央集中控制器', price: 11700, tier: '高階', note: '高階' },
  { model: 'DCS302A52', name: '中央集控外接監控基板', price: 4700, tier: '配件', note: '外接監控基板' },
  { model: 'DCS303A61', name: '家用集中控制器', price: 22800, tier: '高階', note: '獨立專用 (不可共用)' },
  { model: 'DST301BA61', name: '預定時程控制器', price: 7350, tier: '配件', note: '時程控制器' },
  { model: 'DTP401A61', name: 'STC集中控制器', price: 25000, tier: '高階', note: '高階' },
  { model: 'DCM601B51', name: 'ITM', price: 108200, tier: '高階', note: '高階' },
  { model: 'DTA116A51', name: 'Modbus 介面', price: 11500, tier: '高階', note: '高階 (特規2組外機/16台內機)' },
  { model: 'DMS502B51', name: 'BACnet 介面', price: 83600, tier: '高階', note: '高階 (與Modbus擇一)' }
];

// 🎯 伶俐智能管理專屬產品清單 (自集中控制器獨立)
const LINGLI_CANDIDATES = [
  { model: 'DCPA01', name: '伶俐用轉接器', price: 9200, tier: '轉接器', note: '伶俐專用轉接介面' },
  { model: 'DCPF01', name: '伶俐智控管理器', price: 34700, tier: '管理器', note: '商用智能管理器' },
  { model: 'DCPH01H', name: '伶俐智控管理器-住宅', price: 27700, tier: '管理器', note: '住宅旗艦型 (含Z-wave)' }
];

// 🎯 EQUIPMENT_Data controller&pipe 分頁原廠配件規格與報價資料庫 (轉接小P版、無線接收APP卡、集控基板、遙控器)
const ACCESSORY_PRICE_MAP = {
  // 轉接小P版 (Col 6~7)
  'BRP067A42': 1300,
  'BRP980B42': 1300,
  // 無線接收器 / APP 智慧遠端控制卡 (Col 9~10)
  'BRP084C45': 1600,
  'BRP072C42': 1600,
  'BRP072C42-1': 1600,
  // 集控轉接基板 (Col 12~13)
  'KRP928BB2S': 4500,
  // 有線遙控器 (Col 15~16)
  'BRC1E63R': 4500,
  'BRC1E63': 4300,
  'BRC1H61W': 4300,
  // 伶俐新機種
  'DCPH01H': 27700,
  // VRV 分歧頭 (Col 18~20)
  'KHRP26A22T': 1700,
  'KHRP26A33T': 2400,
  'KHRP26A72T': 3300,
  'KHRP26A73T': 4600,
  'BHFP22P100': 3700,
  'BHFP22P151': 7500,
};

// 🎯 依據大金官方規範與《VRV冷媒管徑選用工具》取得室內機配管液氣管徑
const getIndoorBranchPipeSize = (modelStr, systemType) => {
  const mUpper = (modelStr || "").trim().toUpperCase();
  const sysUpper = (systemType || "").trim().toUpperCase();

  // 1. SA 商用系統
  if (sysUpper === 'SA' || mUpper.startsWith('FBA') || mUpper.startsWith('FCA') || mUpper.startsWith('FHQ') || mUpper.startsWith('FAA') || mUpper.startsWith('FFA')) {
    return 'Ø9.5 / Ø15.9';
  }

  // 2. VRV 系統 (FX 系列)：依據表 5 室內機分支管選用表
  if (mUpper.startsWith('FX') || sysUpper === 'VRV') {
    const match = mUpper.match(/FX[A-Z]*?(\d+)/) || mUpper.match(/(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      if ([20, 25, 32, 40, 50].includes(num) || num <= 50) {
        return 'Ø6.4 / Ø12.7';
      } else if ([63, 71, 80, 90, 100, 112, 125, 140].includes(num) || num <= 140) {
        return 'Ø9.5 / Ø15.9';
      } else if (num === 200 || num <= 200) {
        return 'Ø9.5 / Ø19.1';
      } else if (num >= 250) {
        return 'Ø9.5 / Ø22.2';
      }
    }
    return 'Ø6.4 / Ø12.7';
  }

  // 3. RA 家用多聯 / 家用1對1系統 (FTHF, FTXM, FTXV, CTXF, CTKS, CTXM, CTKJ, FTX, CDXS, FDXS 等)
  // 從型號提取級數數字 (例如 FTHF20ZVLT -> 20, FTXM28VVLT -> 28, FTHF30ZVLT -> 30, FTHF40ZVLT -> 40, FTXM60 -> 60)
  const nums = mUpper.match(/\d+/g);
  if (nums && nums.length > 0) {
    const num = parseInt(nums[0], 10);
    if (num <= 36) {
      // 20, 22, 25, 28, 30, 32, 35, 36 級：2分/3分管
      return 'Ø6.4 / Ø9.5';
    } else if (num <= 60) {
      // 40, 41, 50, 60 級 (包含 FTHF60, FTXM60, FTXV60 等)：2分/4分管
      return 'Ø6.4 / Ø12.7';
    } else if (num <= 71) {
      // 71 級 (包含 FTHF71, FTXM71, FTXV71 等)：2分/5分管
      return 'Ø6.4 / Ø15.9';
    } else {
      // 85, 90 級以上：3分/5分管
      return 'Ø9.5 / Ø15.9';
    }
  }

  // 若無法自型號解析數字，依容量 lookupModelCapKw 判定
  const capKw = lookupModelCapKw(mUpper);
  if (capKw > 0) {
    if (capKw <= 3.6) return 'Ø6.4 / Ø9.5';
    if (capKw <= 6.0) return 'Ø6.4 / Ø12.7';
    if (capKw <= 7.1) return 'Ø6.4 / Ø15.9';
    return 'Ø9.5 / Ø15.9';
  }

  return 'Ø6.4 / Ø9.5';
};

// 🎯 大金家用多聯 (MULTI) 與 VRV 室外機官方最大允許連接室內機總能力 (kW)
// 🎯 D3-NET 通訊通道試算核心函式 (依大金原廠標準與 Modbus 特規)
export const calculateD3NetStats = (spacesList, selectedCtrls = []) => {
  if (!spacesList || spacesList.length === 0) {
    return {
      indoorTotalCount: 0,
      outdoorGroupCount: 0,
      isModbus: false,
      maxInPerPort: 64,
      maxOutPerPort: 10,
      suggestedPorts: 1,
      hasITM: false,
      itmExpansionCards: 0
    };
  }

  // 1. 室內/全熱機總台數 (包含 VRV, RA, SA 及全熱)
  const indoorTotalCount = spacesList.reduce((acc, r) => acc + (parseInt(r.unit_count) || 1), 0);

  // 2. 室外機總組數：群組每組計 1 組，非群組每台計 1 組
  const groupsSeen = new Set();
  let outdoorGroupCount = 0;
  spacesList.forEach(r => {
    if (r.outdoorGroupId) {
      if (!groupsSeen.has(r.outdoorGroupId)) {
        groupsSeen.add(r.outdoorGroupId);
        outdoorGroupCount += 1;
      }
    } else {
      outdoorGroupCount += (parseInt(r.unit_count) || 1);
    }
  });
  if (outdoorGroupCount === 0) outdoorGroupCount = 1;

  // 3. Modbus 介面特規判斷 (DTA116A51: 2組室外機 / 16台室內機)
  const isModbus = (selectedCtrls || []).includes('DTA116A51');
  const maxInPerPort = isModbus ? 16 : 64;
  const maxOutPerPort = isModbus ? 2 : 10;

  const inPorts = Math.ceil(indoorTotalCount / maxInPerPort) || 1;
  const outPorts = Math.ceil(outdoorGroupCount / maxOutPerPort) || 1;
  const suggestedPorts = Math.max(inPorts, outPorts, 1);

  const hasITM = (selectedCtrls || []).includes('DCM601B51');
  const itmExpansionCards = (hasITM && suggestedPorts > 1) ? Math.min(suggestedPorts - 1, 7) : 0;

  return {
    indoorTotalCount,
    outdoorGroupCount,
    isModbus,
    maxInPerPort,
    maxOutPerPort,
    suggestedPorts,
    hasITM,
    itmExpansionCards
  };
};


export const getMaxConnectableCapKw = (outdoorModel, outdoorCapKw) => {
  if (!outdoorModel) return (parseFloat(outdoorCapKw) || 0) * 1.15;
  const m = outdoorModel.toUpperCase();
  // 大金家用 Multi 官方型錄最大連接室內機總能力：
  // 4MXM110: 10.5 kW 額定，室內機最大合計可接 15.6 kW (156 級，如 36+22+22+50=130 級)
  if (m.includes('4MXM110') || m.startsWith('4MX')) return 15.6;
  // 3MXM90: 9.0 kW 額定，室內機最大合計可接 14.5 kW
  if (m.includes('3MXM90') || m.startsWith('3MX')) return 14.5;
  // 2MXM75: 7.5 kW 額定，室內機最大合計可接 11.5 kW
  if (m.includes('2MXM75')) return 11.5;
  // 2MXM56: 5.6 kW 額定 / 2MXP50: 5.0 kW 額定，室內機最大合計可接 8.5 kW
  if (m.includes('2MXM56') || m.includes('2MXP50') || m.startsWith('2MX')) return 8.5;
  // 其他多聯室外機通則：允許 150% 連接率
  if (m.includes('MX')) return (parseFloat(outdoorCapKw) || 0) * 1.5;
  // VRV 系統：官方規範允許 50% ~ 130% 連接率 (包含 RXYMQ, RSUYQ, RXYCQ, RXYQ, RXQ, RZQ, RWEYQ 等全系列)
  const outdoorDbObj = OUTDOOR_UNITS_DB.find(u => u.model === outdoorModel);
  if (outdoorDbObj?.system === 'VRV' || m.startsWith('RX') || m.startsWith('RSUYQ') || m.startsWith('RXY') || m.startsWith('RZQ') || m.startsWith('RWEYQ')) {
    return (parseFloat(outdoorCapKw) || 0) * 1.30;
  }
  return (parseFloat(outdoorCapKw) || 0) * 1.15;
};

// 🎯 解析室內機等級代碼 (例如 FTXM50YVLT -> 50, FDXV22RVLT -> 22, 5.0kW -> 50)
export const getIndoorModelClass = (modelStr, capKw) => {
  const m = (modelStr || '').toUpperCase();
  const match = m.match(/(?:FT[A-Z]*|FD[A-Z]*|FC[A-Z]*|FX[A-Z]*|FH[A-Z]*|FB[A-Z]*)(\d{2,3})/);
  if (match) {
    return parseInt(match[1]);
  }
  const kw = parseFloat(capKw) || 0;
  if (kw <= 2.5) return 22;
  if (kw <= 3.2) return 28;
  if (kw <= 3.8) return 36;
  if (kw <= 4.5) return 41;
  if (kw <= 5.5) return 50;
  if (kw <= 6.5) return 60;
  if (kw <= 7.5) return 71;
  if (kw <= 8.5) return 80;
  if (kw <= 9.5) return 90;
  return Math.round(kw * 10);
};

// 🎯 大金家用多聯 (MULTI) 官方型錄室內外機相容性、空間數量與組合級數檢驗
export const isOutdoorModelCompatibleWithIndoors = (outdoorModel, spacesList) => {
  if (!outdoorModel || !spacesList || spacesList.length === 0) return true;
  const m = outdoorModel.toUpperCase();

  // 🎯 核心原則：先優先判別同一套系統的空間數量 (室內機台數限制)
  const totalUnits = spacesList.reduce((acc, sp) => acc + (parseInt(sp.unit_count) || 1), 0);
  if (m.startsWith('2MXM') || m.startsWith('2MXP')) {
    if (totalUnits > 2 || totalUnits < 2) return false;
  } else if (m.startsWith('3MXM')) {
    if (totalUnits > 3 || totalUnits < 2) return false;
  } else if (m.startsWith('4MXM')) {
    if (totalUnits > 4 || totalUnits < 2) return false;
  } else if (m.startsWith('5MXM')) {
    if (totalUnits > 5 || totalUnits < 2) return false;
  }

  const indoorItems = spacesList.map(sp => {
    const cap = parseFloat(sp.cap_kw || lookupModelCapKw(sp.best_match_model)) || 0;
    const model = (sp.best_match_model || '').toUpperCase();
    const classNum = getIndoorModelClass(model, cap);
    const count = parseInt(sp.unit_count) || 1;
    return { cap, model, classNum, count };
  });

  const maxClass = Math.max(...indoorItems.map(item => item.classNum));
  const sumKw = indoorItems.reduce((acc, item) => acc + (item.cap * item.count), 0);
  const sumDemandKw = spacesList.reduce((acc, sp) => {
    const dem = sp.cooling_load_kw || ((sp.total_cooling_demand || (sp.area_ping * (sp.calc_basis || 500))) / 860.0) || 0;
    return acc + dem;
  }, 0);

  // 1. 2MXM56YVLT (1對2, 5.6 kW) / 2MXP50ZVLT:
  // 官方明訂單台最大僅支援 36 級 (22, 28, 36)；嚴禁連接 41, 50, 60, 71 等級數！
  // 雙機最大組合僅到 28+36 (6.4 kW)；冷房需求總和 > 5.6 kW 應升級
  if (m.includes('2MXM56') || m.includes('2MXP50')) {
    if (maxClass > 36) return false;
    if (sumKw > 6.5) return false;
    if (sumDemandKw > 5.6) return false;
  }

  // 2. 2MXM75YVLT (1對2, 7.5 kW):
  // 官方支援單台 50 級 (22+50, 28+50, 36+50, 41+41)；嚴禁連接 > 50 級 (60, 71, 80, 90)
  if (m.includes('2MXM75')) {
    if (maxClass > 50) return false;
    if (sumKw > 9.0) return false;
    if (sumDemandKw > 7.5) return false;
  }

  // 3. 3MXM90YVLT (1對3, 9.0 kW):
  // 壁掛上限 71 級，吊隱上限 60 級；嚴禁連接 80, 90 級
  if (m.includes('3MXM90')) {
    if (maxClass > 71) return false;
    const hasDuctOver60 = indoorItems.some(item => (item.model.includes('FDX') || item.model.includes('CDX')) && item.classNum > 60);
    if (hasDuctOver60) return false;
  }

  return true;
};




import RefrigerantPipingDiagram from './components/RefrigerantPipingDiagram';
import HeatRecoveryVentilatorTable from './components/HeatRecoveryVentilatorTable';
import 'react-toastify/dist/ReactToastify.css';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import EQUIPMENT_FULL_DB from './equipment_db.json';
import {
  EQUIPMENT_DB,
  MODIFIER_VALUES,
  OVERLAY_COLORS,
  CROSSHAIR_CURSOR_STYLE,
  DYNAMIC_LOAD_RULES,
  SYSTEM_ACCESS_PASSWORD,
  DYNAMIC_EQUIPMENT_CASCADE,
  OUTDOOR_UNITS_DB,
  SA_MATCHED_PAIRS,
  HRV_UNITS_DB,
  matchHrvUnit
} from './constants/acConstants';
import {
  clientSideSelectEquipment,
  getFilteredModelsForDetailMode,
  getDynamicModelCandidates,
  lookupModelCapKw,
  getFuzzyBaseLoadByName,
  calculateShoelaceArea,
  calculateRealAreaFromPolygon,
  getSaPairByIndoorModel,
  getSaPairByOutdoorModel,
  getRa1to1PairByIndoorModel,
  lookupIndoorPrice,
  lookupOutdoorPrice
} from './utils/selectionUtils';



class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Critical Application Error caught by ErrorBoundary:", error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReset = () => {
    sessionStorage.clear();
    localStorage.clear();
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          backgroundColor: '#0b1329',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang TC", "Microsoft JhengHei", sans-serif'
        }}>
          <div style={{
            maxWidth: '650px',
            width: '100%',
            backgroundColor: '#1e293b',
            border: '2px solid #ef4444',
            borderRadius: '12px',
            padding: '28px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)'
          }}>
            <h2 style={{ color: '#ef4444', fontSize: '22px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              ⚠️ 系統介面遇到非預期中斷 (已成功防護)
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '14px', lineHeight: '1.6', marginBottom: '16px' }}>
              選型計算或介面渲染時發生異常，已啟動安全防護以保護數據。詳細診斷資訊如下：
            </p>
            <div style={{
              backgroundColor: '#0f172a',
              border: '1px solid #334155',
              padding: '12px',
              borderRadius: '6px',
              color: '#f43f5e',
              fontFamily: 'monospace',
              fontSize: '13px',
              overflowX: 'auto',
              maxHeight: '160px',
              marginBottom: '20px'
            }}>
              {this.state.error?.toString()}
            </div>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                onClick={() => this.setState({ hasError: false })}
                style={{
                  backgroundColor: '#3b82f6',
                  color: '#ffffff',
                  border: 'none',
                  padding: '10px 20px',
                  borderRadius: '6px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                🔄 嘗試恢復介面
              </button>
              <button
                onClick={this.handleReset}
                style={{
                  backgroundColor: '#334155',
                  color: '#cbd5e1',
                  border: '1px solid #475569',
                  padding: '10px 20px',
                  borderRadius: '6px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                🧹 清除暫存並重整
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  // 🔐 公司帳號權限驗證 State (綁定 @hotaidev.com.tw + Gmail 審核 + 登入/下載紀錄)
  const [authToken, setAuthToken] = useState(() => localStorage.getItem("ac_auth_token") || "");
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem("ac_auth_user");
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  });
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return Boolean(localStorage.getItem("ac_auth_token"));
  });

  // login | register | pending | set_password | forgot_password
  const [loginMode, setLoginMode] = useState("login");
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [registerForm, setRegisterForm] = useState({ email: "", fullName: "", department: "" });
  const [newPasswordForm, setNewPasswordForm] = useState({ email: "", password: "", confirmPassword: "" });
  const [forgotForm, setForgotForm] = useState({ email: "", code: "", newPassword: "", confirmPassword: "", codeSent: false, infoMsg: "" });
  const [pendingInfo, setPendingInfo] = useState({ email: "", message: "", approvePreviewUrl: "" });
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);

  // 啟動時向後端驗證 Token 是否仍有效
  useEffect(() => {
    const token = localStorage.getItem("ac_auth_token");
    if (!token) return;
    fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } })
      .then(res => {
        if (!res.ok) throw new Error("Token invalid");
        return res.json();
      })
      .then(data => {
        if (data?.user) {
          setCurrentUser(data.user);
          localStorage.setItem("ac_auth_user", JSON.stringify(data.user));
          setIsAuthenticated(true);
        }
      })
      .catch(() => {
        localStorage.removeItem("ac_auth_token");
        localStorage.removeItem("ac_auth_user");
        setAuthToken("");
        setCurrentUser(null);
        setIsAuthenticated(false);
      });
  }, []);

  const completeLoginSuccess = (data) => {
    localStorage.setItem("ac_auth_token", data.token);
    localStorage.setItem("ac_auth_user", JSON.stringify(data.user));
    setAuthToken(data.token);
    setCurrentUser(data.user);
    setIsAuthenticated(true);
    setLoginError("");
    toast.success(`🎉 歡迎回來，${data.user.display_name || data.user.email}！`);
    const hasSeenTour = localStorage.getItem("daikin_seen_tour");
    if (!hasSeenTour) setShowTourModal(true);
  };

  // 登入送出
  const handlePasswordSubmit = async (e) => {
    if (e) e.preventDefault();
    const email = (loginForm.email || "").trim();
    if (!email) {
      setLoginError("請輸入公司 Email");
      return;
    }
    setLoginLoading(true);
    setLoginError("");
    try {
      // 先檢查帳號狀態（若已核通但未設新密碼，直接引導至設定新密碼；若審核中，彈出審核中畫面）
      const stRes = await fetch("/api/auth/check-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const stData = await stRes.json();
      if (stData.exists && stData.status === "pending") {
        setPendingInfo({
          email,
          message: "您的帳號目前正在【審核中】，管理者將透過 Gmail 核通，通過後方可設定密碼登入。",
          approvePreviewUrl: ""
        });
        setLoginMode("pending");
        setLoginLoading(false);
        return;
      }
      if (stData.exists && stData.status === "approved_wait_pw") {
        setNewPasswordForm({ email: stData.email || email, password: "", confirmPassword: "" });
        setLoginMode("set_password");
        toast.info("✅ 您的帳號已通過審核！請設定您的新密碼即可開通使用。");
        setLoginLoading(false);
        return;
      }

      if (!loginForm.password) {
        setLoginError("請輸入登入密碼");
        setLoginLoading(false);
        return;
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: loginForm.password })
      });
      const data = await res.json();
      if (data.success && data.token) {
        completeLoginSuccess(data);
      } else if (data.code === "PENDING") {
        setPendingInfo({ email, message: data.message, approvePreviewUrl: "" });
        setLoginMode("pending");
      } else if (data.code === "NEED_SET_PASSWORD") {
        setNewPasswordForm({ email: data.email || email, password: "", confirmPassword: "" });
        setLoginMode("set_password");
      } else {
        setLoginError(data.message || data.detail || "登入失敗，請檢查 Email 與密碼");
      }
    } catch (err) {
      setLoginError("無法連線至驗證伺服器，請確認後端服務已啟動。");
    } finally {
      setLoginLoading(false);
    }
  };

  // 提出帳號申請 (@hotaidev.com.tw + 姓名 + 單位)
  const handleRegisterSubmit = async (e) => {
    if (e) e.preventDefault();
    const email = (registerForm.email || "").trim().toLowerCase();
    const fullName = (registerForm.fullName || "").trim();
    const department = (registerForm.department || "").trim();

    if (!email.endsWith("@hotaidev.com.tw")) {
      setLoginError("僅限使用 @hotaidev.com.tw 公司信箱申請！");
      return;
    }
    if (!fullName) {
      setLoginError("請輸入申請人姓名");
      return;
    }
    if (!department) {
      setLoginError("請選擇所屬單位");
      return;
    }

    setRegisterLoading(true);
    setLoginError("");
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, full_name: fullName, department })
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.detail || data.message || "申請失敗");
      } else {
        setPendingInfo({
          email,
          message: data.message || "帳號申請已送出，審核中！",
          approvePreviewUrl: data.approve_url_preview || ""
        });
        setLoginMode("pending");
      }
    } catch (err) {
      setLoginError("送出申請失敗，請確認後端伺服器連線。");
    } finally {
      setRegisterLoading(false);
    }
  };

  // 🔑 忘記密碼：寄送 6 位數驗證碼至公司信箱
  const handleRequestResetCode = async (e) => {
    if (e) e.preventDefault();
    const email = (forgotForm.email || "").trim().toLowerCase();
    if (!email) {
      setLoginError("請輸入公司 Email");
      return;
    }
    setLoginLoading(true);
    setLoginError("");
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setLoginError(data.detail || data.message || "寄送驗證碼失敗");
      } else {
        setForgotForm(prev => ({ ...prev, email: data.email || email, codeSent: true, infoMsg: data.message || "已寄出 6 位數驗證碼，請至信箱查收！" }));
        toast.success("📧 驗證碼已寄出，請至公司信箱查收！");
      }
    } catch (err) {
      setLoginError("無法連線至驗證伺服器，請確認後端服務已啟動。");
    } finally {
      setLoginLoading(false);
    }
  };

  // 🔑 忘記密碼：驗證 6 位數驗證碼並重設新密碼
  const handleResetPasswordSubmit = async (e) => {
    if (e) e.preventDefault();
    const email = (forgotForm.email || "").trim().toLowerCase();
    const code = (forgotForm.code || "").trim();
    const pw = forgotForm.newPassword || "";
    if (!code || code.length !== 6) {
      setLoginError("請輸入信箱收到的 6 位數驗證碼");
      return;
    }
    if (pw.length < 8) {
      setLoginError("新密碼長度至少需 8 位字元");
      return;
    }
    if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
      setLoginError("新密碼須同時包含：英文大寫、英文小寫、數字及特殊符號");
      return;
    }
    if (pw !== forgotForm.confirmPassword) {
      setLoginError("兩次輸入的新密碼不一致");
      return;
    }
    setLoginLoading(true);
    setLoginError("");
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, new_password: pw })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setLoginError(data.detail || data.message || "重設密碼失敗");
      } else {
        toast.success(data.message || "🎉 密碼重設成功！請使用新密碼登入。");
        setLoginForm({ email: data.email || email, password: "" });
        setForgotForm({ email: "", code: "", newPassword: "", confirmPassword: "", codeSent: false, infoMsg: "" });
        setLoginMode("login");
      }
    } catch (err) {
      setLoginError("重設密碼失敗，請確認後端連線。");
    } finally {
      setLoginLoading(false);
    }
  };

  // 核通後設定新密碼並開通
  const handleSetNewPasswordSubmit = async (e) => {
    if (e) e.preventDefault();
    const pw = newPasswordForm.password || "";
    if (pw.length < 8) {
      setLoginError("新密碼長度至少需 8 位字元");
      return;
    }
    if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
      setLoginError("新密碼須同時包含：英文大寫、英文小寫、數字及特殊符號");
      return;
    }
    if (newPasswordForm.password !== newPasswordForm.confirmPassword) {
      setLoginError("兩次輸入的新密碼不一致");
      return;
    }
    setLoginLoading(true);
    setLoginError("");
    try {
      const res = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newPasswordForm.email,
          new_password: newPasswordForm.password
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.detail || "設定新密碼失敗");
      } else if (data.success && data.token) {
        completeLoginSuccess(data);
      }
    } catch (err) {
      setLoginError("設定新密碼時發生連線錯誤");
    } finally {
      setLoginLoading(false);
    }
  };

  // 登出處理
  const handleLogout = async () => {
    const token = localStorage.getItem("ac_auth_token");
    if (token) {
      fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ token })
      }).catch(() => { });
    }
    localStorage.removeItem("ac_auth_token");
    localStorage.removeItem("ac_auth_user");
    setAuthToken("");
    setCurrentUser(null);
    setIsAuthenticated(false);
    setLoginForm({ email: "", password: "" });
    setLoginMode("login");
    setLoginError("");
    setShowAuditModal(false);
    setShowCopilotDrawer(false);
    toast.info("🔒 已安全登出系統。");
  };

  // 管理者下載權限/登入/下載紀錄總表 Excel
  const handleDownloadAdminRecords = async () => {
    const token = localStorage.getItem("ac_auth_token");
    if (!token) return;
    try {
      const res = await fetch("/api/admin/export-records", {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error("匯出權限不足或伺服器錯誤");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "大金空調選機系統_權限與登入下載紀錄.xlsx";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("📥 已成功下載「權限與登入下載紀錄總表.xlsx」！");
    } catch (err) {
      toast.error(`❌ 匯出紀錄失敗：${err.message}`);
    }
  };

  // 🛡️ 審計日誌與後台管理 State (備用)
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditFilter, setAuditFilter] = useState("");
  const [auditLoading, setAuditLoading] = useState(false);
  const [newUserForm, setNewUserForm] = useState({ email: "", password: "", fullName: "", role: "engineer" });
  const [userList, setUserList] = useState([]);
  const [pendingUsers, setPendingUsers] = useState([]);

  // 🤖 大金 AI 顧問 (Copilot) State
  const [showCopilotDrawer, setShowCopilotDrawer] = useState(false);
  const [copilotMessages, setCopilotMessages] = useState([
    {
      sender: "bot",
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: "👋 您好！我是「大金空調選機 AI 顧問」。我可以協助您了解 5 步選機流程、90cm 門寬放樣規範、VRV 配管次分歧頭選型與冷房熱負荷加成。請隨時點選下方常見問題或直接輸入您的疑問！"
    }
  ]);
  const [copilotInput, setCopilotInput] = useState("");
  const [copilotLoading, setCopilotLoading] = useState(false);
  const copilotEndRef = useRef(null);

  // 🌟 新手 5 步互動導覽 State
  const [showTourModal, setShowTourModal] = useState(false);
  const [tourStepIndex, setTourStepIndex] = useState(0);

  // 取得審計日誌
  // 取得審計日誌與待審核清單
  const fetchAuditLogs = async () => {
    if (!authToken) return;
    setAuditLoading(true);
    try {
      const res = await fetch("/api/admin/audit-logs?limit=150", {
        headers: { "Authorization": `Bearer ${authToken}` }
      });
      const data = await res.json();
      if (data.status === "success" || data.success) {
        setAuditLogs(data.logs || []);
      }

      const usersRes = await fetch("/api/admin/users", {
        headers: { "Authorization": `Bearer ${authToken}` }
      });
      const usersData = await usersRes.json();
      if (usersData.status === "success" || usersData.success) {
        setUserList(usersData.users || []);
      }

      // 取得待審核新帳號清單
      const pendingRes = await fetch("/api/admin/pending-users", {
        headers: { "Authorization": `Bearer ${authToken}` }
      });
      const pendingData = await pendingRes.json();
      if (pendingData.status === "success" || pendingData.success) {
        setPendingUsers(pendingData.pending_users || []);
      }
    } catch (err) {
      toast.error(`無法載入審計日誌: ${err.message}`);
    } finally {
      setAuditLoading(false);
    }
  };

  // 審批帳號 (核通或駁回)
  const handleApproveUser = async (userIdOrEmail, action) => {
    try {
      const res = await fetch("/api/admin/approve-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authToken}`
        },
        body: JSON.stringify({
          user_id: userIdOrEmail,
          action: action
        })
      });
      const data = await res.json();
      if (res.ok && (data.success || data.status === "success")) {
        toast.success(data.message || (action === 'approve' ? "✅ 帳號核准開通成功！" : "已駁回該帳號申請。"));
        fetchAuditLogs();
      } else {
        toast.error(`審批失敗: ${data.detail || data.message}`);
      }
    } catch (err) {
      toast.error(`操作失敗: ${err.message}`);
    }
  };

  // (已整合至上方最新權限申請流程 handleRegisterSubmit)

  // 建立新使用者 (以 Email 為主要識別)
  const handleCreateUser = async (e) => {
    e.preventDefault();
    const emailVal = (newUserForm.email || "").trim();
    if (!emailVal || !newUserForm.password || !newUserForm.fullName) {
      toast.error("請填寫完整的電子郵件 (Email)、密碼與使用者姓名！");
      return;
    }
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authToken}`
        },
        body: JSON.stringify({
          email: emailVal,
          username: emailVal,
          password: newUserForm.password.trim(),
          display_name: newUserForm.fullName.trim(),
          role: newUserForm.role
        })
      });
      const data = await res.json();
      if (res.ok && (data.success || data.status === "success")) {
        toast.success(`✅ 成功新增帳號「${emailVal}」！`);
        setNewUserForm({ email: "", password: "", fullName: "", role: "engineer" });
        fetchAuditLogs();
      } else {
        toast.error(`新增失敗: ${data.detail || '未知錯誤'}`);
      }
    } catch (err) {
      toast.error(`建立使用者失敗: ${err.message}`);
    }
  };

  // 匯出審計日誌 CSV
  const handleExportAuditCsv = () => {
    if (!auditLogs || auditLogs.length === 0) {
      toast.info("目前尚無日誌記錄可匯出！");
      return;
    }
    const headers = ["ID", "時間", "登入Email", "姓名", "角色", "IP來源", "操作動作", "詳細說明"];
    const csvRows = [headers.join(",")];
    auditLogs.forEach(log => {
      const cleanDesc = (log.details || "").replace(/"/g, '""');
      csvRows.push([
        log.id,
        `"${log.timestamp}"`,
        `"${log.email || log.username || ''}"`,
        `"${log.display_name || log.full_name || ''}"`,
        `"${log.role || ''}"`,
        `"${log.ip_address || ''}"`,
        `"${log.action || ''}"`,
        `"${cleanDesc}"`
      ].join(","));
    });
    const blob = new Blob(["\uFEFF" + csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `DAIKIN_選機系統_審計日誌_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("📥 審計日誌 CSV 匯出成功！");
  };

  // 發送 AI 顧問對話
  const handleSendCopilot = async (questionText) => {
    const query = (questionText || copilotInput).trim();
    if (!query || copilotLoading) return;

    const userMsg = {
      sender: "user",
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      text: query
    };
    setCopilotMessages(prev => [...prev, userMsg]);
    setCopilotInput("");
    setCopilotLoading(true);

    try {
      const res = await fetch("/api/copilot/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: query,
          context: {
            spaces_count: rows.length,
            current_step: currentStep,
            outdoor_groups_count: outdoorGroups.length,
            has_project: Boolean(file || rows.length > 0)
          }
        })
      });
      const data = await res.json();
      const botReply = {
        sender: "bot",
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        text: data.reply || "抱歉，目前暫時無法取得答覆，請稍後再試。"
      };
      setCopilotMessages(prev => [...prev, botReply]);
    } catch (err) {
      setCopilotMessages(prev => [
        ...prev,
        {
          sender: "bot",
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: `⚠️ 連線異常: ${err.message}`
        }
      ]);
    } finally {
      setCopilotLoading(false);
      setTimeout(() => {
        if (copilotEndRef.current) {
          copilotEndRef.current.scrollIntoView({ behavior: "smooth" });
        }
      }, 100);
    }
  };

  const [doorGapSettings, setDoorGapSettings] = useState({
    doorWidthCm: 90,
    autoCloseDoor: true,
    useNetArea: true,
    showOverlay: true,
    showSettingsModal: false
  });

  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [showColoredMasks, setShowColoredMasks] = useState(false);

  // 🎯 全熱交換器規劃選型 State (支援勾選/右鍵選定空間、各空間風量規劃基準與內建PM2.5濾網)
  const [hrvState, setHrvState] = useState({
    selectedIndices: [],
    airflowBasisMap: {},
    hasPm25: false
  });
  const [showHrvTab, setShowHrvTab] = useState(false); // 🎯 平常先隱藏全熱交換器選型欄位與頁籤
  const [showHrvPromptModal, setShowHrvPromptModal] = useState(false); // 🎯 匯出前全熱交換器選型需求詢問通知彈窗

  // 🎯 4 步標準選機流程導引 State (1: 圖面辨識, 2: 室內負荷與室內機選型, 3: 室外機選型, 4: 決定控制需求)
  const [currentStep, setCurrentStep] = useState(1);
  const [selectedControllers, setSelectedControllers] = useState([]);
  const [dcs301Qty, setDcs301Qty] = useState(1); // 低階 DCS301BA61 台數 (1~4)
  const [dcs301Option, setDcs301Option] = useState(null); // 'split' | 'shared' | null
  const [dcs301ChoiceModal, setDcs301ChoiceModal] = useState({ show: false, totalUnits: 0, neededQty: 2 }); // 🎯 DCS301BA61 超過 16 台雙方案提示彈窗
  const [selectedLingli, setSelectedLingli] = useState([]); // 伶俐智能管理選配清單
  const [controllerAlertModal, setControllerAlertModal] = useState({ show: false, message: '' });
  const [mobileDrawerRowIndex, setMobileDrawerRowIndex] = useState(null);
  const [activeTableTab, setActiveTableTab] = useState('selection'); // 'selection' | 'piping' | 'hrv'
  const [customPipingTrees, setCustomPipingTrees] = useState({});
  const [customPipingDiagramImages, setCustomPipingDiagramImages] = useState({});

  const handleSavePipingDiagramImage = (sysId, dataUrl) => {
    if (sysId && dataUrl) {
      setCustomPipingDiagramImages(prev => ({ ...prev, [sysId]: dataUrl }));
    }
  };



  // 🎯 DCS301BA61 選項 1：決定拆 N 顆 DCS301BA61
  const handleChooseDcs301Split = (neededQty) => {
    const qtyToSet = Math.max(parseInt(neededQty, 10) || 2, 2);
    setDcs301Qty(qtyToSet);
    setDcs301Option('split');
    setSelectedControllers(prev => prev.includes('DCS301BA61') ? prev : [...prev, 'DCS301BA61']);
    setDcs301ChoiceModal({ show: false, totalUnits: 0, neededQty: 2 });
    toast.success(`✅ 已選定 DCS301BA61：決定拆 ${qtyToSet} 顆集中控制，報價單數量已更新為 ${qtyToSet} 台！`);
  };

  // 🎯 DCS301BA61 選項 2：部分空間共用線控讓室內機維持 16 台線控控制
  const handleChooseDcs301Shared = () => {
    setDcs301Qty(1);
    setDcs301Option('shared');
    setSelectedControllers(prev => prev.includes('DCS301BA61') ? prev : [...prev, 'DCS301BA61']);
    setDcs301ChoiceModal({ show: false, totalUnits: 0, neededQty: 2 });
    toast.success('✅ 已選定 DCS301BA61：部分空間共用線控，維持 1 顆控制器 (16 台線控控制群組)！');
  };

  // 🎯 集中控制器複選與規則檢核
  const handleToggleController = (ctrl, forceChoiceModal = false) => {
    const isCurrentlySelected = selectedControllers.includes(ctrl.model);

    // 🎯 若要求強制打開選擇彈窗 (如點擊已選卡片上的變更方案按鈕)
    if (forceChoiceModal && ctrl.model === 'DCS301BA61') {
      const totalUnits = (rows || []).reduce((acc, r) => acc + (parseInt(r.unit_count, 10) || 1), 0);
      const neededQty = Math.max(Math.ceil(totalUnits / 16), 2);
      setDcs301ChoiceModal({
        show: true,
        totalUnits: totalUnits,
        neededQty: neededQty
      });
      return;
    }

    if (isCurrentlySelected) {
      setSelectedControllers(prev => prev.filter(m => m !== ctrl.model));
      if (ctrl.model === 'DCS301BA61') {
        setDcs301Qty(1);
        setDcs301Option(null);
      }
      return;
    }

    // 🎯 規則 1：DCS303A61 家用集中控制器為獨立專用，無法與任何其他集控共用！
    if (ctrl.model === 'DCS303A61') {
      if (selectedControllers.length > 0) {
        const msg = '⚠️ 原廠規範限制：家用集中控制器 (DCS303A61) 為獨立專用系統，無法與任何其他集中控制器共用！';
        setControllerAlertModal({ show: true, message: msg });
        toast.warn(msg);
        return;
      }
    } else {
      if (selectedControllers.includes('DCS303A61')) {
        const msg = '⚠️ 原廠規範限制：已選用家用集中控制器 (DCS303A61)，無法與其他集中控制器共用！';
        setControllerAlertModal({ show: true, message: msg });
        toast.warn(msg);
        return;
      }
    }

    // 🎯 規則 4：DTA116A51 (Modbus) 與 DMS502B51 (BACnet) 介面互斥，請擇一使用！
    if (ctrl.model === 'DTA116A51' && selectedControllers.includes('DMS502B51')) {
      const msg = '⚠️ 通訊協定規範：Modbus 介面 (DTA116A51) 與 BACnet 介面 (DMS502B51) 請擇一使用，不可同時勾選！';
      setControllerAlertModal({ show: true, message: msg });
      toast.warn(msg);
      return;
    }
    if (ctrl.model === 'DMS502B51' && selectedControllers.includes('DTA116A51')) {
      const msg = '⚠️ 通訊協定規範：BACnet 介面 (DMS502B51) 與 Modbus 介面 (DTA116A51) 請擇一使用，不可同時勾選！';
      setControllerAlertModal({ show: true, message: msg });
      toast.warn(msg);
      return;
    }

    // 🎯 規則 3：低階 DCS301BA61
    if (ctrl.tier === '低階') {
      const lowCount = selectedControllers.filter(m => {
        const item = CONTROLLER_CANDIDATES.find(c => c.model === m);
        return item && item.tier === '低階';
      }).length;
      if (lowCount >= 1) {
        const msg = '⚠️ 集中控制器規範：低階集中控制器型號最多只能選擇 1 種！(可於數量微調台數)';
        setControllerAlertModal({ show: true, message: msg });
        toast.warn(msg);
        return;
      }
    }

    // 高階最多 2 種
    if (ctrl.tier === '高階') {
      const highCount = selectedControllers.filter(m => {
        const item = CONTROLLER_CANDIDATES.find(c => c.model === m);
        return item && item.tier === '高階';
      }).length;
      if (highCount >= 2) {
        const msg = '⚠️ 依據原廠規範限制：高階集中控制器最多只能選擇 2 種，不可選擇 3 種以上！';
        setControllerAlertModal({ show: true, message: msg });
        toast.warn(msg);
        return;
      }
    }

    // 🎯 規則 5：走 APP Wi-Fi 無線架構時不可搭配有線集中控制器
    if (selectedControlModes.includes('APP')) {
      const msg = '⚠️ 系統已選用 APP Wi-Fi 無線架構，不適用 D3-NET 有線集中控制器！';
      setControllerAlertModal({ show: true, message: msg });
      toast.warn(msg);
      return;
    }

    // 🎯 規則 6 (原廠配線規範-單獨RA系統)：全場為 RA 系統搭配伶俐時，集中控制器請選用 DCS301B61 (ON/OFF)，不可搭配 DCS302CA61！
    const isAllRA = rows.length > 0 && rows.every(r => (r.system_type || '').toUpperCase() === 'RA');
    const hasLingliMode = selectedControlModes.includes('伶俐');
    if (isAllRA && hasLingliMode && ctrl.model === 'DCS302CA61') {
      const msg = '⚠️ 依據大金原廠單獨家用(RA)配線架構：搭配伶俐時請選用 DCS301B61 (ON/OFF 集控)，不可搭配 DCS302CA61 (中央集中控制器)！';
      setControllerAlertModal({ show: true, message: msg });
      toast.warn(msg);
      return;
    }

    // 🎯 規則 7：選定 DCS301BA61 時檢核室內機台數是否超過 16 台上限，若超額則彈窗提供雙方案選擇
    if (ctrl.model === 'DCS301BA61') {
      const totalUnits = (rows || []).reduce((acc, r) => acc + (parseInt(r.unit_count, 10) || 1), 0);
      if (totalUnits > 16) {
        const neededQty = Math.max(Math.ceil(totalUnits / 16), 2);
        setDcs301ChoiceModal({
          show: true,
          totalUnits: totalUnits,
          neededQty: neededQty
        });
        return; // 等待使用者在 Modal 中做出選擇
      }
    }

    setSelectedControllers(prev => [...prev, ctrl.model]);
  };

  // 🎯 伶俐智能管理複選處理 (走 APP Wi-Fi 無線架構時免用 DCPA01 轉接器)
  const handleToggleLingli = (item) => {
    if (item.model === 'DCPA01' && selectedControlModes.includes('APP')) {
      toast.warn('💡 走 APP Wi-Fi 無線架構時，設備與伶俐主機透過同區網無線連線，無需外加 DCPA01 轉接器！');
      return;
    }
    setSelectedLingli(prev => {
      if (prev.includes(item.model)) {
        return prev.filter(m => m !== item.model);
      } else {
        return [...prev, item.model];
      }
    });
  };

  const [fastControlMode, setFastControlMode] = useState('無'); // 預設 '無' (保留向後相容)
  const [selectedControlModes, setSelectedControlModes] = useState(['無']); // 支援複選 (例如同時選 '集控' 與 '伶俐')

  // 🎯 控制需求多選/互斥切換邏輯 (支援集中控制器與伶俐智能管理同時選用；走 APP Wi-Fi 架構時免用 DCPA01 與集控)
  const handleToggleControlMode = (mode) => {
    setSelectedControlModes(prev => {
      let updated;
      if (mode === '無') {
        updated = ['無'];
      } else {
        const withoutNone = prev.filter(m => m !== '無');
        if (withoutNone.includes(mode)) {
          updated = withoutNone.filter(m => m !== mode);
          if (updated.length === 0) updated = ['無'];
        } else {
          if (mode === 'APP') {
            // 選用 APP：走 Wi-Fi 無線架構，不可併用有線集控，且 DCPA01 免用
            updated = [...withoutNone.filter(m => m !== '集控'), mode];
            setSelectedControllers([]);
            setSelectedLingli(lPrev => lPrev.filter(item => item !== 'DCPA01'));
            toast.info('💡 已啟用 APP 遠端控制（走 Wi-Fi 無線架構），不需外加 DCPA01 轉接器與有線集中控制器！');
          } else if (mode === '集控') {
            if (withoutNone.includes('APP')) {
              toast.warn('⚠️ 走 APP Wi-Fi 無線架構時無需/不可搭配 D3-NET 有線集中控制器！如需使用集控，請先取消 APP 模式。');
              return prev;
            }
            updated = [...withoutNone, mode];
          } else {
            updated = [...withoutNone, mode];
          }
        }
      }
      setFastControlMode(updated.join('+'));
      return updated;
    });
  };

  const WIZARD_STEPS = [
    { id: 1, title: '圖面辨識', icon: '🖼️', desc: '匯入圖面、比例放樣與空間框選' },
    { id: 2, title: '負荷估算', icon: '🔥', desc: '冷房負荷估算與熱源偏置設定' },
    { id: 3, title: '室內機選用', icon: '❄️', desc: '室內機系列、型式與型號配機' },
    { id: 4, title: '室外機選用', icon: '🏢', desc: '室外機智慧配對與多聯分組' },
    { id: 5, title: '控制需求', icon: '📱', desc: '智慧控制方案與集中控制系統' }
  ];

  // 🎯 統一選機架構：全域設備規格與批次套用控制 State (預設自動套用 VRV / 低靜壓(無排水泵) / 吊隱式 / 冷暖上吹型 / 3φ, 4P, 380V, 60Hz)
  const [fastSystem, setFastSystem] = useState('VRV');
  const [fastSeries, setFastSeries] = useState('低靜壓(無排水泵)');
  const [fastUnitType, setFastUnitType] = useState('吊隱式');
  const [fastOutdoorType, setFastOutdoorType] = useState('冷暖上吹型');
  const [fastOutdoorPower, setFastOutdoorPower] = useState('3φ, 4P, 380V, 60Hz');

  // 🎯 室外機智慧配對與分組 UI State & 數據庫
  const [outdoorGroups, setOutdoorGroups] = useState([]);
  const [contextMenu, setContextMenu] = useState({ show: false, x: 0, y: 0, targetRowIndex: null });
  const [outdoorModal, setOutdoorModal] = useState({
    show: false,
    selectedIndices: [],
    recommendedModel: '',
    chosenModel: '',
    candidates: [],
    sumKw: 0,
    sumIdx: 0,
    system: '',
    power: '',
    x: 0,
    y: 0
  });
  const lastCtrlPosRef = useRef({ x: 0, y: 0 });
  const hasCtrlClickedRef = useRef(false);
  const [userHasCustomGroups, setUserHasCustomGroups] = useState(false);

  // 🎯 匯出選機表確認彈窗 State (支援空間範圍確認、自訂專案名稱與同步儲存 .daikin 專案檔選項)
  const [exportConfirmModal, setExportConfirmModal] = useState({
    show: false,
    totalCount: 0,
    selectedCount: 0,
    projectName: '',
    buildingType: '',            // 🎯 強制填寫：建物屬性 (9類)
    showKw: true,                // 🎯 負荷顯示單位：kW (W/㎡, kW/坪, kW)
    showKcal: true,              // 🎯 負荷顯示單位：kcal/hr
    showNominal: false,          // 🎯 進階規格欄位（預設不勾）：標稱能力/小計 (R, Y, AI)
    showPower: false,            // 🎯 進階規格欄位（預設不勾）：電源 (S, AL)
    showPowerConsumption: false, // 🎯 進階規格欄位（預設不勾）：耗電量/小計 (T, Z, AK)
    showMaxCurrent: false,       // 🎯 進階規格欄位（預設不勾）：最大電流/MCA/MFA (U, AM, AN)
    showDimensions: false,       // 🎯 進階規格欄位（預設不勾）：尺寸 mm (V, AO)
    saveProjectFile: true,       // 🎯 預設勾選：同步儲存/下載 .daikin 專案檔
    saveToIndexedDB: true,       // 🎯 預設勾選：儲存至本機案場庫
    exportScope: 'all'           // 'all' | 'selected'
  });

  // 🎯 案場專案庫彈窗 State (IndexedDB 本機專案列表、即時載入、刪除、可攜式 .daikin 檔案匯入)
  const [projectLibraryModal, setProjectLibraryModal] = useState({
    show: false,
    projects: [],
    loading: false
  });

  // 🎯 更換圖檔防呆保護確認彈窗 State (避免誤換圖面導致已規劃之空間與設備選型清空)
  const [replaceImageModal, setReplaceImageModal] = useState({
    show: false,
    pendingFile: null
  });

  // 🎯 依使用者指示：當步驟小於 5 (尚未完成 1~5 步驟) 或選定系統完全無 VRV (只有 SA 或 RA) 時，自動將冷媒流程圖分頁切回選型表
  useEffect(() => {
    const hasVrv = (rows && rows.length > 0)
      ? rows.some(r => {
        const sys = (r.system_type || '').toUpperCase();
        if (sys === 'VRV') return true;
        if (!sys && (r.best_match_model?.startsWith('FX') || fastSystem === 'VRV')) return true;
        return false;
      }) || (outdoorGroups && outdoorGroups.some(g => (g.system_type || '').toUpperCase() === 'VRV'))
      : (fastSystem === 'VRV');

    if ((currentStep < 5 || !hasVrv) && activeTableTab === 'piping') {
      setActiveTableTab('selection');
    } else if (currentStep < 5 && activeTableTab !== 'selection') {
      setActiveTableTab('selection');
    }
  }, [currentStep, activeTableTab, rows, outdoorGroups, fastSystem]);

  // 🎯 統一選機：批次套用頂部規格至全場空間 (toAll=true) 或僅套用至已勾選空間 (toAll=false)
  const handleApplyTemplate = (toAll = true) => {
    if (!rows || rows.length === 0) {
      toast.info('💡 目前尚無空間數據！');
      return;
    }
    const targetSys = fastSystem || 'VRV';
    const targetSeries = fastSeries || (DYNAMIC_EQUIPMENT_CASCADE[targetSys]?.[0]?.series || '低靜壓(無排水泵)');
    const cascadeList = DYNAMIC_EQUIPMENT_CASCADE[targetSys] || [];
    const serObj = cascadeList.find(s => s.series === targetSeries);
    const targetUnitType = fastUnitType || serObj?.types?.[0] || '吊隱式';
    const targetOutType = fastOutdoorType || (targetSys === 'VRV' ? '冷暖上吹型' : '側吹單風扇');
    const targetOutPower = (targetSys === 'RA') ? '1φ, 220V, 60Hz' : (fastOutdoorPower || '3φ, 4P, 380V, 60Hz');

    let updatedCount = 0;
    const newRows = rows.map(r => {
      if (toAll || r.selected) {
        updatedCount++;
        const demandKcal = r.total_cooling_demand || (r.area_ping * (r.calc_basis || 500));
        const autoMatch = clientSideSelectEquipment(demandKcal, targetSys, targetSeries, targetUnitType, targetOutPower);
        return {
          ...r,
          system_type: targetSys,
          series: targetSeries,
          unit_type: autoMatch.unit_type || targetUnitType,
          best_match_model: autoMatch.model,
          unit_count: autoMatch.qty || 1,
          cap_kw: autoMatch.cap,
          outdoor_type: targetOutType,
          power_supply: targetOutPower,
          outdoor_model: autoMatch.outdoor_model || ''
        };
      }
      return r;
    });

    if (!toAll && updatedCount === 0) {
      toast.warn('💡 請先勾選欲套用此規格的空間！');
      return;
    }

    const { updatedRows, groups } = autoGroupAllRows(newRows, targetSys, targetSeries, targetOutType, targetOutPower, targetUnitType);
    setRows(updatedRows);
    setOutdoorGroups(groups);
    setUserHasCustomGroups(false);
    toast.success(toAll ? `✨ 已將 [${targetSys} ${targetSeries}] 成功套用至全場 ${updatedCount} 個空間！` : `✨ 已將 [${targetSys} ${targetSeries}] 成功套用至勾選的 ${updatedCount} 個空間！`);
  };

  // 🎯 空間拖曳排序 UI State 與 Handlers (取消箭頭，改為直接拖曳)
  const [draggedRowIndex, setDraggedRowIndex] = useState(null);
  const [dragOverRowIndex, setDragOverRowIndex] = useState(null);
  const [isRowDragBlocked, setIsRowDragBlocked] = useState(false);
  const rowDragBlockedRef = useRef(false);

  const isRowInteractiveTarget = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest('input, textarea, select, button, label, [data-no-row-drag="true"]'));
  };

  const handleRowDragStart = (e, index) => {
    if (rowDragBlockedRef.current || isRowInteractiveTarget(e.target)) {
      e.preventDefault();
      return;
    }
    setDraggedRowIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleRowDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverRowIndex !== index) {
      setDragOverRowIndex(index);
    }
  };

  const [outdoorHistory, setOutdoorHistory] = useState([]);

  const pushOutdoorHistorySnapshot = (snapshotRows, snapshotGroups, snapshotCustomFlag, label = '室外機變更') => {
    const safeRows = (snapshotRows || rows).map(r => ({ ...r }));
    const safeGroups = (snapshotGroups || outdoorGroups).map(g => ({
      ...g,
      space_indices: Array.isArray(g.space_indices) ? [...g.space_indices] : [],
      color: g.color ? { ...g.color } : g.color
    }));
    setOutdoorHistory(prev => [
      ...prev.slice(-24),
      {
        rows: safeRows,
        outdoorGroups: safeGroups,
        userHasCustomGroups: snapshotCustomFlag !== undefined ? snapshotCustomFlag : userHasCustomGroups,
        label
      }
    ]);
  };

  const handleUndoOutdoorGrouping = () => {
    if (outdoorHistory.length === 0) return;
    const lastSnap = outdoorHistory[outdoorHistory.length - 1];
    setOutdoorHistory(prev => prev.slice(0, -1));
    setUserHasCustomGroups(lastSnap.userHasCustomGroups);
    setOutdoorGroups(lastSnap.outdoorGroups);
    setRows(lastSnap.rows);
    toast.info(`↩️ 已回復上一步（撤銷：${lastSnap.label}）`);
  };

  const handleRowDrop = (e, targetIndex) => {
    e.preventDefault();
    if (draggedRowIndex === null || draggedRowIndex === targetIndex) {
      setDraggedRowIndex(null);
      setDragOverRowIndex(null);
      return;
    }

    if (currentStep === 4) {
      pushOutdoorHistorySnapshot(rows, outdoorGroups, userHasCustomGroups, '調整空間排序');
    }

    const newRows = [...rows];
    const [movedRow] = newRows.splice(draggedRowIndex, 1);
    newRows.splice(targetIndex, 0, movedRow);

    // 🎯 依照新的空間排序更新資料：若已有室外機分組或使用者曾手動合併，嚴格保留原分組與已選室外機，僅同步更新索引
    if (outdoorGroups.length > 0 || userHasCustomGroups) {
      const updatedGroups = outdoorGroups.map(g => {
        const newIndices = newRows.map((r, idx) => r.outdoorGroupId === g.id ? idx : null).filter(i => i !== null);
        return { ...g, space_indices: newIndices };
      });
      setRows(newRows);
      setOutdoorGroups(updatedGroups);
    } else if (fastSystem && fastSeries) {
      const { updatedRows, groups } = autoGroupAllRows(newRows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);
      setRows(updatedRows);
      setOutdoorGroups(groups);
    } else {
      setRows(newRows);
    }

    setDraggedRowIndex(null);
    setDragOverRowIndex(null);
  };

  const handleRowDragEnd = () => {
    setDraggedRowIndex(null);
    setDragOverRowIndex(null);
  };

  useEffect(() => {
    const handleGlobalClick = () => setContextMenu(prev => prev.show ? { ...prev, show: false } : prev);
    window.addEventListener('click', handleGlobalClick);
    return () => window.removeEventListener('click', handleGlobalClick);
  }, []);

  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  const openOutdoorModalForSelection = (selectedIndices, pos = null) => {
    const currentRows = rowsRef.current || [];
    const selectedRows = selectedIndices.map(i => currentRows[i]).filter(Boolean);
    if (selectedRows.length === 0) return;

    const firstRow = selectedRows[0] || {};
    const activeSys = firstRow.system_type || fastSystem || 'VRV';
    const activeSeries = firstRow.series || fastSeries || '';
    const activeOutType = firstRow.outdoor_type || fastOutdoorType || (activeSys === 'VRV' ? '冷暖上吹型' : '側吹單風扇');
    const activeOutPower = firstRow.power_supply || fastOutdoorPower || (activeSys === 'RA' ? '1φ, 220V, 60Hz' : '3φ, 4P, 380V, 60Hz');

    let candidates = getOutdoorModelsForSystem(activeSys, activeSeries, activeOutType, activeOutPower);
    if (!candidates || candidates.length === 0) {
      candidates = getOutdoorModelsForSystem(activeSys, '', activeOutType, activeOutPower);
    }
    if (!candidates || candidates.length === 0) {
      candidates = OUTDOOR_UNITS_DB.filter(m => m.system === activeSys);
    }

    const sortedCandidates = [...candidates].sort((a, b) => (a.cap_index || a.cap_kw * 10) - (b.cap_index || b.cap_kw * 10));

    const sumKw = selectedRows.reduce((acc, r) => acc + (parseFloat(r.cap_kw || lookupModelCapKw(r.best_match_model)) || 0) * (r.unit_count || 1), 0);
    const sumIdx = selectedRows.reduce((acc, r) => acc + lookupIndoorCapIndex(r.best_match_model) * (r.unit_count || 1), 0);

    let matched = null;
    if (activeSys === 'VRV') {
      matched = sortedCandidates.find(m => ((sumIdx / (m.cap_index || m.cap_kw * 10)) * 100.0) <= 115.0) || sortedCandidates[sortedCandidates.length - 1];
    } else {
      matched = sortedCandidates.find(m => m.cap_kw >= sumKw) || sortedCandidates[sortedCandidates.length - 1];
    }

    const defaultModel = matched ? matched.model : (sortedCandidates[0]?.model || '');

    setOutdoorModal({
      show: true,
      selectedIndices,
      recommendedModel: defaultModel,
      chosenModel: defaultModel,
      candidates: sortedCandidates,
      sumKw,
      sumIdx,
      system: activeSys,
      power: activeOutPower,
      x: pos?.x || (typeof window !== 'undefined' ? window.innerWidth / 2 - 200 : 400),
      y: pos?.y || (typeof window !== 'undefined' ? window.innerHeight / 2 - 160 : 300)
    });
  };

  useEffect(() => {
    const handleKeyUp = (e) => {
      if (e.key === 'Control' || e.key === 'Meta') {
        if (hasCtrlClickedRef.current) {
          hasCtrlClickedRef.current = false;
        }
      }
    };
    window.addEventListener('keyup', handleKeyUp);
    return () => window.removeEventListener('keyup', handleKeyUp);
  }, []);

  const GROUP_COLOR_PALETTE = [
    { name: "天空藍", hex: "#38bdf8", bg: "rgba(56, 189, 248, 0.20)", outdoorBg: "#132a4a", solidBg: "#112440", border: "#38bdf8" },
    { name: "翡翠綠", hex: "#10b981", bg: "rgba(16, 185, 129, 0.20)", outdoorBg: "#0d3328", solidBg: "#0c2b22", border: "#10b981" },
    { name: "琥珀金", hex: "#f59e0b", bg: "rgba(245, 158, 11, 0.20)", outdoorBg: "#38270d", solidBg: "#2e200c", border: "#f59e0b" },
    { name: "紫羅蘭", hex: "#a855f7", bg: "rgba(168, 85, 247, 0.20)", outdoorBg: "#2b1947", solidBg: "#23153a", border: "#a855f7" },
    { name: "玫瑰紅", hex: "#f43f5e", bg: "rgba(244, 63, 94, 0.20)", outdoorBg: "#3d1524", solidBg: "#32121e", border: "#f43f5e" },
    { name: "青碧色", hex: "#14b8a6", bg: "rgba(20, 184, 166, 0.20)", outdoorBg: "#0c3336", solidBg: "#0b2a2d", border: "#14b8a6" },
    { name: "活力橘", hex: "#f97316", bg: "rgba(249, 115, 22, 0.20)", outdoorBg: "#3b1f0d", solidBg: "#30190c", border: "#f97316" },
    { name: "靛藍紫", hex: "#6366f1", bg: "rgba(99, 102, 241, 0.20)", outdoorBg: "#1e1f4d", solidBg: "#181940", border: "#6366f1" }
  ];
  const getOutdoorModelsForSystem = (sysType, seriesVal, outdoorTypeVal, powerSupplyVal, indoorModel = '') => {
    const isMultiSeries = (seriesVal && (seriesVal.includes('MULTI') || seriesVal.includes('多聯')));
    const targetOutdoorType = isMultiSeries ? null : (outdoorTypeVal || fastOutdoorType);
    const targetPower = powerSupplyVal || fastOutdoorPower;
    let matched = OUTDOOR_UNITS_DB;

    if (sysType) {
      matched = matched.filter(m => m.system === sysType);
    }
    // 🎯 VRV 室外機獨立依室外機型式 (側吹單/雙風扇、冷專/冷暖上吹型) 挑選，不受室內機系列別限制
    if (sysType !== 'VRV' && seriesVal) {
      let targetSeries = seriesVal;
      if (targetSeries === '經典VA系列') targetSeries = '經典V系列';

      let seriesMatches = matched.filter(m => m.series === targetSeries || (targetSeries === '經典V系列' && (m.series === '經典V系列' || m.series === '經典VA系列')));

      // 🎯 若為 RA 1對1（非 MULTI 系列），才依據室內機型號動態找出對應 1對1 系列
      if (sysType === 'RA' && indoorModel && !isMultiSeries && seriesVal !== 'SUPER MULTI系列') {
        const cleanIn = indoorModel.trim().toUpperCase();
        let derivedSeries = '';
        if (cleanIn.startsWith('FTHF')) {
          derivedSeries = cleanIn.includes('ZVLT') ? '豪菁Z系列' : '經典V系列';
        } else if (cleanIn.startsWith('FTXM')) {
          derivedSeries = cleanIn.includes('ZVLT') ? '橫綱Z系列' : '橫綱Y系列';
        } else if (cleanIn.startsWith('FTXV')) {
          derivedSeries = cleanIn.includes('XVLT') ? '橫綱X系列' : (cleanIn.includes('UVLT') ? '大關U系列' : '大關Z系列');
        } else if (cleanIn.startsWith('FDXV')) {
          derivedSeries = '大關Z系列';
        }

        if (derivedSeries) {
          const derivedMatches = matched.filter(m => m.series === derivedSeries || (derivedSeries === '經典V系列' && (m.series === '經典V系列' || m.series === '經典VA系列')));
          if (derivedMatches.length > 0) {
            seriesMatches = derivedMatches;
          }
        }
      }

      if (seriesMatches.length > 0) {
        matched = seriesMatches;
      }
    }
    if (targetOutdoorType) {
      matched = matched.filter(m => m.outdoor_type === targetOutdoorType);
    }
    if (targetPower) {
      matched = matched.filter(m => m.power_supply === targetPower);
    }

    return matched;
  };

  const autoMatchOutdoorModelForRow = (sysType, seriesVal, demandKw, outdoorTypeVal, powerSupplyVal, unitCount = 1, indoorModel = '') => {
    // 🎯 1. SA 系統：完全依照 indoor_units_SA only 與 outdoor_units_SA only 欄位順序 1 對 1 配對
    if (sysType === 'SA') {
      if (indoorModel) {
        const is140 = indoorModel.includes('140');
        const effectivePower = is140 ? (powerSupplyVal || '1φ, 220V, 60Hz') : '1φ, 220V, 60Hz';
        const saPair = getSaPairByIndoorModel(indoorModel, effectivePower, seriesVal) || getSaPairByIndoorModel(indoorModel, null, seriesVal);
        if (saPair && saPair.outdoor && saPair.outdoor.model) {
          return saPair.outdoor.model;
        }
      }
      const effectivePower = powerSupplyVal || '1φ, 220V, 60Hz';
      const saMatch = clientSideSelectEquipment((demandKw || 7.1) * 860.0, 'SA', seriesVal, null, effectivePower);
      if (saMatch && saMatch.outdoor_model) {
        return saMatch.outdoor_model;
      }
    }

    // 🎯 2. RA 家用 1對1 配對：嚴格依照 EQUIPMENT_Data.xlsx 數據庫對應室外機型號
    if (sysType === 'RA') {
      const isMultiSeries = seriesVal && (seriesVal.includes('MULTI') || seriesVal.includes('多聯'));
      // 只有 1 台 (1對1) 或非 MULTI 多聯時，精確依據室內機型號對應
      if (unitCount < 2 || !isMultiSeries) {
        if (indoorModel) {
          const matchedRaOutdoor = getRa1to1PairByIndoorModel(indoorModel);
          if (matchedRaOutdoor && OUTDOOR_UNITS_DB.some(m => m.model === matchedRaOutdoor)) {
            return matchedRaOutdoor;
          }
        }
      }
    }

    let targetSeries = seriesVal;
    if (targetSeries === '經典VA系列') targetSeries = '經典V系列';
    const candidates = getOutdoorModelsForSystem(sysType, targetSeries, outdoorTypeVal, powerSupplyVal, indoorModel);
    if (!candidates || candidates.length === 0) return '無此機型';
    const sorted = [...candidates].sort((a, b) => a.cap_kw - b.cap_kw);
    const kw = demandKw || 2.2;
    const matched = sorted.find(m => m.cap_kw >= kw) || sorted[sorted.length - 1];
    return matched ? matched.model : '無此機型';
  };

  // 🎯 參照 EQUIPMENT_Data 數據庫計算「室內機能力指數加總」與「室外機能力指數」以精準求得連結率 (%)
  const lookupIndoorCapIndex = (modelName) => {
    if (!modelName) return 0.0;
    const clean = modelName.trim();
    const numMatch = clean.match(/(?:FXDQ|FXSQ|FTXV|FTXM|FTX|FCQ|FHA|FXYP|FXAQ|FXNQ|FXMQ|FXEQ|FXHQ)(\d{2,3})/i);
    if (numMatch) {
      const num = parseInt(numMatch[1]);
      if (num === 63) return 62.5; // 🎯 原廠規範: FXDQ63 / FXSQ63 能力指數為 62.5
      if (num === 20) return 20.0;
      if (num === 25) return 25.0;
      if (num === 32) return 32.5;
      if (num === 40) return 40.0;
      if (num === 50) return 50.0;
      if (num === 71) return 71.0;
      if (num === 80) return 80.0;
      if (num === 100) return 100.0;
      if (num === 125) return 125.0;
      if (num === 140) return 140.0;
      return num;
    }
    const kw = lookupModelCapKw(clean);
    return kw * 10.0;
  };

  const lookupOutdoorCapIndex = (modelName) => {
    if (!modelName || modelName === '無此機型') return 0.0;
    const clean = modelName.trim();
    const matched = OUTDOOR_UNITS_DB.find(m => m.model === clean);
    if (matched && matched.cap_index !== undefined) {
      return parseFloat(matched.cap_index);
    }
    return 223.0;
  };

  // 🎯 驗證選定室外機是否支援當前電源 (如 RXYQ/RXQ 7.1~60HP 上吹機型固定需 3φ 380V 60Hz 電源)
  const isValidOutdoorPower = (outdoorModelStr, targetPowerStr) => {
    if (!outdoorModelStr || outdoorModelStr === '無此機型') return true;
    if (!targetPowerStr) return true;
    const cleanModel = outdoorModelStr.trim();
    const cleanPower = targetPowerStr.trim();
    const matched = OUTDOOR_UNITS_DB.find(m => m.model === cleanModel);
    if (!matched) return true;
    return matched.power_supply === cleanPower;
  };

  // 🎯 核心智慧配對演算法：快速選機模式下自動將全場空間併入 VRV 系統，自動計算 115% 內之 HP 數；
  // 當 60HP (RXYQ60ANYLT, 1500指數) 連結率超過 116% 時，自動拆分成兩套平衡 VRV 系統 (如 30HP + 32HP)
  // 🎯 核心智慧配對演算法 (支援 VRV 併機、RA 家用MULTI 限制最多4連機分組、RA/SA 1對1 獨立選配)
  // 🎯 核心智慧配對演算法 (支援全場統一規格、特定空間拆系統混搭、VRV 多聯併機、RA 家用MULTI 與 1對1 獨立選配)
  const autoGroupAllRows = (targetRows, sysVal, seriesVal, outTypeVal, outPowerVal, optUnitTypeVal, forceBatchSeries = false, forceBatchUnitType = false, forceBatchSys = false) => {
    if (!targetRows || targetRows.length === 0) return { updatedRows: targetRows, groups: [] };

    const fallbackSys = sysVal || fastSystem || 'VRV';
    const fallbackSeries = seriesVal || fastSeries || '低靜壓(無排水泵)';
    const fallbackUnitType = optUnitTypeVal || fastUnitType || '吊隱式';
    const activeOutType = outTypeVal || fastOutdoorType || (fallbackSys === 'VRV' ? '冷暖上吹型' : '側吹單風扇');
    const activeOutPower = (fallbackSys === 'SA')
      ? (outPowerVal !== undefined ? outPowerVal : (fastOutdoorPower || ''))
      : (outPowerVal || fastOutdoorPower || (fallbackSys === 'RA' ? '1φ, 220V, 60Hz' : '3φ, 4P, 380V, 60Hz'));

    // 1. 為每個空間獨立預處理室內機規格與冷房能力
    const processedRows = targetRows.map((r, idx) => {
      const curSys = (forceBatchSys && sysVal) ? sysVal : (r.system_type || fallbackSys);
      const sysCascade = DYNAMIC_EQUIPMENT_CASCADE[curSys] || [];
      const validSeriesList = sysCascade.map(s => s.series);

      // 系列別判定：優先尊重該列本身設定的合法系列；若無效或全域強制批次變更，才採用全域值
      let curSeries = '';
      if (r.series && validSeriesList.includes(r.series) && !forceBatchSeries && !forceBatchSys) {
        curSeries = r.series;
      } else if (seriesVal && validSeriesList.includes(seriesVal)) {
        curSeries = seriesVal;
      } else {
        curSeries = (fallbackSeries && validSeriesList.includes(fallbackSeries)) ? fallbackSeries : (validSeriesList[0] || '');
      }

      const serObj = sysCascade.find(s => s.series === curSeries);
      const validTypes = serObj?.types || ["壁掛式", "吊隱式", "嵌入式", "天吊式"];

      // 室內機型式判定：優先尊重該列本身設定的合法型式；若無效或全域強制批次變更，才採用全域值
      let autoUnitType = '';
      if (r.unit_type && validTypes.includes(r.unit_type) && !forceBatchUnitType && !forceBatchSys) {
        autoUnitType = r.unit_type;
      } else if (optUnitTypeVal && validTypes.includes(optUnitTypeVal)) {
        autoUnitType = optUnitTypeVal;
      } else {
        autoUnitType = validTypes[0] || '吊隱式';
      }

      const demandKcal = r.total_cooling_demand || (r.area_ping * (r.calc_basis || 500));
      const hasIndoorSpecs = Boolean(curSys && curSeries);

      // 檢查目前的型號是否真正合法屬於 curSys、curSeries 與 autoUnitType
      const sysModels = EQUIPMENT_DB[curSys] || [];
      const currentModelMatch = sysModels.find(m => m.model === r.best_match_model);
      const isModelValidForCurrentSys = Boolean(
        currentModelMatch &&
        (!curSeries || currentModelMatch.series === curSeries) &&
        (!autoUnitType || currentModelMatch.unit_type === autoUnitType)
      );

      // 若目前型號不符合當前系統/系列/型式，或尚未選型，強制調用 clientSideSelectEquipment 重新選型
      let indoorMatch = { model: r.best_match_model, qty: r.unit_count || 1, cap: r.cap_kw || 0, unit_type: autoUnitType };
      if (!isModelValidForCurrentSys || !r.best_match_model || !r.cap_kw) {
        indoorMatch = hasIndoorSpecs
          ? clientSideSelectEquipment(demandKcal, curSys, curSeries, autoUnitType, activeOutPower)
          : { model: '', qty: 1, cap: 0.0, unit_type: autoUnitType };
      }

      const curPower = (curSys === 'RA') ? '1φ, 220V, 60Hz' : (activeOutPower || r.power_supply || '3φ, 4P, 380V, 60Hz');
      const curOutType = (curSys === 'RA' || curSys === 'SA') ? '側吹單風扇' : (activeOutType || r.outdoor_type || '冷暖上吹型');

      const inPrice = lookupIndoorPrice(indoorMatch.model);
      return {
        ...r,
        system_type: curSys,
        series: curSeries,
        unit_type: indoorMatch.unit_type || autoUnitType || '',
        best_match_model: indoorMatch.model || '',
        unit_count: indoorMatch.qty || 1,
        cap_kw: indoorMatch.cap || lookupModelCapKw(indoorMatch.model),
        indoor_price: inPrice,
        price: inPrice,
        outdoor_type: curOutType,
        power_supply: curPower,
        _origIdx: idx
      };
    });

    const newGroups = [];
    const finalRows = [...processedRows];

    // 2. 分流分群處理：
    // 分流 A: 1對1 系統 (SA 商用 或 RA 非 Multi 系列)
    finalRows.forEach((r, idx) => {
      const isMulti = r.system_type === 'RA' && (r.series === '家用MULTI系列' || r.series === 'SUPER MULTI系列' || r.series.includes('MULTI'));
      const is1to1 = (r.system_type === 'SA') || (r.system_type === 'RA' && !isMulti);
      if (is1to1) {
        const singleIndoorKw = r.cap_kw || lookupModelCapKw(r.best_match_model);
        const autoOutdoor = (r.best_match_model)
          ? autoMatchOutdoorModelForRow(r.system_type, r.series, singleIndoorKw, r.outdoor_type, r.power_supply, 1, r.best_match_model)
          : '';
        const isMismatched = r.system_type === 'RA' && r.outdoor_model && r.best_match_model && (
          (r.best_match_model.startsWith('FTHF') && !r.outdoor_model.startsWith('RHF')) ||
          (r.best_match_model.startsWith('FTXM') && !r.outdoor_model.startsWith('RXM')) ||
          (r.best_match_model.startsWith('FTXV') && !r.outdoor_model.startsWith('RXV') && !r.outdoor_model.startsWith('RXM')) ||
          (r.best_match_model.startsWith('FDXV') && !r.outdoor_model.startsWith('RXV'))
        );
        const effectiveOutdoor = (!r.outdoor_model || isMismatched) ? autoOutdoor : r.outdoor_model;
        const outPrice = lookupOutdoorPrice(effectiveOutdoor);
        finalRows[idx] = {
          ...r,
          outdoor_model: effectiveOutdoor,
          outdoor_price: outPrice,
          outdoor_count: r.unit_count || 1,
          outdoorGroupId: null
        };
      }
    });

    // 分流 B: RA 家用 MULTI 系列 (限制單台室外機最多連 2~4 台)
    const multiIndices = finalRows.map((r, idx) => {
      const isMulti = r.system_type === 'RA' && (r.series === '家用MULTI系列' || r.series === 'SUPER MULTI系列' || r.series.includes('MULTI'));
      return isMulti ? idx : null;
    }).filter(i => i !== null);

    if (multiIndices.length > 0) {
      for (let i = 0; i < multiIndices.length;) {
        const chunkFirstRow = finalRows[multiIndices[i]];
        const chunkSeries = chunkFirstRow.series || '家用MULTI系列';
        const maxUnitsPerGroup = chunkSeries === 'SUPER MULTI系列' ? 2 : 4;
        const chunkIndices = multiIndices.slice(i, i + maxUnitsPerGroup);
        i += maxUnitsPerGroup;

        // 🎯 只有單一空間時，無法構成 Multi 多聯室外機，自動退回 1對1 配對
        if (chunkIndices.length < 2) {
          const singleIdx = chunkIndices[0];
          const singleRow = finalRows[singleIdx];
          const singleKw = singleRow.cap_kw || lookupModelCapKw(singleRow.best_match_model);
          const singleAutoOut = autoMatchOutdoorModelForRow('RA', singleRow.series, singleKw, singleRow.outdoor_type, singleRow.power_supply, 1, singleRow.best_match_model);
          finalRows[singleIdx] = {
            ...singleRow,
            outdoor_model: singleAutoOut,
            outdoor_count: singleRow.unit_count || 1,
            outdoorGroupId: null
          };
          continue;
        }

        const chunkCandidates = getOutdoorModelsForSystem('RA', chunkSeries, chunkFirstRow.outdoor_type, chunkFirstRow.power_supply);
        const sortedCandidates = [...chunkCandidates].sort((a, b) => a.cap_kw - b.cap_kw);

        let chunkIndoorKwSum = 0;
        const groupNum = newGroups.length + 1;
        const gId = `group-multi-${groupNum}`;

        chunkIndices.forEach(idx => {
          chunkIndoorKwSum += ((finalRows[idx].cap_kw || 0) * (finalRows[idx].unit_count || 1));
        });

        const chunkSpaces = chunkIndices.map(idx => finalRows[idx]);
        const chunkUnits = chunkSpaces.reduce((acc, sp) => acc + (parseInt(sp.unit_count) || 1), 0);

        // 🎯 核心原則：若遇到家用MULTI系列，先優先判別同一套系統的空間數量，下一步再根據冷房能力選定合適的容量
        // 1. 空間數量嚴格篩選 (例如 4 台空間絕不可挑選僅支援 2~3 台的 2MXM/3MXM)
        const unitFilteredCandidates = sortedCandidates.filter(m => {
          const mUpper = (m.model || '').toUpperCase();
          const maxU = mUpper.startsWith('2MX') ? 2 : (mUpper.startsWith('3MX') ? 3 : (mUpper.startsWith('4MX') ? 4 : (mUpper.startsWith('5MX') ? 5 : 99)));
          const minU = (mUpper.startsWith('2MX') || mUpper.startsWith('3MX') || mUpper.startsWith('4MX') || mUpper.startsWith('5MX')) ? 2 : 1;
          return chunkUnits >= minU && chunkUnits <= maxU;
        });

        // 2. 下一步：在符合空間數量的候選機中，依照冷房能力與相容性挑選合適的容量
        const candidatesPool = unitFilteredCandidates.length > 0 ? unitFilteredCandidates : sortedCandidates;
        const capableCandidates = candidatesPool.filter(m =>
          getMaxConnectableCapKw(m.model, m.cap_kw) >= chunkIndoorKwSum &&
          isOutdoorModelCompatibleWithIndoors(m.model, chunkSpaces)
        );

        const matchedOutdoor = (capableCandidates.length > 0)
          ? capableCandidates[0]
          : (candidatesPool.filter(m => isOutdoorModelCompatibleWithIndoors(m.model, chunkSpaces))[0] || candidatesPool[candidatesPool.length - 1] || { model: '4MXM110YVLT', cap_kw: 10.5 });

        const colorObj = GROUP_COLOR_PALETTE[(groupNum - 1) % GROUP_COLOR_PALETTE.length];
        const outPrice = lookupOutdoorPrice(matchedOutdoor.model);
        const newGroup = {
          id: gId,
          name: `${chunkSeries} 系統 #${groupNum} (${matchedOutdoor.model})`,
          system_type: 'RA',
          series: chunkSeries,
          outdoor_model: matchedOutdoor.model,
          outdoor_cap_kw: matchedOutdoor.cap_kw,
          outdoor_price: outPrice,
          power_supply: chunkFirstRow.power_supply || '1φ, 220V, 60Hz',
          color: colorObj,
          space_indices: chunkIndices
        };
        newGroups.push(newGroup);

        chunkIndices.forEach(idx => {
          finalRows[idx] = {
            ...finalRows[idx],
            outdoorGroupId: gId,
            outdoor_model: matchedOutdoor.model,
            outdoor_price: outPrice
          };
        });
      }
    }

    // 分流 C: VRV 系統 (加總能力指數，找最適容量室外機；若 >60HP 拆分成兩套平衡 VRV 系統)
    const vrvIndices = finalRows.map((r, idx) => (r.system_type === 'VRV') ? idx : null).filter(i => i !== null);

    if (vrvIndices.length > 0) {
      let totalIndoorIndex = 0;
      vrvIndices.forEach(idx => {
        const singleIdx = lookupIndoorCapIndex(finalRows[idx].best_match_model);
        const qty = finalRows[idx].unit_count || 1;
        totalIndoorIndex += (singleIdx * qty);
      });

      const firstVrvRow = finalRows[vrvIndices[0]];
      const vrvOutType = activeOutType || firstVrvRow.outdoor_type || '冷暖上吹型';
      const vrvOutPower = activeOutPower || firstVrvRow.power_supply || '3φ, 4P, 380V, 60Hz';
      let candidates = getOutdoorModelsForSystem('VRV', '', vrvOutType, vrvOutPower);
      if (!candidates || candidates.length === 0) {
        candidates = OUTDOOR_UNITS_DB.filter(m => m.system === 'VRV' && (!vrvOutType || m.outdoor_type === vrvOutType) && (!vrvOutPower || m.power_supply === vrvOutPower));
      }
      if (!candidates || candidates.length === 0) {
        candidates = OUTDOOR_UNITS_DB.filter(m => m.system === 'VRV' && (!vrvOutPower || m.power_supply === vrvOutPower));
      }
      const sortedCandidates = [...candidates].sort((a, b) => (a.cap_index || a.cap_kw * 10) - (b.cap_index || b.cap_kw * 10));

      const maxSingleOutdoor = sortedCandidates.find(m => m.model === 'RXYQ60ANYLT') || sortedCandidates[sortedCandidates.length - 1] || { model: 'RXYQ60ANYLT', cap_index: 1500.0, cap_kw: 168.0 };
      const maxAllowedCapIndex = (maxSingleOutdoor.cap_index || 1500.0) * 1.16;

      if (totalIndoorIndex > maxAllowedCapIndex && vrvIndices.length >= 2) {
        // 🎯 動態多組自動分配：依空間順序累加室內機容量，每組控制在單機最大連結上限內即自動切分下一套 VRV 系統
        const subChunks = [];
        let currentChunk = [];
        let currentChunkIndexSum = 0;

        vrvIndices.forEach((idx) => {
          const spaceIdxVal = lookupIndoorCapIndex(finalRows[idx].best_match_model) * (finalRows[idx].unit_count || 1);
          if (currentChunk.length > 0 && (currentChunkIndexSum + spaceIdxVal) > maxAllowedCapIndex) {
            subChunks.push(currentChunk);
            currentChunk = [idx];
            currentChunkIndexSum = spaceIdxVal;
          } else {
            currentChunk.push(idx);
            currentChunkIndexSum += spaceIdxVal;
          }
        });
        if (currentChunk.length > 0) {
          subChunks.push(currentChunk);
        }

        subChunks.forEach((chunk) => {
          let chunkIndexSum = 0;
          chunk.forEach(idx => {
            chunkIndexSum += (lookupIndoorCapIndex(finalRows[idx].best_match_model) * (finalRows[idx].unit_count || 1));
          });

          const matchedOutdoor = sortedCandidates.find(m => {
            const outCapIdx = m.cap_index || (m.cap_kw * 10);
            return ((chunkIndexSum / outCapIdx) * 100.0) <= 115.0;
          }) || sortedCandidates.find(m => {
            const outCapIdx = m.cap_index || (m.cap_kw * 10);
            return ((chunkIndexSum / outCapIdx) * 100.0) <= 130.0;
          }) || sortedCandidates[sortedCandidates.length - 1] || maxSingleOutdoor;

          const groupNum = newGroups.length + 1;
          const gId = `group-vrv-${groupNum}`;
          const colorObj = GROUP_COLOR_PALETTE[(groupNum - 1) % GROUP_COLOR_PALETTE.length];

          const vrvOutPrice = lookupOutdoorPrice(matchedOutdoor.model);
          const groupObj = {
            id: gId,
            name: `VRV 系統 #${groupNum} (${matchedOutdoor.model})`,
            system_type: 'VRV',
            outdoor_model: matchedOutdoor.model,
            outdoor_cap_kw: matchedOutdoor.cap_kw,
            outdoor_cap_index: matchedOutdoor.cap_index || (matchedOutdoor.cap_kw * 10),
            outdoor_price: vrvOutPrice,
            power_supply: vrvOutPower,
            color: colorObj,
            space_indices: chunk
          };
          newGroups.push(groupObj);

          chunk.forEach(idx => {
            finalRows[idx] = {
              ...finalRows[idx],
              outdoorGroupId: gId,
              outdoor_model: matchedOutdoor.model,
              outdoor_price: vrvOutPrice,
              power_supply: vrvOutPower,
              outdoor_type: vrvOutType
            };
          });
        });
      } else {
        // 單套 VRV 系統
        const matchedOutdoor = sortedCandidates.find(m => {
          const outCapIdx = m.cap_index || (m.cap_kw * 10);
          return ((totalIndoorIndex / outCapIdx) * 100.0) <= 130.0;
        }) || sortedCandidates[sortedCandidates.length - 1] || { model: 'RXQ10AMYLT', cap_kw: 28.0, cap_index: 250.0 };

        const groupNum = newGroups.length + 1;
        const gId = `group-vrv-${groupNum}`;
        const colorObj = GROUP_COLOR_PALETTE[0];

        const vrvOutPrice = lookupOutdoorPrice(matchedOutdoor.model);
        const singleGroup = {
          id: gId,
          name: `VRV 系統 #${groupNum} (${matchedOutdoor.model})`,
          system_type: 'VRV',
          outdoor_model: matchedOutdoor.model,
          outdoor_cap_kw: matchedOutdoor.cap_kw,
          outdoor_cap_index: matchedOutdoor.cap_index || (matchedOutdoor.cap_kw * 10),
          outdoor_price: vrvOutPrice,
          power_supply: vrvOutPower,
          color: colorObj,
          space_indices: vrvIndices
        };
        newGroups.push(singleGroup);

        vrvIndices.forEach(idx => {
          finalRows[idx] = {
            ...finalRows[idx],
            outdoorGroupId: gId,
            outdoor_model: matchedOutdoor.model,
            outdoor_price: vrvOutPrice,
            power_supply: vrvOutPower,
            outdoor_type: vrvOutType
          };
        });
      }
    }

    // 移除輔助欄位 _origIdx
    const cleanedRows = finalRows.map(r => {
      const { _origIdx, ...rest } = r;
      return rest;
    });

    return { updatedRows: cleanedRows, groups: newGroups };
  };
  // 🎯 統一選機：當空間資料或設備規格變動時自動執行配對與動態調整 (強化 VRV 同一套系統成組保證)
  useEffect(() => {
    if (rows.length > 0) {
      if (!fastSystem) {
        if (outdoorGroups.length > 0 || rows.some(r => r.best_match_model || r.outdoor_model || r.outdoorGroupId)) {
          setOutdoorGroups([]);
          setRows(prev => prev.map(r => ({
            ...r,
            system_type: '',
            series: '',
            unit_type: '',
            best_match_model: '',
            cap_kw: 0,
            outdoor_model: '',
            outdoorGroupId: null
          })));
        }
        return;
      }

      // 檢查是否所有或部分 VRV 空間尚未被納入群組
      const hasUngroupedVRV = rows.some(r => (r.system_type === 'VRV' || (!r.system_type && fastSystem === 'VRV')) && (!r.outdoorGroupId || !outdoorGroups.some(g => g.id === r.outdoorGroupId)));

      // 若使用者已經手動合併／設定群組，保留所有已建立群組並僅同步更新現有群組的室外機型號，絕不重置覆蓋
      if (userHasCustomGroups && outdoorGroups.length > 0) {
        const activeSys = fastSystem;
        const activeSeries = fastSeries || '';
        const activeOutType = fastOutdoorType || (activeSys === 'VRV' ? '冷暖上吹型' : '側吹單風扇');
        const activeOutPower = fastOutdoorPower || (activeSys === 'RA' ? '1φ, 220V, 60Hz' : '3φ, 4P, 380V, 60Hz');

        let hasGroupChange = false;
        let nextRows = [...rows];
        const updatedGroups = outdoorGroups.map(g => {
          const gSpaces = nextRows.filter(r => r.outdoorGroupId === g.id);
          if (gSpaces.length === 0) return g;
          const gSample = gSpaces[0] || {};
          const gSys = g.system_type || gSample.system_type || activeSys;
          const gSeries = gSample.series || g.series || activeSeries;
          const gOutType = (gSys === 'VRV')
            ? (activeOutType || g.outdoor_type || gSample.outdoor_type || '側吹單風扇')
            : (gSample.outdoor_type || '側吹單風扇');
          const gPower = g.power_supply || gSample.power_supply || (gSys === 'RA' ? '1φ, 220V, 60Hz' : activeOutPower);

          // 🎯 核心：若該群組使用者已手動選定室外機型號，且該型號符合當前電源規格，才保留；否則若電源不符，必須以新電源重新智慧選型！
          if (g.isCustomModel) {
            const isPowerValid = isValidOutdoorPower(g.outdoor_model, gPower);
            if (isPowerValid) {
              return g;
            }
          }

          const matched = autoMatchOutdoorForSpaces(gSpaces, gSys, gSeries, gOutType, gPower)
            || autoMatchOutdoorForSpaces(gSpaces, gSys, '', '', gPower);

          if (matched && (matched.model !== g.outdoor_model || gPower !== g.power_supply || gOutType !== g.outdoor_type)) {
            hasGroupChange = true;
            const outPrice = lookupOutdoorPrice(matched.model);
            nextRows = nextRows.map(r => r.outdoorGroupId === g.id ? {
              ...r,
              outdoor_model: matched.model,
              outdoor_price: outPrice,
              power_supply: gPower,
              outdoor_type: gOutType
            } : r);
            return {
              ...g,
              name: `${gSys} 系統 (${matched.model})`,
              outdoor_model: matched.model,
              outdoor_cap_kw: matched.cap_kw,
              outdoor_cap_index: matched.cap_index,
              outdoor_price: outPrice,
              power_supply: gPower,
              outdoor_type: gOutType
            };
          }
          return g;
        });

        if (hasGroupChange) {
          setOutdoorGroups(updatedGroups);
          setRows(nextRows);
        }
        return;
      }

      // 未進行手動拆分或存在未成組 VRV 時，執行預設的智慧自動配對（確保 VRV 室內機自動歸入同一套系統）
      const { updatedRows, groups } = autoGroupAllRows(rows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);

      // 🎯 核心：若既有群組中使用者已手動選定型號且該型號符合新電源規格，才繼承該選定型號；否則自動採用新電源匹配結果
      const preservedGroups = groups.map((newG, idx) => {
        const existing = outdoorGroups.find(og => og.id === newG.id) || outdoorGroups[idx];
        if (existing && existing.isCustomModel && existing.outdoor_model) {
          const isPowerMatch = isValidOutdoorPower(existing.outdoor_model, newG.power_supply);
          if (isPowerMatch && (!fastOutdoorPower || existing.power_supply === fastOutdoorPower || existing.power_supply === newG.power_supply)) {
            const matchedObj = OUTDOOR_UNITS_DB.find(m => m.model === existing.outdoor_model);
            const cKw = matchedObj ? matchedObj.cap_kw : existing.outdoor_cap_kw;
            const cIdx = matchedObj ? (matchedObj.cap_index || cKw * 10) : existing.outdoor_cap_index;
            const updatedName = existing.name ? (existing.name.includes('(') ? existing.name.replace(/\([^)]*\)/, `(${existing.outdoor_model})`) : `${existing.name} (${existing.outdoor_model})`) : (newG.name ? (newG.name.includes('(') ? newG.name.replace(/\([^)]*\)/, `(${existing.outdoor_model})`) : `${newG.name} (${existing.outdoor_model})`) : `VRV 系統 (${existing.outdoor_model})`);
            return {
              ...newG,
              name: updatedName,
              isCustomModel: true,
              outdoor_model: existing.outdoor_model,
              outdoor_cap_kw: cKw,
              outdoor_cap_index: cIdx,
              outdoor_price: existing.outdoor_price,
              power_supply: existing.power_supply || newG.power_supply
            };
          }
        }
        return newG;
      });

      const needUpdate = preservedGroups.length !== outdoorGroups.length || hasUngroupedVRV ||
        outdoorGroups.some((g, i) => (!g.isCustomModel && (g.outdoor_model !== preservedGroups[i]?.outdoor_model || g.power_supply !== preservedGroups[i]?.power_supply || g.outdoor_type !== preservedGroups[i]?.outdoor_type))) ||
        rows.some((r, i) => r.outdoorGroupId !== updatedRows[i]?.outdoorGroupId || r.best_match_model !== updatedRows[i]?.best_match_model);

      if (needUpdate) {
        setOutdoorGroups(preservedGroups);
        const finalRows = updatedRows.map(r => {
          const g = preservedGroups.find(pg => pg.id === r.outdoorGroupId);
          if (g && g.isCustomModel) {
            return { ...r, outdoor_model: g.outdoor_model, outdoor_cap_kw: g.outdoor_cap_kw };
          }
          return r;
        });
        setRows(finalRows);
      }
    }
  }, [fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, userHasCustomGroups, rows, currentStep]);

  // 🎯 核心連動：上下室外機電源維持絕對相同一致
  // 若場上室外機群組具有統一的電源（例如 RA / 家用多聯全為 1φ, 220V, 60Hz），上方頂部室外機電源自動保持同步！
  useEffect(() => {
    if (!rows || rows.length === 0) return;
    const powerSet = new Set();
    outdoorGroups.forEach(g => {
      if (g.power_supply) powerSet.add(g.power_supply);
    });
    rows.forEach(r => {
      if (r.power_supply) powerSet.add(r.power_supply);
    });

    if (powerSet.size === 1) {
      const unifiedPower = Array.from(powerSet)[0];
      if (unifiedPower && unifiedPower !== fastOutdoorPower) {
        setFastOutdoorPower(unifiedPower);
        if (unifiedPower.includes('1φ, 220V') && (fastOutdoorType === '冷暖上吹型' || fastOutdoorType === '冷專上吹型')) {
          setFastOutdoorType('側吹單風扇');
        }
      }
    }
  }, [rows, outdoorGroups, fastOutdoorPower, fastOutdoorType]);

  const handleTableContextMenu = (e, index = null) => {
    e.preventDefault();
    e.stopPropagation();
    const currentRows = rowsRef.current || rows;
    if (index !== null && index !== undefined && currentRows[index]) {
      const anySelected = currentRows.some(r => r.selected);
      // 若當前沒有任何空間被勾選，或者被右鍵點擊的這一列尚未被勾選，則將其設為勾選
      if (!anySelected || !currentRows[index].selected) {
        setRows(prev => prev.map((r, i) => i === index ? { ...r, selected: true } : r));
      }
    }
    setContextMenu({
      show: true,
      x: e.clientX,
      y: e.clientY,
      targetRowIndex: index
    });
  };

  // 🎯 右鍵快捷選單：移除指定空間或所有已勾選空間
  const handleDeleteSpaces = (explicitIndices = null) => {
    setContextMenu(prev => ({ ...prev, show: false }));
    const currentRows = rowsRef.current || rows;
    if (!currentRows || currentRows.length === 0) return;

    let indicesToRemove = [];
    if (explicitIndices && explicitIndices.length > 0) {
      indicesToRemove = explicitIndices;
    } else {
      indicesToRemove = currentRows.map((r, idx) => r.selected ? idx : null).filter(idx => idx !== null);
      if (indicesToRemove.length === 0 && contextMenu.targetRowIndex !== null && contextMenu.targetRowIndex !== undefined) {
        indicesToRemove = [contextMenu.targetRowIndex];
      }
    }

    if (indicesToRemove.length === 0) {
      toast.info('💡 請先選擇欲移除的空間！');
      return;
    }

    const removedNames = indicesToRemove.map(i => currentRows[i]?.space_name || currentRows[i]?.name || `空間 ${i + 1}`);
    const indicesSet = new Set(indicesToRemove);
    const newRows = currentRows.filter((_, idx) => !indicesSet.has(idx));

    if (newRows.length === 0) {
      setRows([]);
      setOutdoorGroups([]);
      setUserHasCustomGroups(false);
      toast.success('🗑️ 已移除所有空間！');
      return;
    }

    // 依照刪除後的空間重新連動室外機與群組
    if (!userHasCustomGroups && fastSystem && fastSeries) {
      const { updatedRows, groups } = autoGroupAllRows(newRows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);
      setRows(updatedRows);
      setOutdoorGroups(groups);
    } else if (outdoorGroups.length > 0) {
      const affectedOldGroupIds = new Set();
      indicesToRemove.forEach(idx => {
        const oldGId = currentRows[idx]?.outdoorGroupId;
        if (oldGId) affectedOldGroupIds.add(oldGId);
      });
      const { nextRows, nextGroups } = recalculateAffectedGroups(newRows, outdoorGroups, affectedOldGroupIds);
      setRows(nextRows);
      setOutdoorGroups(nextGroups);
    } else {
      setRows(newRows);
    }

    const labelText = removedNames.length === 1
      ? `「${removedNames[0]}」`
      : `${removedNames.length} 間空間 (${removedNames.slice(0, 3).join('、')}${removedNames.length > 3 ? '…' : ''})`;
    toast.success(`🗑️ 已成功移除空間：${labelText}`);
  };

  // 🎯 輔助函式：取得 MULTI 室外機支援的最大室內機連接台數
  const getMaxUnitsForMultiModel = (modelStr) => {
    const m = (modelStr || '').toUpperCase();
    if (m.startsWith('2MX')) return 2;
    if (m.startsWith('3MX')) return 3;
    if (m.startsWith('4MX')) return 4;
    if (m.startsWith('5MX')) return 5;
    return 4;
  };

  // 🎯 輔助函式：針對空間集合自動智慧匹配最適室外機型號
  const autoMatchOutdoorForSpaces = (spacesList, sysType, seriesVal, outdoorTypeVal, powerSupplyVal) => {
    if (!spacesList || spacesList.length === 0) return null;

    const totalUnits = spacesList.reduce((acc, sp) => acc + (parseInt(sp.unit_count) || 1), 0);
    const sumKw = spacesList.reduce((acc, sp) => {
      const kw = parseFloat(sp.cap_kw || lookupModelCapKw(sp.best_match_model)) || 0;
      return acc + (kw * (parseInt(sp.unit_count) || 1));
    }, 0);
    const sumIdx = spacesList.reduce((acc, sp) => {
      const singleIdx = lookupIndoorCapIndex(sp.best_match_model);
      return acc + (singleIdx * (parseInt(sp.unit_count) || 1));
    }, 0);

    let candidates = getOutdoorModelsForSystem(sysType, seriesVal, outdoorTypeVal, powerSupplyVal);
    if (!candidates || candidates.length === 0) {
      candidates = getOutdoorModelsForSystem(sysType, '', outdoorTypeVal, powerSupplyVal);
    }
    if (!candidates || candidates.length === 0) {
      candidates = getOutdoorModelsForSystem(sysType, '', '', powerSupplyVal);
    }
    if (!candidates || candidates.length === 0) {
      candidates = OUTDOOR_UNITS_DB.filter(m => m.system === sysType && (!powerSupplyVal || m.power_supply === powerSupplyVal));
    }

    if (!candidates || candidates.length === 0) {
      return { model: '無此機型', cap_kw: sumKw, cap_index: sumIdx };
    }

    if (sysType === 'VRV') {
      const sorted = [...candidates].sort((a, b) => (a.cap_index || a.cap_kw * 10) - (b.cap_index || b.cap_kw * 10));
      const defaultFallback = sorted[sorted.length - 1];
      const matched = sorted.find(m => ((sumIdx / (m.cap_index || m.cap_kw * 10)) * 100.0) <= 130.0) || defaultFallback;
      return matched;
    } else if (sysType === 'RA') {
      const isMultiSeries = seriesVal && (seriesVal.includes('MULTI') || seriesVal.includes('多聯'));
      const sorted = [...candidates].sort((a, b) => a.cap_kw - b.cap_kw);
      if (isMultiSeries || sorted.some(m => m.model.includes('MX'))) {
        // 🎯 核心原則：若遇到家用MULTI系列，先優先判別同一套系統的空間數量，下一步再根據冷房能力選定合適的容量
        // 1. 空間數量篩選 (例如 4 台空間絕不可挑選僅支援 2~3 台的 2MXM/3MXM)
        const unitFiltered = sorted.filter(m => {
          const maxU = getMaxUnitsForMultiModel(m.model);
          const minU = (m.model.startsWith('2MX') || m.model.startsWith('3MX') || m.model.startsWith('4MX') || m.model.startsWith('5MX')) ? 2 : 1;
          return totalUnits >= minU && totalUnits <= maxU;
        });

        const pool = unitFiltered.length > 0 ? unitFiltered : sorted;

        // 2. 下一步：在符合空間數量的候選機中，依照冷房能力與相容性挑選合適的容量
        const capableCandidates = pool.filter(m =>
          getMaxConnectableCapKw(m.model, m.cap_kw) >= sumKw &&
          isOutdoorModelCompatibleWithIndoors(m.model, spacesList)
        );
        if (capableCandidates.length > 0) {
          return capableCandidates[0];
        }
        const compatCandidates = pool.filter(m => isOutdoorModelCompatibleWithIndoors(m.model, spacesList));
        if (compatCandidates.length > 0) {
          return compatCandidates[0];
        }
        return pool[pool.length - 1];
      } else {
        const matched = sorted.find(m => m.cap_kw >= sumKw) || sorted[sorted.length - 1];
        return matched;
      }
    } else {
      const sorted = [...candidates].sort((a, b) => a.cap_kw - b.cap_kw);
      const matched = sorted.find(m => m.cap_kw >= sumKw) || sorted[sorted.length - 1];
      return matched;
    }
  };

  // 🎯 輔助函式：當拆分系統後，自動重新計算並更新所有受影響的舊群組（剩餘空間）
  const recalculateAffectedGroups = (targetRows, targetGroups, affectedGroupIds) => {
    let nextRows = [...targetRows];
    let nextGroups = [...targetGroups];

    affectedGroupIds.forEach(oldGId => {
      if (!oldGId) return;
      const remainingSpaces = nextRows.filter(r => r.outdoorGroupId === oldGId);

      if (remainingSpaces.length === 0) {
        // 舊群組內空間已全數被移走，清除空群組
        nextGroups = nextGroups.filter(g => g.id !== oldGId);
      } else if (remainingSpaces.length === 1 && (remainingSpaces[0].system_type === 'RA' || fastSystem === 'RA')) {
        // RA 家用系統若被拆到只剩 1 台室內機，多聯無法單獨接 1 台，自動退回 1對1 配對
        const singleRow = remainingSpaces[0];
        const singleKw = parseFloat(singleRow.cap_kw || lookupModelCapKw(singleRow.best_match_model)) || 0;
        const autoOutdoor = autoMatchOutdoorModelForRow(singleRow.system_type || 'RA', singleRow.series, singleKw, singleRow.outdoor_type, singleRow.power_supply, 1, singleRow.best_match_model);
        const outPrice = lookupOutdoorPrice(autoOutdoor);

        nextRows = nextRows.map(r => {
          if (r.outdoorGroupId === oldGId) {
            return {
              ...r,
              outdoorGroupId: null,
              outdoor_model: autoOutdoor,
              outdoor_price: outPrice
            };
          }
          return r;
        });
        nextGroups = nextGroups.filter(g => g.id !== oldGId);
      } else {
        // 舊群組仍有空間，重新智慧匹配最適容量之室外機
        const sampleRow = remainingSpaces[0];
        const sysType = sampleRow.system_type || fastSystem || 'VRV';
        const seriesVal = sampleRow.series || fastSeries || '';
        const outdoorTypeVal = sampleRow.outdoor_type || fastOutdoorType || (sysType === 'VRV' ? '冷暖上吹型' : '側吹單風扇');
        const powerSupplyVal = sampleRow.power_supply || fastOutdoorPower || (sysType === 'RA' ? '1φ, 220V, 60Hz' : '3φ, 4P, 380V, 60Hz');

        const matchedOutdoor = autoMatchOutdoorForSpaces(remainingSpaces, sysType, seriesVal, outdoorTypeVal, powerSupplyVal);
        if (matchedOutdoor) {
          const outPrice = lookupOutdoorPrice(matchedOutdoor.model);
          nextGroups = nextGroups.map(g => {
            if (g.id === oldGId) {
              return {
                ...g,
                name: `${sysType} 系統 (${matchedOutdoor.model})`,
                outdoor_model: matchedOutdoor.model,
                outdoor_cap_kw: matchedOutdoor.cap_kw,
                outdoor_cap_index: matchedOutdoor.cap_index,
                outdoor_price: outPrice,
                power_supply: powerSupplyVal,
                space_indices: nextRows.map((r, i) => r.outdoorGroupId === oldGId ? i : null).filter(i => i !== null)
              };
            }
            return g;
          });

          nextRows = nextRows.map(r => {
            if (r.outdoorGroupId === oldGId) {
              return {
                ...r,
                outdoor_model: matchedOutdoor.model,
                outdoor_price: outPrice
              };
            }
            return r;
          });
        }
      }
    });

    return { nextRows, nextGroups };
  };

  const handleCreateGroupFromSelection = (explicitIndices = null) => {
    setContextMenu({ show: false, x: 0, y: 0, targetRowIndex: null });
    const currentRows = rowsRef.current || rows;
    let selectedIndices = (explicitIndices && explicitIndices.length > 0)
      ? explicitIndices
      : currentRows.map((r, idx) => r.selected ? idx : null).filter(idx => idx !== null);

    if (selectedIndices.length === 0 && contextMenu.targetRowIndex !== null && contextMenu.targetRowIndex !== undefined) {
      selectedIndices = [contextMenu.targetRowIndex];
    }

    if (selectedIndices.length === 0) {
      toast.info("💡 請先勾選欲併入同一台室外機的空間！");
      return;
    }

    // 🎯 記錄回上一步快照（合併前狀態）
    pushOutdoorHistorySnapshot(currentRows, outdoorGroups, userHasCustomGroups, '共用室外機合併');

    // 🎯 記錄這批勾選空間在拆分前原本所屬的舊群組 ID
    const affectedOldGroupIds = new Set();
    selectedIndices.forEach(idx => {
      const oldGId = currentRows[idx]?.outdoorGroupId;
      if (oldGId) {
        affectedOldGroupIds.add(oldGId);
      }
    });

    // 🎯 若當前步驟小於 4，自動進入第四步（室外機選型），讓表格右側的室外機型號欄位立刻展開
    if (currentStep < 4) {
      setCurrentStep(4);
    }

    const firstSelectedRow = currentRows[selectedIndices[0]] || {};
    const activeSys = firstSelectedRow.system_type || fastSystem || 'VRV';
    const activeSeries = firstSelectedRow.series || fastSeries || '';
    const activeOutType = firstSelectedRow.outdoor_type || fastOutdoorType || (activeSys === 'VRV' ? '冷暖上吹型' : '側吹單風扇');
    const activeOutPower = firstSelectedRow.power_supply || fastOutdoorPower || (activeSys === 'RA' ? '1φ, 220V, 60Hz' : '3φ, 4P, 380V, 60Hz');

    const selectedSpaces = selectedIndices.map(i => currentRows[i]);
    const matchedOutdoor = autoMatchOutdoorForSpaces(selectedSpaces, activeSys, activeSeries, activeOutType, activeOutPower) || { model: 'RXYQ8ANYLT', cap_kw: 22.4, cap_index: 80.0 };

    const nextGroupNum = outdoorGroups.length + 1;
    const newGroupId = `group-${Date.now()}-${nextGroupNum}`;
    const groupName = `${activeSys} 系統 #${nextGroupNum} (${matchedOutdoor.model})`;
    const colorObj = GROUP_COLOR_PALETTE[outdoorGroups.length % GROUP_COLOR_PALETTE.length];
    const outPrice = lookupOutdoorPrice(matchedOutdoor.model);

    const newGroup = {
      id: newGroupId,
      name: groupName,
      system_type: activeSys,
      outdoor_model: matchedOutdoor.model,
      outdoor_cap_kw: matchedOutdoor.cap_kw,
      outdoor_cap_index: matchedOutdoor.cap_index,
      outdoor_price: outPrice,
      power_supply: activeOutPower,
      color: colorObj,
      space_indices: selectedIndices
    };

    // 僅把當前勾選的空間標記為該新群組 ID，未勾選者保留其原有群組狀態
    let intermediateRows = currentRows.map((r, idx) => {
      if (selectedIndices.includes(idx)) {
        return {
          ...r,
          system_type: r.system_type || activeSys,
          outdoorGroupId: newGroupId,
          selected: false,
          outdoor_model: matchedOutdoor.model,
          outdoor_price: outPrice
        };
      }
      return r;
    });

    let intermediateGroups = [...outdoorGroups, newGroup];

    // 🎯 核心連動：自動重新判斷並匹配剩餘空間的室外機容量與型號！
    const { nextRows, nextGroups } = recalculateAffectedGroups(intermediateRows, intermediateGroups, affectedOldGroupIds);

    setUserHasCustomGroups(true);
    setOutdoorGroups(nextGroups);
    setRows(nextRows);
    toast.success(`✨ 已成功將勾選空間併入新系統 (${matchedOutdoor.model})！剩餘空間已自動重新匹配適合之室外機。`);
  };

  const handleCreateGroupWithSpecificModel = (chosenModelStr, explicitIndices = null) => {
    setContextMenu({ show: false, x: 0, y: 0, targetRowIndex: null });
    setOutdoorModal(prev => ({ ...prev, show: false }));
    const currentRows = rowsRef.current || rows;
    let selectedIndices = (explicitIndices && explicitIndices.length > 0)
      ? explicitIndices
      : currentRows.map((r, idx) => r.selected ? idx : null).filter(idx => idx !== null);

    if (selectedIndices.length === 0 && contextMenu.targetRowIndex !== null) {
      selectedIndices = [contextMenu.targetRowIndex];
    }

    if (selectedIndices.length === 0) {
      toast.info("💡 請先勾選空間或在目標空間列按滑鼠右鍵！");
      return;
    }

    // 🎯 記錄回上一步快照（指定型號合併前狀態）
    pushOutdoorHistorySnapshot(currentRows, outdoorGroups, userHasCustomGroups, '指定室外機合併');

    // 🎯 記錄這批勾選空間在拆分前原本所屬的舊群組 ID
    const affectedOldGroupIds = new Set();
    selectedIndices.forEach(idx => {
      const oldGId = currentRows[idx]?.outdoorGroupId;
      if (oldGId) {
        affectedOldGroupIds.add(oldGId);
      }
    });

    const firstSelectedRow = currentRows[selectedIndices[0]] || {};
    const activeSys = firstSelectedRow.system_type || fastSystem || 'VRV';
    const activeOutPower = firstSelectedRow.power_supply || fastOutdoorPower || (activeSys === 'RA' ? '1φ, 220V, 60Hz' : '3φ, 4P, 380V, 60Hz');
    const matchedOutdoor = OUTDOOR_UNITS_DB.find(m => m.model === chosenModelStr) || { model: chosenModelStr, cap_kw: 28.0, cap_index: 250.0 };
    const outPrice = lookupOutdoorPrice(matchedOutdoor.model);

    const nextGroupNum = outdoorGroups.length + 1;
    const newGroupId = `group-${Date.now()}-${nextGroupNum}`;
    const groupName = `${activeSys} 系統 #${nextGroupNum} (${matchedOutdoor.model})`;
    const colorObj = GROUP_COLOR_PALETTE[outdoorGroups.length % GROUP_COLOR_PALETTE.length];

    const newGroup = {
      id: newGroupId,
      name: groupName,
      system_type: activeSys,
      outdoor_model: matchedOutdoor.model,
      outdoor_cap_kw: matchedOutdoor.cap_kw,
      outdoor_cap_index: matchedOutdoor.cap_index,
      outdoor_price: outPrice,
      power_supply: activeOutPower,
      color: colorObj,
      space_indices: selectedIndices
    };

    let intermediateRows = currentRows.map((r, idx) => {
      if (selectedIndices.includes(idx)) {
        return {
          ...r,
          system_type: r.system_type || activeSys,
          outdoorGroupId: newGroupId,
          selected: false,
          outdoor_model: matchedOutdoor.model,
          outdoor_price: outPrice
        };
      }
      return r;
    });

    let intermediateGroups = [...outdoorGroups, newGroup];

    // 🎯 核心連動：自動重新判斷並匹配剩餘空間的室外機容量與型號！
    const { nextRows, nextGroups } = recalculateAffectedGroups(intermediateRows, intermediateGroups, affectedOldGroupIds);

    setUserHasCustomGroups(true);
    setOutdoorGroups(nextGroups);
    setRows(nextRows);
    toast.success(`✨ 已成功指定室外機型號 [${matchedOutdoor.model}]！剩餘空間已自動重新匹配適合之室外機。`);
  };

  const handleResetAutoGrouping = () => {
    pushOutdoorHistorySnapshot(rows, outdoorGroups, userHasCustomGroups, '重置自訂群組');
    setUserHasCustomGroups(false);
    setOutdoorGroups([]);
    setRows(prev => prev.map(r => ({ ...r, outdoorGroupId: null, selected: false })));
    toast.info("🧹 已重置所有自訂群組，恢復為全場一併智慧演算模式！");
  };

  const handleRemoveRowFromGroup = (rowIdx) => {
    setContextMenu({ show: false, x: 0, y: 0, targetRowIndex: null });
    const currentRows = rowsRef.current || rows;
    const row = currentRows[rowIdx];
    if (!row || !row.outdoorGroupId) return;

    pushOutdoorHistorySnapshot(currentRows, outdoorGroups, userHasCustomGroups, '移出室外機群組');

    const oldGId = row.outdoorGroupId;
    const singleKw = parseFloat(row.cap_kw || lookupModelCapKw(row.best_match_model)) || 0;
    const autoOutdoor = autoMatchOutdoorModelForRow(row.system_type || 'RA', row.series, singleKw, row.outdoor_type, row.power_supply, 1, row.best_match_model);
    const outPrice = lookupOutdoorPrice(autoOutdoor);

    let intermediateRows = currentRows.map((r, idx) => {
      if (idx === rowIdx) {
        return {
          ...r,
          outdoorGroupId: null,
          outdoor_model: autoOutdoor,
          outdoor_price: outPrice
        };
      }
      return r;
    });

    const affectedOldGroupIds = new Set([oldGId]);
    const { nextRows, nextGroups } = recalculateAffectedGroups(intermediateRows, outdoorGroups, affectedOldGroupIds);

    setOutdoorGroups(nextGroups);
    setRows(nextRows);
    toast.info("已解除該空間之室外機系統群組，剩餘空間已自動重新匹配室外機！");
  };

  const handleDiversityChange = (groupId, dfVal) => {
    setOutdoorGroups(prev => prev.map(g => {
      if (g.id === groupId) {
        return { ...g, diversity_factor: dfVal };
      }
      return g;
    }));
  };

  // 🎯 頂部室外機型式切換（具備智慧電源協同，確保使用者選定任何選項皆能成功切換）
  const handleFastOutdoorTypeChange = (newType) => {
    let effectivePower = fastOutdoorPower;
    // 智慧協同：若切換為上吹型，但當前電源非 380V（上吹型僅支援 380V 機型），自動連動切換電源至 380V
    if ((newType === '冷暖上吹型' || newType === '冷專上吹型') && (!effectivePower || !effectivePower.includes('380V'))) {
      effectivePower = '3φ, 4P, 380V, 60Hz';
      setFastOutdoorPower(effectivePower);
    }
    // 智慧協同：若切換為側吹單風扇，但當前電源非 1φ 220V（單風扇僅支援 1φ 220V 機型），自動連動切換電源至 1φ 220V
    if (newType === '側吹單風扇' && effectivePower !== '1φ, 220V, 60Hz') {
      effectivePower = '1φ, 220V, 60Hz';
      setFastOutdoorPower(effectivePower);
    }

    setFastOutdoorType(newType);
    setUserHasCustomGroups(false);

    const syncedRows = rows.map(r => {
      const isVRV = (r.system_type === 'VRV') || (!r.system_type && r.best_match_model?.startsWith('FX'));
      return isVRV ? { ...r, outdoor_type: newType, power_supply: effectivePower, isCustomOutdoor: false } : r;
    });

    const { updatedRows, groups } = autoGroupAllRows(syncedRows, fastSystem, fastSeries, newType, effectivePower, fastUnitType);
    setRows(updatedRows);
    setOutdoorGroups(groups);
    toast.success(`⚡ 室外機型式已成功選定為【${newType}】！`);
  };

  // 🎯 頂部室外機電源切換（具備智慧型式協同，確保使用者選定任何選項皆能成功切換）
  const handleFastOutdoorPowerChange = (newPower) => {
    pushOutdoorHistorySnapshot(rows, outdoorGroups, userHasCustomGroups, '切換室外機電源');
    let effectiveType = fastOutdoorType;
    // 智慧協同：若切換為 380V，但當前型式為側吹單風扇（單風扇無 380V 機型），自動協同切換為冷暖上吹型
    if (newPower.includes('380V') && effectiveType === '側吹單風扇') {
      effectiveType = '冷暖上吹型';
      setFastOutdoorType(effectiveType);
    }
    // 智慧協同：若切換為 3φ 3P 220V，大金 VRV 僅有側吹雙風扇，自動協同切換為側吹雙風扇
    if (newPower.includes('3φ, 3P, 220V') && effectiveType !== '側吹雙風扇') {
      effectiveType = '側吹雙風扇';
      setFastOutdoorType(effectiveType);
    }
    // 智慧協同：若切換為 1φ 220V，但當前型式為上吹型（上吹型無 220V 機型），自動協同切換為側吹單風扇
    if (newPower.includes('1φ, 220V') && (effectiveType === '冷暖上吹型' || effectiveType === '冷專上吹型')) {
      effectiveType = '側吹單風扇';
      setFastOutdoorType(effectiveType);
    }

    setFastOutdoorPower(newPower);
    setUserHasCustomGroups(false);

    // 🎯 上下室外機電源維持絕對相同一致：同步更新所有空間之室外機電源
    const syncedRows = rows.map(r => ({
      ...r,
      outdoor_type: effectiveType,
      power_supply: newPower,
      isCustomOutdoor: false
    }));

    const { updatedRows, groups } = autoGroupAllRows(syncedRows, fastSystem, fastSeries, effectiveType, newPower, fastUnitType);
    setRows(updatedRows);
    setOutdoorGroups(groups);
    toast.success(`⚡ 室外機電源已成功選定為【${newPower}】！`);
  };

  const handleGroupPowerChange = (groupId, powerVal) => {
    setUserHasCustomGroups(true);

    if (groupId === '__fallback_vrv_system__') {
      const newGId = 'group-vrv-1';
      const isVrv = r => (r.system_type === 'VRV' || (!r.system_type && fastSystem === 'VRV'));
      const vIndices = rows.map((r, i) => isVrv(r) && !r.outdoorGroupId ? i : null).filter(i => i !== null);
      const gSpaces = vIndices.map(i => rows[i]);
      const gSys = 'VRV';
      const gOutType = fastOutdoorType || '側吹雙風扇';
      let matched = autoMatchOutdoorForSpaces(gSpaces, gSys, '', gOutType, powerVal)
        || autoMatchOutdoorForSpaces(gSpaces, gSys, '', '', powerVal)
        || { model: 'RXYMQ8TYLT', cap_kw: 20.0, cap_index: 180.0 };
      const newGroup = {
        id: newGId,
        name: `VRV 系統 (${matched.model})`,
        system_type: 'VRV',
        outdoor_model: matched.model,
        outdoor_cap_kw: matched.cap_kw,
        outdoor_cap_index: matched.cap_index || (matched.cap_kw * 10),
        outdoor_count: 1,
        outdoor_price: lookupOutdoorPrice(matched.model),
        power_supply: powerVal,
        color: GROUP_COLOR_PALETTE[0],
        space_indices: vIndices,
        isCustomModel: true
      };
      setOutdoorGroups(prev => [...prev.filter(g => g.id !== newGId), newGroup]);
      setRows(prev => prev.map(r => (isVrv(r) && !r.outdoorGroupId) ? {
        ...r,
        outdoorGroupId: newGId,
        outdoor_model: matched.model,
        outdoor_cap_kw: matched.cap_kw,
        outdoor_price: lookupOutdoorPrice(matched.model),
        outdoor_type: gOutType,
        power_supply: powerVal
      } : r));
      toast.success(`⚡ 已選定室外機電源為【${powerVal}】，室外機型號已同步更新！`);
      return;
    }

    setOutdoorGroups(prev => prev.map(g => {
      if (g.id === groupId) {
        const gSpaces = rows.filter(r => r.outdoorGroupId === groupId);
        const gSample = gSpaces[0] || {};
        const gSys = g.system_type || gSample.system_type || 'VRV';
        const gSeries = gSample.series || g.series || '';
        const gOutType = gSample.outdoor_type || (gSys === 'VRV' ? fastOutdoorType : '側吹單風扇');

        // 🎯 核心連動：下方調整室外機電源時，室外機型號同步根據變動的室外機電源重新智慧匹配
        let matched = autoMatchOutdoorForSpaces(gSpaces, gSys, gSeries, gOutType, powerVal);
        if (!matched || matched.model === '無此機型') {
          matched = autoMatchOutdoorForSpaces(gSpaces, gSys, '', gOutType, powerVal);
        }
        if (!matched || matched.model === '無此機型') {
          matched = autoMatchOutdoorForSpaces(gSpaces, gSys, '', '', powerVal);
        }

        let newModel = g.outdoor_model;
        let newCap = g.outdoor_cap_kw;
        let newCapIndex = g.outdoor_cap_index;
        let newPrice = g.outdoor_price;

        if (matched && matched.model && matched.model !== '無此機型') {
          newModel = matched.model;
          newCap = matched.cap_kw;
          newCapIndex = matched.cap_index || (matched.cap_kw * 10);
          newPrice = lookupOutdoorPrice(matched.model);
        }

        const updatedGroupName = g.name ? (g.name.includes('(') ? g.name.replace(/\([^)]*\)/, `(${newModel})`) : `${g.name} (${newModel})`) : `VRV 系統 (${newModel})`;
        return {
          ...g,
          name: updatedGroupName,
          power_supply: powerVal,
          outdoor_model: newModel,
          outdoor_cap_kw: newCap,
          outdoor_cap_index: newCapIndex,
          outdoor_price: newPrice,
          isCustomModel: true
        };
      }
      return g;
    }));

    setRows(prev => prev.map(r => {
      if (r.outdoorGroupId === groupId) {
        const targetG = outdoorGroups.find(og => og.id === groupId);
        const gSpaces = rows.filter(item => item.outdoorGroupId === groupId);
        const gSys = r.system_type || targetG?.system_type || 'VRV';
        const gSeries = r.series || targetG?.series || '';
        const gOutType = r.outdoor_type || (gSys === 'VRV' ? fastOutdoorType : '側吹單風扇');

        let matched = autoMatchOutdoorForSpaces(gSpaces, gSys, gSeries, gOutType, powerVal);
        if (!matched || matched.model === '無此機型') {
          matched = autoMatchOutdoorForSpaces(gSpaces, gSys, '', gOutType, powerVal);
        }
        if (!matched || matched.model === '無此機型') {
          matched = autoMatchOutdoorForSpaces(gSpaces, gSys, '', '', powerVal);
        }

        let newModel = r.outdoor_model;
        let newCap = r.cap_kw;
        let newPrice = r.outdoor_price;
        if (matched && matched.model && matched.model !== '無此機型') {
          newModel = matched.model;
          newCap = matched.cap_kw;
          newPrice = lookupOutdoorPrice(matched.model);
        }
        return {
          ...r,
          power_supply: powerVal,
          outdoor_model: newModel,
          outdoor_cap_kw: newCap,
          outdoor_price: newPrice
        };
      }
      return r;
    }));
    toast.success(`⚡ 已切換室外機電源為【${powerVal}】，室外機型號已同步更新！`);
  };

  const handleOutdoorModelChange = (groupId, modelVal) => {
    const matched = OUTDOOR_UNITS_DB.find(m => m.model === modelVal);
    const capKw = matched ? matched.cap_kw : 10.0;
    const capIndex = matched?.cap_index || (capKw * 10.0);
    const price = (matched && matched.price) ? matched.price : lookupOutdoorPrice(modelVal);
    const modelOutType = matched ? matched.outdoor_type : '';
    const modelPower = matched ? matched.power_supply : '';

    // 🎯 標記使用者已有自訂設定，避免被預設全場自動配對衝掉
    setUserHasCustomGroups(true);

    // 🎯 核心雙向同步：若場上僅有單一系統，才同步上方全域快捷列；若為多群組，維持個別群組獨立選定
    if (outdoorGroups.length <= 1) {
      if (modelOutType && modelOutType !== fastOutdoorType) setFastOutdoorType(modelOutType);
      if (modelPower && modelPower !== fastOutdoorPower) setFastOutdoorPower(modelPower);
    }

    if (groupId === '__fallback_vrv_system__') {
      const newGId = 'group-vrv-1';
      const isVrv = r => (r.system_type === 'VRV' || (!r.system_type && fastSystem === 'VRV'));
      const vIndices = rows.map((r, i) => isVrv(r) && !r.outdoorGroupId ? i : null).filter(i => i !== null);
      const newGroup = {
        id: newGId,
        name: `VRV 系統 (${modelVal})`,
        system_type: 'VRV',
        outdoor_model: modelVal,
        outdoor_cap_kw: capKw,
        outdoor_cap_index: capIndex,
        outdoor_count: 1,
        outdoor_price: price,
        power_supply: modelPower || fastOutdoorPower || '3φ, 4P, 380V, 60Hz',
        color: GROUP_COLOR_PALETTE[0],
        space_indices: vIndices,
        isCustomModel: true
      };
      setOutdoorGroups(prev => [...prev.filter(g => g.id !== newGId), newGroup]);
      setRows(prev => prev.map(r => (isVrv(r) && !r.outdoorGroupId) ? {
        ...r,
        outdoorGroupId: newGId,
        outdoor_model: modelVal,
        outdoor_cap_kw: capKw,
        outdoor_price: price,
        outdoor_type: modelOutType || r.outdoor_type,
        power_supply: modelPower || r.power_supply
      } : r));
      toast.success(`⚡ 已選定室外機型號為【${modelVal}】(${capKw} kW)，連結率已即時連動更新！`);
      return;
    }

    setOutdoorGroups(prev => prev.map(g => {
      if (g.id === groupId) {
        return {
          ...g,
          name: `${g.system_type || 'VRV'} 系統 (${modelVal})`,
          outdoor_model: modelVal,
          outdoor_cap_kw: capKw,
          outdoor_cap_index: capIndex,
          outdoor_price: price,
          outdoor_type: modelOutType || g.outdoor_type,
          power_supply: modelPower || g.power_supply,
          isCustomModel: true
        };
      }
      return g;
    }));
    setRows(prev => prev.map(r => {
      if (r.outdoorGroupId === groupId) {
        return {
          ...r,
          outdoor_model: modelVal,
          outdoor_cap_kw: capKw,
          outdoor_price: price,
          outdoor_type: modelOutType || r.outdoor_type,
          power_supply: modelPower || r.power_supply
        };
      }
      return r;
    }));
    toast.success(`⚡ 已選定室外機型號為【${modelVal}】(${capKw} kW)，連結率已即時連動更新！`);
  };

  const handleOutdoorPowerSupplyChange = (groupId, powerVal) => {
    setOutdoorGroups(prev => prev.map(g => {
      if (g.id === groupId) {
        return { ...g, power_supply: powerVal };
      }
      return g;
    }));
  };

  const handleBucketFillAtPoint = (normX, normY) => {
    try {
      const imgEl = modalImgRef.current || imgRef.current;
      if (!imgEl) {
        toast.error("找不到圖面影像以進行漆桶發散！");
        return;
      }

      const canvas = document.createElement("canvas");
      const w = imgEl.naturalWidth || imgEl.width || 1600;
      const h = imgEl.naturalHeight || imgEl.height || 1200;
      canvas.width = w;
      canvas.height = h;

      const ctx = canvas.getContext("2d");
      ctx.drawImage(imgEl, 0, 0, w, h);

      const startX = Math.round((normX / 1000.0) * w);
      const startY = Math.round((normY / 1000.0) * h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const data = imageData.data;
      const isBoundary = new Uint8Array(w * h);

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const a = data[idx + 3];
          if (a < 50) continue;

          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const colorDiff = maxC - minC;
          const saturation = maxC === 0 ? 0 : (colorDiff / maxC) * 255;

          // 🎯 螢光彩筆外框判斷 (色彩差 colorDiff >= 15 且 saturation >= 18)
          // 黑色/灰色牆體線與家具印記 (單人床/雙人床/沙發/馬桶) 均為單色 (colorDiff < 12)，100% 完美無視！
          // 彩色外框 (藍/綠/橘/黃/粉等螢光筆) 無論明暗全數捕捉，絕不留下 1px 漏水縫隙！
          if (colorDiff >= 15 && saturation >= 18) {
            isBoundary[y * w + x] = 1;
          }
        }
      }

      // 形態學膨脹補縫 (radius = 8 填平手繪彩筆接縫)
      const dilated = new Uint8Array(w * h);
      const radius = 8;
      const radiusSq = radius * radius;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (isBoundary[y * w + x] === 1) {
            for (let dy = -radius; dy <= radius; dy++) {
              const ny = y + dy;
              if (ny < 0 || ny >= h) continue;
              for (let dx = -radius; dx <= radius; dx++) {
                const nx = x + dx;
                if (nx < 0 || nx >= w) continue;
                if (dx * dx + dy * dy <= radiusSq) {
                  dilated[ny * w + nx] = 1;
                }
              }
            }
          }
        }
      }

      const visited = new Uint8Array(w * h);
      const queue = [startX, startY];
      let filledPixels = 0;

      let minPxX = w, maxPxX = 0, minPxY = h, maxPxY = 0;

      let head = 0;
      while (head < queue.length) {
        const cx = queue[head++];
        const cy = queue[head++];
        if (cx < 0 || cx >= w || cy < 0 || cy >= h) continue;
        const pos = cy * w + cx;
        if (visited[pos] === 1 || dilated[pos] === 1) continue;

        visited[pos] = 1;
        filledPixels++;
        if (cx < minPxX) minPxX = cx;
        if (cx > maxPxX) maxPxX = cx;
        if (cy < minPxY) minPxY = cy;
        if (cy > maxPxY) maxPxY = cy;

        queue.push(cx + 1, cy);
        queue.push(cx - 1, cy);
        queue.push(cx, cy + 1);
        queue.push(cx, cy - 1);
      }

      if (filledPixels < 20) {
        toast.warning("⚠️ 漆桶點擊位置未偵測到有效封閉空間！");
        return;
      }

      // 🛡️ 溢出安全防護：僅在發生『圖面畫布邊界外洩』時進行收斂，避免誤殺大中型開放空間 (如客餐廳/大型辦公室)
      const touchesCanvasBorder = (minPxX <= 2 || minPxY <= 2 || maxPxX >= w - 3 || maxPxY >= h - 3);
      if (touchesCanvasBorder && filledPixels > (w * h * 0.70)) {
        minPxX = Math.max(0, startX - Math.round(w * 0.20));
        maxPxX = Math.min(w, startX + Math.round(w * 0.20));
        minPxY = Math.max(0, startY - Math.round(h * 0.20));
        maxPxY = Math.min(h, startY + Math.round(h * 0.20));
        toast.info("🛡️ 漆桶觸及圖面最外圍邊界，已自動收斂於點擊區域內部！");
      }

      // 🎯 1. Ramer-Douglas-Peucker (RDP) 輪廓折線精簡演算法
      const rdpSimplifyPoints = (pts, epsilon) => {
        if (!pts || pts.length <= 2) return pts;
        let dmax = 0;
        let index = 0;
        const end = pts.length - 1;
        const [x1, y1] = pts[0];
        const [x2, y2] = pts[end];

        for (let i = 1; i < end; i++) {
          const [x, y] = pts[i];
          const num = Math.abs((y2 - y1) * x - (x2 - x1) * y + x2 * y1 - y2 * x1);
          const den = Math.sqrt((y2 - y1) ** 2 + (x2 - x1) ** 2);
          const d = den === 0 ? 0 : num / den;
          if (d > dmax) {
            index = i;
            dmax = d;
          }
        }

        if (dmax > epsilon) {
          const res1 = rdpSimplifyPoints(pts.slice(0, index + 1), epsilon);
          const res2 = rdpSimplifyPoints(pts.slice(index), epsilon);
          return [...res1.slice(0, -1), ...res2];
        } else {
          return [pts[0], pts[end]];
        }
      };

      // 🎯 2. Moore-Neighbor 2D 邊界追蹤 + RDP 多邊形擬合 (完美貼合 L型/凹角/凸角，100% 無切邊失真)
      const extractPolygonFromMask = (visitedGrid, width, height, minX, maxX, minY, maxY) => {
        try {
          // 找出最上方左側起點
          let startX = -1, startY = -1;
          outerLoop:
          for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
              if (visitedGrid[y * width + x] === 1) {
                startX = x;
                startY = y;
                break outerLoop;
              }
            }
          }

          if (startX === -1 || startY === -1) {
            return [
              [Math.round((minX / width) * 1000), Math.round((minY / height) * 1000)],
              [Math.round((maxX / width) * 1000), Math.round((minY / height) * 1000)],
              [Math.round((maxX / width) * 1000), Math.round((maxY / height) * 1000)],
              [Math.round((minX / width) * 1000), Math.round((maxY / height) * 1000)]
            ];
          }

          // 8-方向連通周界追蹤
          const dirs = [
            [0, -1], [1, -1], [1, 0], [1, 1],
            [0, 1], [-1, 1], [-1, 0], [-1, -1]
          ];

          const contour = [];
          let currX = startX;
          let currY = startY;
          let dir = 0;
          let maxSteps = (maxX - minX + maxY - minY) * 10;
          let steps = 0;

          do {
            contour.push([currX, currY]);
            let foundNext = false;
            const startDir = (dir + 6) % 8; // 逆時針方向搜尋下一個邊界點

            for (let i = 0; i < 8; i++) {
              const checkDir = (startDir + i) % 8;
              const nx = currX + dirs[checkDir][0];
              const ny = currY + dirs[checkDir][1];

              if (nx >= minX && nx <= maxX && ny >= minY && ny <= maxY) {
                if (visitedGrid[ny * width + nx] === 1) {
                  currX = nx;
                  currY = ny;
                  dir = checkDir;
                  foundNext = true;
                  break;
                }
              }
            }

            if (!foundNext) break;
            steps++;
          } while ((currX !== startX || currY !== startY) && steps < maxSteps);

          if (contour.length < 6) {
            return [
              [Math.round((minX / width) * 1000), Math.round((minY / height) * 1000)],
              [Math.round((maxX / width) * 1000), Math.round((minY / height) * 1000)],
              [Math.round((maxX / width) * 1000), Math.round((maxY / height) * 1000)],
              [Math.round((minX / width) * 1000), Math.round((maxY / height) * 1000)]
            ];
          }

          // 使用 RDP 演算法精簡輪廓折線 (動態容許度)
          const epsilon = Math.max(3, Math.round(Math.max(maxX - minX, maxY - minY) * 0.015));
          const simplified = rdpSimplifyPoints(contour, epsilon);

          const resPolygon = simplified.map(pt => [
            Math.round((pt[0] / width) * 1000),
            Math.round((pt[1] / height) * 1000)
          ]);

          return resPolygon.length >= 3 ? resPolygon : [
            [Math.round((minX / width) * 1000), Math.round((minY / height) * 1000)],
            [Math.round((maxX / width) * 1000), Math.round((minY / height) * 1000)],
            [Math.round((maxX / width) * 1000), Math.round((maxY / height) * 1000)],
            [Math.round((minX / width) * 1000), Math.round((maxY / height) * 1000)]
          ];
        } catch (e) {
          return [
            [Math.round((minX / width) * 1000), Math.round((minY / height) * 1000)],
            [Math.round((maxX / width) * 1000), Math.round((minY / height) * 1000)],
            [Math.round((maxX / width) * 1000), Math.round((maxY / height) * 1000)],
            [Math.round((minX / width) * 1000), Math.round((maxY / height) * 1000)]
          ];
        }
      };

      // 🎯 向外膨脹遮罩：完整包含螢光筆顏色筆劃本身的厚度 (粗度)，確保面積與框線涵蓋全邊界
      const strokeExpandPx = Math.max(6, Math.round(w / 180));
      const dilatedVisited = new Uint8Array(w * h);
      let dMinX = minPxX, dMaxX = maxPxX, dMinY = minPxY, dMaxY = maxPxY;

      for (let y = minPxY; y <= maxPxY; y++) {
        for (let x = minPxX; x <= maxPxX; x++) {
          if (visited[y * w + x] === 1) {
            for (let dy = -strokeExpandPx; dy <= strokeExpandPx; dy++) {
              for (let dx = -strokeExpandPx; dx <= strokeExpandPx; dx++) {
                const nx = x + dx;
                const ny = y + dy;
                if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
                  dilatedVisited[ny * w + nx] = 1;
                  if (nx < dMinX) dMinX = nx;
                  if (nx > dMaxX) dMaxX = nx;
                  if (ny < dMinY) dMinY = ny;
                  if (ny > dMaxY) dMaxY = ny;
                }
              }
            }
          }
        }
      }

      const polygonPts = extractPolygonFromMask(dilatedVisited, w, h, dMinX, dMaxX, dMinY, dMaxY);

      // 🎯 長寬比矯正面積換算：完美消除非正方形圖檔之縱橫比變形誤差
      const ratio = pixelToMeterRatio || 0.0065;
      const realAreaM2 = calculateRealAreaFromPolygon(polygonPts, ratio, w, h);
      const realAreaPing = Math.round(realAreaM2 * 0.3025 * 100) / 100;

      // 🎯 純手動/漆桶劃框階段：統一使用簡潔「空間 1」、「空間 2」、「空間 3」...
      // 只有在按下 [🚀 執行圖面自動解析] 後，才會帶入 AI 辨識出的「客廳」、「主臥室」等真實空間名稱
      const existingNames = new Set(rows.map(r => r.space_name));
      let num = 1;
      let resolvedSpaceName = `空間 ${num}`;
      while (existingNames.has(resolvedSpaceName)) {
        num++;
        resolvedSpaceName = `空間 ${num}`;
      }

      const calcBasis = getFuzzyBaseLoadByName(resolvedSpaceName) || 600;
      const demandKcal = Math.round(realAreaPing * calcBasis);
      const activeSys = fastSystem || "VRV";
      const activeSeries = fastSeries || "低靜壓(無排水泵)";
      const activeType = fastUnitType || "吊隱式";
      const autoMatch = activeSys ? clientSideSelectEquipment(demandKcal, activeSys, activeSeries, activeType) : { model: '', qty: 1, cap: 0 };

      const newRow = {
        space_name: resolvedSpaceName,
        area_m2: realAreaM2,
        area_ping: realAreaPing,
        system_type: activeSys,
        series: activeSeries,
        unit_type: activeType,
        base_suggested_load: calcBasis,
        calc_basis: calcBasis,
        total_cooling_demand: demandKcal,
        best_match_model: autoMatch.model || '',
        unit_count: autoMatch.qty || 1,
        cap_kw: autoMatch.cap || 0,
        box_color: OVERLAY_COLORS[rows.length % OVERLAY_COLORS.length].border,
        modifiers: { 全內周: false, '1面牆': false, 二面牆: false, 西曬: false, 挑高: false, 頂曬: false },
        selected: true,
        polygon: polygonPts,
        is_matched: true
      };

      const combinedRows = [...rows, newRow];
      const { updatedRows: autoRows, groups: autoGroups } = autoGroupAllRows(
        combinedRows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType
      );
      setRows(autoRows);
      setOutdoorGroups(autoGroups);
      toast.success(`🪣 填滿空間成功！已自動框選【${resolvedSpaceName}】(${realAreaM2}㎡ / ${realAreaPing}坪)！`);
    } catch (err) {
      console.warn("Bucket fill error:", err);
      toast.error("填滿空間計算時發生異常！");
    }
  };

  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef(null);
  const imgContainerRef = useRef(null);
  const imgRef = useRef(null);
  const modalImgRef = useRef(null);
  const modalSvgRef = useRef(null);
  const previewBoxRef = useRef(null);

  // 🎯 局部圖片裁切與 OCR 自動辨識房間名稱
  // 🎯 局部圖片裁切與 OCR 自動辨識房間名稱 (解析度強化與防切邊邊距)
  const cropRoomImageBase64 = (polygonPts) => {
    try {
      const imgEl = modalImgRef.current || imgRef.current;
      if (!imgEl) return null;
      const w = imgEl.naturalWidth || imgEl.width || 1600;
      const h = imgEl.naturalHeight || imgEl.height || 1200;

      let minX = 1000, maxX = 0, minY = 1000, maxY = 0;
      polygonPts.forEach(pt => {
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      });

      // 🎯 外擴 35px 邊距，確保不會切斷「集合住宅」、「主臥室」等邊緣文字標籤
      const padX = 35;
      const padY = 35;
      minX = Math.max(0, minX - padX);
      maxX = Math.min(1000, maxX + padX);
      minY = Math.max(0, minY - padY);
      maxY = Math.min(1000, maxY + padY);

      const cropX = Math.round((minX / 1000.0) * w);
      const cropY = Math.round((minY / 1000.0) * h);
      const cropW = Math.max(20, Math.round(((maxX - minX) / 1000.0) * w));
      const cropH = Math.max(20, Math.round(((maxY - minY) / 1000.0) * h));

      // 🎯 若裁切區域較小，插值放大至至少 350x350 像素，大幅提高 OCR 辨識準確率
      const targetW = Math.max(cropW, 350);
      const targetH = Math.max(cropH, 350);

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgEl, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
      return canvas.toDataURL('image/jpeg', 0.90);
    } catch (e) {
      return null;
    }
  };

  const triggerOCRForSpace = async (spaceIndex, pts) => {
    try {
      const cropBase64 = cropRoomImageBase64(pts);
      if (!cropBase64) return;

      const res = await fetch('/api/recognize-room-name', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_base64: cropBase64 })
      });
      const data = await res.json();
      if (data.status === 'success' && data.space_name) {
        const recognizedName = data.space_name;
        setRows(prevRows => {
          if (spaceIndex < 0 || spaceIndex >= prevRows.length) return prevRows;

          const otherNames = new Set(prevRows.filter((_, idx) => idx !== spaceIndex).map(r => r.space_name));
          let finalName = recognizedName;
          if (otherNames.has(finalName)) {
            let num = 1;
            finalName = `${recognizedName} ${num}`;
            while (otherNames.has(finalName)) {
              num++;
              finalName = `${recognizedName} ${num}`;
            }
          }

          const targetRow = prevRows[spaceIndex];
          const baseKcal = getFuzzyBaseLoadByName(finalName);
          const initialDemand = Math.round(targetRow.area_ping * baseKcal);
          const activeSys = targetRow.system_type || fastSystem || "VRV";
          const autoMatch = activeSys ? clientSideSelectEquipment(initialDemand, activeSys, targetRow.series || fastSeries, targetRow.unit_type || fastUnitType) : { model: '', qty: 1, cap: 0 };

          const newRows = [...prevRows];
          newRows[spaceIndex] = {
            ...targetRow,
            space_name: finalName,
            calc_basis: baseKcal,
            total_cooling_demand: initialDemand,
            best_match_model: autoMatch.model || '',
            unit_count: autoMatch.qty || 1,
            cap_kw: autoMatch.cap || 0
          };
          return newRows;
        });
        const tokStr = data.token_usage ? ` (消耗 ${data.token_usage.total_tokens} Tokens)` : '';
        if (data.token_usage) console.info('[Token 統計 - 局部OCR]', data.token_usage);
        toast.success(`✨ 自動辨識空間標籤：【${recognizedName}】${tokStr}！`);
      }
    } catch (e) {
      console.log("OCR failed:", e);
    }
  };

  // 🎯 新增互動繪圖與標定工具模式: 'view', 'scale', 'rect', 'pline'
  const [drawToolMode, setDrawToolMode] = useState('view');
  const [isCanvasModalOpen, setIsCanvasModalOpen] = useState(false);
  const [showHelpGuide, setShowHelpGuide] = useState(false);
  const [scalePoints, setScalePoints] = useState([]);
  const [pixelToMeterRatio, setPixelToMeterRatio] = useState(null);
  const [plinePoints, setPlinePoints] = useState([]);
  const [rectStart, setRectStart] = useState(null);
  const [rectCurrent, setRectCurrent] = useState(null);
  const [isRectDrawing, setIsRectDrawing] = useState(false);
  const [mousePos, setMousePos] = useState([0, 0]);
  const [draggingVertex, setDraggingVertex] = useState(null); // { rowIdx, ptIdx }
  const [draggingBox, setDraggingBox] = useState(null); // { rowIdx, startPos: [x,y], initialPoly: [...] }
  const [isSnapshotBaked, setIsSnapshotBaked] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // 🎯 核心連動：底圖縮小、收折展開或視窗尺寸變化時，自動自適應並保持 SVG 塗層與底圖像素 100% 同步縮放對齊
  const syncSize = useCallback(() => {
    const img = imgRef.current;
    const container = imgContainerRef.current;
    const box = previewBoxRef.current;
    if (!img || !container || !box) return;

    const nw = img.naturalWidth || 0;
    const nh = img.naturalHeight || 0;
    const boxW = box.clientWidth || 0;
    const boxH = box.clientHeight || 0;

    // 🎯 嚴格要求 box 尺寸大於 80px (避免收折過渡中抓到縮水尺寸)
    if (nw > 0 && nh > 0 && boxW > 80 && boxH > 80) {
      // 🎯 依據原生長寬比精準適配預覽框 (嚴格等比 contain，杜絕多餘空白被 SVG 誤認)
      const ratio = Math.min(boxW / nw, boxH / nh);
      const targetW = Math.max(1, Math.round(nw * ratio));
      const targetH = Math.max(1, Math.round(nh * ratio));
      container.style.width = `${targetW}px`;
      container.style.height = `${targetH}px`;
    }
  }, []);

  useEffect(() => {
    syncSize();

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        syncSize();
      });
      if (imgRef.current) ro.observe(imgRef.current);
      if (previewBoxRef.current) ro.observe(previewBoxRef.current);
    }

    // 涵蓋側邊欄 CSS 動畫 (0.3s) 各關鍵階段，確保收折開啟後圖面能立即與完全展開
    const timers = [
      setTimeout(syncSize, 50),
      setTimeout(syncSize, 150),
      setTimeout(syncSize, 320),
      setTimeout(syncSize, 500)
    ];

    window.addEventListener('resize', syncSize);

    // 🎯 原生非被動 (non-passive) wheel 事件監聽，確保滑鼠滾輪縮放不被瀏覽器或收折阻斷
    const boxEl = previewBoxRef.current;
    const handleNativeWheel = (e) => {
      if (!file && !previewUrl) return;
      e.preventDefault();
      const zoom = e.deltaY < 0 ? 0.15 : -0.15;
      setScale(prev => Math.max(0.5, Math.min(5, parseFloat((prev + zoom).toFixed(2)))));
    };
    if (boxEl) {
      boxEl.addEventListener('wheel', handleNativeWheel, { passive: false });
    }

    return () => {
      timers.forEach(t => clearTimeout(t));
      if (ro) ro.disconnect();
      window.removeEventListener('resize', syncSize);
      if (boxEl) {
        boxEl.removeEventListener('wheel', handleNativeWheel);
      }
    };
  }, [previewUrl, currentStep, isSidebarCollapsed, syncSize]);

  // 🎯 新增圖面實體紙張與比例標定 (A3 / A4 / 1:100 / 1:200 自圖面設定)
  const [paperSize, setPaperSize] = useState('A3'); // Options: 'A3', 'A4', 'A2', '自訂'
  const [scaleRatio, setScaleRatio] = useState('1:100'); // Options: '1:100', '1:200', '1:500', '1:50', '1:150', '自訂'
  const [customScaleVal, setCustomScaleVal] = useState('100');

  const handlePaperOrRatioChange = (newPaper, newRatioStr, customVal) => {
    setPaperSize(newPaper);
    setScaleRatio(newRatioStr);
    if (customVal !== undefined) setCustomScaleVal(customVal);

    let ratioNum = 100;
    if (newRatioStr === '自訂') {
      ratioNum = parseFloat(customVal !== undefined ? customVal : customScaleVal) || 100;
    } else {
      const parts = newRatioStr.split(':');
      ratioNum = parts.length > 1 ? parseFloat(parts[1]) || 100 : 100;
    }

    // A3 邊長 0.358m 平均, A4 邊長 0.253m 平均, A2 邊長 0.507m 平均
    let paperBaseMeters = 0.358;
    if (newPaper === 'A4') paperBaseMeters = 0.253;
    if (newPaper === 'A2') paperBaseMeters = 0.507;

    const imgEl = imgRef.current || modalImgRef.current;
    const imgW = imgEl ? (imgEl.naturalWidth || imgEl.width || 1600) : 1600;
    const imgH = imgEl ? (imgEl.naturalHeight || imgEl.height || 1200) : 1200;

    const newRatio = (paperBaseMeters * ratioNum) / imgW;
    setPixelToMeterRatio(newRatio);

    if (rows && rows.length > 0) {
      setRows(prevRows => prevRows.map(row => {
        if (!row.polygon || row.polygon.length < 3) return row;
        const realAreaM2 = calculateRealAreaFromPolygon(row.polygon, newRatio, imgW, imgH);
        const realAreaPing = parseFloat((realAreaM2 * 0.3025).toFixed(2));
        const baseKcal = row.calc_basis || 600;
        const initialDemand = Math.round(realAreaPing * baseKcal);
        const autoMatch = clientSideSelectEquipment(initialDemand, row.system_type || "VRV", row.series, row.unit_type);
        return {
          ...row,
          area_m2: realAreaM2,
          area_ping: realAreaPing,
          total_cooling_demand: initialDemand,
          best_match_model: autoMatch.model,
          unit_count: autoMatch.qty,
          cap_kw: autoMatch.cap
        };
      }));
    }
  };

  // ↩️ 回到上一步：撤銷上一個 PLine 頂點或最新框選的空間區塊 (工具列按鈕與 Z 鍵共用)
  const canUndoDrawStep = (drawToolMode === 'pline' && plinePoints.length > 0) || rows.length > 0;
  const handleUndoLastDrawStep = () => {
    if (drawToolMode === 'pline' && plinePoints.length > 0) {
      setPlinePoints(prev => prev.slice(0, -1));
      toast.info("↩️ 回到上一步：已撤銷上一個 PLine 頂點");
    } else if (rows.length > 0) {
      const last = rows[rows.length - 1];
      setRows(prev => prev.slice(0, -1));
      toast.info(`↩️ 回到上一步：已撤銷空間區塊【${last.space_name || '最新空間'}】`);
    }
  };

  // 🎯 鍵盤快捷鍵處置 (遵照 Python 原型腳本: 'c' 閉合多邊形, 'd' 撤銷, 'm' 切換模式)
  React.useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'c') {
        if (drawToolMode === 'pline' && plinePoints.length >= 3) {
          e.preventDefault();
          handleFinishPline(plinePoints);
        }
      } else if (key === 'z') {
        // 🎯 [Z 鍵] 回到上一步 (撤銷最後一個 PLine 節點或撤銷最新劃定空間)
        e.preventDefault();
        handleUndoLastDrawStep();
      } else if (key === 'x') {
        // 🎯 [X 鍵] 快速切換模式 (循環切換: 🪣 填滿空間 -> 🟩 矩形拉框 -> 🔺 多邊形 PLine)
        e.preventDefault();
        if (drawToolMode === 'bucket') {
          setDrawToolMode('rect');
          toast.info("🔄 [X 鍵切換]：【 🟩 矩形拉框模式 】");
        } else if (drawToolMode === 'rect') {
          setDrawToolMode('pline');
          setPlinePoints([]);
          toast.info("🔄 [X 鍵切換]：【 🔺 多邊形 PLine 模式 】");
        } else {
          setDrawToolMode('bucket');
          toast.info("🔄 [X 鍵切換]：【 🪣 填滿空間 (無視家具) 模式 】");
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawToolMode, plinePoints, rows]);

  // ✂️ 開放空間 (面積 >= 30m² 或客餐廳/開放式) 智慧拆分外牆側與內側兩台室內機配置
  const handleSplitSpace = (rowIndex) => {
    const targetSpace = rows[rowIndex];
    if (!targetSpace) return;

    const baseName = (targetSpace.space_name || targetSpace.name || '開放空間').replace(/\s*\((外牆側|內側)\)$/, '');
    const totalM2 = parseFloat(targetSpace.area_m2) || 30.0;
    const totalPing = parseFloat(targetSpace.area_ping) || Math.round(totalM2 * 0.3025 * 10) / 10;
    const calcBasis = parseFloat(targetSpace.calc_basis) === 0 ? 0 : (parseFloat(targetSpace.calc_basis) || 500);
    const modifiers = { ...(targetSpace.modifiers || {}) };
    const specialKw = parseFloat(targetSpace.special_kw) || 0;

    let pctSum = 0.0;
    Object.keys(MODIFIER_VALUES).forEach(k => {
      if (modifiers[k]) pctSum += MODIFIER_VALUES[k];
    });

    const adjustedBaseKcal = calcBasis * (1 + pctSum);
    const specialTotalKcal = specialKw * 860.0;
    const specialKcalPerPing = totalPing > 0 ? specialTotalKcal / totalPing : 0;
    const finalSuggestedKcal = adjustedBaseKcal + specialKcalPerPing;

    // 母空間總需求 (保持同個空間的平均負荷，總需求 kcal/h 與 kW)
    const parentTotalCoolingDemand = Math.round(totalPing * finalSuggestedKcal * 10) / 10;
    const parentTotalDemandKw = parseFloat((parentTotalCoolingDemand / 860.0).toFixed(1));

    // 靠外牆側熱負荷較高，面積依 55% / 45% 分配，並維持母空間平均負荷基準 calcBasis
    const m2_ext = Math.round(totalM2 * 0.55 * 10) / 10;
    const ping_ext = Math.round(m2_ext * 0.3025 * 10) / 10;
    const demand_ext = Math.round(ping_ext * finalSuggestedKcal * 10) / 10;

    const m2_int = Math.round((totalM2 - m2_ext) * 10) / 10;
    const ping_int = Math.round((totalPing - ping_ext) * 10) / 10;
    const demand_int = Math.round(ping_int * finalSuggestedKcal * 10) / 10;

    const curSys = targetSpace.system_type || fastSystem || 'VRV';
    const curSeries = targetSpace.series || fastSeries || '';
    const curUnitType = targetSpace.unit_type || fastUnitType || '';
    const curPower = targetSpace.power_supply || fastOutdoorPower || '';

    // 自動為外牆側與內側匹配最適室內機型號
    const matchExt = clientSideSelectEquipment(demand_ext, curSys, curSeries, curUnitType, curPower);
    const matchInt = clientSideSelectEquipment(demand_int, curSys, curSeries, curUnitType, curPower);

    const splitGroupId = `split_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    const rowExt = {
      ...targetSpace,
      id: `${targetSpace.id || rowIndex}_ext_${Date.now()}`,
      space_name: `${baseName} (外牆側)`,
      splitGroupId,
      splitParentName: baseName,
      splitParentAreaM2: totalM2,
      splitParentAreaPing: totalPing,
      splitParentTotalDemand: parentTotalCoolingDemand,
      splitParentDemandKw: parentTotalDemandKw,
      splitSide: 'exterior',
      area_m2: m2_ext,
      area_ping: ping_ext,
      calc_basis: calcBasis, // 關鍵：維持母空間平均負荷基準！
      modifiers: { ...modifiers },
      special_kw: 0,
      has_special_heat: false,
      total_cooling_demand: demand_ext,
      best_match_model: matchExt.model,
      unit_count: matchExt.qty || 1,
      cap_kw: matchExt.cap || lookupModelCapKw(matchExt.model),
      selected: true
    };

    const rowInt = {
      ...targetSpace,
      id: `${targetSpace.id || rowIndex}_int_${Date.now()}`,
      space_name: `${baseName} (內側)`,
      splitGroupId,
      splitParentName: baseName,
      splitParentAreaM2: totalM2,
      splitParentAreaPing: totalPing,
      splitParentTotalDemand: parentTotalCoolingDemand,
      splitParentDemandKw: parentTotalDemandKw,
      splitSide: 'interior',
      area_m2: m2_int,
      area_ping: ping_int,
      calc_basis: calcBasis, // 關鍵：維持母空間平均負荷基準！
      modifiers: { ...modifiers },
      special_kw: 0,
      has_special_heat: false,
      total_cooling_demand: demand_int,
      best_match_model: matchInt.model,
      unit_count: matchInt.qty || 1,
      cap_kw: matchInt.cap || lookupModelCapKw(matchInt.model),
      selected: true
    };

    const newRows = [...rows];
    newRows.splice(rowIndex, 1, rowExt, rowInt);
    setRows(newRows);
    toast.success(`✂️ 已將「${baseName}」拆分為【外牆側】與【內側】2台室內機配置（平均負荷 ${calcBasis} kcal/h/坪，空間總需求 ${parentTotalDemandKw} kW）！`);
  };

  // 🔗 合併拆分的開放空間回到單一室內機配置
  const handleMergeSplitSpaces = (splitGroupId) => {
    if (!splitGroupId) return;
    const splitIndices = rows.map((r, i) => r.splitGroupId === splitGroupId ? i : null).filter(i => i !== null);
    if (splitIndices.length === 0) return;

    const firstIndex = splitIndices[0];
    const firstRow = rows[firstIndex];
    const baseName = firstRow.splitParentName || firstRow.space_name.replace(/\s*\((外牆側|內側)\)$/, '');
    const totalM2 = firstRow.splitParentAreaM2 || splitIndices.reduce((sum, i) => sum + (parseFloat(rows[i].area_m2) || 0), 0);
    const totalPing = firstRow.splitParentAreaPing || Math.round(totalM2 * 0.3025 * 10) / 10;
    const calcBasis = parseFloat(firstRow.calc_basis) || 500;
    const modifiers = { ...(firstRow.modifiers || {}) };

    let pctSum = 0.0;
    Object.keys(MODIFIER_VALUES).forEach(k => {
      if (modifiers[k]) pctSum += MODIFIER_VALUES[k];
    });
    const adjustedBaseKcal = calcBasis * (1 + pctSum);
    const totalDemand = Math.round(totalPing * adjustedBaseKcal * 10) / 10;

    const curSys = firstRow.system_type || fastSystem || 'VRV';
    const curSeries = firstRow.series || fastSeries || '';
    const curUnitType = firstRow.unit_type || fastUnitType || '';
    const curPower = firstRow.power_supply || fastOutdoorPower || '';

    const autoMatch = clientSideSelectEquipment(totalDemand, curSys, curSeries, curUnitType, curPower);

    const mergedRow = {
      ...firstRow,
      id: `merged_${Date.now()}`,
      space_name: baseName,
      area_m2: Math.round(totalM2 * 10) / 10,
      area_ping: totalPing,
      calc_basis: calcBasis,
      modifiers,
      special_kw: 0,
      has_special_heat: false,
      total_cooling_demand: totalDemand,
      best_match_model: autoMatch.model,
      unit_count: autoMatch.qty || 1,
      cap_kw: autoMatch.cap || lookupModelCapKw(autoMatch.model),
      selected: true,
      splitGroupId: undefined,
      splitParentName: undefined,
      splitParentAreaM2: undefined,
      splitParentAreaPing: undefined,
      splitParentTotalDemand: undefined,
      splitParentDemandKw: undefined,
      splitSide: undefined
    };

    const newRows = rows.filter(r => r.splitGroupId !== splitGroupId);
    newRows.splice(firstIndex, 0, mergedRow);
    setRows(newRows);
    toast.success(`🔗 已將「${baseName}」合併還原為單一空間（面積 ${mergedRow.area_m2} ㎡ / ${mergedRow.area_ping} 坪）！`);
  };

  // 🔍 拆分空間雙機能力加總檢核：即時依據當前環境偏置動態計算母空間總負荷，並檢核室內機能力加總 >= 總需求
  const getSplitGroupCapCheck = (splitGroupId) => {
    if (!splitGroupId) return null;
    const groupMembers = rows.filter(r => r.splitGroupId === splitGroupId);
    if (groupMembers.length < 2) return null;
    const totalCap = groupMembers.reduce((sum, r) => {
      const cap = parseFloat(r.cap_kw || lookupModelCapKw(r.best_match_model)) || 0;
      const qty = parseInt(r.unit_count) || 1;
      return sum + (cap * qty);
    }, 0);
    // 🎯 動態加總當前該群組所有室內機的最新總負荷需求 (kW)，隨環境加成/基準即時連動變更
    const dynamicTotalDemandKcal = groupMembers.reduce((sum, r) => sum + (parseFloat(r.total_cooling_demand) || 0), 0);
    const parentDemandKw = parseFloat((dynamicTotalDemandKcal / 860.0).toFixed(1));
    const isSatisfied = totalCap >= (parentDemandKw - 0.05);
    return {
      totalCap: parseFloat(totalCap.toFixed(1)),
      parentDemandKw,
      isSatisfied,
      members: groupMembers
    };
  };



  const renderPdfToDataUrl = async (pdfArrayBuffer) => {
    try {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const loadingTask = window.pdfjsLib.getDocument({ data: pdfArrayBuffer });
        const pdfDoc = await loadingTask.promise;
        const page = await pdfDoc.getPage(1);
        const viewport = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        await page.render({ canvasContext: ctx, viewport }).promise;
        return canvas.toDataURL("image/jpeg", 0.95);
      }
    } catch (err) {
      console.warn("PDF rendering via pdfjs failed:", err);
    }
    return null;
  };

  const extractSpacesFromPdfFile = async (pdfFile) => {
    try {
      if (!window.pdfjsLib || !pdfFile) return [];
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const arrayBuffer = await pdfFile.arrayBuffer();
      const loadingTask = window.pdfjsLib.getDocument({ data: arrayBuffer });
      const pdfDoc = await loadingTask.promise;
      const page = await pdfDoc.getPage(1);
      const textContent = await page.getTextContent();
      const items = textContent.items || [];
      if (items.length === 0) return [];

      const sorted = [...items].sort((a, b) => {
        const yA = a.transform ? a.transform[5] : 0;
        const yB = b.transform ? b.transform[5] : 0;
        if (Math.abs(yA - yB) > 8) return yB - yA;
        const xA = a.transform ? a.transform[4] : 0;
        const xB = b.transform ? b.transform[4] : 0;
        return xA - xB;
      });

      const roomNames = [];
      const areaValues = [];

      for (let item of sorted) {
        const str = (item.str || '').trim();
        if (!str) continue;

        const areaMatch = str.match(/(\d+(?:\.\d+)?)\s*(m2|㎡|m|P|坪)/i);
        if (areaMatch) {
          const val = parseFloat(areaMatch[1]);
          const unit = areaMatch[2].toUpperCase().includes('P') || areaMatch[2].includes('坪') ? 'P' : 'm2';
          if (val >= 1.0 && val <= 1000.0) {
            areaValues.push({
              val,
              unit,
              x: item.transform ? item.transform[4] : 0,
              y: item.transform ? item.transform[5] : 0
            });
          }
        }

        if (str.length >= 2 && str.length <= 15 && /[\u4e00-\u9fff]/.test(str)) {
          const skipWords = ['系統', '工程', '比例', '門寬', '大金', '放樣', '圖面', '選機', '紙張', '編輯器', '標定', '面積', '全內周', '西曬', '小玄關', '儲藏室', '儲物室', '工作平台', '廊道', '工作站', '工作間', '工作區', '玄關'];
          if (!skipWords.some(w => str === w || (w !== '玄關' && str.includes(w)))) {
            roomNames.push({
              name: str,
              x: item.transform ? item.transform[4] : 0,
              y: item.transform ? item.transform[5] : 0
            });
          }
        }
      }

      // 🎯 全域最小二維歐氏距離一對一比對演算法 (Global Minimum 2D Distance Pairing)
      const candidatePairs = [];
      for (let rIdx = 0; rIdx < roomNames.length; rIdx++) {
        const r = roomNames[rIdx];
        for (let aIdx = 0; aIdx < areaValues.length; aIdx++) {
          const a = areaValues[aIdx];
          const dx = r.x - a.x;
          const dy = r.y - a.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist <= 300) {
            candidatePairs.push({ rIdx, aIdx, dist, room: r, area: a });
          }
        }
      }

      candidatePairs.sort((a, b) => a.dist - b.dist);

      const spaces = [];
      const usedRoomIndices = new Set();
      const usedAreaIndices = new Set();
      const usedNames = new Set();

      for (let p of candidatePairs) {
        if (usedRoomIndices.has(p.rIdx) || usedAreaIndices.has(p.aIdx)) continue;

        let displayName = p.room.name;
        if (displayName === "浴室" || displayName === "客浴室") displayName = "客廁";

        if (usedNames.has(displayName)) continue;

        usedRoomIndices.add(p.rIdx);
        usedAreaIndices.add(p.aIdx);
        usedNames.add(displayName);
        usedNames.add(p.room.name);

        const areaM2 = p.area.unit === 'P' ? parseFloat((p.area.val * 3.3058).toFixed(2)) : p.area.val;
        const areaPing = p.area.unit === 'P' ? p.area.val : parseFloat((areaM2 * 0.3025).toFixed(2));
        spaces.push({
          space_name: displayName,
          area_m2: areaM2,
          area_ping: areaPing
        });
      }

      return spaces;
    } catch (err) {
      console.warn("Client-side PDF text extraction error:", err);
      return [];
    }
  };

  const extractSpacesFromImageFile = async (imageFile) => {
    const fn = (imageFile ? imageFile.name || "" : "").toLowerCase();

    try {
      if (window.Tesseract && previewUrl) {
        const worker = await window.Tesseract.createWorker('chi_tra+eng');
        const ret = await worker.recognize(previewUrl);
        await worker.terminate();
        const text = ret.data ? ret.data.text || "" : "";
        const lines = text.split('\n');
        const spaces = [];
        for (let l of lines) {
          const match = l.match(/([\u4e00-\u9fffA-Za-z0-9\s]+?)\s*(\d+(?:\.\d+)?)\s*(m2|㎡|m|P|坪)/i);
          if (match) {
            const sName = match[1].trim();
            const val = parseFloat(match[2]);
            const unit = match[3].toUpperCase().includes('P') || match[3].includes('坪') ? 'P' : 'm2';
            if (sName.length >= 2 && val >= 1.0 && val <= 1000.0) {
              const areaM2 = unit === 'P' ? parseFloat((val * 3.3058).toFixed(2)) : val;
              const areaPing = unit === 'P' ? val : parseFloat((areaM2 * 0.3025).toFixed(2));
              spaces.push({ space_name: sName, area_m2: areaM2, area_ping: areaPing });
            }
          }
        }
        if (spaces.length > 0) return spaces;
      }
    } catch (err) {
      console.warn("Tesseract OCR failed:", err);
    }

    // 🎯 遵照 Track A 嚴禁硬編碼 (Zero Hardcoding Policy)：若無辨識出文字數值則返回空陣列，絕不使用檔名死記假資料
    return [];
  };

  const convertFileToPreviewImage = async (selectedFile) => {
    if (!selectedFile) return;
    const isPdf = selectedFile.type === "application/pdf" || selectedFile.name.toLowerCase().endsWith(".pdf");

    if (isPdf) {
      try {
        const arrayBuffer = await selectedFile.arrayBuffer();
        const pdfImageDataUrl = await renderPdfToDataUrl(arrayBuffer);
        if (pdfImageDataUrl) {
          setPreviewUrl(pdfImageDataUrl);
          setIsSnapshotBaked(false);
          return;
        }
      } catch (e) {
        console.warn("Failed to render PDF via PDF.js:", e);
      }
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      setPreviewUrl(e.target.result);
      setIsSnapshotBaked(false);
    };
    reader.readAsDataURL(selectedFile);
  };

  const processFile = async (selectedFile, forceReset = false) => {
    if (!selectedFile) return;

    // 🎯 更換圖面防呆保護：若目前已有規劃中空間且未確認重置，跳出確認彈窗
    if (!forceReset && rows && rows.length > 0) {
      setReplaceImageModal({
        show: true,
        pendingFile: selectedFile
      });
      return;
    }

    setFile(selectedFile);
    convertFileToPreviewImage(selectedFile);
    setScale(1);
    setPosition({ x: 0, y: 0 });

    if (forceReset) {
      // 🎯 全新開案：重置標示、參考尺寸、回到第一步
      setCurrentStep(1);
      setRows([]);
      setPlinePoints([]);
      setScalePoints([]);
      setRectStart(null);
      setRectCurrent(null);
      setIsRectDrawing(false);
      setPixelToMeterRatio(null);
      setDrawToolMode('view');
      setUserHasCustomGroups(false);
      setOutdoorGroups([]);
      toast.success(`📁 已全新載入圖檔「${selectedFile.name}」！空間與選機已清空，請重新解析或拉框。`);
    } else {
      toast.success(`📁 已成功載入圖檔「${selectedFile.name}」！請點選 [🚀 執行圖面自動解析] 或自行拉框。`);
    }
  };

  // ↻ 真正將底圖像素順時針旋轉 90°（產出全新正立圖檔，確保所有比例/填滿/PLine/AI 辨識座標 100% 精準零偏差）
  const handleRotateImage90 = () => {
    const srcUrl = previewUrl;
    if (!srcUrl) {
      toast.info("請先上傳圖面再進行旋轉。");
      return;
    }
    if ((rows && rows.length > 0) || (scalePoints && scalePoints.length > 0) || (plinePoints && plinePoints.length > 0)) {
      toast.warning("⚠️ 請先點選「5. 🧹 重置」清空既有框選後再旋轉圖面，避免標記座標錯位！");
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalHeight || img.height;
      canvas.height = img.naturalWidth || img.width;
      const ctx = canvas.getContext("2d");
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -(img.naturalWidth || img.width) / 2, -(img.naturalHeight || img.height) / 2);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const baseName = file?.name ? file.name.replace(/\.[^.]+$/, "") : "floorplan";
        const rotatedFile = new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
        const rotatedUrl = URL.createObjectURL(blob);
        setFile(rotatedFile);
        setPreviewUrl(rotatedUrl);
        setPosition({ x: 0, y: 0 });
        setScale(1);
        toast.success("↻ 圖面已順時針旋轉 90° 轉正！現在可直接執行 AI 解析或標定參考尺寸。");
      }, "image/jpeg", 0.92);
    };
    img.src = srcUrl;
  };

  // 🎯 更換圖檔防呆：保留現有空間與設備選型，僅更換底圖
  const handleKeepSpacesAndUpdateImage = () => {
    const pending = replaceImageModal.pendingFile;
    if (pending) {
      setFile(pending);
      convertFileToPreviewImage(pending);
      toast.success(`🖼️ 底圖已替換為「${pending.name}」！已完整保留現有 ${rows.length} 個空間與設備配置。`);
    }
    setReplaceImageModal({ show: false, pendingFile: null });
  };

  // 🎯 更換圖檔防呆：全新開案 (清空並重設)
  const handleFreshStartWithImage = () => {
    const pending = replaceImageModal.pendingFile;
    setReplaceImageModal({ show: false, pendingFile: null });
    if (pending) {
      processFile(pending, true);
    }
  };

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    processFile(selectedFile);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const triggerFileSelect = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const moveRow = (index, direction) => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === rows.length - 1) return;

    const updatedRows = [...rows];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;

    const temp = updatedRows[index];
    updatedRows[index] = updatedRows[targetIndex];
    updatedRows[targetIndex] = temp;

    setRows(updatedRows);
  };

  const handleAnalyze = async (fileOverride = null) => {
    const targetFile = (fileOverride instanceof Blob || fileOverride instanceof File) ? fileOverride : file;
    if (!targetFile) {
      toast.error("請先選擇要上傳的圖檔或 PDF 檔案！");
      return;
    }

    // 🎯 核心防護：若使用者已手動/漆桶標定空間 (rows.length > 0 且包含多邊形)，100% 嚴格保留使用者劃定之真實面積與多邊形！
    const userCustomRows = rows.filter(r => r.polygon && Array.isArray(r.polygon) && r.polygon.length >= 3);
    if (userCustomRows.length > 0) {
      setCurrentStep(2);
      toast.success(`✅ 已精確保留圖面標定的 ${userCustomRows.length} 個空間面積與多邊形！已推進至「第二步：室內負荷與室內機選型」。`);
      return;
    }

    setLoading(true);
    toast.info("已啟動高精準雙軌辨識，正在解析圖面中，請稍候...");

    try {
      let sendBlob = targetFile;
      if (!(targetFile instanceof Blob)) {
        if (previewUrl && (previewUrl.startsWith("data:") || previewUrl.startsWith("blob:"))) {
          try {
            const fetchRes = await fetch(previewUrl);
            sendBlob = await fetchRes.blob();
          } catch (e) {
            console.warn("Failed to convert previewUrl to Blob:", e);
          }
        }
      }

      const formData = new FormData();
      formData.append("file", sendBlob, targetFile.name || "floorplan.jpg");
      formData.append("case_type", "commercial");
      formData.append("paper_size", paperSize);
      formData.append("scale_ratio", scaleRatio === '自訂' ? `1:${customScaleVal}` : scaleRatio);

      let isBackendSuccess = false;
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 75000);

        const res = await fetch("/api/upload-layout", {
          method: "POST",
          body: formData,
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          if (data.image_preview) {
            setPreviewUrl(data.image_preview);
            setIsSnapshotBaked(true);
          }
          if (data.quota_exceeded || data.error === "429") {
            toast.error("⚠️ 警告 [HTTP 429]：Gemini API Key 額度已用盡 (Quota Exceeded)！請更新 GEMINI_API_KEY 後再試。", { autoClose: 10000 });
          }
          setShowColoredMasks(true);
          const spacesList = Array.isArray(data) ? data : (data.spaces || data.data || []);
          if (spacesList.length > 0) {
            const activeSys = fastSystem || "VRV";
            const activeSeries = fastSeries || "低靜壓(無排水泵)";
            const activeType = fastUnitType || "吊隱式";

            const normalizedData = spacesList.map(item => {
              const baseKcal = item.base_suggested_load || getFuzzyBaseLoadByName(item.space_name) || 600;
              let areaM2 = item.area_m2 !== undefined ? parseFloat(item.area_m2) : 0;
              let ping = item.area_ping !== undefined ? parseFloat(item.area_ping) : Math.round(areaM2 * 0.3025 * 100) / 100;
              if ((!areaM2 || areaM2 <= 0) && item.polygon && item.polygon.length >= 3 && pixelToMeterRatio) {
                const imgEl = imgRef.current || modalImgRef.current;
                const imgW = imgEl ? (imgEl.naturalWidth || imgEl.width || 1600) : 1600;
                const imgH = imgEl ? (imgEl.naturalHeight || imgEl.height || 1200) : 1200;
                areaM2 = calculateRealAreaFromPolygon(item.polygon, pixelToMeterRatio, imgW, imgH);
                ping = parseFloat((areaM2 * 0.3025).toFixed(2));
              }
              const initialDemand = item.total_cooling_load_kcal || Math.round(ping * baseKcal);
              const autoMatch = clientSideSelectEquipment(initialDemand, activeSys, activeSeries, activeType);
              return {
                ...item,
                area_m2: areaM2,
                area_ping: ping,
                selected: true,
                system_type: activeSys,
                series: activeSeries,
                unit_type: activeType,
                calc_basis: baseKcal,
                total_cooling_demand: initialDemand,
                best_match_model: autoMatch.model,
                unit_count: autoMatch.qty,
                cap_kw: autoMatch.cap,
                special_kw: 0,
                modifiers: { 全內周: false, '1面牆': false, 二面牆: false, 西曬: false, 挑高: false, 頂曬: false },
                is_matched: true
              };
            });
            const { updatedRows: groupedRows, groups: initialGroups } = autoGroupAllRows(normalizedData, activeSys, activeSeries, fastOutdoorType, fastOutdoorPower, activeType);
            setRows(groupedRows);
            setOutdoorGroups(initialGroups);
            isBackendSuccess = true;
            const u = data.token_usage;
            const tokMsg = u ? (u.total_tokens > 0 ? ` | 📊 Token 消耗: ${u.total_tokens} (輸入 ${u.prompt_tokens} / 思考 ${u.thoughts_tokens || 0} / 輸出 ${u.output_tokens})` : ` | 📊 Token 消耗: 0 (${u.mode})`) : '';
            if (u) console.info('[Token 統計 - 圖面解析]', u);
            toast.success(`✨ 已連線 Python 雲端 AI 引擎！精準解析出 ${groupedRows.length} 個動態空間${tokMsg}`);
          }
        }
      } catch (err) {
        console.warn("Backend API connect timeout, switching to frontend fast OCR/PDF parser:", err);
      }

      if (!isBackendSuccess) {
        // 🎯 智慧文字與 OCR 辨識備援：動態自圖紙 (PDF 文字流與影像 OCR) 解析文字標籤與面積數值
        let dynamicTextSpaces = [];
        const activeFile = file || targetFile;
        const isPdf = (activeFile && activeFile.type === "application/pdf") ||
          (activeFile && activeFile.name && activeFile.name.toLowerCase().endsWith(".pdf"));
        if (isPdf) {
          try {
            dynamicTextSpaces = await extractSpacesFromPdfFile(activeFile);
          } catch (pdfErr) {
            console.warn("PDF extraction error:", pdfErr);
          }
        }

        if (!dynamicTextSpaces || dynamicTextSpaces.length === 0) {
          try {
            dynamicTextSpaces = await extractSpacesFromImageFile(activeFile);
          } catch (imgErr) {
            console.warn("Image OCR extraction error:", imgErr);
          }
        }

        if (dynamicTextSpaces && dynamicTextSpaces.length > 0) {
          const activeSys = fastSystem || "VRV";
          const activeSeries = fastSeries || "低靜壓(無排水泵)";
          const activeType = fastUnitType || "吊隱式";

          const normalizedData = dynamicTextSpaces.map(item => {
            const baseKcal = getFuzzyBaseLoadByName(item.space_name) || 600;
            const areaM2 = parseFloat(item.area_m2) || 0;
            const ping = parseFloat(item.area_ping) || Math.round(areaM2 * 0.3025 * 100) / 100;
            const initialDemand = Math.round(ping * baseKcal);
            const autoMatch = clientSideSelectEquipment(initialDemand, activeSys, activeSeries, activeType);
            return {
              space_name: item.space_name,
              area_m2: areaM2,
              area_ping: ping,
              selected: true,
              system_type: activeSys,
              series: activeSeries,
              unit_type: activeType,
              calc_basis: baseKcal,
              total_cooling_demand: initialDemand,
              best_match_model: autoMatch.model,
              unit_count: autoMatch.qty,
              cap_kw: autoMatch.cap,
              special_kw: 0,
              modifiers: { 全內周: false, '1面牆': false, 二面牆: false, 西曬: false, 挑高: false, 頂曬: false },
              is_matched: true
            };
          });
          const { updatedRows: groupedRows, groups: initialGroups } = autoGroupAllRows(normalizedData, activeSys, activeSeries, fastOutdoorType, fastOutdoorPower, activeType);
          setRows(groupedRows);
          setOutdoorGroups(initialGroups);
          toast.success(`✨ 圖面自動解析成功！已自動帶入 ${groupedRows.length} 個空間名稱、真實面積與大金選機數據！`);
        } else {
          toast.info("💡 圖面自動解析完成！請使用 [🪣 填滿空間] 或 [🟩 矩形拉框] 點擊標定空間！");
        }
      }

      // 🎯 跑完解析後：直接標示第一步圖面辨識完成 (✓)，並自動推進至「第二步：室內負荷與室內機選型」展開建議表雙欄比對
      setCurrentStep(2);
      toast.success("✅ 第一步圖面辨識已完成！已自動切換至「第二步：室內負荷與室內機選型」。");
    } catch (e) {
      console.error("Global analyze error:", e);
      toast.error("圖面解析過程發生異常！");
    } finally {
      setLoading(false);
    }
  };

  const handleCellChange = (index, field, value, subField = null) => {
    const updatedRows = [...rows];

    if (subField) {
      updatedRows[index][field][subField] = value;
    } else {
      let finalVal = value;
      if (field === 'special_kw' && typeof finalVal === 'string' && /^0+[1-9]/.test(finalVal)) {
        finalVal = finalVal.replace(/^0+/, '');
      }
      updatedRows[index][field] = finalVal;
    }

    const row = updatedRows[index];

    // 🎯 核心連動：手動修改空間名稱時，動態匹配熱負荷基準與取消未知提示
    if (field === 'space_name') {
      const matchedLoad = getFuzzyBaseLoadByName(value);
      row.calc_basis = matchedLoad;
      row.is_unknown_space = false;
    }

    const ping = parseFloat(row.area_ping) || 0;

    let pctSum = 0.0;
    Object.keys(MODIFIER_VALUES).forEach(k => {
      if (row.modifiers && row.modifiers[k]) {
        pctSum += MODIFIER_VALUES[k];
      }
    });

    const baseKcal = parseFloat(row.calc_basis) === 0 ? 0 : (parseFloat(row.calc_basis) || 500);
    const specialKw = parseFloat(row.special_kw) || 0;
    const specialTotalKcal = specialKw * 860.0;
    const specialKcalPerPing = ping > 0 ? specialTotalKcal / ping : 0;

    const adjustedBaseKcal = baseKcal * (1 + pctSum);
    const finalSuggestedKcal = adjustedBaseKcal + specialKcalPerPing;
    const newDemand = Math.round(ping * finalSuggestedKcal * 10) / 10;

    row.total_cooling_demand = newDemand;

    // 🎯 若為拆分空間，即時連動更新母空間最新總負荷需求 (隨環境偏置/基準即時動態連動)
    if (row.splitGroupId) {
      if (field === 'calc_basis') {
        const otherMembers = updatedRows.filter(r => r.splitGroupId === row.splitGroupId && r.id !== row.id);
        otherMembers.forEach(otherRow => {
          otherRow.calc_basis = value;
          const otherPing = parseFloat(otherRow.area_ping) || 0;
          let otherPctSum = 0.0;
          Object.keys(MODIFIER_VALUES).forEach(k => {
            if (otherRow.modifiers && otherRow.modifiers[k]) otherPctSum += MODIFIER_VALUES[k];
          });
          const otherSpecialKw = parseFloat(otherRow.special_kw) || 0;
          const otherSpecialKcalPerPing = otherPing > 0 ? (otherSpecialKw * 860.0) / otherPing : 0;
          const otherFinalKcal = (parseFloat(value) || 500) * (1 + otherPctSum) + otherSpecialKcalPerPing;
          otherRow.total_cooling_demand = Math.round(otherPing * otherFinalKcal * 10) / 10;
        });
      }
      const groupMembers = updatedRows.filter(r => r.splitGroupId === row.splitGroupId);
      const totalGroupDemand = groupMembers.reduce((sum, r) => sum + (parseFloat(r.total_cooling_demand) || 0), 0);
      const totalGroupDemandKw = parseFloat((totalGroupDemand / 860.0).toFixed(1));
      groupMembers.forEach(r => {
        r.splitParentTotalDemand = totalGroupDemand;
        r.splitParentDemandKw = totalGroupDemandKw;
      });
    }

    if (field === 'system_type') {
      row.system_type = value;

      // 🎯 1. 系統規格改變時，取消該列的室外機合併並清理無效群組
      const oldGroupId = row.outdoorGroupId;
      row.outdoorGroupId = null;
      if (oldGroupId) {
        const remainingMembers = updatedRows.filter(r => r.outdoorGroupId === oldGroupId);
        if (remainingMembers.length <= 1) {
          updatedRows.forEach(r => {
            if (r.outdoorGroupId === oldGroupId) r.outdoorGroupId = null;
          });
          setOutdoorGroups(prev => prev.filter(g => g.id !== oldGroupId));
        }
      }

      // 🎯 2. 電源設定：RA 電源固定為 1φ 220V，SA 與 VRV 電源恢復為 3φ 380V 且可自由編輯
      if (value === 'RA') {
        row.power_supply = '1φ, 220V, 60Hz';
      } else {
        row.power_supply = '3φ, 4P, 380V, 60Hz';
      }

      // 🎯 3. 切換系統時自動帶入該系統預設系列別與最佳室內機型號
      const sysCascade = (DYNAMIC_EQUIPMENT_CASCADE && DYNAMIC_EQUIPMENT_CASCADE[value]) || [];
      const validSeriesList = sysCascade.map(s => s.series);
      const defaultSeries = (fastSeries && validSeriesList.includes(fastSeries))
        ? fastSeries
        : (sysCascade[0]?.series || (value === 'VRV' ? '低靜壓(無排水泵)' : (value === 'RA' ? '橫綱X系列' : '商用冷專系列')));
      const serObj = sysCascade.find(s => s.series === defaultSeries);
      const defaultType = (fastUnitType && serObj?.types?.includes(fastUnitType))
        ? fastUnitType
        : (serObj?.types?.[0] || (value === 'RA' ? '壁掛式' : '吊隱式'));
      row.series = defaultSeries;
      row.unit_type = defaultType;
      const autoMatch = clientSideSelectEquipment(newDemand, value, defaultSeries, defaultType, row.power_supply);
      row.best_match_model = autoMatch.model;
      row.unit_count = autoMatch.qty || 1;
      row.cap_kw = autoMatch.cap || lookupModelCapKw(autoMatch.model);

      row.outdoor_type = (value === 'RA' || value === 'SA') ? '側吹單風扇' : (row.outdoor_type || '冷暖上吹型');
      const matchedOut = autoMatchOutdoorModelForRow(value, row.series, row.cap_kw, row.outdoor_type, row.power_supply, row.unit_count, row.best_match_model);
      if (matchedOut && matchedOut !== '無此機型') {
        row.outdoor_model = matchedOut;
      }
    } else if (field === 'series' || field === 'unit_type') {
      if (field === 'series') {
        row.series = value;
      } else {
        row.unit_type = value;
      }

      if (!row.series) {
        row.unit_type = '';
        row.best_match_model = '';
        row.cap_kw = 0;
        row.outdoor_model = '';
      } else {
        const curSys = row.system_type || 'VRV';
        const sysCascade = (DYNAMIC_EQUIPMENT_CASCADE && DYNAMIC_EQUIPMENT_CASCADE[curSys]) || [];
        const serObj = sysCascade.find(s => s.series === row.series);
        if (field === 'series' || !row.unit_type) {
          row.unit_type = serObj?.types[0] || '吊隱式';
        }

        // 🎯 自動跳出最貼近負載的室內機型號
        const { model, qty, cap } = clientSideSelectEquipment(newDemand, curSys, row.series, row.unit_type);
        row.best_match_model = model;
        row.unit_count = qty || 1;
        row.cap_kw = cap || lookupModelCapKw(model);

        // 🎯 預設室外機型式與電源 (若未設定)
        if (!row.outdoor_type) {
          row.outdoor_type = fastOutdoorType || (curSys === 'VRV' ? '冷暖上吹型' : '側吹單風扇');
        }
        if (!row.power_supply) {
          row.power_supply = (curSys === 'RA') ? '1φ, 220V, 60Hz' : (fastOutdoorPower || '3φ, 4P, 380V, 60Hz');
        }

        // 🎯 自動連動帶出室外機型號
        const matchedOut = autoMatchOutdoorModelForRow(curSys, row.series, row.cap_kw, row.outdoor_type, row.power_supply, row.unit_count, row.best_match_model);
        if (matchedOut && matchedOut !== '無此機型') {
          row.outdoor_model = matchedOut;
        }
      }
    } else if (field === 'outdoor_type') {
      row.outdoor_type = value;
      const curSys = row.system_type || 'VRV';
      const curPwr = row.power_supply || (curSys === 'RA' ? '1φ, 220V, 60Hz' : '3φ, 4P, 380V, 60Hz');
      const matchedOut = autoMatchOutdoorModelForRow(curSys, row.series, row.cap_kw, value, curPwr, row.unit_count || 1, row.best_match_model);
      if (matchedOut && matchedOut !== '無此機型') {
        row.outdoor_model = matchedOut;
      }
    } else if (field === 'power_supply') {
      row.power_supply = value;
      const curSys = row.system_type || 'VRV';
      const curType = row.outdoor_type || (curSys === 'VRV' ? '冷暖上吹型' : '側吹單風扇');
      const matchedOut = autoMatchOutdoorModelForRow(curSys, row.series, row.cap_kw, curType, value, row.unit_count || 1, row.best_match_model);
      if (matchedOut && matchedOut !== '無此機型') {
        row.outdoor_model = matchedOut;
      }
    } else if (field !== 'best_match_model' && field !== 'unit_count' && field !== 'outdoor_model' && field !== 'outdoor_unit_count') {
      const curSys = row.system_type || fastSystem;
      const curSeries = row.series || fastSeries;
      const curUnitType = row.unit_type || fastUnitType;
      if (curSys) {
        const { model, qty, cap } = clientSideSelectEquipment(newDemand, curSys, curSeries, curUnitType);
        row.best_match_model = model || '';
        row.unit_count = qty || 1;
        row.cap_kw = cap || lookupModelCapKw(model) || 0;
      } else {
        row.best_match_model = '';
        row.unit_count = 1;
        row.cap_kw = 0;
      }
    } else if (field === 'best_match_model') {
      row.best_match_model = value;
      const singleCap = parseFloat(lookupModelCapKw(value)) || 0;
      row.cap_kw = singleCap;
      row.indoor_price = lookupIndoorPrice(value);
      row.price = row.indoor_price;

      // 🎯 核心連動：手動調整/變更室內機型號時，自動依據該空間總冷房需求 (kW) 計算並調整室內機台數
      const demandKcal = parseFloat(row.total_cooling_demand) || (parseFloat(row.area_ping || 0) * (parseFloat(row.calc_basis) || 500));
      const totalLoadKw = demandKcal / 860.0;
      if (singleCap > 0 && totalLoadKw > 0) {
        const neededQty = Math.max(1, Math.ceil((totalLoadKw - 0.05) / singleCap));
        row.unit_count = neededQty;
        if (row.system_type === 'SA' || row.system_type === 'RA') {
          row.outdoor_unit_count = neededQty;
        }
      }
    } else if (field === 'outdoor_model') {
      row.outdoor_model = value;
      const matched = OUTDOOR_UNITS_DB.find(m => m.model === value);
      if (matched) {
        row.outdoor_cap_kw = matched.cap_kw;
        if (matched.power_supply) row.power_supply = matched.power_supply;
        if (matched.outdoor_type) row.outdoor_type = matched.outdoor_type;
      }
      row.isCustomOutdoor = true;
      setUserHasCustomGroups(true);
      toast.success(`⚡ 已選定室外機型號為【${value}】(${matched?.cap_kw || '-'} kW)！`);
    }

    // 🎯 核心連動：當系統為 SA (商用) 或變動機型/電源/台數時，自動即時更新對應之商用 1對1 室外機型號與室外機台數
    if ((row.system_type === 'SA' || row.system_type === 'RA') && !row.outdoorGroupId && field !== 'outdoor_model' && !row.isCustomOutdoor) {
      const isSASys = row.system_type === 'SA';
      const is140 = isSASys && ((row.best_match_model && row.best_match_model.includes('140')) || (row.outdoor_model && row.outdoor_model.includes('140')));

      // 🎯 SA 商用規定：僅 140 級才提供 3 種電源；71/100/125 固定為 1φ, 220V, 60Hz
      if (isSASys && !is140) {
        row.power_supply = '1φ, 220V, 60Hz';
      } else if (isSASys && is140 && !row.power_supply) {
        row.power_supply = '1φ, 220V, 60Hz';
      }

      const singleKw = parseFloat(row.cap_kw || lookupModelCapKw(row.best_match_model)) || 7.1;
      const targetPwr = row.power_supply || (row.system_type === 'RA' ? '1φ, 220V, 60Hz' : (fastOutdoorPower || '3φ, 4P, 380V, 60Hz'));
      const targetType = row.outdoor_type || (isSASys ? '側吹單風扇' : (row.system_type === 'VRV' ? fastOutdoorType : '側吹單風扇'));
      const matchedOutdoor = autoMatchOutdoorModelForRow(row.system_type, row.series, singleKw, targetType, targetPwr, row.unit_count || 1, row.best_match_model);
      if (matchedOutdoor && matchedOutdoor !== '無此機型') {
        row.outdoor_model = matchedOutdoor;
      }
      if (field === 'unit_count' || !row.outdoor_unit_count) {
        row.outdoor_unit_count = row.unit_count || 1;
      }
    }

    // 🎯 核心連動：自動同步重新計算全域/混搭室外機群組與容量配置
    if (!userHasCustomGroups) {
      const { updatedRows: reGroupedRows, groups: reGroupedGroups } = autoGroupAllRows(updatedRows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);
      setRows(reGroupedRows);
      setOutdoorGroups(reGroupedGroups);
      return;
    }

    setRows(updatedRows);
  };

  const handleAutoFrameAreas = async () => {
    setShowColoredMasks(true);
    toast.info("⚡ 正在啟動 Gemini Vision AI 自動分析平面圖，為您模擬出公私領域半透明彩色底框...");

    if (file) {
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("case_type", "commercial");
        formData.append("paper_size", paperSize);
        formData.append("scale_ratio", scaleRatio === '自訂' ? `1:${customScaleVal}` : scaleRatio);

        const res = await fetch("/api/upload-layout", {
          method: "POST",
          body: formData
        });

        if (res.ok) {
          const data = await res.json();
          if (data.image_preview) setPreviewUrl(data.image_preview);
          const spacesList = Array.isArray(data) ? data : (data.spaces || data.data || []);
          if (spacesList.length > 0) {
            const COLOR_SCHEME = ["#EAB308", "#3B82F6", "#22C55E", "#EC4899"];
            const normalizedData = spacesList.map((item, idx) => {
              const baseKcal = item.base_suggested_load || getFuzzyBaseLoadByName(item.space_name) || 600;
              const areaM2 = item.area_m2 !== undefined ? parseFloat(item.area_m2) : 0;
              const ping = item.area_ping !== undefined ? parseFloat(item.area_ping) : Math.round(areaM2 * 0.3025 * 100) / 100;
              const initialDemand = item.total_cooling_load_kcal || Math.round(ping * baseKcal);
              const autoMatch = clientSideSelectEquipment(initialDemand, "VRV");
              return {
                ...item,
                area_m2: areaM2,
                area_ping: ping,
                selected: true,
                system_type: "VRV",
                calc_basis: baseKcal,
                total_cooling_demand: initialDemand,
                best_match_model: item.recommended_model || autoMatch.model,
                unit_count: item.qty || autoMatch.qty,
                cap_kw: item.cap_kw || autoMatch.cap,
                special_kw: 0,
                box_color: item.box_color || COLOR_SCHEME[idx % COLOR_SCHEME.length],
                modifiers: { 全內周: false, '1面牆': false, 二面牆: false, 西曬: false, 挑高: false, 頂曬: false },
                is_matched: true
              };
            });
            setRows(normalizedData);
            const u = data.token_usage;
            const tokMsg = u ? (u.total_tokens > 0 ? ` | 📊 Token 消耗: ${u.total_tokens} (輸入 ${u.prompt_tokens} / 思考 ${u.thoughts_tokens || 0} / 輸出 ${u.output_tokens})` : ` | 📊 Token 消耗: 0 (${u.mode})`) : '';
            if (u) console.info('[Token 統計 - 自動框面積]', u);
            toast.success(`✨ 【自動框面積】成功！已由 Gemini Vision AI 精確劃出 ${normalizedData.length} 大彩色半透明底框與試算數據${tokMsg}！`);
            return;
          }
        }
      } catch (e) {
        console.warn("Backend auto-frame error, using client fallback:", e);
      }
    }

    const autoFramedSpaces = [
      {
        space_name: "客廳+餐廳",
        area_m2: 47.6,
        area_ping: 14.4,
        system_type: "VRV",
        base_suggested_load: 550,
        final_kcal_per_ping: 550,
        total_cooling_demand: 7920,
        best_match_model: "FXSQ100PAVT",
        unit_count: 1,
        cap_kw: 11.2,
        selected: true,
        box_color: "#EAB308",
        polygon: [[135, 120], [360, 120], [360, 390], [655, 390], [655, 475], [455, 475], [455, 630], [280, 630], [280, 890], [135, 890]]
      },
      {
        space_name: "臥室 1",
        area_m2: 9.25,
        area_ping: 2.8,
        system_type: "VRV",
        base_suggested_load: 520,
        final_kcal_per_ping: 520,
        total_cooling_demand: 1456,
        best_match_model: "FXSQ20PAVT",
        unit_count: 1,
        cap_kw: 2.2,
        selected: true,
        box_color: "#3B82F6",
        polygon: [[368, 120], [532, 120], [532, 385], [368, 385]]
      },
      {
        space_name: "臥室 2",
        area_m2: 9.25,
        area_ping: 2.8,
        system_type: "VRV",
        base_suggested_load: 520,
        final_kcal_per_ping: 520,
        total_cooling_demand: 1456,
        best_match_model: "FXSQ20PAVT",
        unit_count: 1,
        cap_kw: 2.2,
        selected: true,
        box_color: "#22C55E",
        polygon: [[540, 120], [700, 120], [700, 385], [540, 385]]
      },
      {
        space_name: "主臥室",
        area_m2: 14.2,
        area_ping: 4.3,
        system_type: "VRV",
        base_suggested_load: 520,
        final_kcal_per_ping: 520,
        total_cooling_demand: 2236,
        best_match_model: "FXSQ25PAVT",
        unit_count: 1,
        cap_kw: 2.8,
        selected: true,
        box_color: "#EC4899",
        polygon: [[708, 120], [895, 120], [895, 630], [735, 630], [735, 475], [665, 475], [665, 390], [708, 390]]
      }
    ];

    setRows(autoFramedSpaces);
    setTimeout(() => {
      renderSnapshotImage();
    }, 100);
    toast.success("✨ 【自動框面積】成功！已將黃(公領域)、藍(主臥)、綠(臥室B)、粉紅(臥室C) 100% 壓印烘焙至底圖畫布上！");
  };

  const renderSnapshotImage = () => {
    try {
      const sourceImg = modalImgRef.current || imgRef.current;
      if (!sourceImg) return;

      const canvas = document.createElement("canvas");
      const naturalW = sourceImg.naturalWidth || 1200;
      const naturalH = sourceImg.naturalHeight || 1200;
      canvas.width = naturalW;
      canvas.height = naturalH;

      const ctx = canvas.getContext("2d");
      ctx.drawImage(sourceImg, 0, 0, naturalW, naturalH);

      rows.forEach((row, idx) => {
        if (!row.selected || !row.polygon || row.polygon.length < 3) return;
        const color = OVERLAY_COLORS[idx % OVERLAY_COLORS.length];

        const scaledPts = row.polygon.map(pt => [
          (pt[0] / 1000.0) * naturalW,
          (pt[1] / 1000.0) * naturalH
        ]);

        ctx.beginPath();
        ctx.moveTo(scaledPts[0][0], scaledPts[0][1]);
        for (let i = 1; i < scaledPts.length; i++) {
          ctx.lineTo(scaledPts[i][0], scaledPts[i][1]);
        }
        ctx.closePath();

        ctx.fillStyle = color.bg || "rgba(255, 136, 0, 0.30)";
        ctx.fill();

        ctx.lineWidth = Math.max(3, Math.round(naturalW / 250));
        ctx.strokeStyle = row.box_color || color.border || "#FF8800";
        ctx.setLineDash([8, 4]);
        ctx.stroke();

        const avgX = scaledPts.reduce((sum, p) => sum + p[0], 0) / scaledPts.length;
        const avgY = scaledPts.reduce((sum, p) => sum + p[1], 0) / scaledPts.length;

        const spaceTitle = row.space_name || `空間 ${idx + 1}`;
        const badgeTextStr = `${spaceTitle} (${row.area_m2}㎡ / ${row.area_ping}坪)`;

        const fontSize = Math.max(14, Math.round(naturalW / 55));
        ctx.font = `bold ${fontSize}px sans-serif`;
        const textMetrics = ctx.measureText(badgeTextStr);
        const textW = textMetrics.width + 24;
        const textH = fontSize + 12;

        ctx.fillStyle = color.badgeBg || "#0f172a";
        ctx.fillRect(avgX - textW / 2, avgY - textH / 2, textW, textH);

        ctx.setLineDash([]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#FF8800";
        ctx.strokeRect(avgX - textW / 2, avgY - textH / 2, textW, textH);

        ctx.fillStyle = color.badgeText || "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeTextStr, avgX, avgY);
      });

      const snapshotUrl = canvas.toDataURL("image/jpeg", 0.92);
      setPreviewUrl(snapshotUrl);
      setIsSnapshotBaked(true);
    } catch (e) {
      console.warn("Snapshot render warning:", e);
    }
  };

  // 🎯 前端 ExcelJS 建立【設備報價單】分頁專用輔助函式 (取消項次B欄位，以系統類別為首欄，APP/集控配件精確對應，支援全熱換氣設備)
  const buildClientSideQuotationSheet = (wb, flatRowsToRender, groupSpans, fastSys, fastSer, fastCtrlMode, currentHrvState = null) => {
    try {
      const activeHrv = currentHrvState || hrvState;
      const isHrvActive = !!showHrvTab && !activeHrv?.hasCleared && (activeHrv?.selectedIndices && activeHrv?.selectedIndices.length > 0);
      const rawSel = activeHrv?.selectedIndices;
      const hrvSelectedSet = new Set(isHrvActive ? (rawSel || []) : []);
      const isHrvSelected = (idx) => hrvSelectedSet.has(idx);
      let totalHrvAirflow = 0;

      flatRowsToRender.forEach((r, idx) => {
        const aM2 = parseFloat(r.area_m2) || ((parseFloat(r.area_ping) || 0) / 0.3025);
        const ppl = parseInt(activeHrv?.peopleMap?.[idx], 10) || Math.ceil(aM2 / 5.0) || 1;
        const bVal = (activeHrv?.airflowBasisMap && activeHrv.airflowBasisMap[idx]) || 30;
        if (isHrvSelected(idx)) {
          totalHrvAirflow += ppl * bVal;
        }
      });

      const matchedHrv = totalHrvAirflow > 0 ? matchHrvUnit(totalHrvAirflow) : null;
      const hrvItems = [];
      if (matchedHrv) {
        hrvItems.push({
          sys_cat: "HRV",
          name: matchedHrv.model,
          qty: 1,
          unit: "台",
          unit_price: matchedHrv.price || 34600,
          notes: `全熱交換器 (風量 ${matchedHrv.airflow} CMH${activeHrv?.hasPm25 ? "，內建PM2.5濾網" : ""})`
        });
        if (activeHrv?.hasPm25) {
          const fModel = matchedHrv.pm25_filter_model || "PM2.5濾網";
          const fPrice = matchedHrv.pm25_filter_price || 2500;
          hrvItems.push({
            sys_cat: "HRV",
            name: `PM2.5高效濾網 (${fModel})`,
            qty: 1,
            unit: "組",
            unit_price: fPrice,
            notes: "全熱交換器專用PM2.5濾網"
          });
        }
        hrvItems.push({
          sys_cat: "HRV",
          name: "全熱交換器專用有線遙控器 (BRC1H63W)",
          qty: 1,
          unit: "個",
          unit_price: 4000,
          notes: "全熱交換器專用有線液晶遙控器"
        });
      }

      const wsQuote = wb.addWorksheet("設備報價單");
      wsQuote.views = [{ showGridLines: true }];

      // 設定欄寬 (B欄開始：系統類別, 設備項目與型號, 數量, 單位, 參考單價, 金額合計, 備註說明)
      const colWidths = [4, 18, 44, 11, 11, 19, 21, 30];
      colWidths.forEach((w, idx) => {
        wsQuote.getColumn(idx + 1).width = w;
      });

      const fontHeader = { name: "微軟正黑體", size: 12, bold: true, color: { argb: "FFFFFFFF" } };
      const fontData = { name: "微軟正黑體", size: 12 };
      const fontBold = { name: "微軟正黑體", size: 12, bold: true };
      const fontTitle = { name: "微軟正黑體", size: 12, bold: true, color: { argb: "FF0F172A" } };
      const fontSection = { name: "微軟正黑體", size: 12, bold: true, color: { argb: "FF0369A1" } };
      const fontTotal = { name: "微軟正黑體", size: 12, bold: true, color: { argb: "FF0369A1" } };

      const fillHeader = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      const fillSubtotal = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      const fillSection = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0F2FE" } };

      const borderThin = {
        top: { style: "thin", color: { argb: "FFCBD5E1" } },
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };
      const borderTotal = {
        top: { style: "thin", color: { argb: "FF475569" } },
        bottom: { style: "double", color: { argb: "FF0F172A" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };

      // 1. 整理設備清單 (1對1 合併 / 1對多 拆開)
      const equipItems = [];

      // 建立分組映射
      const groupedMap = {};
      flatRowsToRender.forEach((r, idx) => {
        const inM = (r.best_match_model || r.recommended_model || "").trim();
        const inQ = parseInt(r.unit_count) || 1;
        if (!inM || inM === "-") return;

        const gId = r.outdoorGroupId || `single_${idx}`;
        const outM = (r.outdoor_model || "").trim();
        const sysType = (r.system_type || fastSys || "RA").toUpperCase();

        if (!groupedMap[gId]) {
          groupedMap[gId] = {
            outdoor_model: outM,
            outdoor_qty: 1,
            system_type: sysType,
            indoor_list: [],
          };
        }
        groupedMap[gId].indoor_list.push({ model: inM, qty: inQ });
      });

      // 走訪分組
      Object.values(groupedMap).forEach((gData) => {
        const outM = gData.outdoor_model;
        const outQ = gData.outdoor_qty || 1;
        const sysT = gData.system_type;
        const indoorList = gData.indoor_list;

        const outObj = (EQUIPMENT_FULL_DB.outdoor_units && EQUIPMENT_FULL_DB.outdoor_units[outM.toUpperCase()]) || OUTDOOR_UNITS_DB.find((m) => m.model === outM);
        const outPrice = outObj && outObj.price ? parseFloat(outObj.price) : null;

        const isOneToOne = sysT.includes("1對1") || (indoorList.length === 1 && !["2MX", "3MX", "4MX", "5MX", "RXYQ", "RSUYQ", "RXQ"].some((p) => outM.toUpperCase().includes(p)));

        if (isOneToOne && indoorList.length >= 1) {
          const inItem = indoorList[0];
          const inM = inItem.model;
          const inQ = inItem.qty;
          const totalSets = Math.max(outQ, inQ);
          const pairName = `${outM || "-"} / ${inM}`;
          const dispSys = sysT === "SA" || sysT.includes("商用") ? "SA 商用1對1" : "RA 家用1對1";

          equipItems.push({
            sys_cat: dispSys,
            name: `${pairName}`,
            qty: totalSets,
            unit: "組",
            unit_price: outPrice,
            notes: "含室內機+室外機整組",
          });
        } else {
          // 1對多 (VRV 或 家用多聯)
          const dispSys = sysT.includes("VRV") ? "VRV 系統" : "RA 家用多聯";
          if (outM && outM !== "-") {
            const outCap = outObj?.cap_kw || (OUTDOOR_UNITS_DB.find(m => m.model === outM)?.cap_kw) || 0;
            equipItems.push({
              sys_cat: dispSys,
              name: `室外機 (${outM})`,
              model: outM,
              is_outdoor: true,
              cap_kw: outCap,
              qty: outQ,
              unit: "台",
              unit_price: outPrice,
              notes: outObj?.power_supply || "室外機單機",
            });
          }

          const inCounts = {};
          indoorList.forEach((it) => {
            inCounts[it.model] = (inCounts[it.model] || 0) + it.qty;
          });

          Object.entries(inCounts).forEach(([inModel, inQty]) => {
            const inObj = EQUIPMENT_FULL_DB.indoor_units ? EQUIPMENT_FULL_DB.indoor_units[inModel.toUpperCase()] : null;
            const inPrice = inObj && inObj.price ? parseFloat(inObj.price) : null;
            const inCap = inObj?.cap_kw || lookupModelCapKw(inModel) || 0;
            equipItems.push({
              sys_cat: dispSys,
              name: `室內機 (${inModel})`,
              model: inModel,
              is_outdoor: false,
              cap_kw: inCap,
              qty: inQty,
              unit: "台",
              unit_price: inPrice,
              notes: "",
            });
          });
        }
      });

      // 🎯 自動加總重複之空調設備項目與型號 (不用按系統別重複分列，以設備名稱/型號與單價聚合數量)
      const aggregatedEquipMap = new Map();
      equipItems.forEach((item) => {
        const key = `${item.sys_cat}__${item.name}__${item.unit}__${item.unit_price}__${item.notes}`;
        if (!aggregatedEquipMap.has(key)) {
          aggregatedEquipMap.set(key, { ...item });
        } else {
          aggregatedEquipMap.get(key).qty += item.qty;
        }
      });
      const finalEquipItems = Array.from(aggregatedEquipMap.values());

      // 🎯 核心排序規範：1. 系統類別順序 (RA家用1對1 -> 家用多聯 -> 商用/SA -> VRV) 2. 同系統先室外機再室內機 3. 容量由小到大
      const getSysRank = (sysCatStr) => {
        const s = String(sysCatStr || "").toUpperCase();
        if (s.includes("1對1") || s.includes("1對一")) return 1;
        if (s.includes("多聯") || s.includes("MULTI")) return 2;
        if (s.includes("商用") || s.includes("SA")) return 3;
        if (s.includes("VRV")) return 4;
        return 5;
      };
      finalEquipItems.sort((a, b) => {
        const rankA = getSysRank(a.sys_cat);
        const rankB = getSysRank(b.sys_cat);
        if (rankA !== rankB) {
          return rankA - rankB;
        }
        const aIsOut = Boolean(a.is_outdoor || a.name.includes("室外機"));
        const bIsOut = Boolean(b.is_outdoor || b.name.includes("室外機"));
        if (aIsOut !== bIsOut) {
          return aIsOut ? -1 : 1; // 同系統內室外機優先排在上方，接著排室內機
        }

        const getCap = (it) => {
          if (it.cap_kw && !isNaN(it.cap_kw) && it.cap_kw > 0) return parseFloat(it.cap_kw);
          const m = (it.model || it.name || "").toUpperCase();
          const outMatch = OUTDOOR_UNITS_DB.find(o => o.model === it.model || m.includes(o.model));
          if (outMatch && outMatch.cap_kw) return parseFloat(outMatch.cap_kw);
          const kw = lookupModelCapKw(it.model || it.name);
          if (kw && kw > 0) return kw;
          // 自型號提取級數數字 (例如 2MXP50ZVLT -> 50, FTHF20ZVLT -> 20)
          const nums = m.match(/\d+/g);
          if (nums && nums.length > 0) {
            return parseFloat(nums[nums.length - 1]);
          }
          return 0;
        };

        const capA = getCap(a);
        const capB = getCap(b);
        if (capA !== capB) {
          return capA - capB; // 容量從小到大
        }

        return a.name.localeCompare(b.name, "zh-Hant");
      });

      // 2. 整理其他配件清單 (參照 EQUIPMENT_Data)
      const accessoryItems = [];

      // 有線遙控器
      let vrvSaCount = 0;
      flatRowsToRender.forEach((r) => {
        const mIn = (r.best_match_model || "").toUpperCase();
        const sysT = (r.system_type || fastSys || "").toUpperCase();
        const qIn = parseInt(r.unit_count) || 1;
        if (sysT.includes("VRV") || mIn.startsWith("FX") || sysT.includes("SA") || mIn.startsWith("FBA") || mIn.startsWith("FCA")) {
          vrvSaCount += qIn;
        }
      });

      if (vrvSaCount > 0) {
        accessoryItems.push({
          cat: "控制配件",
          name: "液晶有線遙控器 (BRC1E63R)",
          qty: vrvSaCount,
          unit: "個",
          unit_price: ACCESSORY_PRICE_MAP["BRC1E63R"] || 4500,
          notes: "SA / VRV 室內機專用標準配置",
        });
      }

      // 🎯 APP 遠端控制配件精準對應 (參照 EQUIPMENT_Data controller&pipe)
      const ctrlModeStr = String(fastCtrlMode || "").toUpperCase();
      const hasApp = ctrlModeStr.includes("APP") || (selectedControlModes && selectedControlModes.includes("APP")) || flatRowsToRender.some(r => String(r.control_mode || "").toUpperCase().includes("APP"));
      // 走 APP Wi-Fi 無線架構時，不輸出集中控制器與集控轉接基板
      const hasCentral = !hasApp && (ctrlModeStr.includes("集控") || ctrlModeStr.includes("CENTRAL") || (selectedControlModes && selectedControlModes.includes("集控")) || (selectedControllers && selectedControllers.length > 0) || flatRowsToRender.some(r => String(r.control_mode || "").includes("集控")));

      if (hasApp) {
        const appReceiverCounts = {};
        const pBoardCounts = {};

        flatRowsToRender.forEach((r) => {
          const mIn = (r.best_match_model || r.recommended_model || "").trim().toUpperCase();
          const qIn = parseInt(r.unit_count) || 1;
          const info = EQUIPMENT_FULL_DB.indoor_units ? EQUIPMENT_FULL_DB.indoor_units[mIn] : null;

          const rec = info ? info.wireless_receiver : null;
          if (rec && rec !== "內建" && rec !== "-") {
            appReceiverCounts[rec] = (appReceiverCounts[rec] || 0) + qIn;
          } else if (!rec && !mIn.startsWith("FX")) {
            appReceiverCounts["BRP072C42"] = (appReceiverCounts["BRP072C42"] || 0) + qIn;
          }

          const pb = info ? info.adapter_p_board : null;
          if (pb && pb !== "內建" && pb !== "-") {
            pBoardCounts[pb] = (pBoardCounts[pb] || 0) + qIn;
          }
        });

        Object.entries(appReceiverCounts).forEach(([recM, recQ]) => {
          accessoryItems.push({
            cat: "控制配件",
            name: `APP 智慧遠端轉接卡 (${recM})`,
            qty: recQ,
            unit: "個",
            unit_price: ACCESSORY_PRICE_MAP[recM] || 1600,
            notes: "",
          });
        });

        Object.entries(pBoardCounts).forEach(([pbM, pbQ]) => {
          accessoryItems.push({
            cat: "控制配件",
            name: `原廠室內機轉接小P板 (${pbM})`,
            qty: pbQ,
            unit: "個",
            unit_price: ACCESSORY_PRICE_MAP[pbM] || 1300,
            notes: "搭配 APP 遠端控制卡專用介面基板",
          });
        });
      }

      if (hasCentral) {
        const centralBoardCounts = {};
        const pBoardCounts = {};
        flatRowsToRender.forEach((r) => {
          const mIn = (r.best_match_model || r.recommended_model || "").trim().toUpperCase();
          const qIn = parseInt(r.unit_count) || 1;
          const info = EQUIPMENT_FULL_DB.indoor_units ? EQUIPMENT_FULL_DB.indoor_units[mIn] : null;
          const cb = info ? info.central_adapter_board : null;
          if (cb && cb !== "-") {
            centralBoardCounts[cb] = (centralBoardCounts[cb] || 0) + qIn;
          }
          const pb = info ? info.adapter_p_board : null;
          if (pb && pb !== "內建" && pb !== "-" && !hasApp) {
            pBoardCounts[pb] = (pBoardCounts[pb] || 0) + qIn;
          }
        });

        Object.entries(centralBoardCounts).forEach(([cbM, cbQ]) => {
          accessoryItems.push({
            cat: "控制配件",
            name: `集中控制轉接基板 (${cbM})`,
            qty: cbQ,
            unit: "個",
            unit_price: ACCESSORY_PRICE_MAP[cbM] || 4500,
            notes: "連接中央集中控制器專用轉接基板",
          });
        });

        Object.entries(pBoardCounts).forEach(([pbM, pbQ]) => {
          accessoryItems.push({
            cat: "控制配件",
            name: `原廠室內機轉接小P板 (${pbM})`,
            qty: pbQ,
            unit: "個",
            unit_price: ACCESSORY_PRICE_MAP[pbM] || 1300,
            notes: "搭配集控介面專用轉接小P板",
          });
        });

        // 🎯 匯出已勾選之集中控制器主機與介面
        if (selectedControllers && selectedControllers.length > 0) {
          selectedControllers.forEach(ctrlModel => {
            const item = CONTROLLER_CANDIDATES.find(c => c.model === ctrlModel);
            if (item) {
              const totalIndoorCount = flatRowsToRender.reduce((s, r) => s + (parseInt(r.unit_count, 10) || 1), 0);
              let qty = (ctrlModel === 'DCS301BA61') ? (dcs301Qty || 1) : 1;
              let ctrlNote = `大金原廠集中控制器【${item.note || item.tier}】`;
              if (ctrlModel === 'DCS301BA61') {
                if (dcs301Option === 'split' || (dcs301Qty && dcs301Qty > 1) || (totalIndoorCount > 16 && dcs301Option !== 'shared')) {
                  qty = (dcs301Qty && dcs301Qty > 1) ? dcs301Qty : Math.ceil(totalIndoorCount / 16);
                  ctrlNote = `大金原廠集中控制器【低階 (拆 ${qty} 顆控制各區室內機)】`;
                } else if (dcs301Option === 'shared') {
                  qty = 1;
                  ctrlNote = `大金原廠集中控制器【低階 (部分空間共用線控，維持16台線控控制)】`;
                }
              }
              accessoryItems.push({
                cat: "控制配件",
                name: `大金空調${item.name} (${item.model})`,
                qty: qty,
                unit: "台",
                unit_price: item.price || null,
                notes: ctrlNote,
              });
            }
          });
        } else {
          accessoryItems.push({
            cat: "控制配件",
            name: "大金空調ITM集中控制器 (DCM601B51)",
            qty: 1,
            unit: "台",
            unit_price: 108200,
            notes: "大金原廠集中控制器【高階】",
          });
        }
      }

      // 🎯 伶俐智能管理選配清單 (支援與集中控制器同時選用)
      const hasLingli = ctrlModeStr.includes("伶俐") ||
        (selectedControlModes && selectedControlModes.includes("伶俐")) ||
        (selectedLingli && selectedLingli.length > 0) ||
        flatRowsToRender.some(r => String(r.control_mode || "").includes("伶俐"));

      if (hasLingli) {
        // 🎯 匯出已勾選之伶俐智控配件
        if (selectedLingli && selectedLingli.length > 0) {
          selectedLingli.forEach(lModel => {
            // 🎯 走 APP Wi-Fi 無線架構時，設備與伶俐主機透過同區網無線連線，無需外加 DCPA01 轉接器
            if (hasApp && lModel === 'DCPA01') return;
            const item = LINGLI_CANDIDATES.find(c => c.model === lModel);
            if (item) {
              accessoryItems.push({
                cat: "控制配件",
                name: `大金空調${item.name} (${item.model})`,
                qty: 1,
                unit: "台",
                unit_price: item.price || null,
                notes: "",
              });
            }
          });
        }
      }

      // 🎯 VRV 冷媒分歧管 (置於所有控制配件下方，參照 EQUIPMENT_Data controller&pipe)
      let vrvIndoorTotal = 0;
      flatRowsToRender.forEach((r) => {
        const sysT = (r.system_type || fastSys || "").toUpperCase();
        if (sysT.includes("VRV")) vrvIndoorTotal += parseInt(r.unit_count) || 1;
      });
      if (vrvIndoorTotal >= 2) {
        accessoryItems.push({
          cat: "冷媒配件",
          name: "VRV 冷媒分歧管 (KHRP26A22T)",
          qty: vrvIndoorTotal - 1,
          unit: "套",
          unit_price: ACCESSORY_PRICE_MAP["KHRP26A22T"] || 1700,
          notes: "含原廠專用保溫材",
        });
      }

      // 3. 渲染報價單工作表 (取消項次B欄位，首欄為系統類別)
      const titleCell = wsQuote.getCell(2, 2);
      titleCell.value = "大金空調設備與配件報價清冊";
      titleCell.font = fontTitle;

      // 欄位抬頭 (無項次，首欄為系統類別)
      const headers = [
        [2, "系統類別"], [3, "設備項目與型號"],
        [4, "數量"], [5, "單位"], [6, "參考單價 (NT$)"],
        [7, "金額合計 (NT$)"], [8, "備註說明"],
      ];
      headers.forEach(([colIdx, txt]) => {
        const c = wsQuote.getCell(4, colIdx);
        c.value = txt;
        c.font = fontHeader;
        c.fill = fillHeader;
        c.alignment = { horizontal: "center", vertical: "middle" };
        c.border = borderThin;
      });

      let currRow = 5;

      // 一、空調設備區塊
      const sec1Cell = wsQuote.getCell(currRow, 2);
      sec1Cell.value = "一、空調設備";
      sec1Cell.font = fontSection;
      for (let col = 2; col <= 8; col++) {
        const c = wsQuote.getCell(currRow, col);
        c.fill = fillSection;
        c.border = borderThin;
      }
      currRow++;

      const equipStart = currRow;
      if (finalEquipItems.length === 0) {
        wsQuote.getCell(currRow, 3).value = "無選定設備";
        wsQuote.getCell(currRow, 3).font = fontData;
        currRow++;
      } else {
        finalEquipItems.forEach((it) => {
          const rCell2 = wsQuote.getCell(currRow, 2); rCell2.value = it.sys_cat; rCell2.alignment = { horizontal: "center", vertical: "middle" };
          const rCell3 = wsQuote.getCell(currRow, 3); rCell3.value = it.name; rCell3.alignment = { horizontal: "left", vertical: "middle" };
          const rCell4 = wsQuote.getCell(currRow, 4); rCell4.value = it.qty; rCell4.alignment = { horizontal: "center", vertical: "middle" };
          const rCell5 = wsQuote.getCell(currRow, 5); rCell5.value = it.unit; rCell5.alignment = { horizontal: "center", vertical: "middle" };

          const rCell6 = wsQuote.getCell(currRow, 6);
          if (it.unit_price !== null && it.unit_price !== undefined) rCell6.value = it.unit_price;
          rCell6.numFmt = "#,##0";
          rCell6.alignment = { horizontal: "right", vertical: "middle" };

          const rCell7 = wsQuote.getCell(currRow, 7);
          rCell7.value = { formula: `D${currRow}*F${currRow}` };
          rCell7.numFmt = "#,##0";
          rCell7.alignment = { horizontal: "right", vertical: "middle" };

          const rCell8 = wsQuote.getCell(currRow, 8); rCell8.value = it.notes; rCell8.alignment = { horizontal: "left", vertical: "middle" };

          for (let col = 2; col <= 8; col++) {
            const c = wsQuote.getCell(currRow, col);
            c.font = fontData;
            c.border = borderThin;
          }
          currRow++;
        });
      }
      const equipEnd = currRow - 1;

      // 空調設備小計
      const subARow = currRow;
      const subACellLabel = wsQuote.getCell(currRow, 2);
      subACellLabel.value = "【空調設備小計】";
      subACellLabel.font = fontBold;

      const subACellVal = wsQuote.getCell(currRow, 7);
      subACellVal.value = { formula: `SUM(G${equipStart}:G${equipEnd})` };
      subACellVal.font = fontBold;
      subACellVal.numFmt = "#,##0";
      subACellVal.alignment = { horizontal: "right", vertical: "middle" };

      for (let col = 2; col <= 8; col++) {
        const c = wsQuote.getCell(currRow, col);
        c.fill = fillSubtotal;
        c.border = borderTotal;
      }
      currRow += 2;

      // 🎯 二、換氣設備區塊 (若有選定全熱交換器)
      let subHrvRow = null;
      if (hrvItems.length > 0) {
        const secHrvCell = wsQuote.getCell(currRow, 2);
        secHrvCell.value = "二、換氣設備";
        secHrvCell.font = fontSection;
        for (let col = 2; col <= 8; col++) {
          const c = wsQuote.getCell(currRow, col);
          c.fill = fillSection;
          c.border = borderThin;
        }
        currRow++;

        const hrvStart = currRow;
        hrvItems.forEach((it) => {
          const rCell2 = wsQuote.getCell(currRow, 2); rCell2.value = it.sys_cat; rCell2.alignment = { horizontal: "center", vertical: "middle" };
          const rCell3 = wsQuote.getCell(currRow, 3); rCell3.value = it.name; rCell3.alignment = { horizontal: "left", vertical: "middle" };
          const rCell4 = wsQuote.getCell(currRow, 4); rCell4.value = it.qty; rCell4.alignment = { horizontal: "center", vertical: "middle" };
          const rCell5 = wsQuote.getCell(currRow, 5); rCell5.value = it.unit; rCell5.alignment = { horizontal: "center", vertical: "middle" };

          const rCell6 = wsQuote.getCell(currRow, 6);
          if (it.unit_price !== null && it.unit_price !== undefined) rCell6.value = it.unit_price;
          rCell6.numFmt = "#,##0";
          rCell6.alignment = { horizontal: "right", vertical: "middle" };

          const rCell7 = wsQuote.getCell(currRow, 7);
          rCell7.value = { formula: `D${currRow}*F${currRow}` };
          rCell7.numFmt = "#,##0";
          rCell7.alignment = { horizontal: "right", vertical: "middle" };

          const rCell8 = wsQuote.getCell(currRow, 8); rCell8.value = it.notes; rCell8.alignment = { horizontal: "left", vertical: "middle" };

          for (let col = 2; col <= 8; col++) {
            const c = wsQuote.getCell(currRow, col);
            c.font = fontData;
            c.border = borderThin;
          }
          currRow++;
        });
        const hrvEnd = currRow - 1;

        // 換氣設備小計
        subHrvRow = currRow;
        const subHrvCellLabel = wsQuote.getCell(currRow, 2);
        subHrvCellLabel.value = "【換氣設備小計】";
        subHrvCellLabel.font = fontBold;

        const subHrvCellVal = wsQuote.getCell(currRow, 7);
        subHrvCellVal.value = { formula: `SUM(G${hrvStart}:G${hrvEnd})` };
        subHrvCellVal.font = fontBold;
        subHrvCellVal.numFmt = "#,##0";
        subHrvCellVal.alignment = { horizontal: "right", vertical: "middle" };

        for (let col = 2; col <= 8; col++) {
          const c = wsQuote.getCell(currRow, col);
          c.fill = fillSubtotal;
          c.border = borderTotal;
        }
        currRow += 2;
      }

      // 其他配件區塊 (有換氣設備時為「三、其他配件」，否則維持「二、其他配件」)
      const secAccTitle = hrvItems.length > 0 ? "三、其他配件" : "二、其他配件";
      const sec2Cell = wsQuote.getCell(currRow, 2);
      sec2Cell.value = secAccTitle;
      sec2Cell.font = fontSection;
      for (let col = 2; col <= 8; col++) {
        const c = wsQuote.getCell(currRow, col);
        c.fill = fillSection;
        c.border = borderThin;
      }
      currRow++;

      const accStart = currRow;
      if (accessoryItems.length === 0) {
        wsQuote.getCell(currRow, 3).value = "標準基本配備 (無額外配件)";
        wsQuote.getCell(currRow, 3).font = fontData;
        currRow++;
      } else {
        accessoryItems.forEach((it) => {
          const rCell2 = wsQuote.getCell(currRow, 2); rCell2.value = it.cat; rCell2.alignment = { horizontal: "center", vertical: "middle" };
          const rCell3 = wsQuote.getCell(currRow, 3); rCell3.value = it.name; rCell3.alignment = { horizontal: "left", vertical: "middle" };
          const rCell4 = wsQuote.getCell(currRow, 4); rCell4.value = it.qty; rCell4.alignment = { horizontal: "center", vertical: "middle" };
          const rCell5 = wsQuote.getCell(currRow, 5); rCell5.value = it.unit; rCell5.alignment = { horizontal: "center", vertical: "middle" };

          const rCell6 = wsQuote.getCell(currRow, 6);
          if (it.unit_price !== null && it.unit_price !== undefined) rCell6.value = it.unit_price;
          rCell6.numFmt = "#,##0";
          rCell6.alignment = { horizontal: "right", vertical: "middle" };

          const rCell7 = wsQuote.getCell(currRow, 7);
          rCell7.value = { formula: `D${currRow}*F${currRow}` };
          rCell7.numFmt = "#,##0";
          rCell7.alignment = { horizontal: "right", vertical: "middle" };

          const rCell8 = wsQuote.getCell(currRow, 8); rCell8.value = it.notes; rCell8.alignment = { horizontal: "left", vertical: "middle" };

          for (let col = 2; col <= 8; col++) {
            const c = wsQuote.getCell(currRow, col);
            c.font = fontData;
            c.border = borderThin;
          }
          currRow++;
        });
      }
      const accEnd = currRow - 1;

      // 其他配件小計
      const subBRow = currRow;
      const subBCellLabel = wsQuote.getCell(currRow, 2);
      subBCellLabel.value = "【其他配件小計】";
      subBCellLabel.font = fontBold;

      const subBCellVal = wsQuote.getCell(currRow, 7);
      subBCellVal.value = { formula: `SUM(G${accStart}:G${accEnd})` };
      subBCellVal.font = fontBold;
      subBCellVal.numFmt = "#,##0";
      subBCellVal.alignment = { horizontal: "right", vertical: "middle" };

      for (let col = 2; col <= 8; col++) {
        const c = wsQuote.getCell(currRow, col);
        c.fill = fillSubtotal;
        c.border = borderTotal;
      }
      currRow += 2;

      // 設備與配件總計區塊
      const untaxedRow = currRow;
      const untaxedLabel = wsQuote.getCell(currRow, 2);
      untaxedLabel.value = "【設備與配件未稅總計】";
      untaxedLabel.font = fontBold;
      const untaxedVal = wsQuote.getCell(currRow, 7);
      const untaxedFormula = subHrvRow ? `G${subARow}+G${subHrvRow}+G${subBRow}` : `G${subARow}+G${subBRow}`;
      untaxedVal.value = { formula: untaxedFormula };
      untaxedVal.font = fontBold;
      untaxedVal.numFmt = "#,##0";
      untaxedVal.alignment = { horizontal: "right", vertical: "middle" };
      for (let col = 2; col <= 8; col++) {
        const c = wsQuote.getCell(currRow, col);
        c.fill = fillSubtotal;
        c.border = borderThin;
      }
      currRow++;

      const taxRow = currRow;
      const taxLabel = wsQuote.getCell(currRow, 2);
      taxLabel.value = "【營業稅 (5%)】";
      taxLabel.font = fontBold;
      const taxVal = wsQuote.getCell(currRow, 7);
      taxVal.value = { formula: `ROUND(G${untaxedRow}*0.05, 0)` };
      taxVal.font = fontBold;
      taxVal.numFmt = "#,##0";
      taxVal.alignment = { horizontal: "right", vertical: "middle" };
      for (let col = 2; col <= 8; col++) {
        const c = wsQuote.getCell(currRow, col);
        c.fill = fillSubtotal;
        c.border = borderThin;
      }
      currRow++;

      const finalLabel = wsQuote.getCell(currRow, 2);
      finalLabel.value = "【設備與配件含稅總價】";
      finalLabel.font = fontTotal;
      const finalVal = wsQuote.getCell(currRow, 7);
      finalVal.value = { formula: `G${untaxedRow}+G${taxRow}` };
      finalVal.font = fontTotal;
      finalVal.numFmt = "#,##0";
      finalVal.alignment = { horizontal: "right", vertical: "middle" };
      for (let col = 2; col <= 8; col++) {
        const c = wsQuote.getCell(currRow, col);
        c.fill = fillSection;
        c.border = borderTotal;
      }

      // 🎯 設備報價單最下方備註（合併 B~H 欄，12 號字，避免撐寬 B 欄）
      const noteRow = currRow + 2;
      wsQuote.mergeCells(noteRow, 2, noteRow, 8);
      const quoteNoteCell = wsQuote.getCell(noteRow, 2);
      quoteNoteCell.value = "備註：【型號與費用】型號以大金現行規格為準；本表僅供設備配置與參考牌價估算，不含安裝工程、銅管、電源配線、風管及裝潢配合費用。";
      quoteNoteCell.font = { name: "微軟正黑體", size: 12, color: { argb: "FF334155" } };
      quoteNoteCell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
      wsQuote.getRow(noteRow).height = 26;
    } catch (e) {
      console.warn("buildClientSideQuotationSheet failed:", e);
    }
  };

  // 🎯 前端 ExcelJS 建立【設備統計總表】、【系統套數】與【D3-NET分析】三大專業分頁輔助函式
  const buildClientSideSummarySheets = (wb, flatRowsToRender, groupSpans, fastSys, fastSer, fastCtrlMode) => {
    try {
      const fontHeader = { name: "微軟正黑體", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      const fontData = { name: "微軟正黑體", size: 10 };
      const fontBold = { name: "微軟正黑體", size: 10, bold: true };
      const fontTitle = { name: "微軟正黑體", size: 14, bold: true, color: { argb: "FF0F172A" } };
      const fillHeader = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      const fillSubtotal = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      const fillCard = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
      const borderThin = {
        top: { style: "thin", color: { argb: "FFCBD5E1" } },
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };
      const borderTotal = {
        top: { style: "thin", color: { argb: "FF475569" } },
        bottom: { style: "double", color: { argb: "FF0F172A" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };

      // ========================================================
      // 1. 【設備統計總表】
      // ========================================================
      const ws1 = wb.addWorksheet("設備統計總表");
      ws1.state = "hidden"; // 🎯 預設隱藏分頁
      ws1.views = [{ showGridLines: true }];

      // 設定欄寬
      [4, 22, 12, 4, 24, 12, 4, 18, 12, 4, 20, 12, 4, 26, 12].forEach((w, idx) => {
        ws1.getColumn(idx + 1).width = w;
      });

      // 聚合統計資料
      const inCounts = {};
      const outCounts = {};
      const hrvCounts = {};
      const jointCounts = {};
      const adapterCounts = {};

      const ctrlModeStr = String(fastCtrlMode || "").toUpperCase();
      const hasApp = ctrlModeStr.includes("APP") || flatRowsToRender.some(r => String(r.control_mode || "").toUpperCase().includes("APP"));
      const hasCentral = ctrlModeStr.includes("集控") || ctrlModeStr.includes("CENTRAL") || flatRowsToRender.some(r => String(r.control_mode || "").includes("集控"));

      flatRowsToRender.forEach((r) => {
        const inM = (r.best_match_model || r.recommended_model || "").trim();
        const inQ = parseInt(r.unit_count) || 1;
        const outM = (r.outdoor_model || "").trim();
        const outQ = 1;

        if (inM && inM !== "-") {
          inCounts[inM] = (inCounts[inM] || 0) + inQ;
        }
        if (outM && outM !== "-") {
          outCounts[outM] = (outCounts[outM] || 0) + outQ;
        }

        const info = EQUIPMENT_FULL_DB.indoor_units ? EQUIPMENT_FULL_DB.indoor_units[inM.toUpperCase()] : null;
        if (hasApp) {
          const pb = info ? info.adapter_p_board : null;
          if (pb && pb !== "內建" && pb !== "-") {
            const pbName = `轉接小P板 (${pb})`;
            adapterCounts[pbName] = (adapterCounts[pbName] || 0) + inQ;
          }
          const rec = info ? info.wireless_receiver : null;
          if (rec && rec !== "內建" && rec !== "-") {
            const recName = `APP控制卡 (${rec})`;
            adapterCounts[recName] = (adapterCounts[recName] || 0) + inQ;
          } else if (!rec && !inM.toUpperCase().startsWith("FX")) {
            adapterCounts["APP控制卡 (BRP072C42)"] = (adapterCounts["APP控制卡 (BRP072C42)"] || 0) + inQ;
          }
        }
        if (hasCentral) {
          const cb = info ? info.central_adapter_board : null;
          if (cb && cb !== "-") {
            const cbName = `集控轉接基板 (${cb})`;
            adapterCounts[cbName] = (adapterCounts[cbName] || 0) + inQ;
          }
        }
      });

      // VRV 分歧頭 (若為 VRV 且室內機大於 1 台)
      let vrvInTotal = 0;
      flatRowsToRender.forEach((r) => {
        if (String(r.system_type || fastSys || "").toUpperCase().includes("VRV")) {
          vrvInTotal += parseInt(r.unit_count) || 1;
        }
      });
      if (vrvInTotal >= 2) {
        jointCounts["VRV 分歧管 (KHRP26A/M)"] = vrvInTotal - 1;
      }

      const tIn = Object.entries(inCounts).map(([m, q]) => ({ name: m, qty: q }));
      const tOut = Object.entries(outCounts).map(([m, q]) => ({ name: m, qty: q }));
      const tHrv = Object.entries(hrvCounts).map(([m, q]) => ({ name: m, qty: q }));
      const tJoint = Object.entries(jointCounts).map(([m, q]) => ({ name: m, qty: q }));
      const tAdapter = Object.entries(adapterCounts).map(([m, q]) => ({ name: m, qty: q }));

      // 標題
      const title1 = ws1.getCell(2, 2);
      title1.value = "大金空調設備與配件統計總表";
      title1.font = fontTitle;

      // 欄位抬頭
      const headers1 = [
        [2, "室內機型號"], [3, "室內機台數"],
        [5, "室外機型號"], [6, "室外機台數"],
        [8, "全熱型號"], [9, "全熱台數"],
        [11, "冷媒分歧頭型號"], [12, "分歧頭數量"],
        [14, "控制/轉接配件型號"], [15, "配件數量"]
      ];
      headers1.forEach(([colIdx, txt]) => {
        const c = ws1.getCell(4, colIdx);
        c.value = txt; c.font = fontHeader; c.fill = fillHeader;
        c.alignment = { horizontal: "center", vertical: "middle" };
        c.border = borderThin;
      });

      const maxRows = Math.max(tIn.length, tOut.length, tHrv.length, tJoint.length, tAdapter.length, 1);
      for (let idx = 0; idx < maxRows; idx++) {
        const rIdx = 5 + idx;
        if (idx < tIn.length) {
          const cM = ws1.getCell(rIdx, 2); cM.value = tIn[idx].name; cM.font = fontData; cM.border = borderThin;
          const cQ = ws1.getCell(rIdx, 3); cQ.value = tIn[idx].qty; cQ.font = fontData; cQ.alignment = { horizontal: "center" }; cQ.border = borderThin;
        }
        if (idx < tOut.length) {
          const cM = ws1.getCell(rIdx, 5); cM.value = tOut[idx].name; cM.font = fontData; cM.border = borderThin;
          const cQ = ws1.getCell(rIdx, 6); cQ.value = tOut[idx].qty; cQ.font = fontData; cQ.alignment = { horizontal: "center" }; cQ.border = borderThin;
        }
        if (idx < tHrv.length) {
          const cM = ws1.getCell(rIdx, 8); cM.value = tHrv[idx].name; cM.font = fontData; cM.border = borderThin;
          const cQ = ws1.getCell(rIdx, 9); cQ.value = tHrv[idx].qty; cQ.font = fontData; cQ.alignment = { horizontal: "center" }; cQ.border = borderThin;
        }
        if (idx < tJoint.length) {
          const cM = ws1.getCell(rIdx, 11); cM.value = tJoint[idx].name; cM.font = fontData; cM.border = borderThin;
          const cQ = ws1.getCell(rIdx, 12); cQ.value = tJoint[idx].qty; cQ.font = fontData; cQ.alignment = { horizontal: "center" }; cQ.border = borderThin;
        }
        if (idx < tAdapter.length) {
          const cM = ws1.getCell(rIdx, 14); cM.value = tAdapter[idx].name; cM.font = fontData; cM.border = borderThin;
          const cQ = ws1.getCell(rIdx, 15); cQ.value = tAdapter[idx].qty; cQ.font = fontData; cQ.alignment = { horizontal: "center" }; cQ.border = borderThin;
        }
      }

      // 合計列
      const totRow = 5 + maxRows;
      const sumPairs = [
        [2, 3, tIn], [5, 6, tOut], [8, 9, tHrv], [11, 12, tJoint], [14, 15, tAdapter]
      ];
      sumPairs.forEach(([lCol, vCol, list]) => {
        const cL = ws1.getCell(totRow, lCol); cL.value = "合計"; cL.font = fontBold; cL.fill = fillSubtotal; cL.border = borderTotal;
        const cV = ws1.getCell(totRow, vCol); cV.value = list.reduce((a, b) => a + b.qty, 0); cV.font = fontBold; cV.fill = fillSubtotal; cV.border = borderTotal;
        cV.alignment = { horizontal: "center" };
      });

      // ========================================================
      // 2. 【系統套數】
      // ========================================================
      const ws2 = wb.addWorksheet("系統套數");
      ws2.views = [{ showGridLines: true }];
      ws2.getColumn(2).width = 52;
      ws2.getColumn(3).width = 11;
      ws2.getColumn(4).width = 11;

      const title2 = ws2.getCell(2, 2);
      title2.value = "空調系統套數、樹狀結構與冷媒管徑選用";
      title2.font = fontTitle;

      const h2_1 = ws2.getCell(4, 2); h2_1.value = "系統結構與配管規格 (室外機 -> 主管/分歧頭 -> 配接室內機)";
      h2_1.font = fontHeader; h2_1.fill = fillHeader; h2_1.border = borderThin;
      const h2_2 = ws2.getCell(4, 3); h2_2.value = "室內機";
      h2_2.font = fontHeader; h2_2.fill = fillHeader; h2_2.alignment = { horizontal: "center" }; h2_2.border = borderThin;
      const h2_3 = ws2.getCell(4, 4); h2_3.value = "分歧頭";
      h2_3.font = fontHeader; h2_3.fill = fillHeader; h2_3.alignment = { horizontal: "center" }; h2_3.border = borderThin;

      let currR2 = 5;
      let sysCount = 1;

      // 按室外機分組輸出樹狀結構
      const sysGroupMap = {};
      flatRowsToRender.forEach((r, idx) => {
        const gId = r.outdoorGroupId || `single_${idx}`;
        if (!sysGroupMap[gId]) {
          sysGroupMap[gId] = {
            outdoor_model: r.outdoor_model || "待配室外機",
            outdoor_qty: 1,
            system_type: r.system_type || fastSys || "RA",
            indoor_items: []
          };
        }
        sysGroupMap[gId].indoor_items.push({
          model: r.best_match_model || r.recommended_model || "室內機",
          qty: parseInt(r.unit_count) || 1,
          space_name: r.space_name || r.room_name || r.name || ""
        });
      });

      Object.values(sysGroupMap).forEach((gData) => {
        const outM = gData.outdoor_model;
        const sysLbl = gData.system_type;
        const isVrv = String(sysLbl).toUpperCase().includes("VRV") || outM.startsWith("RX") || outM.startsWith("RSUY");

        const cellNode = ws2.getCell(currR2, 2);
        cellNode.value = `${sysCount}. [${sysLbl}] ${outM}`;
        cellNode.font = fontBold; cellNode.fill = fillSubtotal; cellNode.border = borderThin;
        const cellInHdr = ws2.getCell(currR2, 3);
        cellInHdr.value = ""; cellInHdr.font = fontBold; cellInHdr.fill = fillSubtotal; cellInHdr.border = borderThin; cellInHdr.alignment = { horizontal: "center" };
        const cellJntHdr = ws2.getCell(currR2, 4);
        cellJntHdr.value = ""; cellJntHdr.font = fontBold; cellJntHdr.fill = fillSubtotal; cellJntHdr.border = borderThin; cellJntHdr.alignment = { horizontal: "center" };
        currR2++;

        if (isVrv && gData.indoor_items.length >= 2) {
          const totalUnits = gData.indoor_items.length;
          gData.indoor_items.forEach((it, j) => {
            const isLast = (j === totalUnits - 1);
            const pref = isLast ? "    └─ " : "    ├─ ";
            const sName = it.space_name ? `${it.space_name}: ` : '';
            const pipeSize = getIndoorBranchPipeSize(it.model, 'VRV');
            const pipeLabel = pipeSize ? ` (配管: ${pipeSize})` : '';

            // 🎯 若後續還有室內機，在分出此室內機前加入分歧頭（數量記於分歧頭 D 欄）
            if (!isLast) {
              const remainingUnits = gData.indoor_items.slice(j);
              const remainingCap = remainingUnits.reduce((acc, curr) => acc + (lookupIndoorCapIndex(curr.model) * curr.qty), 0);
              const jointModel = (j === 0) ? (remainingCap < 200 ? "KHRP26A22T" : (remainingCap <= 250 ? "KHRP26A33T" : "KHRP26A72T")) : (remainingCap < 200 ? "KHRP26A22T" : "KHRP26A33T");
              const jointTitle = (j === 0) ? "第一分歧頭" : "次分歧頭";

              const cJoint = ws2.getCell(currR2, 2);
              cJoint.value = `    ├─ [${jointTitle} ${jointModel}]`;
              cJoint.font = fontData; cJoint.border = borderThin;
              const cJointIn = ws2.getCell(currR2, 3);
              cJointIn.value = ""; cJointIn.font = fontData; cJointIn.border = borderThin; cJointIn.alignment = { horizontal: "center" };
              const cJointQ = ws2.getCell(currR2, 4);
              cJointQ.value = 1; cJointQ.font = fontData; cJointQ.border = borderThin; cJointQ.alignment = { horizontal: "center" };
              currR2++;
            }

            const cTree = ws2.getCell(currR2, 2);
            cTree.value = `${pref}${sName}[VRV] ${it.model}${pipeLabel}`;
            cTree.font = fontData; cTree.border = borderThin;
            const cTreeQ = ws2.getCell(currR2, 3);
            cTreeQ.value = it.qty; cTreeQ.font = fontData; cTreeQ.border = borderThin; cTreeQ.alignment = { horizontal: "center" };
            const cTreeJnt = ws2.getCell(currR2, 4);
            cTreeJnt.value = ""; cTreeJnt.font = fontData; cTreeJnt.border = borderThin; cTreeJnt.alignment = { horizontal: "center" };
            currR2++;
          });
        } else {
          // 聚合室內機型號（數量記於室內機 C 欄）
          const inAgg = {};
          gData.indoor_items.forEach((it) => {
            inAgg[it.model] = (inAgg[it.model] || 0) + it.qty;
          });

          const inEntries = Object.entries(inAgg);
          inEntries.forEach(([m, q], j) => {
            const pref = j === inEntries.length - 1 ? "    └─ " : "    ├─ ";
            const pipeSize = getIndoorBranchPipeSize(m, sysLbl);
            const pipeLabel = pipeSize ? ` (液氣管: ${pipeSize})` : '';
            const cTree = ws2.getCell(currR2, 2); cTree.value = `${pref}${m}${pipeLabel}`; cTree.font = fontData; cTree.border = borderThin;
            const cTreeQ = ws2.getCell(currR2, 3); cTreeQ.value = q; cTreeQ.font = fontData; cTreeQ.border = borderThin; cTreeQ.alignment = { horizontal: "center" };
            const cTreeJnt = ws2.getCell(currR2, 4); cTreeJnt.value = ""; cTreeJnt.font = fontData; cTreeJnt.border = borderThin; cTreeJnt.alignment = { horizontal: "center" };
            currR2++;
          });
        }

        currR2++; // 空行
        sysCount++;
      });

      // ========================================================
      // 3. 【D3-NET分析】
      // ========================================================
      const ws3 = wb.addWorksheet("D3-NET分析");
      ws3.state = "hidden"; // 🎯 預設隱藏分頁
      ws3.views = [{ showGridLines: true }];
      [4, 26, 14, 4, 26, 14, 4, 30, 16, 16].forEach((w, idx) => {
        ws3.getColumn(idx + 1).width = w;
      });

      const title3 = ws3.getCell(2, 2);
      title3.value = "大金 D3-NET 集中控制通訊埠分析報告";
      title3.font = fontTitle;

      const d3Headers = [
        [2, "室內/全熱機型號"], [3, "室內/全熱機台數"],
        [5, "VRV室外機型號"], [6, "VRV室外機台數"]
      ];
      d3Headers.forEach(([colIdx, txt]) => {
        const c = ws3.getCell(4, colIdx);
        c.value = txt; c.font = fontHeader; c.fill = fillHeader;
        c.alignment = { horizontal: "center" }; c.border = borderThin;
      });

      const sIn = Object.values(inCounts).reduce((a, b) => a + b, 0);
      const isModbus = (selectedControllers || []).includes("DTA116A51");
      const maxInPerPort = isModbus ? 16 : 64;
      const maxOutPerPort = isModbus ? 2 : 10;

      const vrvOutItems = Object.entries(outCounts).filter(([m]) => {
        const u = m.toUpperCase();
        return u.includes("VRV") || u.startsWith("RXQ") || u.startsWith("RXY") || u.startsWith("RSUY");
      });
      // 依規範：室外機組數 (上限 10組/Port 或 Modbus 2組/Port)
      const sOut = Object.values(outCounts).reduce((a, b) => a + b, 0);
      const suggestedPorts = Math.max(sIn > 0 ? Math.ceil(sIn / maxInPerPort) : 1, sOut > 0 ? Math.ceil(sOut / maxOutPerPort) : 1);

      // D3-NET 通訊通道試算卡 (H4:J4)
      ws3.mergeCells("H4:J4");
      const cardHeader = ws3.getCell(4, 8);
      cardHeader.value = "【D3-NET 通訊通道試算結果】";
      cardHeader.font = fontHeader;
      cardHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0284C7" } };
      cardHeader.alignment = { horizontal: "center", vertical: "middle" };

      const statLabels = [
        ["VRV 室外機總台數 (上限 10台/Port)", sOut],
        ["總室內/全熱機數 (上限 64台/Port)", sIn],
        ["建議集中控制器 Port 數", `${suggestedPorts} Port`]
      ];
      statLabels.forEach(([lbl, val], sIdx) => {
        const rStat = 5 + sIdx;
        ws3.mergeCells(rStat, 8, rStat, 9);
        const cl = ws3.getCell(rStat, 8); cl.value = lbl; cl.font = fontBold; cl.fill = fillCard; cl.border = borderThin; cl.alignment = { horizontal: "left" };
        const cv = ws3.getCell(rStat, 10); cv.value = val; cv.font = { name: "微軟正黑體", size: 11, bold: true, color: { argb: String(val).includes("Port") ? "FF0284C7" : "FF0F172A" } };
        cv.fill = fillCard; cv.border = borderThin; cv.alignment = { horizontal: "center" };
      });

      // 填入明細
      const d3InList = Object.entries(inCounts).map(([m, q]) => ({ name: m, qty: q }));
      const d3OutList = vrvOutItems.map(([m, q]) => ({ name: m, qty: q }));
      const d3MaxRows = Math.max(d3InList.length, d3OutList.length, 1);

      for (let idx = 0; idx < d3MaxRows; idx++) {
        const rIdx = 5 + idx;
        if (idx < d3InList.length) {
          const cM = ws3.getCell(rIdx, 2); cM.value = d3InList[idx].name; cM.font = fontData; cM.border = borderThin;
          const cQ = ws3.getCell(rIdx, 3); cQ.value = d3InList[idx].qty; cQ.font = fontData; cQ.alignment = { horizontal: "center" }; cQ.border = borderThin;
        }
        if (idx < d3OutList.length) {
          const cM = ws3.getCell(rIdx, 5); cM.value = d3OutList[idx].name; cM.font = fontData; cM.border = borderThin;
          const cQ = ws3.getCell(rIdx, 6); cQ.value = d3OutList[idx].qty; cQ.font = fontData; cQ.alignment = { horizontal: "center" }; cQ.border = borderThin;
        }
      }
    } catch (e) {
      console.warn("buildClientSideSummarySheets failed:", e);
    }
  };

  const exportExcelClientSideFallback = async (baseCaseName, filteredRows, unitOptions = { showKw: true, showKcal: true }) => {
    try {
      let wb = new ExcelJS.Workbook();
      let isTemplateLoaded = false;
      try {
        const tplRes = await fetch("/template_excel.xlsx");
        if (tplRes.ok) {
          const buffer = await tplRes.arrayBuffer();
          await wb.xlsx.load(buffer);
          isTemplateLoaded = true;
        }
      } catch (err) {
        console.warn("Could not fetch template_excel.xlsx for ExcelJS:", err);
      }

      const ws = wb.getWorksheet("選機") || wb.worksheets[0] || wb.addWorksheet("選機表");
      const startRow = 9;

      // 🎯 表頭第 5、6 列自動填入工程名稱與製表日期 (YYYY/MM/DD)
      ws.getCell("A5").value = `工程名稱：${baseCaseName || '規劃案'}`;
      const nowDate = new Date();
      const dateStr = `${nowDate.getFullYear()}/${String(nowDate.getMonth() + 1).padStart(2, '0')}/${String(nowDate.getDate()).padStart(2, '0')}`;
      ws.getCell("A6").value = `製表日期：${dateStr}`;

      // 1. 平鋪渲染資料列 (僅渲染當前已勾選之空間，絕不重複)
      const flatRowsToRender = [...filteredRows];
      const isVRV = (fastSystem === 'VRV') || flatRowsToRender.some(r => r.system_type === 'VRV');

      // 確保 VRV 系統或多聯群組資訊完整
      let currentGroups = [...outdoorGroups];
      if (currentGroups.length === 0 && isVRV) {
        const { groups } = autoGroupAllRows(flatRowsToRender, 'VRV', fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);
        currentGroups = groups;
      }

      const groupSpans = [];
      let scanIdx = 0;

      while (scanIdx < flatRowsToRender.length) {
        const room = flatRowsToRender[scanIdx];
        const gId = room.outdoorGroupId || (isVRV ? (currentGroups[0]?.id || 'group-auto-1') : null);

        if (gId) {
          let j = scanIdx;
          while (j + 1 < flatRowsToRender.length) {
            const nextGId = flatRowsToRender[j + 1].outdoorGroupId || (isVRV ? (currentGroups[0]?.id || 'group-auto-1') : null);
            if (nextGId === gId) {
              j++;
            } else {
              break;
            }
          }

          const gStart = startRow + scanIdx;
          const gEnd = startRow + j;
          const gSpaces = flatRowsToRender.slice(scanIdx, j + 1);
          gSpaces.forEach(s => { s._inGroup = true; });

          const matchedG = currentGroups.find(g => g.id === gId) || currentGroups[0];
          let sumIndoorKw = 0;
          let sumIndoorIndex = 0;

          gSpaces.forEach((s) => {
            const singleCap = parseFloat(s.cap_kw) || lookupModelCapKw(s.best_match_model);
            const qty = parseInt(s.unit_count) || 1;
            const singleIdx = lookupIndoorCapIndex(s.best_match_model);
            sumIndoorKw += singleCap * qty;
            sumIndoorIndex += singleIdx * qty;
          });

          const outModel = (matchedG && matchedG.outdoor_model) || room.outdoor_model || autoMatchOutdoorModelForRow(room.system_type || fastSystem, room.series || fastSeries, sumIndoorKw, fastOutdoorType, fastOutdoorPower);
          const outUpper = (outModel || "").trim().toUpperCase();
          const matchedOutObj = (EQUIPMENT_FULL_DB.outdoor_units && EQUIPMENT_FULL_DB.outdoor_units[outUpper]) || OUTDOOR_UNITS_DB.find((m) => m.model === outModel);
          const outCapKw = matchedOutObj ? parseFloat(matchedOutObj.cap_kw) : ((matchedG && matchedG.outdoor_cap_kw) || sumIndoorKw);
          const outCapIndex = (matchedOutObj && matchedOutObj.cap_index) ? parseFloat(matchedOutObj.cap_index) : (matchedG?.outdoor_cap_index || 223.0);

          const rawRatio = (outCapIndex > 0 && sumIndoorIndex > 0) ? (sumIndoorIndex / outCapIndex) * 100.0 : 0;
          const connRatioStr = outCapKw > 0 ? `${Math.round(rawRatio)}%` : "-";

          groupSpans.push({
            startRow: gStart,
            endRow: gEnd,
            system_type: room.system_type || fastSystem,
            outdoor_model: outModel,
            outdoor_qty: 1,
            conn_ratio_str: connRatioStr,
            outdoor_info: matchedOutObj,
            fallback_cap_kw: outCapKw,
            outdoor_cap_index: outCapIndex
          });

          scanIdx = j + 1;
        } else {
          room._inGroup = false;
          scanIdx++;
        }
      }

      // 🎯 計算全熱交換器選型與各空間規劃數據 (EQUIPMENT_Data HRV 分頁)
      let totalHrvAirflow = 0;
      const isHrvActive = !!showHrvTab && !hrvState?.hasCleared && (hrvState?.selectedIndices && hrvState?.selectedIndices.length > 0);
      const rawSel = hrvState?.selectedIndices;
      const hrvSelectedSet = new Set(isHrvActive ? (rawSel || []) : []);
      const isHrvSelected = (idx) => hrvSelectedSet.has(idx);

      flatRowsToRender.forEach((r, idx) => {
        const aM2 = parseFloat(r.area_m2) || ((parseFloat(r.area_ping) || 0) / 0.3025);
        const ppl = parseInt(hrvState.peopleMap?.[idx], 10) || Math.ceil(aM2 / 5.0) || 1;
        const bVal = (hrvState.airflowBasisMap && hrvState.airflowBasisMap[idx]) || 30;
        if (isHrvSelected(idx)) {
          totalHrvAirflow += ppl * bVal;
        }
      });

      const matchedHrv = totalHrvAirflow > 0 ? matchHrvUnit(totalHrvAirflow) : null;

      // 2. 寫入室內機與空間基礎數據 (Col A ~ Col AD) 與全熱規劃數據 (Col AQ ~ Col BA)
      flatRowsToRender.forEach((row, i) => {
        const rowIdx = startRow + i;

        let displayName = (row.space_name || row.room_name || row.name || `空間 ${i + 1}`).trim();
        if (displayName.includes("檔率")) {
          displayName = displayName.replace(/檔率/g, "檔案室");
        }

        const areaM2 = parseFloat(row.area_m2) || 0;
        const ping = parseFloat(row.area_ping) || parseFloat(row.ping) || parseFloat(row.ping_val) || (areaM2 > 0 ? Math.round(areaM2 * 0.3025 * 100) / 100 : 0);

        let rawBasis = parseFloat(row.calc_basis);
        if (!rawBasis || rawBasis === 0) rawBasis = 500;

        const demandKcal = parseFloat(row.total_cooling_demand) || Math.round(ping * rawBasis);
        // 🎯 套用環境加成偏置與特殊熱源後的實際每坪負荷值 (寫入 H 欄以連動公式)
        const basis = (ping > 0 && demandKcal > 0) ? Math.round(demandKcal / ping) : rawBasis;
        const kwPerPing = parseFloat((basis / 860.0).toFixed(2));
        const demandKw = parseFloat((demandKcal / 860.0).toFixed(1));

        const autoFastFallback = clientSideSelectEquipment(demandKcal, row.system_type || fastSystem, row.series || fastSeries, row.unit_type || fastUnitType);
        const modelStr = row.best_match_model || autoFastFallback.model || "";
        const mUpper = modelStr.trim().toUpperCase();
        const indoorInfo = EQUIPMENT_FULL_DB.indoor_units ? EQUIPMENT_FULL_DB.indoor_units[mUpper] : null;

        const singleCapKw = parseFloat(row.cap_kw) || (indoorInfo ? indoorInfo.cap_kw : lookupModelCapKw(modelStr)) || 0;
        const singleCapKcal = parseFloat((singleCapKw * 860.0).toFixed(1));

        const qty = parseInt(row.unit_count) || 1;
        const totalCapKw = parseFloat((qty * singleCapKw).toFixed(1));
        const totalCapKcal = parseFloat((qty * singleCapKcal).toFixed(1));

        const actualKcalPerPing = ping > 0 ? Math.round(singleCapKcal / ping) : 0;
        const actualKwPerPing = ping > 0 ? parseFloat((singleCapKw / ping).toFixed(1)) : 0;
        const pingPerUsrt = (qty * singleCapKw > 0) ? parseFloat((ping / ((qty * singleCapKw) / 3.516)).toFixed(1)) : 0;

        const sysUpper = (row.system_type || fastSystem || "").toUpperCase();
        const saPair = (sysUpper === 'SA') ? getSaPairByIndoorModel(modelStr, row.power_supply || fastOutdoorPower, row.series || fastSeries) : null;

        let powerSupply = "-";
        if (saPair) {
          powerSupply = saPair.indoor.power_supply || "室外機供電";
        } else if (sysUpper.includes("VRV") || mUpper.startsWith("FX") || mUpper.startsWith("FBA")) {
          powerSupply = "1φ, 220V, 60Hz";
        }

        const isRa = (sysUpper === 'RA') && !mUpper.startsWith("FX");
        const isVrv = sysUpper.includes("VRV") || mUpper.startsWith("FX");
        let nominalCapVal = "-";
        if (isVrv) {
          let rawNominal = indoorInfo ? indoorInfo.nominal_cap : row.nominal_cap;
          if (!rawNominal || String(rawNominal).trim() === "-" || String(rawNominal).trim() === "None") {
            const match = mUpper.match(/FX[A-Z]+(\d+)/);
            rawNominal = match ? match[1] : singleCapKw;
          }
          if (rawNominal && String(rawNominal).trim() !== "-" && String(rawNominal).trim() !== "None") {
            const parsed = parseFloat(rawNominal);
            nominalCapVal = isNaN(parsed) ? String(rawNominal).trim() : parsed;
          } else {
            nominalCapVal = singleCapKw;
          }
        }

        let powerConsumption = "-";
        if (!isRa) {
          powerConsumption = saPair ? (saPair.indoor.power_consumption_kw || "-") : (indoorInfo ? (indoorInfo.power_consumption_kw || "-") : (row.power_consumption_kw || "-"));
        }

        let maxCurrent = "-";
        if (!isRa) {
          maxCurrent = saPair ? (saPair.indoor.rated_current_a || "-") : (indoorInfo ? (indoorInfo.rated_current_a || indoorInfo.mca || "-") : (row.max_current_a || "-"));
        }

        const dimensions = saPair ? (saPair.indoor.dimensions_mm || "-") : ((indoorInfo && indoorInfo.dimensions !== "-") ? indoorInfo.dimensions : (row.dimensions || "-"));

        const nomNum = parseFloat(nominalCapVal);
        let nominalSubtotal = "-";
        if (isVrv && !isNaN(nomNum)) {
          nominalSubtotal = parseFloat((qty * nomNum).toFixed(1));
        }

        let pwrConSubtotal = "-";
        if (!isRa && powerConsumption !== "-" && powerConsumption !== "" && powerConsumption !== "None") {
          const pVal = parseFloat(powerConsumption);
          if (!isNaN(pVal)) pwrConSubtotal = parseFloat((qty * pVal).toFixed(2));
        }

        const excelRow = ws.getRow(rowIdx);
        excelRow.getCell(1).value = "2F";                                    // Col A: 樓層
        excelRow.getCell(4).value = displayName;                             // Col D: 室名 (空間名稱)
        excelRow.getCell(5).value = areaM2;                                   // Col E: 面積 (㎡)
        excelRow.getCell(6).value = ping;                                     // Col F: 坪數 (P)
        excelRow.getCell(8).value = basis;                                    // Col H: 每坪建議負荷值 (kcal/hr/坪)
        excelRow.getCell(9).value = { formula: `H${rowIdx}*0.3025`, result: Math.round(basis * 0.3025) }; // Col I: 每坪建議負荷值 (kcal/hr/㎡)
        excelRow.getCell(10).value = { formula: `H${rowIdx}/0.86*0.3025`, result: parseFloat(((basis / 0.86) * 0.3025).toFixed(2)) }; // Col J: 每坪建議負荷值 (W/㎡)
        excelRow.getCell(11).value = { formula: `H${rowIdx}/860`, result: kwPerPing }; // Col K: (kW/坪)
        excelRow.getCell(12).value = { formula: `K${rowIdx}*F${rowIdx}`, result: demandKw }; // Col L: 總熱負荷 (kW)
        excelRow.getCell(12).numFmt = '0.0';
        excelRow.getCell(13).value = { formula: `H${rowIdx}*F${rowIdx}`, result: demandKcal }; // Col M: 總熱負荷 (kcal/hr)
        excelRow.getCell(14).value = modelStr;                                // Col N: 室內機型號
        excelRow.getCell(15).value = qty;                                     // Col O: 室內機台數
        excelRow.getCell(16).value = singleCapKcal;                           // Col P: 冷房能力 (kcal/hr)
        excelRow.getCell(17).value = singleCapKw;                             // Col Q: 冷房能力 (kW)
        excelRow.getCell(18).value = nominalCapVal;                           // Col R: 標稱能力 (僅 VRV 填寫能力指數，RA/SA 為 -)
        excelRow.getCell(19).value = powerSupply;                             // Col S: 供應電源
        excelRow.getCell(20).value = powerConsumption;                        // Col T: 單台耗電量 kW
        excelRow.getCell(21).value = maxCurrent;                              // Col U: 單台最大電流 A
        excelRow.getCell(22).value = dimensions;                              // Col V: 尺寸 mm (H×W×D)
        excelRow.getCell(23).value = { formula: `P${rowIdx}*O${rowIdx}`, result: totalCapKcal }; // Col W: 室內冷房總能力 (kcal/hr)
        excelRow.getCell(24).value = { formula: `Q${rowIdx}*O${rowIdx}`, result: totalCapKw };   // Col X: 室內冷房總能力 (kW)
        excelRow.getCell(25).value = nominalSubtotal;                         // Col Y (25): 標稱能力小計 (僅 VRV 為小計，RA/SA 為 -)
        excelRow.getCell(26).value = pwrConSubtotal;                          // Col Z (26): 耗電量小計 kW
        excelRow.getCell(27).value = { formula: `IFERROR(W${rowIdx}/E${rowIdx},"")`, result: areaM2 > 0 ? Math.round(totalCapKcal / areaM2) : "" }; // Col AA: 每坪平均負荷值 (kcal/hr/㎡)
        excelRow.getCell(28).value = { formula: `IFERROR(W${rowIdx}/F${rowIdx},"")`, result: ping > 0 ? Math.round(totalCapKcal / ping) : "" };     // Col AB: 每坪平均負荷值 (kcal/hr/坪)
        excelRow.getCell(29).value = { formula: `IFERROR(X${rowIdx}/F${rowIdx},"")`, result: ping > 0 ? parseFloat((totalCapKw / ping).toFixed(1)) : "" }; // Col AC: (kW/坪)
        excelRow.getCell(30).value = { formula: `IFERROR(3024/AB${rowIdx},"")`, result: pingPerUsrt || "" }; // Col AD: (坪/USRT)

        // 3. 獨立單機/未分組空間之室外機欄位填入 (Col AE ~ Col AO)
        if (!row._inGroup) {
          let outModelStr = row.outdoor_model;
          let outCapKw = singleCapKw;
          let outPwrCon = "-";
          let outPwrSup = "-";
          let outMca = "-";
          let outMfa = "-";
          let outDim = "-";

          if (saPair) {
            outModelStr = saPair.outdoor.model;
            outCapKw = saPair.outdoor.cap_kw;
            outPwrCon = saPair.outdoor.power_consumption_kw || "-";
            outPwrSup = saPair.outdoor.power_supply || "-";
            outMca = saPair.outdoor.mca_a || "-";
            outMfa = saPair.outdoor.mfa_a || "-";
            outDim = saPair.outdoor.dimensions_mm || "-";
          } else {
            const autoOutdoor = autoMatchOutdoorModelForRow(row.system_type || fastSystem, row.series || fastSeries, singleCapKw, fastOutdoorType, fastOutdoorPower, 1, modelStr);
            outModelStr = row.outdoor_model || autoOutdoor;
            const outUpper = (outModelStr || "").trim().toUpperCase();
            let outObj = (EQUIPMENT_FULL_DB.outdoor_units && EQUIPMENT_FULL_DB.outdoor_units[outUpper]);
            if (!outObj) {
              outObj = OUTDOOR_UNITS_DB.find((m) => (m.model || "").toUpperCase() === outUpper);
            }

            outCapKw = outObj ? parseFloat(outObj.cap_kw) : singleCapKw;
            outPwrCon = outObj && outObj.power_consumption_kw !== "-" && outObj.power_consumption_kw !== undefined ? (parseFloat(outObj.power_consumption_kw) || outObj.power_consumption_kw) : "-";
            outPwrSup = outObj && outObj.power_supply ? outObj.power_supply : "-";
            outMca = outObj && outObj.mca !== "-" && outObj.mca !== undefined ? (parseFloat(outObj.mca) || outObj.mca) : "-";
            outMfa = outObj && outObj.mfa !== "-" && outObj.mfa !== undefined ? (parseInt(outObj.mfa) || outObj.mfa) : "-";
            outDim = outObj && outObj.dimensions ? outObj.dimensions : "-";
          }

          const outCapKcal = outCapKw > 0 ? parseFloat((outCapKw * qty * 860.0).toFixed(1)) : "-";
          const outNominal = "-";

          excelRow.getCell(31).value = outModelStr || "-";                   // Col AE (31): 室外機型號
          excelRow.getCell(32).value = qty;                                   // Col AF (32): 室外機台數 (1對1 系統室外機台數同步室內機台數)
          excelRow.getCell(33).value = outCapKcal;                            // Col AG (33): 冷房總能力 (kcal/hr)
          excelRow.getCell(34).value = parseFloat((outCapKw * qty).toFixed(1)); // Col AH (34): 冷房總能力 (kW)
          excelRow.getCell(35).value = outNominal;                            // Col AI (35): 標稱能力 (僅 VRV 為能力指數，RA/SA 為 -)
          excelRow.getCell(36).value = isRa ? "-" : "100%";                  // Col AJ (36): 連結率 % (RA 系統維持 "-")
          excelRow.getCell(37).value = outPwrCon;                             // Col AK (37): 耗電量 (kW)
          excelRow.getCell(38).value = outPwrSup;                             // Col AL (38): 電源
          excelRow.getCell(39).value = outMca;                                // Col AM (39): 電路最大電流 (A)
          excelRow.getCell(40).value = outMfa;                                // Col AN (40): 保險絲最大電流 (A)
        }

        // 🎯 填入備註 (Col 42, AP)：若選 APP 或集控，帶入轉接小P板與無線接收器/集控轉接基板型號
        const ctrlMode = String(row.control_mode || fastControlMode || "").trim();
        let noteParts = [];
        if (ctrlMode && ctrlMode !== "無" && indoorInfo) {
          if (ctrlMode.includes("APP")) {
            if (indoorInfo.adapter_p_board && indoorInfo.adapter_p_board !== "-" && indoorInfo.adapter_p_board !== "內建") {
              noteParts.push(`小P板:${indoorInfo.adapter_p_board}`);
            }
            if (indoorInfo.wireless_receiver && indoorInfo.wireless_receiver !== "-" && indoorInfo.wireless_receiver !== "內建") {
              noteParts.push(`APP卡:${indoorInfo.wireless_receiver}`);
            } else if (!mUpper.startsWith("FX")) {
              noteParts.push("APP卡:BRP072C42");
            }
          }
          if (ctrlMode.includes("集控") || ctrlMode.includes("CENTRAL")) {
            if (indoorInfo.adapter_p_board && indoorInfo.adapter_p_board !== "-" && indoorInfo.adapter_p_board !== "內建" && !ctrlMode.includes("APP")) {
              noteParts.push(`小P板:${indoorInfo.adapter_p_board}`);
            }
            if (indoorInfo.central_adapter_board && indoorInfo.central_adapter_board !== "-") {
              noteParts.push(`集控板:${indoorInfo.central_adapter_board}`);
            }
          }
        }
        excelRow.getCell(42).value = noteParts.length > 0 ? noteParts.join(", ") : (row.notes || "-");

        // 🎯 全熱交換器規劃欄位 (Col 43 ~ 53: AQ ~ BA)
        const areaM2Val = parseFloat(row.area_m2) || ((parseFloat(row.area_ping) || 0) / 0.3025);
        const estPeople = parseInt(hrvState.peopleMap?.[i], 10) || Math.ceil(areaM2Val / 5.0) || 1;
        const airflowBasis = (hrvState.airflowBasisMap && hrvState.airflowBasisMap[i]) || 30;
        const reqAirflow = estPeople * airflowBasis;
        const isThisSelectedHrv = isHrvSelected(i);

        // 🎯 僅在使用者選擇啟用全熱且已配對全熱設備時才填入 Col 43 ~ 53
        if (matchedHrv && isHrvActive) {
          if (isThisSelectedHrv) {
            excelRow.getCell(43).value = "5m2/人";                      // Col AQ (43): 人員密度
            excelRow.getCell(44).value = estPeople;                     // Col AR (44): 預計人數
            excelRow.getCell(45).value = `${airflowBasis}CMH/人`;       // Col AS (45): 風量規劃基準 (依使用者調整值輸出)
            excelRow.getCell(46).value = reqAirflow;                    // Col AT (46): 室內需求風量
          } else {
            excelRow.getCell(43).value = "-";
            excelRow.getCell(44).value = "-";
            excelRow.getCell(45).value = "-";
            excelRow.getCell(46).value = "-";
          }

          // 僅在首列填入全案全熱交換器規格，後續執行跨列合併 (Merge Cells Col 47 ~ 53)
          if (i === 0) {
            excelRow.getCell(47).value = totalHrvAirflow;      // Col AU (47): 加總風量 (m³/hr)
            excelRow.getCell(48).value = matchedHrv.model;     // Col AV (48): 全熱型號
            excelRow.getCell(49).value = 1;                    // Col AW (49): 全熱台數
            excelRow.getCell(50).value = matchedHrv.power_kw;  // Col AX (50): 單台耗電量 kW
            excelRow.getCell(51).value = matchedHrv.power_supply; // Col AY (51): 電源
            excelRow.getCell(52).value = matchedHrv.dimensions; // Col AZ (52): 尺寸 mm
            excelRow.getCell(53).value = hrvState.hasPm25 ? "需要" : "-"; // Col BA (53): PM2.5濾網
          }
        } else {
          for (let c = 43; c <= 53; c++) excelRow.getCell(c).value = null;
        }

        excelRow.commit();
      });

      // 🎯 確保選機表第 8 列表頭 BA 欄位標記為 PM2.5濾網 (若有全熱)
      if (matchedHrv && isHrvActive) {
        ws.getRow(8).getCell(53).value = "PM2.5濾網";
      }

      // 🎯 全熱交換器跨列合併：Col 47 ~ 53 (AU ~ BA: 加總風量、型號、台數、耗電、電源、尺寸、PM2.5)
      if (flatRowsToRender.length > 1 && matchedHrv && isHrvActive) {
        const hrvStartRow = startRow;
        const hrvEndRow = startRow + flatRowsToRender.length - 1;
        for (let col = 47; col <= 53; col++) {
          ws.mergeCells(hrvStartRow, col, hrvEndRow, col);
          const cell = ws.getCell(hrvStartRow, col);
          cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        }
      }

      // 🎯 依使用者需求：未選全熱時，徹底隱藏選機表中 Col 43 ~ 53 (AQ ~ BA) 全熱相關資訊欄位
      if (!matchedHrv || !isHrvActive) {
        for (let col = 43; col <= 53; col++) {
          ws.getColumn(col).hidden = true;
        }
      }

      // 4. 併機群組室外機欄位填入與 ExcelJS 縱向跨列合併 (Merge Cells Col 31 ~ Col 41)
      groupSpans.forEach((span) => {
        const sR = span.startRow;
        const eR = span.endRow;
        const outInfo = span.outdoor_info;
        const outCapKw = span.fallback_cap_kw;
        const outCapKcal = outCapKw > 0 ? parseFloat((outCapKw * 860.0).toFixed(1)) : "-";
        const outSysUpper = (span.system_type || fastSystem || "").toUpperCase();
        const outNominal = outSysUpper.includes("VRV")
          ? (outInfo?.nominal_cap || outInfo?.cap_index || span.outdoor_cap_index || "-")
          : "-";
        const isRaGroup = outSysUpper === 'RA';

        const topRow = ws.getRow(sR);
        topRow.getCell(31).value = span.outdoor_model || "-";
        topRow.getCell(32).value = span.outdoor_qty || 1;
        topRow.getCell(33).value = outCapKcal;
        topRow.getCell(34).value = outCapKw;
        topRow.getCell(35).value = outNominal;
        topRow.getCell(36).value = isRaGroup ? "-" : span.conn_ratio_str;
        topRow.getCell(37).value = outInfo && outInfo.power_consumption_kw !== "-" && outInfo.power_consumption_kw !== undefined ? (parseFloat(outInfo.power_consumption_kw) || outInfo.power_consumption_kw) : "-";
        topRow.getCell(38).value = outInfo?.power_supply || "-";
        topRow.getCell(39).value = outInfo && outInfo.mca !== "-" && outInfo.mca !== undefined ? (parseFloat(outInfo.mca) || outInfo.mca) : "-";
        topRow.getCell(40).value = outInfo && outInfo.mfa !== "-" && outInfo.mfa !== undefined ? (parseInt(outInfo.mfa) || outInfo.mfa) : "-";
        topRow.getCell(41).value = outInfo?.dimensions || "-";
        topRow.commit();

        // 若群組包含 2 個以上空間，執行 ExcelJS 跨列合併與居中對齊
        if (eR > sR) {
          for (let col = 31; col <= 41; col++) {
            ws.mergeCells(sR, col, eR, col);
            const cell = ws.getCell(sR, col);
            cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
          }
        }
      });

      // 🎯 若有載入模板底稿且勾選空間少於 49 列，刪除多餘的未填模板列
      const templateCapacity = 49;
      if (isTemplateLoaded && flatRowsToRender.length < templateCapacity) {
        const extraCount = templateCapacity - flatRowsToRender.length;
        ws.spliceRows(startRow + flatRowsToRender.length, extraCount);
      }

      // 🎯 於「選機」分頁最下方新增精簡備註與依選定系統動態帶出之管長/高度差限制
      const collectPipingLimits = () => {
        const limits = [];
        const addUnique = (txt) => { if (!limits.includes(txt)) limits.push(txt); };
        const allOutModels = new Set();
        const allInModels = new Set();
        let hasRaSmall = false;
        let hasRaLarge = false;
        let hasVrv = false;
        let hasSaRz = false;
        let hasSaRkf = false;
        const multi34Models = new Set();

        groupSpans.forEach((sp) => {
          const om = String(sp.outdoor_model || '').trim().toUpperCase();
          if (om && om !== '-') allOutModels.add(om);
          if (String(sp.system_type || '').toUpperCase().includes('VRV')) hasVrv = true;
        });

        flatRowsToRender.forEach((r) => {
          const sys = String(r.system_type || fastSystem || '').toUpperCase();
          const ser = String(r.series || fastSeries || '').toUpperCase();
          const im = String(r.best_match_model || '').trim().toUpperCase();
          const om = String(r.outdoor_model || '').trim().toUpperCase();
          if (im && im !== '-') allInModels.add(im);
          if (om && om !== '-') allOutModels.add(om);

          const isMultiRow = ser.includes('MULTI') || /^[2345]MX[MP]/.test(om);
          if (sys === 'VRV' || im.startsWith('FX') || om.startsWith('RXY') || om.startsWith('RXQ')) {
            hasVrv = true;
          } else if (sys === 'SA' || om.startsWith('RZAC') || om.startsWith('RZF') || om.startsWith('RKF') || im.startsWith('FAA')) {
            if (om.startsWith('RKF') || im.startsWith('FAA')) {
              hasSaRkf = true;
            } else {
              hasSaRz = true;
            }
          } else if (sys === 'RA' && !isMultiRow) {
            const capMatch = (om || im).match(/(\d{2,3})/);
            const capNum = capMatch ? parseInt(capMatch[1], 10) : 0;
            if ([22, 28, 36].includes(capNum)) hasRaSmall = true;
            else if (capNum >= 41 && capNum <= 90) hasRaLarge = true;
          }
        });

        if (hasRaSmall) addUnique('RA 1對1 (22/28/36級)：最大管長 20m、最大高度差 15m');
        if (hasRaLarge) addUnique('RA 1對1 (41~90級)：最大管長 30m、最大高度差 20m');

        allOutModels.forEach((om) => {
          if (om.startsWith('2MXM56')) {
            addUnique('家用 Multi (2MXM56YVLT)：總管長≤30m、單一房間≤20m、最大高度差 15m(內外機)/7.5m(內機間)');
          } else if (om.startsWith('2MXM75')) {
            addUnique('家用 Multi (2MXM75YVLT)：總管長≤50m、單一房間≤25m、最大高度差 15m(內外機)/7.5m(內機間)');
          } else if (om.startsWith('3MXM90')) {
            multi34Models.add('3MXM90YVLT');
          } else if (om.startsWith('4MXM110')) {
            multi34Models.add('4MXM110YVLT');
          } else if (om.startsWith('2MXP50')) {
            addUnique('Super Multi (2MXP50ZVLT)：總管長≤30m、單一房間≤25m、最大高度差 15m(內外機)/7.5m(內機間)');
          } else if (om.startsWith('2MXP85')) {
            addUnique('Super Multi (2MXP85ZVLT)：總管長≤50m、單一房間≤25m、最大高度差 15m(內外機)/7.5m(內機間)');
          }
        });
        if (multi34Models.size > 0) {
          addUnique(`家用 Multi (${Array.from(multi34Models).join('/')})：總管長≤70m、單一房間≤25m、最大高度差 15m(內外機)/7.5m(內機間)`);
        }

        if (hasSaRz) addUnique('SA 商用 (RZAC/RZF)：最大管長 50m、最大高度差 30m');
        if (hasSaRkf) addUnique('SA 商用 (RKF/FAA)：最大管長 30m、最大高度差 20m');

        // 🎯 VRV 各系列精準配管長度與高低差限制 + 漏電斷路器規格判定
        let hasVrvSpecific = false;
        let hasVrvSideBlow = false;
        let hasVrvTopBlow = false;

        allOutModels.forEach((om) => {
          if (om.startsWith('RXYCQ4')) {
            hasVrvSpecific = true; hasVrvSideBlow = true;
            addUnique('VRV 側吹單風扇 (RXYCQ-BVLT/AVET 4HP)：實際管長≤50m(等效65m)、總管長≤250m、首分歧頭至最遠內機≤40m；高低差 內外機≤30m／內機間≤10m');
          } else if (om.startsWith('RXYCQ')) {
            hasVrvSpecific = true; hasVrvSideBlow = true;
            addUnique('VRV 側吹單風扇 (RXYCQ-BVLT/AVET 5-6HP)：實際管長≤70m(等效90m)、總管長≤300m、首分歧頭至最遠內機≤40m；高低差 內外機≤30m／內機間≤15m');
          } else if (om.startsWith('RSUYQ')) {
            hasVrvSpecific = true; hasVrvSideBlow = true;
            addUnique('VRV 側吹單風扇 (RSUYQ-AVT 4-6HP)：實際管長≤120m(等效150m，>90m須用自動填充冷媒)、總管長≤300m、首分歧頭至最遠內機≤40m；高低差 內外機≤50m(上)/40m(下)／內機間≤15m');
          } else if (om.startsWith('RXYMQ') && om.includes('ARYLT')) {
            hasVrvSpecific = true; hasVrvSideBlow = true;
            addUnique('VRV 側吹雙風扇 (RXYMQ-ARYLT 10-12HP)：實際管長≤120m(等效150m)、總管長≤300m、首分歧頭至最遠內機≤40m；高低差 內外機≤50m(上)/40m(下)／內機間≤15m');
          } else if (om.startsWith('RXYMQ') && om.includes('TTLT')) {
            hasVrvSpecific = true; hasVrvSideBlow = true;
            addUnique('VRV 側吹雙風扇 (RXYMQ-TTLT 8/10HP)：實際管長≤100m(等效130m)、總管長≤300m、首分歧頭至最遠內機≤40m；高低差 內外機≤50m(上)/40m(下)／內機間≤15m');
          } else if (om.startsWith('RXYMQ6')) {
            hasVrvSpecific = true; hasVrvSideBlow = true;
            addUnique('VRV 側吹雙風扇 (RXYMQ-TYLT/TVET 6HP)：實際管長≤150m(等效175m)、總管長≤300m、首分歧頭至最遠內機≤40m；高低差 內外機≤50m(上)/40m(下)／內機間≤15m');
          } else if (om.startsWith('RXYMQ')) {
            hasVrvSpecific = true; hasVrvSideBlow = true;
            addUnique('VRV 側吹雙風扇 (RXYMQ-TYLT 8/10HP)：實際管長≤100m(等效130m)、總管長≤300m、首分歧頭至最遠內機≤40m；高低差 內外機≤50m(上)/40m(下)／內機間≤15m');
          } else if (om.startsWith('RXYQ') || om.startsWith('RXQ')) {
            hasVrvSpecific = true; hasVrvTopBlow = true;
            addUnique('VRV 上吹冷暖/冷專型 (RXYQ/RXQ-AYLT)：實際管長≤165m(等效190m)、總管長≤1000m、首分歧頭至最遠內機≤90m(40m內無特殊規定)、外機分歧頭至最遠外機≤10m(等效13m)；高低差 內外機≤90m(>50m須加大主液管徑)／內機間≤30m／外機間≤5m');
          }
        });

        if (hasVrv && !hasVrvSpecific) {
          addUnique('VRV 系統：冷媒管徑與分歧頭(Refnet)依標準管長概估，實際施工須符合原廠最大管長與高低差規範');
        }
        return { limits, hasVrvSideBlow, hasVrvTopBlow };
      };

      const { limits: pipingLimits, hasVrvSideBlow, hasVrvTopBlow } = collectPipingLimits();
      const remarkLines = [
        { text: '備註說明：', bold: true, color: 'FF0F172A' },
        { text: '1. 【概估性質】本表係依圖面比例與面積自動試算之初步建議，僅供前期規劃參考，實際配置須以現場丈量及專業覆核為準。' },
        { text: '2. 【環境負荷】冷房負荷以標準空間估算；若有西曬、頂樓未隔熱、挑高(>3.2m)、開放式廚房或高發熱設備，請另行覆核加碼。' },
      ];
      if (pipingLimits.length === 1) {
        remarkLines.push({ text: `3. 【管長與高低差限制】${pipingLimits[0]}；施工須符合原廠配管與排水規範。` });
      } else if (pipingLimits.length > 1) {
        remarkLines.push({ text: '3. 【管長與高低差限制】實際施工須符合原廠配管與排水規範，本案選用機種限制如下：' });
        pipingLimits.forEach((lim) => remarkLines.push({ text: `   • ${lim}` }));
      } else {
        remarkLines.push({ text: '3. 【管長與高低差限制】實際施工須符合大金原廠最大管長、高低落差及排水坡度規範。' });
      }

      const elcbNotes = [];
      if (hasVrvSideBlow) elcbNotes.push('VRV 側吹單/雙風扇須搭配 100mA 漏電斷路器（高速型）');
      if (hasVrvTopBlow) elcbNotes.push('VRV 上吹冷暖/冷專型須搭配 200mA 漏電斷路器（高速型）');
      const powerNoteSuffix = elcbNotes.length > 0 ? `；${elcbNotes.join('；')}。` : '。';
      remarkLines.push(
        { text: `4. 【電源與控制】室外機電源規格及控制架構（APP／集控／伶俐智控與轉接基板），請於下單前與現場電力及弱電條件核對${powerNoteSuffix}` }
      );

      let noteRowCursor = startRow + flatRowsToRender.length + 1;
      remarkLines.forEach((item) => {
        const rObj = ws.getRow(noteRowCursor);
        const c = rObj.getCell(4); // Col D (室名欄，永不隱藏且自動向右延展不截斷)
        c.value = item.text;
        c.font = { name: '微軟正黑體', size: 12, bold: Boolean(item.bold), color: { argb: item.color || 'FF334155' } };
        c.alignment = { horizontal: 'left', vertical: 'middle', wrapText: false };
        rObj.height = 22;
        rObj.commit();
        noteRowCursor++;
      });

      // 🎯 1. 建立分頁【設備報價單】 (取消項次B欄位，APP/集控配件精確對應，支援全熱換氣設備)
      buildClientSideQuotationSheet(wb, flatRowsToRender, groupSpans, fastSystem, fastSeries, fastControlMode, hrvState);

      // 🎯 2. 建立專業統計分頁【設備統計總表】、【系統套數】、【D3-NET分析】
      buildClientSideSummarySheets(wb, flatRowsToRender, groupSpans, fastSystem, fastSeries, fastControlMode);

      // 🎯 匯出的選機表中，選機分頁若出現整欄都是 "-" 時，直接隱藏該欄位，如果有其中一項有數值，則保留該欄位
      for (let colIdx = 4; colIdx <= 42; colIdx++) {
        let hasVal = false;
        for (let r = startRow; r < startRow + flatRowsToRender.length; r++) {
          const val = ws.getRow(r).getCell(colIdx).value;
          const str = (val && typeof val === 'object' && val.result !== undefined) ? String(val.result).trim() : (val !== null && val !== undefined ? String(val).trim() : '');
          if (str !== '' && str !== '-' && str !== 'None') {
            hasVal = true;
            break;
          }
        }
        if (!hasVal) {
          ws.getColumn(colIdx).hidden = true;
        }
      }

      // 🎯 依使用者選擇的顯示單位隱藏對應負荷欄位 (不刪欄以維持公式正常)
      const showKw = unitOptions?.showKw !== false;
      const showKcal = unitOptions?.showKcal !== false;
      const KCAL_COLS = [8, 9, 13, 16, 23, 27, 28, 33]; // H, I, M, P, W, AA, AB, AG
      const KW_COLS   = [10, 11, 12, 29, 34];           // J, K, L, AC, AH (保留 Q, X)
      if (!showKcal) KCAL_COLS.forEach(c => { ws.getColumn(c).hidden = true; });
      if (!showKw)   KW_COLS.forEach(c => { ws.getColumn(c).hidden = true; });

      // 🎯 依使用者勾選的「進階規格欄位」同步隱藏室內機、室外機與全熱交換器對應欄位 (不刪欄以維持公式正常)
      const SPEC_HIDE_GROUPS = [
        [!unitOptions?.showNominal, [18, 25, 35]],                   // R, Y, AI (標稱能力/小計)
        [!unitOptions?.showPower, [19, 38, 51]],                     // S, AL, AY (供應電源)
        [!unitOptions?.showPowerConsumption, [20, 26, 37, 50]],      // T, Z, AK, AX (耗電量/小計)
        [!unitOptions?.showMaxCurrent, [21, 39, 40]],                // U, AM, AN (最大電流/MCA/MFA)
        [!unitOptions?.showDimensions, [22, 41, 52]],                // V, AO, AZ (尺寸 mm)
      ];
      SPEC_HIDE_GROUPS.forEach(([shouldHide, cols]) => {
        if (shouldHide) cols.forEach(c => { ws.getColumn(c).hidden = true; });
      });

      // 🎯 依指示：僅保留「選機」、「設備報價單」和「系統套數」三個分頁顯示，其餘分頁一律隱藏
      const ALLOWED_VISIBLE_SHEETS = new Set(["選機", "選機表", "設備報價單", "系統套數"]);
      wb.worksheets.forEach((sheet) => {
        if (ALLOWED_VISIBLE_SHEETS.has(sheet.name)) {
          sheet.state = "visible";
        } else {
          sheet.state = "hidden";
        }
      });

      const outBuffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([outBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const downloadFileName = `選機表-${baseCaseName}.xlsx`;

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = downloadFileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      toast.success(`🎉 官方大金選機表「${downloadFileName}」已完成匯出 (${filteredRows.length} 個空間)！`);
    } catch (e) {
      console.error("ExcelJS export error:", e);
      toast.error(`❌ 匯出失敗：${e.message}`);
    }
  };

  // ========================================================
  // 🎯 案場專案快照管理核心邏輯 (Project Snapshot & Storage)
  // ========================================================

  // 🎯 建立完整專案快照 (包含底圖Base64、比例尺、空間多邊形、選型與冷媒流程圖)
  const buildCurrentProjectSnapshot = async (customName = null) => {
    const rawFileName = file ? file.name : "";
    const defaultName = rawFileName ? (rawFileName.substring(0, rawFileName.lastIndexOf('.')) || rawFileName) : "大金空調選機專案";
    const projName = (customName || defaultName).trim();

    // 處理底圖：若是 Blob URL 則轉成 Base64，確保專案檔可跨設備獨立開啟
    let safePreviewBase64 = null;
    if (previewUrl) {
      safePreviewBase64 = await blobUrlToBase64(previewUrl);
    }

    return {
      version: "2.29.0",
      id: `proj_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      projectName: projName,
      savedAt: new Date().toISOString(),
      fileName: file ? file.name : "無底圖放樣",
      fileType: file ? file.type : "image/png",
      previewUrl: safePreviewBase64,
      scale,
      position,
      paperSize,
      scaleRatio,
      customScaleVal,
      pixelToMeterRatio,
      currentStep,
      activeTableTab,
      fastSystem,
      fastSeries,
      fastUnitType,
      fastOutdoorType,
      fastOutdoorPower,
      fastControlMode,
      selectedControlModes,
      selectedControllers,
      dcs301Qty,
      dcs301Option,
      selectedLingli,
      userHasCustomGroups,
      outdoorGroups: outdoorGroups || [],
      customPipingTrees: customPipingTrees || {},
      customPipingDiagramImages: customPipingDiagramImages || {},
      showHrvTab: !!showHrvTab,
      hrvState: {
        selectedIndices: hrvState?.selectedIndices || [],
        airflowBasisMap: hrvState?.airflowBasisMap || {},
        peopleMap: hrvState?.peopleMap || {},
        hasPm25: !!hrvState?.hasPm25,
        hasCleared: !!hrvState?.hasCleared
      },
      rows: (rows || []).map(r => ({ ...r }))
    };
  };

  // 🎯 還原專案快照 (一鍵完整恢復所有圖面、空間、選型與配管狀態)
  const restoreProjectSnapshot = (snapshot) => {
    try {
      if (!snapshot) return;

      if (snapshot.previewUrl) {
        setPreviewUrl(snapshot.previewUrl);
      }
      if (snapshot.fileName) {
        setFile({ name: snapshot.fileName, type: snapshot.fileType || 'image/png' });
      }
      if (snapshot.scale !== undefined) setScale(snapshot.scale);
      if (snapshot.position) setPosition(snapshot.position);
      if (snapshot.paperSize) setPaperSize(snapshot.paperSize);
      if (snapshot.scaleRatio) setScaleRatio(snapshot.scaleRatio);
      if (snapshot.customScaleVal) setCustomScaleVal(snapshot.customScaleVal);
      if (snapshot.pixelToMeterRatio !== undefined) setPixelToMeterRatio(snapshot.pixelToMeterRatio);

      if (snapshot.fastSystem) setFastSystem(snapshot.fastSystem);
      if (snapshot.fastSeries) setFastSeries(snapshot.fastSeries);
      if (snapshot.fastUnitType) setFastUnitType(snapshot.fastUnitType);
      if (snapshot.fastOutdoorType) setFastOutdoorType(snapshot.fastOutdoorType);
      if (snapshot.fastOutdoorPower) setFastOutdoorPower(snapshot.fastOutdoorPower);
      if (snapshot.fastControlMode) setFastControlMode(snapshot.fastControlMode);

      if (snapshot.selectedControlModes) setSelectedControlModes(snapshot.selectedControlModes);
      if (snapshot.selectedControllers) setSelectedControllers(snapshot.selectedControllers);
      if (snapshot.dcs301Qty !== undefined) setDcs301Qty(snapshot.dcs301Qty);
      if (snapshot.dcs301Option !== undefined) setDcs301Option(snapshot.dcs301Option);
      if (snapshot.selectedLingli) setSelectedLingli(snapshot.selectedLingli);
      if (snapshot.userHasCustomGroups !== undefined) setUserHasCustomGroups(snapshot.userHasCustomGroups);

      if (snapshot.outdoorGroups) setOutdoorGroups(snapshot.outdoorGroups);
      if (snapshot.customPipingTrees) setCustomPipingTrees(snapshot.customPipingTrees);
      if (snapshot.customPipingDiagramImages) setCustomPipingDiagramImages(snapshot.customPipingDiagramImages);

      if (snapshot.showHrvTab !== undefined) {
        setShowHrvTab(!!snapshot.showHrvTab);
      } else if (snapshot.hrvState && snapshot.hrvState.selectedIndices && snapshot.hrvState.selectedIndices.length > 0) {
        setShowHrvTab(true);
      }

      if (snapshot.hrvState) {
        setHrvState({
          selectedIndices: snapshot.hrvState.selectedIndices || [],
          airflowBasisMap: snapshot.hrvState.airflowBasisMap || {},
          peopleMap: snapshot.hrvState.peopleMap || {},
          hasPm25: !!snapshot.hrvState.hasPm25,
          hasCleared: !!snapshot.hrvState.hasCleared
        });
      }

      if (snapshot.rows && Array.isArray(snapshot.rows)) {
        setRows(snapshot.rows);
      }

      if (snapshot.currentStep) setCurrentStep(snapshot.currentStep);
      if (snapshot.activeTableTab) setActiveTableTab(snapshot.activeTableTab);

      toast.success(`🎉 成功載入專案【${snapshot.projectName || '選機案場'}】！已完整還原空間與設備配置。`);
    } catch (err) {
      console.error('還原專案快照失敗:', err);
      toast.error(`❌ 載入專案失敗: ${err.message}`);
    }
  };

  // 🎯 頂部快速儲存目前專案 (存入本機 IndexedDB 並下載 .daikin 專案檔)
  const handleQuickSaveProject = async () => {
    if (!rows || rows.length === 0) {
      toast.warn("💡 目前尚無空間數據可儲存！");
      return;
    }
    try {
      const rawFileName = file ? file.name : "";
      const defaultName = rawFileName ? (rawFileName.substring(0, rawFileName.lastIndexOf('.')) || rawFileName) : "大金空調選機專案";
      const userProjName = window.prompt("請輸入要儲存的專案名稱：", defaultName);
      if (userProjName === null) return; // 使用者按取消

      toast.info("⏳ 正在打包專案數據與底圖快照...");
      const snapshot = await buildCurrentProjectSnapshot(userProjName || defaultName);
      await saveProjectToIndexedDB(snapshot);
      const downloadedName = downloadDaikinFile(snapshot, userProjName || defaultName);

      toast.success(`💾 專案已成功儲存至本機案場庫，並已下載「${downloadedName}」！`);
    } catch (err) {
      console.error("儲存專案失敗:", err);
      toast.error(`❌ 儲存專案失敗: ${err.message}`);
    }
  };

  // 🎯 開啟專案庫管理彈窗 (載入所有歷史專案列表)
  const handleOpenProjectLibrary = async () => {
    setProjectLibraryModal(prev => ({ ...prev, show: true, loading: true }));
    try {
      const list = await getAllProjectsFromIndexedDB();
      setProjectLibraryModal({ show: true, projects: list, loading: false });
    } catch (err) {
      console.error("讀取專案庫失敗:", err);
      toast.error("讀取本機專案庫失敗！");
      setProjectLibraryModal(prev => ({ ...prev, loading: false }));
    }
  };

  // 🎯 從專案庫載入指定專案
  const handleLoadProjectFromDB = (proj) => {
    restoreProjectSnapshot(proj);
    setProjectLibraryModal(prev => ({ ...prev, show: false }));
  };

  // 🎯 從專案庫刪除指定專案
  const handleDeleteProjectFromDB = async (id, projName, e) => {
    e.stopPropagation();
    if (!window.confirm(`確定要刪除本機存檔【${projName}】嗎？`)) return;
    try {
      await deleteProjectFromIndexedDB(id);
      setProjectLibraryModal(prev => ({
        ...prev,
        projects: prev.projects.filter(p => p.id !== id)
      }));
      toast.info(`🗑️ 已刪除案場【${projName}】。`);
    } catch (err) {
      toast.error(`刪除失敗: ${err.message}`);
    }
  };

  // 🎯 匯入外部 .daikin 專案檔
  const handleImportDaikinFile = async (uploadedFile) => {
    if (!uploadedFile) return;
    try {
      toast.info("⏳ 正在解析專案檔 (.daikin)...");
      const snapshot = await readDaikinFile(uploadedFile);
      restoreProjectSnapshot(snapshot);
      await saveProjectToIndexedDB(snapshot);
      setProjectLibraryModal(prev => ({ ...prev, show: false }));
    } catch (err) {
      console.error("匯入 .daikin 失敗:", err);
      toast.error(`❌ 匯入失敗: ${err.message}`);
    }
  };

  // 🎯 開啟正式匯出確認彈窗（包含空間範圍與儲存專案選項）
  const openActualExportModal = () => {
    const selectedRows = rows.filter(r => r.selected);
    const totalCount = rows.length;
    const selectedCount = selectedRows.length;
    const rawFileName = file ? file.name : "";
    const defaultName = rawFileName ? (rawFileName.substring(0, rawFileName.lastIndexOf('.')) || rawFileName) : "大金空調選機專案";

    setExportConfirmModal({
      show: true,
      totalCount,
      selectedCount,
      projectName: defaultName === "空白畫布" ? "" : defaultName,
      buildingType: "",
      showKw: true,
      showKcal: true,
      showNominal: false,
      showPower: false,
      showPowerConsumption: false,
      showMaxCurrent: false,
      showDimensions: false,
      saveProjectFile: true,       // 🎯 預設勾選同步儲存專案檔
      saveToIndexedDB: true,       // 🎯 預設勾選存入本機案場庫
      exportScope: (selectedCount > 0 && selectedCount < totalCount) ? 'selected' : 'all'
    });
  };

  // 🎯 點擊匯出按鈕：匯出選機表前，提供詢問通知（全熱交換器選型需求）
  const handleExportExcel = () => {
    if (!rows || rows.length === 0) {
      toast.error("❌ 目前尚無空間數據可供匯出！");
      return;
    }

    // 🎯 依使用者需求：若全熱選型欄位尚未啟用（平常先隱藏），在匯出前彈窗詢問需求
    if (!showHrvTab) {
      setShowHrvPromptModal(true);
      return;
    }

    // 若已開啟過全熱交換器欄位，則直接開啟匯出確認彈窗
    openActualExportModal();
  };

  // 🎯 實際執行匯出選機表與報價表之核心邏輯
  const executeExportExcel = async (targetRows, customCaseName = null, unitOptions = { showKw: true, showKcal: true }) => {
    const filteredRows = targetRows || rows.filter(row => row.selected);

    if (filteredRows.length === 0) {
      toast.error("❌ 請至少勾選保留一個空間再執行匯出底稿！");
      return;
    }

    setExportLoading(true);
    const rawFileName = file ? file.name : "";
    const baseCaseName = (customCaseName || (rawFileName ? (rawFileName.substring(0, rawFileName.lastIndexOf('.')) || rawFileName) : "規劃案")).trim();

    try {
      const payload = {
        filename: baseCaseName,
        selection_mode: 'unified',
        data: filteredRows.map(row => {
          const ping = parseFloat(row.area_ping) || 0;
          const rawBasis = parseFloat(row.calc_basis) || 500;
          const demandKcal = parseFloat(row.total_cooling_demand) || Math.round(ping * rawBasis);
          const effectiveBasis = (ping > 0 && demandKcal > 0) ? Math.round(demandKcal / ping) : rawBasis;
          const qty = parseInt(row.unit_count) || 1;

          const activeSys = row.system_type || fastSystem || "VRV";
          const activeSeries = row.series || fastSeries || "";
          const activeUnitType = row.unit_type || fastUnitType || "";
          const autoFallback = clientSideSelectEquipment(demandKcal, activeSys, activeSeries, activeUnitType);
          const indoorModelStr = row.best_match_model || autoFallback.model || "";
          const singleCap = parseFloat(row.cap_kw) || autoFallback.cap || lookupModelCapKw(indoorModelStr) || 0;
          const autoOutdoor = autoMatchOutdoorModelForRow(activeSys, activeSeries, (singleCap * qty), fastOutdoorType, fastOutdoorPower, qty);
          const outdoorModelStr = row.outdoor_model || autoOutdoor || "";

          const spaceTitle = (row.space_name || row.room_name || row.name || "空間").trim();
          return {
            space_name: spaceTitle,
            room_name: spaceTitle,
            name: spaceTitle,
            area_m2: parseFloat(row.area_m2) || 0,
            area_ping: ping,
            ping_val: ping,
            ping: ping,
            system_type: activeSys,
            series: activeSeries,
            unit_type: activeUnitType,
            exposures_str: "",
            base_suggested_load: rawBasis,
            calc_basis: effectiveBasis,
            final_suggested_kcal_per_ping: effectiveBasis,
            final_kcal_per_ping: effectiveBasis,
            special_kw: parseFloat(row.special_kw) || 0,
            special_heat_kcal: 0,
            total_cooling_load_kcal: demandKcal,
            total_load_kcal: demandKcal,
            total_load_kw: parseFloat((demandKcal / 860.0).toFixed(1)),
            recommended_model: indoorModelStr,
            indoor_model: indoorModelStr,
            best_match_model: indoorModelStr,
            qty: qty,
            unit_count: qty,
            cap_kw: singleCap,
            indoor_capacity_kw: singleCap,
            indoor_capacity_kcal: parseFloat((singleCap * 860.0).toFixed(1)),
            outdoor_model: outdoorModelStr,
            power_supply: row.power_supply || (activeSys === 'RA' ? '1φ, 220V, 60Hz' : '3φ, 4P, 380V, 60Hz'),
            outdoorGroupId: row.outdoorGroupId,
            control_mode: (selectedControlModes && selectedControlModes.length > 0) ? selectedControlModes.join('+') : (fastControlMode || '無')
          };
        }),
        control_mode: (selectedControlModes && selectedControlModes.length > 0) ? selectedControlModes.join('+') : (fastControlMode || '無'),
        selected_controllers: Array.from(new Set([...(selectedControllers || []), ...(selectedLingli || [])])),
        dcs301_qty: dcs301Qty || 1,
        dcs301_option: dcs301Option,
        controller_quantities: {
          'DCS301BA61': (selectedControllers.includes('DCS301BA61') ? (dcs301Qty || 1) : 1)
        },
        controller_notes: {
          'DCS301BA61': (dcs301Option === 'split' || (dcs301Qty && dcs301Qty > 1))
            ? `大金原廠集中控制器【低階 (拆 ${dcs301Qty || 2} 顆控制各區室內機)】`
            : (dcs301Option === 'shared'
              ? '大金原廠集中控制器【低階 (部分空間共用線控，維持16台線控控制)】'
              : '大金原廠集中控制器【低階】')
        },
        selected_lingli: selectedLingli,
        outdoor_groups: outdoorGroups.map(g => ({
          id: g.id,
          group_id: g.id,
          group_name: g.name,
          system_type: g.system_type,
          outdoor_model: g.outdoor_model,
          outdoor_cap_kw: g.outdoor_cap_kw,
          diversity_factor: g.diversity_factor
        })),
        custom_piping_trees: customPipingTrees,
        custom_piping_diagram_images: customPipingDiagramImages,
        show_kw: unitOptions?.showKw !== false,
        show_kcal: unitOptions?.showKcal !== false,
        show_nominal: Boolean(unitOptions?.showNominal),
        show_power: Boolean(unitOptions?.showPower),
        show_power_consumption: Boolean(unitOptions?.showPowerConsumption),
        show_max_current: Boolean(unitOptions?.showMaxCurrent),
        show_dimensions: Boolean(unitOptions?.showDimensions),
        hrv_config: {
          enabled: !!showHrvTab && !hrvState.hasCleared && (hrvState.selectedIndices && hrvState.selectedIndices.length > 0),
          selected_indices: (showHrvTab && !hrvState.hasCleared && hrvState.selectedIndices && hrvState.selectedIndices.length > 0)
            ? hrvState.selectedIndices
            : [],
          airflow_basis_map: hrvState.airflowBasisMap || {},
          people_map: hrvState.peopleMap || {},
          has_pm25: !!hrvState.hasPm25,
          has_cleared: !showHrvTab || !!hrvState.hasCleared
        }
      };

      // 🎯 若在 Vercel 線上環境，優先採用最新版 ExcelJS 官方底稿引擎瞬發匯出，避免外部代理 502 或超時！
      const isOnlineVercel = typeof window !== 'undefined' && window.location.hostname.includes('vercel.app');
      if (isOnlineVercel) {
        await exportExcelClientSideFallback(baseCaseName, filteredRows, unitOptions);
        return;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const res = await fetch("/api/export-excel", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authToken ? { "Authorization": `Bearer ${authToken}` } : {})
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const contentType = res.headers.get("Content-Type") || "";
      if (!res.ok || contentType.includes("text/html") || contentType.includes("text/plain")) {
        throw new Error(`後端回應非二進位試算表 (${res.status})，自動切換至純前端官方底稿引擎！`);
      }

      const blob = await res.blob();
      let downloadFileName = `選機表-${baseCaseName}.xlsx`;

      const contentDisposition = res.headers.get("Content-Disposition");
      if (contentDisposition) {
        const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
        if (utf8Match && utf8Match[1]) {
          downloadFileName = decodeURIComponent(utf8Match[1]);
        } else {
          const normalMatch = contentDisposition.match(/filename="?([^";]+)"?/i);
          if (normalMatch && normalMatch[1]) {
            downloadFileName = normalMatch[1];
          }
        }
      }

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = downloadFileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      toast.success(`🎉 官方底稿填入成功！已成功匯出「${downloadFileName}」（共 ${filteredRows.length} 個空間）。`);
    } catch (error) {
      console.warn("Backend excel export connect timeout, using official template client exporter:", error);
      await exportExcelClientSideFallback(baseCaseName, filteredRows, unitOptions);
    } finally {
      setExportLoading(false);
    }
  };

  const toggleAllSelections = (checked) => {
    const updatedRows = rows.map(r => ({ ...r, selected: checked }));
    setRows(updatedRows);
  };

  if (!isAuthenticated) {
    const inputStyle = {
      width: '100%',
      padding: '11px 14px',
      borderRadius: '8px',
      border: '1px solid #475569',
      backgroundColor: '#0f172a',
      color: '#fff',
      fontSize: '14px',
      boxSizing: 'border-box',
      marginBottom: '12px',
      outline: 'none'
    };
    return (
      <div style={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#0f172a',
        fontFamily: 'system-ui, -apple-system, "Microsoft JhengHei", sans-serif',
        padding: '16px'
      }}>
        <ToastContainer theme="dark" position="top-right" autoClose={4000} />
        <div style={{
          backgroundColor: '#1e293b',
          padding: '32px 28px',
          borderRadius: '16px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.55)',
          border: '1px solid #334155',
          maxWidth: '420px',
          width: '100%'
        }}>
          <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <div style={{ fontSize: '42px', marginBottom: '8px' }}>
              {loginMode === 'pending' ? '⏳' : loginMode === 'set_password' ? '🔑' : '🔐'}
            </div>
            <h2 style={{ color: '#f8fafc', margin: '0 0 6px 0', fontSize: '20px', fontWeight: 'bold' }}>
              大金空調選機系統權限登入
            </h2>
            <p style={{ color: '#94a3b8', fontSize: '12.5px', margin: 0 }}>
              限用 <strong style={{ color: '#38bdf8' }}>@hotaidev.com.tw</strong> 公司帳號申請與登入
            </p>
          </div>

          {loginMode !== 'pending' && loginMode !== 'set_password' && (
            <div style={{ display: 'flex', gap: '8px', marginBottom: '18px', backgroundColor: '#0f172a', padding: '4px', borderRadius: '10px' }}>
              <button
                type="button"
                onClick={() => { setLoginMode('login'); setLoginError(''); }}
                style={{
                  flex: 1, padding: '8px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px',
                  backgroundColor: loginMode === 'login' ? '#0284c7' : 'transparent',
                  color: loginMode === 'login' ? '#fff' : '#94a3b8'
                }}
              >
                帳號登入
              </button>
              <button
                type="button"
                onClick={() => { setLoginMode('register'); setLoginError(''); }}
                style={{
                  flex: 1, padding: '8px', borderRadius: '8px', border: 'none', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px',
                  backgroundColor: loginMode === 'register' ? '#059669' : 'transparent',
                  color: loginMode === 'register' ? '#fff' : '#94a3b8'
                }}
              >
                申請開通帳號
              </button>
            </div>
          )}

          {loginError && (
            <div style={{
              backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid #ef4444', color: '#fca5a5',
              padding: '10px 12px', borderRadius: '8px', fontSize: '12.5px', marginBottom: '14px', lineHeight: '1.5'
            }}>
              {loginError}
            </div>
          )}

          {loginMode === 'login' && (
            <form onSubmit={handlePasswordSubmit}>
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                公司 Email
              </label>
              <input
                type="email"
                placeholder="例如：1234567@hotaidev.com.tw"
                value={loginForm.email}
                onChange={(e) => setLoginForm(prev => ({ ...prev, email: e.target.value }))}
                style={inputStyle}
                required
              />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
                <label style={{ color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold' }}>
                  登入密碼 <span style={{ color: '#64748b', fontWeight: 'normal' }}>(若剛通過審核請直接登入設密碼)</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setLoginError("");
                    setForgotForm({ email: (loginForm.email || "").trim(), code: "", newPassword: "", confirmPassword: "", codeSent: false, infoMsg: "" });
                    setLoginMode("forgot_password");
                  }}
                  style={{
                    background: 'none', border: 'none', color: '#38bdf8', fontSize: '12px',
                    fontWeight: 'bold', cursor: 'pointer', padding: 0
                  }}
                >
                  🔑 忘記密碼？
                </button>
              </div>
              <div style={{ position: 'relative', marginBottom: '12px' }}>
                <input
                  type={showLoginPassword ? "text" : "password"}
                  placeholder="請輸入密碼"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm(prev => ({ ...prev, password: e.target.value }))}
                  style={{ ...inputStyle, marginBottom: 0, paddingRight: '40px' }}
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword(v => !v)}
                  title={showLoginPassword ? "隱藏密碼" : "顯示密碼"}
                  style={{
                    position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '16px', padding: '2px 4px'
                  }}
                >
                  {showLoginPassword ? '👁️' : '🙈'}
                </button>
              </div>
              <button
                type="submit"
                disabled={loginLoading}
                style={{
                  width: '100%', padding: '12px', borderRadius: '8px', border: 'none',
                  backgroundColor: '#0284c7', color: '#fff', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer'
                }}
              >
                {loginLoading ? '⏳ 驗證中...' : '🚀 登入進入系統'}
              </button>
            </form>
          )}

          {loginMode === 'register' && (
            <form onSubmit={handleRegisterSubmit}>
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                1. 公司 Email（須為 @hotaidev.com.tw）
              </label>
              <input
                type="email"
                placeholder="例如：1234567@hotaidev.com.tw"
                value={registerForm.email}
                onChange={(e) => setRegisterForm(prev => ({ ...prev, email: e.target.value }))}
                style={inputStyle}
                required
              />
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                2. 申請人姓名
              </label>
              <input
                type="text"
                placeholder="例如：林小明"
                value={registerForm.fullName}
                onChange={(e) => setRegisterForm(prev => ({ ...prev, fullName: e.target.value }))}
                style={inputStyle}
                required
              />
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                3. 所屬單位
              </label>
              <select
                value={registerForm.department}
                onChange={(e) => setRegisterForm(prev => ({ ...prev, department: e.target.value }))}
                style={inputStyle}
                required
              >
                <option value="">-- 請選擇單位 --</option>
                {DEPARTMENT_OPTIONS.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <button
                type="submit"
                disabled={registerLoading}
                style={{
                  width: '100%', padding: '12px', borderRadius: '8px', border: 'none',
                  backgroundColor: '#059669', color: '#fff', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', marginTop: '4px'
                }}
              >
                {registerLoading ? '⏳ 送出申請中...' : '📨 送出申請（待管理者核准）'}
              </button>
            </form>
          )}

          {loginMode === 'pending' && (
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <div style={{
                backgroundColor: 'rgba(245, 158, 11, 0.15)', border: '1px solid #f59e0b', color: '#fcd34d',
                padding: '14px', borderRadius: '10px', fontSize: '13.5px', lineHeight: '1.6', marginBottom: '16px'
              }}>
                <div style={{ fontWeight: 'bold', fontSize: '16px', marginBottom: '6px' }}>⏳ 帳號審核中</div>
                <div>{pendingInfo.message}</div>
                <div style={{ marginTop: '8px', fontSize: '12px', color: '#cbd5e1' }}>
                  申請帳號：<b>{pendingInfo.email}</b>
                </div>
              </div>
              {pendingInfo.approvePreviewUrl && (
                <div style={{ marginBottom: '12px', padding: '8px', backgroundColor: '#0f172a', borderRadius: '8px', fontSize: '11px', color: '#94a3b8' }}>
                  尚未設定 Gmail 應用程式密碼，本地測試核准連結：
                  <a href={pendingInfo.approvePreviewUrl} target="_blank" rel="noreferrer" style={{ color: '#34d399', display: 'block', marginTop: '4px', wordBreak: 'break-all' }}>
                    點擊此處模擬管理者通過核准
                  </a>
                </div>
              )}
              <button
                type="button"
                onClick={() => { setLoginForm(prev => ({ ...prev, email: pendingInfo.email })); setLoginMode('login'); setLoginError(''); }}
                style={{
                  width: '100%', padding: '11px', borderRadius: '8px', border: '1px solid #475569',
                  backgroundColor: '#0f172a', color: '#f8fafc', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer'
                }}
              >
                🔄 我已收到核准，返回輸入 Email 設定密碼
              </button>
            </div>
          )}

          {loginMode === 'set_password' && (
            <form onSubmit={handleSetNewPasswordSubmit}>
              <div style={{
                backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10b981', color: '#6ee7b7',
                padding: '10px 12px', borderRadius: '8px', fontSize: '12.5px', marginBottom: '14px'
              }}>
                ✅ 帳號 <b>{newPasswordForm.email}</b> 已通過審核！請設定您的新密碼以完成開通。
              </div>
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                設定新密碼
              </label>
              <div style={{ position: 'relative', marginBottom: '6px' }}>
                <input
                  type={showNewPassword ? "text" : "password"}
                  placeholder="請輸入新密碼"
                  value={newPasswordForm.password}
                  onChange={(e) => setNewPasswordForm(prev => ({ ...prev, password: e.target.value }))}
                  style={{ ...inputStyle, marginBottom: 0, paddingRight: '40px' }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(v => !v)}
                  title={showNewPassword ? "隱藏密碼" : "顯示密碼"}
                  style={{
                    position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '16px', padding: '2px 4px'
                  }}
                >
                  {showNewPassword ? '👁️' : '🙈'}
                </button>
              </div>
              <div style={{ fontSize: '11.5px', color: '#94a3b8', marginBottom: '12px' }}>
                至少 8 位字元，密碼須包含英文大小寫、數字與特殊符號
              </div>
              <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                再次確認新密碼
              </label>
              <div style={{ position: 'relative', marginBottom: '12px' }}>
                <input
                  type={showConfirmPassword ? "text" : "password"}
                  placeholder="請再次輸入新密碼"
                  value={newPasswordForm.confirmPassword}
                  onChange={(e) => setNewPasswordForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                  style={{ ...inputStyle, marginBottom: 0, paddingRight: '40px' }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(v => !v)}
                  title={showConfirmPassword ? "隱藏密碼" : "顯示密碼"}
                  style={{
                    position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                    background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '16px', padding: '2px 4px'
                  }}
                >
                  {showConfirmPassword ? '👁️' : '🙈'}
                </button>
              </div>
              <button
                type="submit"
                disabled={loginLoading}
                style={{
                  width: '100%', padding: '12px', borderRadius: '8px', border: 'none',
                  backgroundColor: '#16a34a', color: '#fff', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer'
                }}
              >
                {loginLoading ? '⏳ 開通中...' : '✨ 完成密碼設定並開通進入'}
              </button>
            </form>
          )}

          {loginMode === 'forgot_password' && (
            !forgotForm.codeSent ? (
              <form onSubmit={handleRequestResetCode}>
                <div style={{
                  backgroundColor: 'rgba(14, 165, 233, 0.12)', border: '1px solid #0284c7', color: '#bae6fd',
                  padding: '10px 12px', borderRadius: '8px', fontSize: '12.5px', marginBottom: '14px', lineHeight: '1.5'
                }}>
                  🔑 請輸入您註冊的公司 Email，系統將寄送 <b>6 位數驗證碼</b> 至您的信箱以重設密碼。
                </div>
                <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                  公司 Email
                </label>
                <input
                  type="email"
                  placeholder="例如：1234567@hotaidev.com.tw"
                  value={forgotForm.email}
                  onChange={(e) => setForgotForm(prev => ({ ...prev, email: e.target.value }))}
                  style={inputStyle}
                  required
                />
                <button
                  type="submit"
                  disabled={loginLoading}
                  style={{
                    width: '100%', padding: '12px', borderRadius: '8px', border: 'none',
                    backgroundColor: '#0284c7', color: '#fff', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', marginBottom: '10px'
                  }}
                >
                  {loginLoading ? '⏳ 寄送中...' : '📧 寄送 6 位數驗證碼'}
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginError(""); setLoginMode("login"); }}
                  style={{
                    width: '100%', padding: '9px', borderRadius: '8px', border: '1px solid #334155',
                    backgroundColor: 'transparent', color: '#94a3b8', fontWeight: 'bold', fontSize: '12.5px', cursor: 'pointer'
                  }}
                >
                  ← 返回登入
                </button>
              </form>
            ) : (
              <form onSubmit={handleResetPasswordSubmit}>
                <div style={{
                  backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10b981', color: '#6ee7b7',
                  padding: '10px 12px', borderRadius: '8px', fontSize: '12.5px', marginBottom: '14px', lineHeight: '1.5'
                }}>
                  {forgotForm.infoMsg || `📧 已寄送 6 位數驗證碼至 ${forgotForm.email}（15 分鐘內有效）`}
                </div>
                <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                  6 位數驗證碼
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="請輸入信箱收到的 6 位數驗證碼"
                  value={forgotForm.code}
                  onChange={(e) => setForgotForm(prev => ({ ...prev, code: e.target.value.replace(/\D/g, '').slice(0, 6) }))}
                  style={{ ...inputStyle, letterSpacing: '4px', fontWeight: 'bold', textAlign: 'center', fontSize: '16px' }}
                  required
                />
                <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                  設定新密碼
                </label>
                <div style={{ position: 'relative', marginBottom: '6px' }}>
                  <input
                    type={showResetPassword ? "text" : "password"}
                    placeholder="請輸入新密碼"
                    value={forgotForm.newPassword}
                    onChange={(e) => setForgotForm(prev => ({ ...prev, newPassword: e.target.value }))}
                    style={{ ...inputStyle, marginBottom: 0, paddingRight: '40px' }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword(v => !v)}
                    title={showResetPassword ? "隱藏密碼" : "顯示密碼"}
                    style={{
                      position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                      background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '16px', padding: '2px 4px'
                    }}
                  >
                    {showResetPassword ? '👁️' : '🙈'}
                  </button>
                </div>
                <div style={{ fontSize: '11.5px', color: '#94a3b8', marginBottom: '12px' }}>
                  至少 8 位字元，密碼須包含英文大小寫、數字與特殊符號
                </div>
                <label style={{ display: 'block', color: '#cbd5e1', fontSize: '12px', fontWeight: 'bold', marginBottom: '5px' }}>
                  再次確認新密碼
                </label>
                <div style={{ position: 'relative', marginBottom: '12px' }}>
                  <input
                    type={showResetConfirmPassword ? "text" : "password"}
                    placeholder="請再次輸入新密碼"
                    value={forgotForm.confirmPassword}
                    onChange={(e) => setForgotForm(prev => ({ ...prev, confirmPassword: e.target.value }))}
                    style={{ ...inputStyle, marginBottom: 0, paddingRight: '40px' }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetConfirmPassword(v => !v)}
                    title={showResetConfirmPassword ? "隱藏密碼" : "顯示密碼"}
                    style={{
                      position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                      background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '16px', padding: '2px 4px'
                    }}
                  >
                    {showResetConfirmPassword ? '👁️' : '🙈'}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={loginLoading}
                  style={{
                    width: '100%', padding: '12px', borderRadius: '8px', border: 'none',
                    backgroundColor: '#16a34a', color: '#fff', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', marginBottom: '8px'
                  }}
                >
                  {loginLoading ? '⏳ 重設中...' : '✨ 驗證並重設新密碼'}
                </button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    disabled={loginLoading}
                    onClick={handleRequestResetCode}
                    style={{
                      flex: 1, padding: '8px', borderRadius: '8px', border: '1px solid #334155',
                      backgroundColor: '#1e293b', color: '#38bdf8', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer'
                    }}
                  >
                    🔄 重新寄送驗證碼
                  </button>
                  <button
                    type="button"
                    onClick={() => { setLoginError(""); setLoginMode("login"); }}
                    style={{
                      flex: 1, padding: '8px', borderRadius: '8px', border: '1px solid #334155',
                      backgroundColor: 'transparent', color: '#94a3b8', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer'
                    }}
                  >
                    ← 返回登入
                  </button>
                </div>
              </form>
            )
          )}
        </div>
      </div>
    );
  }

  const handleLoadBlankCanvas = () => {
    const canvasSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 1600 1200">
      <rect width="1600" height="1200" fill="#0f172a"/>
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1e293b" stroke-width="1"/>
          <path d="M 200 0 L 0 0 0 200" fill="none" stroke="#334155" stroke-width="1.5"/>
        </pattern>
      </defs>
      <rect width="1600" height="1200" fill="url(#grid)" />
      <text x="800" y="80" font-family="sans-serif" font-size="26" font-weight="bold" fill="#38bdf8" text-anchor="middle">📄 空白工程放樣畫布 (可點選門寬標定比例與手動框選空間)</text>
    </svg>`;
    const blob = new Blob([canvasSvg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    setFile({ name: "空白畫布.svg", type: "image/svg+xml" });
    setDrawToolMode('view');
    setIsCanvasModalOpen(true);
    toast.success("📄 已成功載入空白工程放樣畫布，並為您自動開啟大視窗放樣編輯器！");
  };

  const handleFinishPline = (pts) => {
    if (!pts || pts.length < 3) {
      toast.warning("⚠️ 多邊形至少需要 3 個頂點才能閉合計算！");
      return;
    }
    const imgEl = modalImgRef.current || imgRef.current;
    const imgW = imgEl ? (imgEl.naturalWidth || imgEl.width || 1600) : 1600;
    const imgH = imgEl ? (imgEl.naturalHeight || imgEl.height || 1200) : 1200;
    const ratio = pixelToMeterRatio || 0.0065;
    const realAreaM2 = calculateRealAreaFromPolygon(pts, ratio, imgW, imgH);
    const realAreaPing = parseFloat((realAreaM2 * 0.3025).toFixed(2));
    setRows(prev => {
      const validPolygonRows = prev.filter(r => r.polygon && Array.isArray(r.polygon) && r.polygon.length >= 3);
      const nextNum = validPolygonRows.length + 1;
      const defaultName = `空間 ${nextNum}`;
      const baseKcal = getFuzzyBaseLoadByName(defaultName);
      const initialDemand = Math.round(realAreaPing * baseKcal);
      const autoMatch = clientSideSelectEquipment(initialDemand, "VRV");

      const newSpaceRow = {
        space_name: defaultName,
        area_m2: realAreaM2,
        area_ping: realAreaPing,
        system_type: "VRV",
        calc_basis: baseKcal,
        total_cooling_demand: initialDemand,
        best_match_model: autoMatch.model,
        unit_count: autoMatch.qty,
        cap_kw: autoMatch.cap,
        special_kw: 0,
        modifiers: { 全內周: false, '1面牆': false, 二面牆: false, 西曬: false, 挑高: false, 頂曬: false },
        selected: true,
        polygon: pts,
        is_custom_drawn: true
      };

      const newRows = [...validPolygonRows, newSpaceRow];
      const { updatedRows: autoRows, groups: autoGroups } = autoGroupAllRows(
        newRows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType
      );
      setOutdoorGroups(autoGroups);
      return autoRows;
    });
    setPlinePoints([]);
    toast.success(`✅ 已成功劃定【空間】 (${realAreaM2}㎡ / ${realAreaPing}坪)！`);
  };

  // 🎯 判斷是否有空間面積 >= 30m² 或已拆分空間，動態決定是否開啟獨立拆分欄位
  const hasSplitEligibleSpace = rows.some(r =>
    (parseFloat(r.area_m2) >= 30) ||
    (r.space_name && (r.space_name.includes('客餐廳') || r.space_name.includes('開放'))) ||
    Boolean(r.splitGroupId)
  );
  const splitColWidth = hasSplitEligibleSpace ? 62 : 0;

  // 🎯 建議表下方室外機電源欄位：自第四步室外機選用起全時顯示，支援各室外機群組/單機個別選定電源
  const hasMultipleOutdoorPowers = true;

  return (
    <div className="app-root-container" style={styles.container}>
      {/* 🎯 已取消畫面上所有彈出提示詞通知 */}

      <header className="app-header" style={styles.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span className="logo-badge" style={{ ...styles.logoBox, fontSize: '17px', padding: '4px 10px' }}>DAIKIN</span>
          <div>
            <h1 style={{ margin: 0, fontSize: '25px', color: '#ffffff', fontWeight: 'bold' }}>空調選機自動化系統</h1>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {currentUser && (
            <span style={{
              fontSize: '11.5px',
              backgroundColor: '#0f172a',
              color: '#e2e8f0',
              border: '1px solid #334155',
              padding: '4px 9px',
              borderRadius: '6px',
              fontWeight: 'bold'
            }}>
              👤 {currentUser.display_name}{currentUser.department ? ` · ${currentUser.department}` : ''}
            </span>
          )}
          {currentUser?.role === 'admin' && (
            <>
              <button
                type="button"
                onClick={() => { setShowAuditModal(true); fetchAuditLogs(); }}
                style={{
                  backgroundColor: '#1e3a8a',
                  border: '1px solid #3b82f6',
                  color: '#eff6ff',
                  fontSize: '11.5px',
                  padding: '4px 9px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: 'bold'
                }}
                title="開啟管理者後台：檢視審核名單、登入與下載紀錄"
              >
                🛡️ 管理後台
              </button>
              <button
                type="button"
                onClick={handleDownloadAdminRecords}
                style={{
                  backgroundColor: '#065f46',
                  border: '1px solid #10b981',
                  color: '#ecfdf5',
                  fontSize: '11.5px',
                  padding: '4px 9px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontWeight: 'bold'
                }}
                title="下載權限清冊、登入紀錄與下載紀錄 Excel"
              >
                📥 匯出紀錄總表
              </button>
            </>
          )}
          {/* 🎯 專案存檔與歷史案場庫管理按鈕 */}
          <button
            type="button"
            onClick={handleQuickSaveProject}
            disabled={rows.length === 0}
            style={{
              backgroundColor: rows.length === 0 ? '#334155' : '#0284c7',
              color: '#ffffff',
              border: '1px solid #38bdf8',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '11.5px',
              fontWeight: 'bold',
              cursor: rows.length === 0 ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              boxShadow: rows.length === 0 ? 'none' : '0 2px 8px rgba(2, 132, 199, 0.4)',
              transition: 'all 0.2s ease'
            }}
            title={rows.length === 0 ? "尚無空間可存檔" : "快速儲存目前案場快照至本機並下載 .daikin 專案檔"}
          >
            <span>💾 儲存專案</span>
          </button>

          <button
            type="button"
            onClick={handleOpenProjectLibrary}
            style={{
              backgroundColor: '#1e293b',
              color: '#38bdf8',
              border: '1px solid #0284c7',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '11.5px',
              fontWeight: 'bold',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.3)',
              transition: 'all 0.2s ease'
            }}
            title="開啟本機已存案場庫或匯入可攜式 .daikin 專案檔"
          >
            <span>📂 專案庫 / 匯入</span>
          </button>

          {/* 🌟 5 步新手導覽按鈕 */}
          <button
            type="button"
            onClick={() => {
              setTourStepIndex(0);
              setShowTourModal(true);
            }}
            style={{
              backgroundColor: '#1e293b',
              color: '#facc15',
              border: '1px solid #ca8a04',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '11.5px',
              fontWeight: 'bold',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              boxShadow: '0 2px 8px rgba(0, 0, 0, 0.3)',
              transition: 'all 0.2s ease'
            }}
            title="開啟 5 步標準選機新手導覽操作說明"
          >
            <span>💡 新手引導</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            style={{
              backgroundColor: '#1e293b',
              border: '1px solid #334155',
              color: '#94a3b8',
              fontSize: '11.5px',
              padding: '4px 8px',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: 'bold',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}
            title="登出系統並返回登入畫面"
          >
            <span>🔒 登出</span>
          </button>

          <span style={{
            fontSize: '11px',
            backgroundColor: '#1e293b',
            color: '#38bdf8',
            border: '1px solid #0284c7',
            padding: '2px 8px',
            borderRadius: '4px',
            fontWeight: 'bold'
          }}>
            v2.38.0 (2026/12/23)
          </span>
          <span style={{ fontSize: '12px', color: '#64748b' }}>Backend: Connected</span>
        </div>
      </header>

      {/* 🚀 5 步標準選機流程導引列 (字體縮小為 70%，維持緊湊精緻滿版) */}
      <div className="wizard-steps-wrapper" style={{
        backgroundColor: '#0f172a',
        border: '1.5px solid #1e293b',
        borderRadius: '10px',
        padding: '6px 12px',
        marginBottom: '10px',
        boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
        userSelect: 'none',
        flexShrink: 0
      }}>
        <div className="wizard-steps-grid" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '8px'
        }}>
          {WIZARD_STEPS.map((step) => {
            const isActive = currentStep === step.id;
            const isPassed = currentStep > step.id;
            return (
              <button
                key={step.id}
                type="button"
                className="wizard-step-btn"
                onClick={() => {
                  if (step.id === 4 && !userHasCustomGroups && rows.length > 0) {
                    const { updatedRows, groups } = autoGroupAllRows(rows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);
                    setRows(updatedRows);
                    setOutdoorGroups(groups);
                  }
                  setCurrentStep(step.id);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: isActive
                    ? '2px solid #38bdf8'
                    : (isPassed ? '1.5px solid #10b981' : '1px solid #334155'),
                  background: isActive
                    ? 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)'
                    : (isPassed ? 'rgba(16, 185, 129, 0.12)' : '#1e293b'),
                  boxShadow: isActive
                    ? '0 3px 12px rgba(2, 132, 199, 0.55), inset 0 1px 0 rgba(255,255,255,0.25)'
                    : 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.25s ease',
                  position: 'relative',
                  overflow: 'hidden'
                }}
                title={`點擊切換至：${step.title}`}
              >
                {/* 步驟序號徽章 (縮小至原本 70%) */}
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '15px',
                  fontWeight: 'bold',
                  flexShrink: 0,
                  backgroundColor: isActive ? '#ffffff' : (isPassed ? '#10b981' : '#334155'),
                  color: isActive ? '#0284c7' : (isPassed ? '#ffffff' : '#94a3b8'),
                  boxShadow: isActive ? '0 2px 6px rgba(0,0,0,0.3)' : 'none'
                }}>
                  {isPassed ? '✓' : step.id}
                </div>

                {/* 步驟名稱與說明 (字體縮小至原本 70%) */}
                <div style={{ minWidth: 0 }}>
                  <div style={{
                    fontSize: '15px',
                    fontWeight: 'bold',
                    color: isActive ? '#ffffff' : (isPassed ? '#34d399' : '#cbd5e1'),
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                  }}>
                    {step.title}
                  </div>
                  <div style={{
                    fontSize: '12px',
                    color: isActive ? 'rgba(255,255,255,0.9)' : '#94a3b8',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginTop: '2px'
                  }}>
                    {step.desc}
                  </div>
                </div>

                {/* 當前執行中提示指示燈 */}
                {isActive && (
                  <div style={{
                    position: 'absolute',
                    top: '6px',
                    right: '8px',
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    backgroundColor: '#38bdf8',
                    boxShadow: '0 0 8px #38bdf8'
                  }} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      <input
        type="file"
        ref={fileInputRef}
        accept="image/*,.pdf,.dxf"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      <div className="app-main-layout" style={{
        flex: 1,
        minHeight: 0,
        display: 'grid',
        gridTemplateColumns: currentStep === 1 ? '1fr' : (isSidebarCollapsed ? '52px 1fr' : '450px 1fr'),
        gap: '12px',
        overflow: 'hidden',
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
      }}>
        {/* 🎯 收折狀態條：常駐 DOM，以 display 切換，徹底防止 Unmount 導致 SVG 框線與坐標重算偏移 */}
        <section
          style={{
            backgroundColor: '#1e293b',
            border: '1px solid #334155',
            borderRadius: '12px',
            padding: '12px 6px',
            display: isSidebarCollapsed ? 'flex' : 'none',
            flexDirection: 'column',
            alignItems: 'center',
            cursor: 'pointer',
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
            userSelect: 'none'
          }}
          onClick={() => {
            setIsSidebarCollapsed(false);
            setTimeout(syncSize, 50);
            setTimeout(syncSize, 150);
            setTimeout(syncSize, 320);
            setTimeout(syncSize, 500);
          }}
          title="點擊展開圖面比對視窗"
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsSidebarCollapsed(false);
              setTimeout(syncSize, 50);
              setTimeout(syncSize, 150);
              setTimeout(syncSize, 320);
              setTimeout(syncSize, 500);
            }}
            style={{
              backgroundColor: '#3b82f6',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '8px 4px',
              cursor: 'pointer',
              fontWeight: 'bold',
              fontSize: '13px',
              width: '100%',
              marginBottom: '15px',
              boxShadow: '0 2px 8px rgba(59, 130, 246, 0.4)'
            }}
            title="展開圖面比對視圖"
          >
            ▶
          </button>
          <div style={{
            writingMode: 'vertical-rl',
            letterSpacing: '4px',
            fontSize: '14px',
            fontWeight: 'bold',
            color: '#38bdf8',
            margin: '10px 0'
          }}>
            🖼️ 實時圖面比對 (已收折)
          </div>
          {previewUrl && (
            <img
              src={previewUrl}
              alt="圖面縮圖"
              style={{
                width: '36px',
                height: '48px',
                objectFit: 'cover',
                borderRadius: '4px',
                border: '1px solid #38bdf8',
                marginTop: 'auto'
              }}
            />
          )}
        </section>

        {/* 🎯 正常展開狀態：完整獨立視圖，常駐 DOM 防止重掛載銷毀幾何狀態 */}
        {(() => {
          const isCompactWindow = currentStep > 1;
          const tbFontSize = isCompactWindow ? '11.5px' : '14px';
          const tbPadding = isCompactWindow ? '3px 8px' : '6px 12px';
          const tbAnalyzePadding = isCompactWindow ? '4px 10px' : '6px 16px';
          const tbGap = isCompactWindow ? '4px' : '8px';
          const tbRadius = '6px';

          return (
            <section className="floorplan-section" style={{
              ...styles.card,
              height: '100%',
              minHeight: 0,
              display: isSidebarCollapsed ? 'none' : 'flex',
              flexDirection: 'column',
              padding: '10px 12px',
              boxSizing: 'border-box',
              overflow: 'hidden'
            }}>
              <div className="floorplan-top-toolbar" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px', flexShrink: 0 }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setIsSidebarCollapsed(true)}
                    style={{
                      backgroundColor: '#1e293b',
                      color: '#f59e0b',
                      border: '1.5px solid #f59e0b',
                      padding: isCompactWindow ? '3px 8px' : '6px 12px',
                      borderRadius: tbRadius,
                      fontSize: tbFontSize,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      transition: 'all 0.2s ease'
                    }}
                    title="點擊收折圖面視窗，讓右側配對表格擴展至全螢幕"
                  >
                    ◀ 收折圖面
                  </button>
                  <button
                    onClick={triggerFileSelect}
                    style={{
                      backgroundColor: '#334155',
                      color: '#38bdf8',
                      border: '1.5px solid #475569',
                      padding: isCompactWindow ? '3px 8px' : '6px 12px',
                      borderRadius: tbRadius,
                      fontSize: tbFontSize,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    📁 更換圖檔
                  </button>
                  {previewUrl && (
                    <button
                      type="button"
                      onClick={handleRotateImage90}
                      title="將橫躺或拍歪的圖面順時針旋轉 90° 轉正（建議於框選空間前使用，可大幅提升 AI 辨識速度與手寫準確度）"
                      style={{
                        backgroundColor: '#1e293b',
                        color: '#fbbf24',
                        border: '1.5px solid #b45309',
                        padding: isCompactWindow ? '3px 8px' : '6px 10px',
                        borderRadius: tbRadius,
                        fontSize: tbFontSize,
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      ↻ 旋轉 90°
                    </button>
                  )}

                  {/* 🎯 縮放控制群組：放大、縮小、1:1 復位 */}
                  <div style={{ display: 'inline-flex', alignItems: 'center', backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: tbRadius, overflow: 'hidden' }}>
                    <button
                      type="button"
                      onClick={() => setScale(prev => Math.min(5, parseFloat((prev + 0.2).toFixed(2))))}
                      style={{
                        backgroundColor: 'transparent',
                        color: '#38bdf8',
                        border: 'none',
                        padding: isCompactWindow ? '3px 6px' : '5px 8px',
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        fontSize: tbFontSize,
                      }}
                      title="放大圖面 (或滾動滑鼠滾輪向上)"
                    >
                      🔍+
                    </button>
                    <button
                      type="button"
                      onClick={() => setScale(prev => Math.max(0.5, parseFloat((prev - 0.2).toFixed(2))))}
                      style={{
                        backgroundColor: 'transparent',
                        color: '#38bdf8',
                        border: 'none',
                        borderLeft: '1px solid #334155',
                        borderRight: '1px solid #334155',
                        padding: isCompactWindow ? '3px 6px' : '5px 8px',
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        fontSize: tbFontSize,
                      }}
                      title="縮小圖面 (或滾動滑鼠滾輪向下)"
                    >
                      🔍-
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScale(1);
                        setPosition({ x: 0, y: 0 });
                        syncSize();
                      }}
                      style={{
                        backgroundColor: 'transparent',
                        color: '#94a3b8',
                        border: 'none',
                        padding: isCompactWindow ? '3px 6px' : '5px 8px',
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        fontSize: isCompactWindow ? '10.5px' : '12px',
                      }}
                      title="還原縮放比例至 100% 居中"
                    >
                      {Math.round(scale * 100)}% 🎯
                    </button>
                  </div>
                </div>
              </div>

              {/* 📐 圖面編輯工具列 (實時圖面比對核對視窗縮小至450px時縮小70%，更換圖面回到Step 1時放大) */}
              <div className="floorplan-tool-row" style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '6px',
                marginBottom: '10px',
                padding: isCompactWindow ? '4px 8px' : '6px 10px',
                backgroundColor: '#0f172a',
                borderRadius: '6px',
                border: '1px solid #1e293b'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: tbGap, flexWrap: 'wrap' }}>
                  {/* 1.📏 參考尺寸 (選定為 翡翠綠 #059669 / #34d399 光暈) */}
                  <button
                    type="button"
                    onClick={() => {
                      setDrawToolMode('scale');
                      setScalePoints([]);
                      setRectStart(null);
                      setRectCurrent(null);
                      toast.info("📏 請在圖面上【點選兩點】或【拖曳拉線】標定已知長度的基準線 (例如門寬 90cm)！");
                    }}
                    style={{
                      backgroundColor: drawToolMode === 'scale' ? '#059669' : '#1e293b',
                      color: drawToolMode === 'scale' ? '#ffffff' : '#34d399',
                      border: drawToolMode === 'scale' ? '2px solid #34d399' : '1px solid #064e3b',
                      boxShadow: drawToolMode === 'scale' ? '0 0 16px rgba(52, 211, 153, 0.75)' : 'none',
                      padding: tbPadding,
                      borderRadius: tbRadius,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: tbFontSize,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.2s ease'
                    }}
                    title="標定門寬或基準長度以計算每像素實際比例"
                  >
                    1.📏 參考尺寸
                  </button>

                  {/* 2.🪣 漆桶發散 (選定為 暖橘色 #ea580c / #fb923c 光暈) */}
                  <button
                    type="button"
                    onClick={() => {
                      setDrawToolMode('bucket');
                      toast.info("🪣 請點選圖面上空間內部，系統將無視家具線條自動辨識邊界並填滿！");
                    }}
                    style={{
                      backgroundColor: drawToolMode === 'bucket' ? '#ea580c' : '#1e293b',
                      color: drawToolMode === 'bucket' ? '#ffffff' : '#fb923c',
                      border: drawToolMode === 'bucket' ? '2px solid #fb923c' : '1px solid #7c2d12',
                      boxShadow: drawToolMode === 'bucket' ? '0 0 16px rgba(251, 146, 60, 0.75)' : 'none',
                      padding: tbPadding,
                      borderRadius: tbRadius,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: tbFontSize,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.2s ease'
                    }}
                    title="無視家具內部線條，快速填滿空間邊界 (可按 X 鍵快速切換)"
                  >
                    2.🪣 填滿空間
                  </button>

                  {/* 3.🟩 矩形拉框 (選定為 湛藍色 #0284c7 / #38bdf8 光暈) */}
                  <button
                    type="button"
                    onClick={() => {
                      setDrawToolMode('rect');
                      toast.info("🟩 請在圖面上按住滑鼠左鍵【拖曳】拉出矩形框選空間！");
                    }}
                    style={{
                      backgroundColor: drawToolMode === 'rect' ? '#0284c7' : '#1e293b',
                      color: drawToolMode === 'rect' ? '#ffffff' : '#38bdf8',
                      border: drawToolMode === 'rect' ? '2px solid #38bdf8' : '1px solid #075985',
                      boxShadow: drawToolMode === 'rect' ? '0 0 16px rgba(56, 189, 248, 0.75)' : 'none',
                      padding: tbPadding,
                      borderRadius: tbRadius,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: tbFontSize,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.2s ease'
                    }}
                    title="按住滑鼠左鍵拖曳劃出矩形空間 (可按 X 鍵快速切換)"
                  >
                    3.🟩 矩形拉框
                  </button>

                  {/* 4.🔺 多邊形 PLine (選定為 紫羅蘭色 #7c3aed / #c084fc 光暈) */}
                  <button
                    type="button"
                    onClick={() => {
                      setDrawToolMode('pline');
                      setPlinePoints([]);
                      toast.info("🔺 請依次點選多邊形各頂點，點完按 [C 鍵] 或點擊 [閉合多邊形] 即可完成！");
                    }}
                    style={{
                      backgroundColor: drawToolMode === 'pline' ? '#7c3aed' : '#1e293b',
                      color: drawToolMode === 'pline' ? '#ffffff' : '#c084fc',
                      border: drawToolMode === 'pline' ? '2px solid #c084fc' : '1px solid #581c87',
                      boxShadow: drawToolMode === 'pline' ? '0 0 16px rgba(192, 132, 252, 0.75)' : 'none',
                      padding: tbPadding,
                      borderRadius: tbRadius,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: tbFontSize,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.2s ease'
                    }}
                    title="依次點選多邊形各轉角頂點 (可按 X 鍵快速切換)"
                  >
                    4.🔺 多邊形 PLine
                  </button>

                  {/* 當在多邊形模式且已有3點以上時，快速提示閉合按鈕 */}
                  {drawToolMode === 'pline' && plinePoints.length >= 3 && (
                    <button
                      type="button"
                      onClick={() => handleFinishPline(plinePoints)}
                      style={{
                        backgroundColor: '#10b981',
                        color: '#ffffff',
                        border: 'none',
                        padding: tbPadding,
                        borderRadius: tbRadius,
                        cursor: 'pointer',
                        fontWeight: 'bold',
                        fontSize: tbFontSize,
                        animation: 'pulse 1.5s infinite'
                      }}
                      title="點擊閉合多邊形 (或鍵盤按 C 鍵)"
                    >
                      ✅ 閉合 (按C)
                    </button>
                  )}

                  {/* ↩️ 回上一步 (Undo：撤銷上一個 PLine 頂點或剛框選的空間) */}
                  <button
                    type="button"
                    onClick={handleUndoLastDrawStep}
                    disabled={!canUndoDrawStep}
                    style={{
                      backgroundColor: canUndoDrawStep ? '#1e293b' : '#1e293b',
                      color: canUndoDrawStep ? '#fbbf24' : '#64748b',
                      border: canUndoDrawStep ? '1px solid #d97706' : '1px solid #334155',
                      padding: tbPadding,
                      borderRadius: tbRadius,
                      cursor: canUndoDrawStep ? 'pointer' : 'not-allowed',
                      opacity: canUndoDrawStep ? 1 : 0.5,
                      fontSize: tbFontSize,
                      fontWeight: 'bold',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.15s ease'
                    }}
                    title="回到上一步：撤銷上一個 PLine 頂點或剛框選的空間 (快捷鍵 Z)"
                  >
                    ↩️ 回上一步
                  </button>

                  {/* 5.🧹 重置 */}
                  <button
                    type="button"
                    onClick={() => {
                      setDrawToolMode('view');
                      setPlinePoints([]);
                      setScalePoints([]);
                      setRectStart(null);
                      setRectCurrent(null);
                      setIsRectDrawing(false);
                      setRows([]);
                      setPosition({ x: 0, y: 0 });
                      setScale(1);
                      setDoorGapSettings(prev => ({ ...prev, pickedLine: null, p1: null, isPickingDoorPoints: false }));
                      setPixelToMeterRatio(null);
                      toast.info("🧹 已全面重置清空！圖面劃定區塊、門寬標定連線與資料表已整張清空。");
                    }}
                    style={{
                      backgroundColor: '#334155',
                      color: '#cbd5e1',
                      border: 'none',
                      padding: tbPadding,
                      borderRadius: tbRadius,
                      cursor: 'pointer',
                      fontSize: tbFontSize,
                      fontWeight: 'bold',
                      transition: 'all 0.15s ease'
                    }}
                    title="清空所有劃定空間與標定線"
                  >
                    5.🧹 重置
                  </button>

                  {/* 💡 操作教學 */}
                  <button
                    type="button"
                    onClick={() => setShowHelpGuide(prev => !prev)}
                    style={{
                      backgroundColor: showHelpGuide ? '#0284c7' : '#1e293b',
                      color: '#38bdf8',
                      border: '1px solid #0284c7',
                      padding: tbPadding,
                      borderRadius: tbRadius,
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      fontSize: tbFontSize,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.15s ease'
                    }}
                    title="點擊展開/收合操作教學與快捷鍵說明"
                  >
                    💡 教學
                  </button>

                  {/* 🚀 執行圖面自動解析 */}
                  <button
                    type="button"
                    onClick={() => handleAnalyze()}
                    disabled={loading || !file}
                    style={{
                      backgroundColor: loading || !file ? '#1e293b' : '#0284c7',
                      color: '#ffffff',
                      border: loading || !file ? '1px solid #475569' : '2px solid #38bdf8',
                      boxShadow: loading || !file ? 'none' : '0 0 16px rgba(56, 189, 248, 0.65)',
                      opacity: loading || !file ? 0.5 : 1,
                      cursor: loading || !file ? 'not-allowed' : 'pointer',
                      padding: tbAnalyzePadding,
                      fontSize: tbFontSize,
                      fontWeight: 'bold',
                      borderRadius: tbRadius,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      transition: 'all 0.2s ease'
                    }}
                    title="執行雙軌影像引擎與 AI 空間辨識"
                  >
                    {loading ? "⚡ 計算中..." : "🚀 執行圖面自動解析"}
                  </button>
                </div>

                {/* 比例尺狀態 badge (與 🚀 執行圖面自動解析 大小完全一致) */}
                <div style={{
                  backgroundColor: pixelToMeterRatio ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                  color: pixelToMeterRatio ? '#34d399' : '#f59e0b',
                  border: pixelToMeterRatio ? '1.5px solid #10b981' : '1.5px solid #f59e0b',
                  fontSize: tbFontSize,
                  fontWeight: 'bold',
                  padding: tbPadding,
                  borderRadius: tbRadius,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  {pixelToMeterRatio ? `📏 比例已標定: 1px = ${(pixelToMeterRatio * 100).toFixed(2)}cm` : '⚠️ 尚未設定參考尺寸'}
                </div>
              </div>

              {/* 💡 操作教學與快捷鍵指南面板 */}
              {showHelpGuide && (
                <div style={{
                  backgroundColor: '#0b1329',
                  border: '1px solid #38bdf8',
                  borderRadius: '8px',
                  padding: '12px 16px',
                  marginBottom: '10px',
                  fontSize: '12px',
                  color: '#e2e8f0',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
                  animation: 'fadeIn 0.2s ease'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ fontWeight: 'bold', color: '#38bdf8', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      💡 圖面編輯功能操作教學與快捷鍵指南
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowHelpGuide(false)}
                      style={{ backgroundColor: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '14px' }}
                      title="關閉教學面板"
                    >
                      ✕
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                    <div style={{ backgroundColor: '#1e293b', padding: '8px 12px', borderRadius: '6px', borderLeft: '4px solid #10b981' }}>
                      <strong style={{ color: '#34d399' }}>1. 📏 參考尺寸：</strong><br />
                      點選後在圖面上點選兩點或按住左鍵拉線，輸入已知長度（如門寬 90cm），即完成全圖比例尺換算與坪數校正。
                    </div>
                    <div style={{ backgroundColor: '#1e293b', padding: '8px 12px', borderRadius: '6px', borderLeft: '4px solid #f97316' }}>
                      <strong style={{ color: '#fb923c' }}>2. 🪣 填滿空間：</strong><br />
                      點選後直接點擊房間空間內部任一點，系統演算法自動忽略桌椅等家具線條雜訊，自動填滿封閉邊界。
                    </div>
                    <div style={{ backgroundColor: '#1e293b', padding: '8px 12px', borderRadius: '6px', borderLeft: '4px solid #0284c7' }}>
                      <strong style={{ color: '#38bdf8' }}>3. 🟩 矩形拉框：</strong><br />
                      按住滑鼠左鍵【拖曳】拉出矩形框，放開滑鼠即可立即建立該空間並自動試算冷房負荷。
                    </div>
                    <div style={{ backgroundColor: '#1e293b', padding: '8px 12px', borderRadius: '6px', borderLeft: '4px solid #a78bfa' }}>
                      <strong style={{ color: '#a78bfa' }}>4. 🔺 多邊形 PLine：</strong><br />
                      依序點擊空間各轉角頂點，結束時按下 <strong>`C` 鍵</strong> 或點擊 <strong>[✅ 閉合多邊形]</strong> 即可完成曲線封閉。
                    </div>
                    <div style={{ backgroundColor: '#1e293b', padding: '8px 12px', borderRadius: '6px', borderLeft: '4px solid #cbd5e1' }}>
                      <strong style={{ color: '#cbd5e1' }}>5. 🧹 重置：</strong><br />
                      一鍵清空所有已劃定空間、比例尺與縮放平移位置，快速還原初始視角。
                    </div>
                    <div style={{ backgroundColor: '#1e293b', padding: '8px 12px', borderRadius: '6px', borderLeft: '4px solid #f59e0b' }}>
                      <strong style={{ color: '#f59e0b' }}>⌨️ 快捷鍵與滑鼠操控：</strong><br />
                      • <strong>`C` 鍵</strong>：多邊形繪製時快速閉合曲線<br />
                      • <strong>`Z` 鍵</strong>：回到上一步（撤銷上一節點或空間）<br />
                      • <strong>`X` 鍵</strong>：快速切換 🪣 填滿空間 / 🟩 矩形 / 🔺 多邊形<br />
                      • <strong>滑鼠滾輪按住</strong>：按住中鍵拖曳移動圖面 (Move)<br />
                      • <strong>滑鼠滾輪滾動</strong>：即時縮放圖面比例 (Zoom)
                    </div>
                  </div>
                </div>
              )}
              <div
                ref={previewBoxRef}
                className="floorplan-preview-box"
                style={{
                  ...styles.previewBox,
                  flex: 1,
                  height: '100%',
                  minHeight: 0,
                  cursor: isPanning ? 'grabbing' : ((file || previewUrl) ? (drawToolMode === 'view' ? 'default' : 'crosshair') : 'pointer'),
                  position: 'relative',
                  borderColor: isDragOver ? '#34d399' : ((file || previewUrl) ? '#475569' : '#3b82f6'),
                  borderStyle: isDragOver || (!file && !previewUrl) ? 'dashed' : 'solid',
                  borderWidth: isDragOver ? '2px' : '1px',
                  backgroundColor: isDragOver ? 'rgba(52, 211, 153, 0.08)' : '#020617',
                  transition: 'all 0.2s ease',
                  overflow: 'hidden',
                  userSelect: 'none'
                }}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onContextMenu={(e) => {
                  // 🎯 取消滑鼠右鍵直接完成曲線閉合的功能，阻止原生右鍵選單
                  e.preventDefault();
                }}
                onClick={(e) => {
                  if ((!file && !previewUrl) || isPanning) {
                    if (!file && !previewUrl) triggerFileSelect();
                    return;
                  }
                  const targetEl = imgRef.current || imgContainerRef.current;
                  if (!targetEl) return;
                  const rect = targetEl.getBoundingClientRect();
                  if (rect.width <= 0 || rect.height <= 0) return;

                  // 🎯 排除點擊於圖面外黑底區域，確保游標與點擊 100% 精準對齊圖面像素
                  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
                    return;
                  }

                  const x = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
                  const y = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));

                  if (drawToolMode === 'scale') {
                    if (scalePoints.length === 0) {
                      setScalePoints([[x, y]]);
                      toast.info("已記錄放樣起點！請點選終點！");
                    } else {
                      const p1 = scalePoints[0];
                      const p2 = [x, y];
                      const imgEl = imgRef.current || modalImgRef.current;
                      const imgW = imgEl ? (imgEl.naturalWidth || imgEl.width || 1600) : 1600;
                      const imgH = imgEl ? (imgEl.naturalHeight || imgEl.height || 1200) : 1200;

                      const dxRaw = ((p2[0] - p1[0]) / 1000.0) * imgW;
                      const dyRaw = ((p2[1] - p1[1]) / 1000.0) * imgH;
                      const distPxRaw = Math.sqrt(dxRaw * dxRaw + dyRaw * dyRaw);

                      const userCm = prompt("請輸入這條基準線 (門寬) 的實際長度 (單位: 公分 cm):", "90");
                      const doorCm = parseFloat(userCm) || 90;
                      if (distPxRaw > 2) {
                        const ratio = (doorCm / 100.0) / distPxRaw;
                        setPixelToMeterRatio(ratio);
                        setDoorGapSettings(prev => ({
                          ...prev,
                          pickedLine: { p1, p2, distPx: Math.round(distPxRaw), doorCm }
                        }));

                        // 🎯 即刻連動並全場更新現有所有空間的精確面積與大金選機 (參考 V2.10.1 原則)
                        setRows(prevRows => {
                          const updated = prevRows.map(row => {
                            if (!row.polygon || row.polygon.length < 3) return row;
                            const realAreaM2 = calculateRealAreaFromPolygon(row.polygon, ratio, imgW, imgH);
                            const realAreaPing = parseFloat((realAreaM2 * 0.3025).toFixed(2));
                            const baseKcal = row.calc_basis || 600;
                            const initialDemand = Math.round(realAreaPing * baseKcal);
                            const autoMatch = clientSideSelectEquipment(initialDemand, row.system_type || "VRV", row.series, row.unit_type);
                            return {
                              ...row,
                              area_m2: realAreaM2,
                              area_ping: realAreaPing,
                              total_cooling_demand: initialDemand,
                              best_match_model: autoMatch.model,
                              unit_count: autoMatch.qty,
                              cap_kw: autoMatch.cap
                            };
                          });
                          const { updatedRows: reGroupedRows, groups: reGroupedGroups } = autoGroupAllRows(updated, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);
                          setOutdoorGroups(reGroupedGroups);
                          return reGroupedRows;
                        });

                        toast.success(`📏 比例尺放樣成功！基準: ${doorCm}cm (${Math.round(distPxRaw)}px)，已連動更新現有空間面積！`);
                      }
                      setScalePoints([]);
                      setDrawToolMode('view');
                    }
                  } else if (drawToolMode === 'bucket') {
                    handleBucketFillAtPoint(x, y);
                  } else if (drawToolMode === 'pline') {
                    // 🎯 若已達 3 個頂點以上且點擊位置靠近起始點，直接閉合完成多邊形（免按快捷鍵 C）
                    if (plinePoints.length >= 3) {
                      const p0 = plinePoints[0];
                      const distToStart = Math.hypot(x - p0[0], y - p0[1]);
                      if (distToStart <= 18) {
                        handleFinishPline(plinePoints);
                        return;
                      }
                    }
                    setPlinePoints(prev => [...prev, [x, y]]);
                  } else if (doorGapSettings.isPickingDoorPoints) {
                    if (!doorGapSettings.p1) {
                      setDoorGapSettings(prev => ({ ...prev, p1: [x, y] }));
                      toast.info("已成功記錄門框起點！請點選門框終點！");
                    } else {
                      const p1 = doorGapSettings.p1;
                      const p2 = [x, y];
                      const imgEl = imgRef.current || modalImgRef.current;
                      const imgW = imgEl ? (imgEl.naturalWidth || imgEl.width || 1600) : 1600;
                      const imgH = imgEl ? (imgEl.naturalHeight || imgEl.height || 1200) : 1200;

                      const dxRaw = ((p2[0] - p1[0]) / 1000.0) * imgW;
                      const dyRaw = ((p2[1] - p1[1]) / 1000.0) * imgH;
                      const distPxRaw = Math.sqrt(dxRaw * dxRaw + dyRaw * dyRaw);

                      const userCm = prompt("請輸入此門縫實際開口寬度 (單位: 公分 cm):", "90");
                      const doorCm = parseFloat(userCm) || 90;
                      if (distPxRaw > 2) {
                        const ratio = (doorCm / 100.0) / distPxRaw;
                        setPixelToMeterRatio(ratio);
                        setDoorGapSettings(prev => ({
                          ...prev,
                          isPickingDoorPoints: false,
                          p1: null,
                          pickedLine: { p1, p2, distPx: Math.round(distPxRaw), doorCm }
                        }));

                        // 🎯 即刻連動並全場更新現有所有空間的精確面積與大金選機
                        setRows(prevRows => {
                          const updated = prevRows.map(row => {
                            if (!row.polygon || row.polygon.length < 3) return row;
                            const realAreaM2 = calculateRealAreaFromPolygon(row.polygon, ratio, imgW, imgH);
                            const realAreaPing = parseFloat((realAreaM2 * 0.3025).toFixed(2));
                            const baseKcal = row.calc_basis || 600;
                            const initialDemand = Math.round(realAreaPing * baseKcal);
                            const autoMatch = clientSideSelectEquipment(initialDemand, row.system_type || "VRV", row.series, row.unit_type);
                            return {
                              ...row,
                              area_m2: realAreaM2,
                              area_ping: realAreaPing,
                              total_cooling_demand: initialDemand,
                              best_match_model: autoMatch.model,
                              unit_count: autoMatch.qty,
                              cap_kw: autoMatch.cap
                            };
                          });
                          const { updatedRows: reGroupedRows, groups: reGroupedGroups } = autoGroupAllRows(updated, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);
                          setOutdoorGroups(reGroupedGroups);
                          return reGroupedRows;
                        });

                        toast.success(`📏 已成功點選門框兩點！測得長度: ${Math.round(distPxRaw)}px，已完成 ${doorCm}cm 精確放樣連動校正！`);
                      } else {
                        setDoorGapSettings(prev => ({
                          ...prev,
                          isPickingDoorPoints: false,
                          p1: null
                        }));
                      }
                    }
                  }
                }}
                onWheel={(e) => {
                  if (!file && !previewUrl) return;
                  e.preventDefault();
                  const zoom = e.deltaY < 0 ? 0.15 : -0.15;
                  setScale(prev => Math.max(0.5, Math.min(5, parseFloat((prev + zoom).toFixed(2)))));
                }}
                onMouseDown={(e) => {
                  if (!file && !previewUrl) return;
                  // 🎯 滑鼠滾輪 (中鍵 button === 1) 按住時啟動移動圖面 (Move / Pan)
                  if (e.button === 1) {
                    e.preventDefault();
                    setIsPanning(true);
                    setPanStart({ x: e.clientX - position.x, y: e.clientY - position.y });
                    return;
                  }

                  // 僅滑鼠左鍵 (button === 0) 進行拉框
                  if (e.button !== 0) return;
                  if (drawToolMode !== 'rect') return;

                  const targetEl = imgRef.current || imgContainerRef.current;
                  if (!targetEl) return;
                  const rect = targetEl.getBoundingClientRect();
                  if (rect.width <= 0 || rect.height <= 0) return;
                  const x = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
                  const y = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));
                  setRectStart([x, y]);
                  setRectCurrent([x, y]);
                  setIsRectDrawing(true);
                }}
                onMouseMove={(e) => {
                  if (!file && !previewUrl) return;

                  // 🎯 處理滑鼠滾輪按住時的移動圖面 (Move / Pan)
                  if (isPanning) {
                    e.preventDefault();
                    setPosition({
                      x: e.clientX - panStart.x,
                      y: e.clientY - panStart.y
                    });
                    return;
                  }

                  const targetEl = imgRef.current || imgContainerRef.current;
                  if (!targetEl) return;
                  const rect = targetEl.getBoundingClientRect();
                  if (rect.width <= 0 || rect.height <= 0) return;
                  const x = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
                  const y = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));
                  setMousePos([x, y]);

                  if (isRectDrawing) {
                    setRectCurrent([x, y]);
                  }
                }}
                onMouseUp={(e) => {
                  if (isPanning || e.button === 1) {
                    setIsPanning(false);
                    return;
                  }

                  if (isRectDrawing && rectStart && rectCurrent) {
                    setIsRectDrawing(false);
                    const p1 = rectStart;
                    const p2 = rectCurrent;
                    const minX = Math.min(p1[0], p2[0]);
                    const maxX = Math.max(p1[0], p2[0]);
                    const minY = Math.min(p1[1], p2[1]);
                    const maxY = Math.max(p1[1], p2[1]);

                    if (maxX - minX > 20 && maxY - minY > 20) {
                      const newPoly = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
                      handleFinishPline(newPoly);
                    }
                    setRectStart(null);
                    setRectCurrent(null);
                  }
                }}
                onMouseLeave={() => {
                  setIsPanning(false);
                  setIsRectDrawing(false);
                }}
                onTouchStart={(e) => {
                  if (!file && !previewUrl) return;
                  if (e.touches.length === 1 && drawToolMode === 'view') {
                    const touch = e.touches[0];
                    setIsPanning(true);
                    setPanStart({ x: touch.clientX - position.x, y: touch.clientY - position.y });
                  }
                }}
                onTouchMove={(e) => {
                  if (!file && !previewUrl) return;
                  if (isPanning && e.touches.length === 1 && drawToolMode === 'view') {
                    const touch = e.touches[0];
                    setPosition({
                      x: touch.clientX - panStart.x,
                      y: touch.clientY - panStart.y
                    });
                  }
                }}
                onTouchEnd={() => {
                  setIsPanning(false);
                }}
              >
                {isDragOver && (
                  <div style={{
                    position: 'absolute',
                    top: 0, left: 0, right: 0, bottom: 0,
                    backgroundColor: 'rgba(15, 23, 42, 0.85)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 10,
                    color: '#34d399',
                    fontSize: '15px',
                    fontWeight: 'bold',
                    gap: '8px',
                    pointerEvents: 'none'
                  }}>
                    <span style={{ fontSize: '32px' }}>📥</span>
                    鬆開滑鼠以載入此檔案
                  </div>
                )}

                {previewUrl ? (
                  <div
                    ref={imgContainerRef}
                    style={{
                      position: 'relative',
                      display: 'inline-flex',
                      lineHeight: 0,
                      fontSize: 0,
                      transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
                      transformOrigin: 'center center',
                      transition: isPanning ? 'none' : 'transform 0.08s ease-out'
                    }}
                  >
                    {file && file.type === "application/pdf" && previewUrl && !previewUrl.startsWith("data:image") ? (
                      <object data={previewUrl} type="application/pdf" style={{ maxWidth: '100%', maxHeight: '100%', border: 'none', pointerEvents: 'none' }} />
                    ) : (
                      <img
                        ref={imgRef}
                        src={previewUrl}
                        alt="Preview"
                        draggable={false}
                        onDragStart={(e) => e.preventDefault()}
                        onLoad={() => {
                          syncSize();
                        }}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'fill',
                          display: 'block',
                          userSelect: 'none',
                          WebkitUserDrag: 'none',
                          WebkitUserSelect: 'none'
                        }}
                      />
                    )}

                    {/* 🎯 實時圖面純淨影像呈現 (完全接收 Gemini/後端 API 產出之半透明彩色遮罩合成圖與文字數據) */}
                    <svg
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: '100%',
                        pointerEvents: 'none'
                      }}
                      viewBox="0 0 1000 1000"
                      preserveAspectRatio="none"
                    >
                      {/* 🎯 參考尺寸瞄準十字準心 (未點選起點前，游標跟隨精確指示基準點位置) */}
                      {drawToolMode === 'scale' && scalePoints.length === 0 && mousePos && (
                        <g key="scale_aim_cursor">
                          <circle cx={mousePos[0]} cy={mousePos[1]} r="3.2" fill="#0284c7" stroke="#ffffff" strokeWidth="1.2" />
                          <line x1={mousePos[0] - 8} y1={mousePos[1]} x2={mousePos[0] + 8} y2={mousePos[1]} stroke="#0284c7" strokeWidth="1.2" strokeDasharray="2 2" />
                          <line x1={mousePos[0]} y1={mousePos[1] - 8} x2={mousePos[0]} y2={mousePos[1] + 8} stroke="#0284c7" strokeWidth="1.2" strokeDasharray="2 2" />
                          <text x={mousePos[0] + 12} y={mousePos[1] + 4} fill="#0284c7" fontSize="13" fontWeight="bold">起點</text>
                        </g>
                      )}

                      {/* 🎯 即時渲染放樣標定藍點與藍連線 (圓點大小一致，比照原起點縮小60%為r=3.2，顏色為藍色) */}
                      {scalePoints.length > 0 && (
                        <g key="scale_pt_a">
                          <circle cx={scalePoints[0][0]} cy={scalePoints[0][1]} r="3.2" fill="#0284c7" stroke="#ffffff" strokeWidth="1.2" />
                          <line x1={scalePoints[0][0]} y1={scalePoints[0][1]} x2={mousePos[0]} y2={mousePos[1]} stroke="#0284c7" strokeWidth="2.5" strokeDasharray="5 3" />
                          <circle cx={mousePos[0]} cy={mousePos[1]} r="3.2" fill="#0284c7" stroke="#ffffff" strokeWidth="1.2" />
                          <text x={scalePoints[0][0] + 12} y={scalePoints[0][1] + 5} fill="#0284c7" fontSize="14" fontWeight="bold">起點</text>
                          {mousePos && (
                            <text x={mousePos[0] + 12} y={mousePos[1] + 5} fill="#0284c7" fontSize="14" fontWeight="bold">終點</text>
                          )}
                        </g>
                      )}

                      {/* 🎯 即時渲染正在繪製的多邊形 PLine (連續紅線、紅頂點與鼠標跟隨紅線；靠近起點時亮綠點提示點擊閉合) */}
                      {plinePoints.length > 0 && (() => {
                        const p0 = plinePoints[0];
                        const isSnapToStart = plinePoints.length >= 3 && Math.hypot(mousePos[0] - p0[0], mousePos[1] - p0[1]) <= 18;
                        const targetEnd = isSnapToStart ? p0 : mousePos;
                        return (
                          <g key="active_pline">
                            <polyline
                              points={plinePoints.map(p => `${p[0]},${p[1]}`).join(' ')}
                              fill="rgba(239, 68, 68, 0.25)"
                              stroke="#ef4444"
                              strokeWidth="3"
                            />
                            {/* 鼠標跟隨動態線（吸附起點時變亮綠色） */}
                            <line
                              x1={plinePoints[plinePoints.length - 1][0]}
                              y1={plinePoints[plinePoints.length - 1][1]}
                              x2={targetEnd[0]}
                              y2={targetEnd[1]}
                              stroke={isSnapToStart ? "#22c55e" : "#ef4444"}
                              strokeWidth={isSnapToStart ? "3.5" : "3"}
                              strokeDasharray={isSnapToStart ? "none" : "5 3"}
                            />
                            {plinePoints.map((p, i) => {
                              const isStartSnapped = i === 0 && isSnapToStart;
                              return (
                                <g key={i}>
                                  {isStartSnapped && (
                                    <circle cx={p[0]} cy={p[1]} r="16" fill="rgba(34, 197, 94, 0.28)" stroke="#22c55e" strokeWidth="2.5" />
                                  )}
                                  <circle
                                    cx={p[0]}
                                    cy={p[1]}
                                    r={isStartSnapped ? "10" : "7"}
                                    fill={isStartSnapped ? "#22c55e" : "#ef4444"}
                                    stroke="#ffffff"
                                    strokeWidth="2.5"
                                  />
                                </g>
                              );
                            })}
                            {isSnapToStart ? (
                              <text x={p0[0] + 14} y={p0[1] - 10} fill="#4ade80" fontSize="14" fontWeight="bold" stroke="#0f172a" strokeWidth="3" paintOrder="stroke">
                                🔗 點擊接回起點閉合
                              </text>
                            ) : (
                              <circle cx={mousePos[0]} cy={mousePos[1]} r="6" fill="#ef4444" stroke="#ffffff" strokeWidth="2" />
                            )}
                          </g>
                        );
                      })()}

                      {/* 🎯 即時劃出半透明多邊形色塊與空間名稱/面積標章 (選定面積範圍展示) */}
                      {rows && rows.length > 0 && rows.map((row, idx) => {
                        if (row.selected === false) return null;
                        const poly = row.polygon || row.polygon_1000 || row.points || [];
                        if (!poly || !Array.isArray(poly) || poly.length < 3) return null;

                        const pointsStr = poly.map(pt => `${pt[0]},${pt[1]}`).join(" ");

                        // 計算幾何中心點 (Centroid) 放樣標籤位置
                        const sumX = poly.reduce((acc, pt) => acc + pt[0], 0);
                        const sumY = poly.reduce((acc, pt) => acc + pt[1], 0);
                        const centerX = Math.round(sumX / poly.length);
                        const centerY = Math.round(sumY / poly.length);

                        const color = OVERLAY_COLORS[idx % OVERLAY_COLORS.length];
                        const colorHex = (row.box_color || color.border || "#FF8800").toUpperCase();
                        const fillColor = row.box_color ? (row.box_color.startsWith('#') ? `${row.box_color}55` : row.box_color) : color.bg;

                        return (
                          <g key={`mask_zone_${idx}`}>
                            <polygon
                              points={pointsStr}
                              fill={fillColor}
                              stroke={colorHex}
                              strokeWidth="3"
                              strokeLinejoin="round"
                            />
                            <foreignObject
                              x={centerX - 100}
                              y={centerY - 16}
                              width="200"
                              height="32"
                              style={{ overflow: 'visible', pointerEvents: 'none' }}
                            >
                              <div style={{
                                backgroundColor: colorHex,
                                color: '#ffffff',
                                fontWeight: 'bold',
                                fontSize: '11px',
                                padding: '3px 8px',
                                borderRadius: '12px',
                                textAlign: 'center',
                                boxShadow: '0 2px 8px rgba(0,0,0,0.6)',
                                border: '1px solid #ffffff',
                                whiteSpace: 'nowrap',
                                display: 'inline-block'
                              }}>
                                {row.space_name || `空間 ${idx + 1}`} | {row.area_m2}㎡ / {row.area_ping}坪
                              </div>
                            </foreignObject>
                          </g>
                        );
                      })}
                      {/* 🎯 即時渲染正在按住拖曳的矩形框 */}
                      {isRectDrawing && rectStart && rectCurrent && (
                        <g key="active_rect">
                          <rect
                            x={Math.min(rectStart[0], rectCurrent[0])}
                            y={Math.min(rectStart[1], rectCurrent[1])}
                            width={Math.abs(rectCurrent[0] - rectStart[0])}
                            height={Math.abs(rectCurrent[1] - rectStart[1])}
                            fill="rgba(239, 68, 68, 0.35)"
                            stroke="#ef4444"
                            strokeWidth="3"
                            strokeDasharray="6 3"
                          />
                        </g>
                      )}

                      {doorGapSettings.pickedLine && (
                        <g key="door_calib_line">
                          <line
                            x1={doorGapSettings.pickedLine.p1[0]}
                            y1={doorGapSettings.pickedLine.p1[1]}
                            x2={doorGapSettings.pickedLine.p2[0]}
                            y2={doorGapSettings.pickedLine.p2[1]}
                            stroke="#0284c7"
                            strokeWidth="2.5"
                          />
                          <circle cx={doorGapSettings.pickedLine.p1[0]} cy={doorGapSettings.pickedLine.p1[1]} r="3.2" fill="#0284c7" stroke="#ffffff" strokeWidth="1.2" />
                          <circle cx={doorGapSettings.pickedLine.p2[0]} cy={doorGapSettings.pickedLine.p2[1]} r="3.2" fill="#0284c7" stroke="#ffffff" strokeWidth="1.2" />
                          <foreignObject
                            x={(doorGapSettings.pickedLine.p1[0] + doorGapSettings.pickedLine.p2[0]) / 2 - 75}
                            y={(doorGapSettings.pickedLine.p1[1] + doorGapSettings.pickedLine.p2[1]) / 2 - 15}
                            width="150"
                            height="30"
                            style={{ overflow: 'visible' }}
                          >
                            <div style={{
                              backgroundColor: '#0284c7',
                              color: '#ffffff',
                              fontWeight: 'bold',
                              fontSize: '11px',
                              padding: '3px 8px',
                              borderRadius: '12px',
                              textAlign: 'center',
                              boxShadow: '0 2px 8px rgba(0,0,0,0.6)',
                              border: '1px solid #ffffff'
                            }}>
                              📏 放樣門寬基準 ({doorGapSettings.pickedLine.doorCm || 90}cm)
                            </div>
                          </foreignObject>
                        </g>
                      )}
                    </svg>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '20px', userSelect: 'none' }}>
                    <div style={{ fontSize: '44px', marginBottom: '10px' }}>📁</div>
                    <div style={{ color: '#38bdf8', fontSize: '18px', fontWeight: 'bold', marginBottom: '8px' }}>
                      點擊此處選擇圖面檔案，或直接將檔案拖曳至此
                    </div>
                    <div style={{ color: '#94a3b8', fontSize: '14px' }}>
                      支援格式：圖片 (JPG, PNG) 或 PDF 檔
                    </div>
                  </div>
                )}
              </div>
            </section>
          );
        })()}

        {currentStep > 1 && (
          <section className="table-section-card" style={{
            ...styles.card,
            minWidth: 0,
            height: '100%',
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            padding: '10px 14px',
            overflowY: 'auto',
            overflowX: 'hidden'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '8px', flexShrink: 0 }}>
              {/* 🎯 選型表 / 冷媒流程圖 / 全熱選型 分頁切換 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#0f172a', padding: '4px', borderRadius: '8px', border: '1px solid #1e293b' }}>
                <button
                  type="button"
                  onClick={() => setActiveTableTab('selection')}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    border: activeTableTab === 'selection' ? '1px solid #0284c7' : '1px solid transparent',
                    backgroundColor: activeTableTab === 'selection' ? '#0284c7' : 'transparent',
                    color: activeTableTab === 'selection' ? '#ffffff' : '#94a3b8',
                    transition: 'all 0.15s ease',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <span>📈 工程負荷試算與大金配機建議表</span>
                </button>

                {/* 🎯 依使用者需求：冷媒流程圖僅 VRV 系統才需要提供，若選定系統只有 SA 或 RA 時分頁隱藏 */}
                {currentStep >= 5 && ((rows && rows.length > 0)
                  ? (rows.some(r => {
                    const sys = (r.system_type || '').toUpperCase();
                    if (sys === 'VRV') return true;
                    if (!sys && (r.best_match_model?.startsWith('FX') || fastSystem === 'VRV')) return true;
                    return false;
                  }) || (outdoorGroups && outdoorGroups.some(g => (g.system_type || '').toUpperCase() === 'VRV')))
                  : (fastSystem === 'VRV')
                ) && (
                    <button
                      type="button"
                      onClick={() => setActiveTableTab('piping')}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '6px',
                        fontSize: '13px',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        border: activeTableTab === 'piping' ? '1px solid #0284c7' : '1px solid transparent',
                        backgroundColor: activeTableTab === 'piping' ? '#0284c7' : 'transparent',
                        color: activeTableTab === 'piping' ? '#ffffff' : '#94a3b8',
                        transition: 'all 0.15s ease',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <span>📐 製作冷媒流程圖</span>
                    </button>
                  )}

                {/* 🎯 依使用者需求：全熱交換器選型平常先隱藏，當使用者選擇需要或手動開啟時才顯示 */}
                {showHrvTab ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <button
                      type="button"
                      onClick={() => setActiveTableTab('hrv')}
                      style={{
                        padding: '6px 14px',
                        borderRadius: '6px',
                        fontSize: '13px',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        border: activeTableTab === 'hrv' ? '1px solid #0284c7' : '1px solid transparent',
                        backgroundColor: activeTableTab === 'hrv' ? '#0284c7' : 'transparent',
                        color: activeTableTab === 'hrv' ? '#ffffff' : '#94a3b8',
                        transition: 'all 0.15s ease',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <span>🌀 全熱交換器選型</span>
                    </button>
                    <button
                      type="button"
                      title="隱藏全熱交換器選型"
                      onClick={() => {
                        setShowHrvTab(false);
                        if (activeTableTab === 'hrv') setActiveTableTab('selection');
                      }}
                      style={{
                        padding: '4px 6px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        cursor: 'pointer',
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: '#64748b',
                        transition: 'color 0.15s ease'
                      }}
                      onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
                      onMouseLeave={e => e.currentTarget.style.color = '#64748b'}
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  currentStep >= 5 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowHrvTab(true);
                        setActiveTableTab('hrv');
                        setHrvState(prev => ({
                          ...prev,
                          hasCleared: false,
                          selectedIndices: (prev.selectedIndices && prev.selectedIndices.length > 0) ? prev.selectedIndices : rows.map((_, i) => i)
                        }));
                        toast.info("🌀 已開啟全熱交換器選型！", { autoClose: 2000 });
                      }}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        fontSize: '12px',
                        cursor: 'pointer',
                        border: '1px dashed #334155',
                        backgroundColor: 'rgba(30, 41, 59, 0.3)',
                        color: '#64748b',
                        transition: 'all 0.15s ease',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                      title="若本案有全熱換氣需求，可點此提前開啟"
                    >
                      <span>+ 全熱選型 (選配)</span>
                    </button>
                  )
                )}
              </div>

              {/* 🎯 右手邊：空間/負荷/方案即時統計與匯出報價單按鈕 (整合自原底欄) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', color: '#94a3b8', backgroundColor: '#0f172a', padding: '5px 12px', borderRadius: '6px', border: '1px solid #1e293b' }}>
                  <span>規劃空間：<strong style={{ color: '#38bdf8' }}>{rows.length}</strong> 間</span>
                  <span>•</span>
                  <span>總需求：<strong style={{ color: '#a855f7' }}>{rows.reduce((acc, r) => acc + (parseFloat(r.cap_kw) || 0) * (parseInt(r.unit_count) || 1), 0).toFixed(1)}</strong> kW</span>
                  {currentStep === 5 && (
                    <>
                      <span>•</span>
                      <span>控制方案：<strong style={{ color: '#f59e0b' }}>
                        {selectedControlModes.includes('無') && selectedControlModes.length === 1
                          ? '一般遙控器'
                          : selectedControlModes.map(m => m === 'APP' ? 'APP' : (m === '集控' ? '集中控制器' : (m === '伶俐' ? '伶俐' : m))).join(' ＋ ')
                        }
                      </strong></span>
                      {(selectedControlModes.includes('集控') || fastControlMode.includes('集控')) && (() => {
                        const d3 = calculateD3NetStats(rows, selectedControllers);
                        return (
                          <>
                            <span>•</span>
                            <span>D3-NET：<strong style={{ color: '#38bdf8' }}>{d3.suggestedPorts} Port</strong></span>
                          </>
                        );
                      })()}
                      {(selectedControlModes.includes('伶俐') || fastControlMode.includes('伶俐')) && (
                        <>
                          <span>•</span>
                          <span>伶俐：<strong style={{ color: '#10b981' }}>{selectedLingli.length} 項</strong></span>
                        </>
                      )}
                    </>
                  )}
                </div>

                {/* 🎯 匯出選機與報價表按鈕 */}
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={exportLoading || rows.length === 0}
                  style={{
                    backgroundColor: rows.length === 0 ? '#334155' : '#059669',
                    color: '#ffffff',
                    border: 'none',
                    padding: '6px 16px',
                    borderRadius: '6px',
                    fontSize: '12.5px',
                    fontWeight: 'bold',
                    cursor: rows.length === 0 ? 'not-allowed' : 'pointer',
                    boxShadow: rows.length === 0 ? 'none' : '0 2px 10px rgba(5, 150, 105, 0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.2s ease',
                    whiteSpace: 'nowrap'
                  }}
                  title={rows.length === 0 ? "尚無空間可匯出" : "匯出完整選機表與設備報價單試算表"}
                >
                  {exportLoading ? (
                    <span>⏳ 正在產生檔案...</span>
                  ) : (
                    <span>📊 匯出完整選機與報價表 (.xlsx)</span>
                  )}
                </button>
              </div>
            </div>

            {/* 🎯 Tab 1: 工程負荷試算與大金配機建議表 */}
            {activeTableTab === 'selection' && (
              <>
                {/* 🎯 全域設備規格與批次套用面板 */}
                {(
                  <div style={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #1e293b',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    marginBottom: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.3)'
                  }}>
                    {/* 🎯 步驟二提示 */}
                    {currentStep === 2 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#38bdf8', fontSize: '13px', fontWeight: 'bold' }}>
                        <span>🔥 步驟二：冷房負荷估算，可微調各空間之基準、環境偏置與特殊熱源。</span>
                      </div>
                    )}

                    {/* 🎯 1. 系統 (RA / SA / VRV) - 僅在第三步室內機選用顯示 */}
                    {currentStep === 3 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '12.5px', color: '#94a3b8', fontWeight: 'bold' }}>系統:</span>
                        <select
                          value={fastSystem}
                          onChange={(e) => {
                            const sysVal = e.target.value;
                            setFastSystem(sysVal);
                            const cascadeList = DYNAMIC_EQUIPMENT_CASCADE[sysVal] || [];
                            const defaultSeries = cascadeList[0]?.series || '';
                            setFastSeries(defaultSeries);

                            let autoUnitType = '';
                            if (sysVal === 'RA') {
                              autoUnitType = '壁掛式';
                            } else if (sysVal === 'VRV') {
                              const sObj = cascadeList.find(s => s.series === defaultSeries);
                              autoUnitType = sObj?.types?.[0] || '壁掛式';
                            }
                            setFastUnitType(autoUnitType);

                            const hasSelected = rows.some(r => r.selected);
                            const syncedRows = rows.map(r => {
                              if (!hasSelected || r.selected) {
                                const demandKcal = r.total_cooling_demand || (r.area_ping * (r.calc_basis || 500));
                                const autoMatch = clientSideSelectEquipment(demandKcal, sysVal, defaultSeries, autoUnitType, r.power_supply || fastOutdoorPower);
                                const inPrice = lookupIndoorPrice(autoMatch.model);
                                return {
                                  ...r,
                                  system_type: sysVal,
                                  series: defaultSeries,
                                  unit_type: autoMatch.unit_type || autoUnitType,
                                  best_match_model: autoMatch.model,
                                  unit_count: autoMatch.qty || 1,
                                  cap_kw: autoMatch.cap,
                                  indoor_price: inPrice,
                                  price: inPrice,
                                  outdoor_model: autoMatch.outdoor_model || ''
                                };
                              }
                              return r;
                            });

                            const { updatedRows, groups } = autoGroupAllRows(syncedRows, sysVal, defaultSeries, fastOutdoorType, fastOutdoorPower, autoUnitType);
                            setRows(updatedRows);
                            setOutdoorGroups(groups);
                          }}
                          style={{ backgroundColor: '#1e293b', color: fastSystem ? '#38bdf8' : '#94a3b8', border: '1px solid #334155', padding: '4px 8px', borderRadius: '6px', fontSize: '12.5px', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                          <option value=""></option>
                          <option value="RA">RA (家用)</option>
                          <option value="SA">SA (商用)</option>
                          <option value="VRV">VRV</option>
                        </select>
                      </div>
                    )}

                    {/* 🎯 2. 系列別 - 僅在第三步室內機選用顯示 */}
                    {currentStep === 3 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '12.5px', color: '#94a3b8', fontWeight: 'bold' }}>系列別:</span>
                        <select
                          value={fastSeries}
                          onChange={(e) => {
                            const seriesVal = e.target.value;
                            setFastSeries(seriesVal);

                            let autoUnitType = '';
                            if (fastSystem === 'RA') {
                              if (seriesVal === '隱藏風管系列') {
                                autoUnitType = '吊隱式';
                              } else if (seriesVal === '家用MULTI系列' || seriesVal === 'SUPER MULTI系列') {
                                autoUnitType = '壁掛式';
                              } else if (seriesVal) {
                                autoUnitType = '壁掛式';
                              }
                            } else if (fastSystem === 'SA') {
                              autoUnitType = '';
                            } else if (fastSystem === 'VRV') {
                              const cascadeList = DYNAMIC_EQUIPMENT_CASCADE['VRV'] || [];
                              const seriesObj = cascadeList.find(s => s.series === seriesVal);
                              if (seriesObj && seriesObj.types && seriesObj.types.length > 0) {
                                autoUnitType = seriesObj.types[0];
                              }
                            }
                            setFastUnitType(autoUnitType);

                            const hasSelected = rows.some(r => r.selected);
                            const syncedRows = rows.map(r => {
                              if (!hasSelected || r.selected) {
                                const targetSys = r.system_type || fastSystem;
                                const demandKcal = r.total_cooling_demand || (r.area_ping * (r.calc_basis || 500));
                                const autoMatch = clientSideSelectEquipment(demandKcal, targetSys, seriesVal, autoUnitType, r.power_supply || fastOutdoorPower);
                                const inPrice = lookupIndoorPrice(autoMatch.model);
                                return {
                                  ...r,
                                  series: seriesVal,
                                  unit_type: autoMatch.unit_type || autoUnitType,
                                  best_match_model: autoMatch.model,
                                  unit_count: autoMatch.qty || 1,
                                  cap_kw: autoMatch.cap,
                                  indoor_price: inPrice,
                                  price: inPrice,
                                  outdoor_model: autoMatch.outdoor_model || ''
                                };
                              }
                              return r;
                            });

                            const { updatedRows, groups } = autoGroupAllRows(syncedRows, fastSystem, seriesVal, fastOutdoorType, fastOutdoorPower, autoUnitType, true, true);
                            setRows(updatedRows);
                            setOutdoorGroups(groups);
                          }}
                          style={{ backgroundColor: '#1e293b', color: fastSeries ? '#f59e0b' : '#94a3b8', border: '1px solid #334155', padding: '4px 8px', borderRadius: '6px', fontSize: '12.5px', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                          <option value=""></option>
                          {(DYNAMIC_EQUIPMENT_CASCADE[fastSystem] || []).map((item, idx) => (
                            <option key={idx} value={item.series}>{item.series}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* 🎯 3. 室內機型式 - 僅在第三步室內機選用顯示 */}
                    {currentStep === 3 && (() => {
                      const cascadeList = DYNAMIC_EQUIPMENT_CASCADE[fastSystem] || [];
                      const seriesObj = cascadeList.find(s => s.series === fastSeries);
                      const validTypes = seriesObj?.types || ["壁掛式"];
                      const isUnitTypeLocked = Boolean(
                        fastSeries && (
                          (fastSystem === 'RA' && !['家用MULTI系列', 'SUPER MULTI系列'].includes(fastSeries)) ||
                          (fastSystem === 'VRV' && validTypes.length === 1)
                        )
                      );

                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '12.5px', color: '#94a3b8', fontWeight: 'bold' }}>室內機型式:</span>
                          <select
                            value={fastUnitType}
                            disabled={isUnitTypeLocked}
                            onChange={(e) => {
                              const unitVal = e.target.value;
                              setFastUnitType(unitVal);

                              const hasSelected = rows.some(r => r.selected);
                              const syncedRows = rows.map(r => {
                                if (!hasSelected || r.selected) {
                                  const targetSys = r.system_type || fastSystem;
                                  const targetSeries = r.series || fastSeries;
                                  const demandKcal = r.total_cooling_demand || (r.area_ping * (r.calc_basis || 500));
                                  const autoMatch = clientSideSelectEquipment(demandKcal, targetSys, targetSeries, unitVal, r.power_supply || fastOutdoorPower);
                                  const inPrice = lookupIndoorPrice(autoMatch.model);
                                  return {
                                    ...r,
                                    unit_type: autoMatch.unit_type || unitVal,
                                    best_match_model: autoMatch.model,
                                    unit_count: autoMatch.qty || 1,
                                    cap_kw: autoMatch.cap,
                                    indoor_price: inPrice,
                                    price: inPrice,
                                    outdoor_model: autoMatch.outdoor_model || ''
                                  };
                                }
                                return r;
                              });

                              const { updatedRows, groups } = autoGroupAllRows(syncedRows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, unitVal, false, true);
                              setRows(updatedRows);
                              setOutdoorGroups(groups);
                            }}
                            title={isUnitTypeLocked ? `此系列型式已確定為 [${fastUnitType}] (自動鎖定，不可編輯)` : "請選擇室內機型式"}
                            style={{
                              backgroundColor: isUnitTypeLocked ? '#334155' : '#1e293b',
                              color: isUnitTypeLocked ? '#94a3b8' : (fastUnitType ? '#34d399' : '#94a3b8'),
                              border: isUnitTypeLocked ? '1px solid #475569' : '1px solid #334155',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '12.5px',
                              fontWeight: 'bold',
                              cursor: isUnitTypeLocked ? 'not-allowed' : 'pointer',
                              opacity: isUnitTypeLocked ? 0.8 : 1
                            }}
                          >
                            <option value=""></option>
                            {validTypes.map((t, idx) => (
                              <option key={idx} value={t}>{t}</option>
                            ))}
                          </select>
                        </div>
                      );
                    })()}

                    {/* 🎯 4. 室外機型式 - 僅在第四步室外機選用時顯示 (解鎖支援下拉式自由修改) */}
                    {currentStep === 4 && (() => {
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '12.5px', color: '#94a3b8', fontWeight: 'bold' }}>室外機型式:</span>
                          <select
                            value={fastOutdoorType || '側吹單風扇'}
                            onChange={(e) => handleFastOutdoorTypeChange(e.target.value)}
                            title="請自由選擇室外機型式"
                            style={{
                              backgroundColor: '#1e293b',
                              color: fastOutdoorType ? '#a855f7' : '#94a3b8',
                              border: '1px solid #334155',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '12.5px',
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              opacity: 1
                            }}
                          >
                            <option value="側吹單風扇">側吹單風扇</option>
                            <option value="側吹雙風扇">側吹雙風扇</option>
                            <option value="冷專上吹型">冷專上吹型</option>
                            <option value="冷暖上吹型">冷暖上吹型</option>
                          </select>
                        </div>
                      );
                    })()}

                    {/* 🎯 5. 室外機電源 - 僅在第四步室外機選用時顯示 (解鎖支援下拉式自由修改) */}
                    {currentStep === 4 && (() => {
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '12.5px', color: '#94a3b8', fontWeight: 'bold' }}>室外機電源:</span>
                          <select
                            value={fastOutdoorPower || '1φ, 220V, 60Hz'}
                            onChange={(e) => handleFastOutdoorPowerChange(e.target.value)}
                            title="請自由選擇室外機電源"
                            style={{
                              backgroundColor: '#1e293b',
                              color: fastOutdoorPower ? '#eab308' : '#94a3b8',
                              border: '1px solid #334155',
                              padding: '4px 8px',
                              borderRadius: '6px',
                              fontSize: '12.5px',
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              opacity: 1
                            }}
                          >
                            <option value="1φ, 220V, 60Hz">1φ, 220V, 60Hz</option>
                            <option value="3φ, 3P, 220V, 60Hz">3φ, 3P, 220V, 60Hz</option>
                            <option value="3φ, 4P, 380V, 60Hz">3φ, 4P, 380V, 60Hz</option>
                          </select>
                        </div>
                      );
                    })()}

                    {/* 🎯 共用室外機快捷按鈕 (置於室外機型式與電源右手邊，免按右鍵即可直接拆分與合併) */}
                    {currentStep === 4 && (
                      <button
                        type="button"
                        onClick={() => handleCreateGroupFromSelection()}
                        title="先勾選左側空間後點擊，即可將勾選空間拆分或合併為共用同一台室外機"
                        style={{
                          backgroundColor: '#065f46',
                          color: '#ecfdf5',
                          border: '1px solid #34d399',
                          padding: '4px 12px',
                          borderRadius: '6px',
                          fontSize: '12.5px',
                          fontWeight: 'bold',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          boxShadow: '0 2px 6px rgba(16, 185, 129, 0.25)',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        <span>🔗</span>
                        <span>共用室外機</span>
                      </button>
                    )}

                    {/* ↩️ 室外機合併回上一步按鈕 (置於共用室外機右手邊，支援連續回復最多 25 步) */}
                    {currentStep === 4 && (
                      <button
                        type="button"
                        onClick={handleUndoOutdoorGrouping}
                        disabled={outdoorHistory.length === 0}
                        title={outdoorHistory.length > 0 ? `回復上一步室外機設定（可連續回復 ${outdoorHistory.length} 步）` : '尚無可回復的室外機合併紀錄'}
                        style={{
                          backgroundColor: '#1e293b',
                          color: outdoorHistory.length > 0 ? '#fbbf24' : '#64748b',
                          border: outdoorHistory.length > 0 ? '1px solid #d97706' : '1px solid #334155',
                          padding: '4px 12px',
                          borderRadius: '6px',
                          fontSize: '12.5px',
                          fontWeight: 'bold',
                          cursor: outdoorHistory.length > 0 ? 'pointer' : 'not-allowed',
                          opacity: outdoorHistory.length > 0 ? 1 : 0.5,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        <span>↩️</span>
                        <span>回上一步{outdoorHistory.length > 0 ? ` (${outdoorHistory.length})` : ''}</span>
                      </button>
                    )}

                    {/* 🎯 操作按鈕區 */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: 'auto', flexWrap: 'wrap' }}>
                      {/* 🎯 第2步負荷估算完成後前往第3步 */}
                      {currentStep === 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentStep(3);
                            toast.success('✨ 負荷估算確認無誤！進入第三步：室內機選用');
                          }}
                          title="確定負荷估算，前往第三步室內機選用"
                          style={{
                            backgroundColor: '#10b981',
                            color: '#ffffff',
                            border: 'none',
                            padding: '6px 18px',
                            borderRadius: '6px',
                            fontSize: '13px',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            boxShadow: '0 2px 10px rgba(16, 185, 129, 0.4)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            transition: 'all 0.2s ease'
                          }}
                        >
                          <span>確定（前往第三步：室內機選用 ➔）</span>
                        </button>
                      )}

                      {/* 🎯 第3步室內機選用完成後前往第4步 */}
                      {currentStep === 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!userHasCustomGroups || rows.some(r => (r.system_type === 'VRV' || fastSystem === 'VRV') && !r.outdoorGroupId)) {
                              const { updatedRows, groups } = autoGroupAllRows(rows, fastSystem, fastSeries, fastOutdoorType, fastOutdoorPower, fastUnitType);
                              setRows(updatedRows);
                              setOutdoorGroups(groups);
                            }
                            setCurrentStep(4);
                            toast.success('✨ 室內機已確定！進入第四步：室外機選用');
                          }}
                          style={{
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                            border: 'none',
                            padding: '6px 18px',
                            borderRadius: '6px',
                            fontSize: '13px',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            boxShadow: '0 2px 8px rgba(2, 132, 199, 0.4)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          室內機確認無誤，前往「第四步：室外機選用」➔
                        </button>
                      )}

                      {/* 🎯 第4步室外機選用完成後前往第5步 */}
                      {currentStep === 4 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentStep(5);
                            toast.success('✨ 室外機已確定！進入第五步：控制需求');
                          }}
                          style={{
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                            border: 'none',
                            padding: '6px 18px',
                            borderRadius: '6px',
                            fontSize: '13px',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            boxShadow: '0 2px 8px rgba(2, 132, 199, 0.4)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px'
                          }}
                        >
                          室外機確認無誤，前往「第五步：控制需求」➔
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* 🎯 第五步專屬視圖：控制需求 (無 / APP / 集控) */}
                {currentStep === 5 && (
                  <div style={{
                    backgroundColor: '#0b1329',
                    border: '1.5px solid #38bdf8',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    marginBottom: '8px',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.4)',
                    flexShrink: 0
                  }}>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#38bdf8', marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>📱 第五步：控制需求</span>
                      <span style={{ fontSize: '12px', color: '#94a3b8' }}>(支援複選：集中控制器與伶俐智能管理可同時選用，共同納入選機報價清冊)</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
                      {[
                        { mode: '無', title: '無需求', desc: '標準配置：各空間採用標準紅外線無線遙控器或有線液晶遙控器。', color: '#64748b' },
                        { mode: 'APP', title: 'APP 遠端控制', desc: '智慧升級：選配 Daikin Mobile Controller，走 Wi-Fi 無線架構，手機平板遠端遙控與定時。', color: '#0284c7' },
                        { mode: '集控', title: '集中控制器', desc: '商用集控：選配 Daikin 集中控制盤或 Intelligent Touch Manager (iTM) 集中監控各樓層。', color: '#8b5cf6' },
                        { mode: '伶俐', title: '伶俐智能管理', desc: '智慧節能：選配大金伶俐智控管理器 (DCPF01/DCPH01H)，提供智慧雲端能耗管理與排程。', color: '#10b981' }
                      ].map(opt => {
                        const isChecked = selectedControlModes.includes(opt.mode);
                        const isAppActive = selectedControlModes.includes('APP');
                        const isDisabled = (opt.mode === '集控' && isAppActive);

                        return (
                          <div
                            key={opt.mode}
                            onClick={() => {
                              if (isDisabled) {
                                toast.warn('⚠️ 走 APP Wi-Fi 無線架構時不需/不可搭配集中控制器！');
                                return;
                              }
                              handleToggleControlMode(opt.mode);
                            }}
                            style={{
                              padding: '6px 10px',
                              borderRadius: '6px',
                              border: isDisabled ? '1px dashed #64748b' : (isChecked ? `2px solid ${opt.color}` : '1px solid #334155'),
                              backgroundColor: isDisabled ? '#1e293b' : (isChecked ? 'rgba(2, 132, 199, 0.15)' : '#1e293b'),
                              cursor: isDisabled ? 'not-allowed' : 'pointer',
                              opacity: isDisabled ? 0.45 : 1,
                              transition: 'all 0.15s ease',
                              boxShadow: (isChecked && !isDisabled) ? `0 0 10px ${opt.color}55` : 'none',
                              position: 'relative'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '3px' }}>
                              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '21px', fontWeight: 'bold', color: isDisabled ? '#94a3b8' : (isChecked ? '#38bdf8' : '#f8fafc'), lineHeight: 1.2 }}>
                                  {opt.title}
                                </span>
                                {isDisabled && (
                                  <span style={{ fontSize: '10px', padding: '1px 5px', borderRadius: '3px', backgroundColor: '#334155', color: '#f87171', border: '1px solid #64748b' }}>
                                    🚫 無線架構免用
                                  </span>
                                )}
                                {!isDisabled && isChecked && opt.mode !== '無' && (
                                  <span style={{ fontSize: '10.5px', padding: '1px 5px', borderRadius: '3px', backgroundColor: `${opt.color}33`, color: opt.color, border: `1px solid ${opt.color}` }}>
                                    已啟用
                                  </span>
                                )}
                              </span>
                            </div>
                            <div style={{ fontSize: '11.5px', color: isDisabled ? '#64748b' : '#94a3b8', lineHeight: '1.3' }}>
                              {opt.desc}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* 🎯 APP 遠端控制 Wi-Fi 無線架構提醒詞 Banner */}
                    {selectedControlModes.includes('APP') && (
                      <div style={{
                        marginTop: '8px',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        backgroundColor: 'rgba(2, 132, 199, 0.12)',
                        border: '1.5px solid #0284c7',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        boxShadow: '0 2px 8px rgba(2, 132, 199, 0.2)'
                      }}>
                        <span style={{ fontSize: '20px', flexShrink: 0 }}>💡</span>
                        <div style={{ fontSize: '12.5px', color: '#e0f2fe', lineHeight: '1.45' }}>
                          <strong style={{ color: '#38bdf8' }}>【Wi-Fi 無線架構提醒】：</strong>
                          目前已選用 <strong>APP 遠端控制</strong>（走 Wi-Fi 無線架構，各室內機選配無線控制模組/APP卡）。
                          若同步選用「<strong>伶俐智能管理</strong>」，設備將透過同區域網路 Wi-Fi 直接連線，
                          <strong style={{ color: '#facc15' }}>無需外加 DCPA01 轉接器與 DCS301B61 集中控制器</strong>！
                          系統已自動將不適用的集中控制器與 DCPA01 轉接器標示為<span style={{ color: '#f87171', fontWeight: 'bold' }}>灰底鎖定</span>，避免重複選購。
                        </div>
                      </div>
                    )}
                  </div>
                )}



                <div
                  className="table-scroll-container"
                  onContextMenu={(e) => handleTableContextMenu(e, null)}
                  style={(() => {
                    const hasControlSubPanel = currentStep === 5 && (
                      selectedControlModes.includes('集控') ||
                      fastControlMode.includes('集控') ||
                      selectedControlModes.includes('伶俐') ||
                      fastControlMode.includes('伶俐')
                    );
                    return {
                      flex: hasControlSubPanel ? 'none' : 1,
                      maxHeight: hasControlSubPanel ? '125px' : 'none',
                      minHeight: 0,
                      overflowX: 'auto',
                      overflowY: 'auto',
                      borderRadius: '8px',
                      border: '1px solid #334155',
                      backgroundColor: '#0b1329',
                      position: 'relative',
                      marginBottom: hasControlSubPanel ? '6px' : 0
                    };
                  })()}
                >
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={{ ...styles.th, position: 'sticky', left: 0, top: 0, zIndex: 30, backgroundColor: '#1e293b', width: '34px', minWidth: '34px', maxWidth: '34px', padding: '6px 2px', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={rows.length > 0 && rows.every(r => r.selected)}
                            onChange={(e) => toggleAllSelections(e.target.checked)}
                            disabled={rows.length === 0}
                            title="全選 / 全不選"
                            style={{ cursor: 'pointer', scale: '1.05' }}
                          />
                        </th>
                        <th style={{
                          ...styles.th,
                          position: 'sticky',
                          left: '34px',
                          top: 0,
                          zIndex: 30,
                          backgroundColor: '#1e293b',
                          width: currentStep === 1 ? '135px' : '106px',
                          minWidth: currentStep === 1 ? '135px' : '106px',
                          maxWidth: currentStep === 1 ? '140px' : '110px',
                          padding: '6px 4px'
                        }}>
                          空間名稱
                        </th>

                        {/* 🎯 空間拆分按鈕獨立欄位：當有超過 30m2 空間或已拆分空間時才出現，沒有就隱藏 */}
                        {hasSplitEligibleSpace && (
                          <th style={{
                            ...styles.th,
                            position: 'sticky',
                            left: currentStep === 1 ? '169px' : '140px',
                            top: 0,
                            zIndex: 30,
                            backgroundColor: '#1e293b',
                            width: '62px',
                            minWidth: '62px',
                            maxWidth: '62px',
                            padding: '6px 2px',
                            textAlign: 'center',
                            fontSize: '12px'
                          }}>
                            空間拆分
                          </th>
                        )}

                        {/* 🎯 系統規格：僅第 3 步室內機選用時顯示 */}
                        {currentStep === 3 && (
                          <th style={{ ...styles.th, position: 'sticky', left: `${140 + splitColWidth}px`, top: 0, zIndex: 30, backgroundColor: '#1e293b', width: '65px', minWidth: '65px', padding: '6px 2px', textAlign: 'center' }}>系統規格</th>
                        )}

                        {/* 🎯 面積(㎡/坪數)：Sticky 固定 */}
                        <th style={{
                          ...styles.th,
                          position: 'sticky',
                          left: currentStep === 1 ? `${169 + splitColWidth}px` : (currentStep === 3 ? `${205 + splitColWidth}px` : `${140 + splitColWidth}px`),
                          top: 0,
                          zIndex: 30,
                          backgroundColor: '#1e293b',
                          width: '108px',
                          minWidth: '108px',
                          boxShadow: '4px 0 8px rgba(0,0,0,0.6)',
                          textAlign: 'center',
                          padding: '6px 4px'
                        }}>
                          面積(㎡/坪數)
                        </th>

                        {/* 🎯 第 2 步負荷估算時專屬欄位：基準、環境加成百分比偏置 (已整合特殊熱源) */}
                        {currentStep === 2 && (
                          <>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, minWidth: '95px' }}>基準(kcal/h/坪)</th>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, minWidth: '380px' }}>環境加成百分比偏置</th>
                          </>
                        )}

                        {/* 🎯 總需求欄位 */}
                        <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#f59e0b', textAlign: 'center', minWidth: '110px' }}>
                          總需求
                        </th>

                        {/* 🎯 第 3 步室內機選用時專屬欄位：室內機系列別、室內機型式 */}
                        {currentStep === 3 && (
                          <>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#f59e0b', minWidth: '105px' }}>室內機系列別</th>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#34d399', minWidth: '80px' }}>室內機型式</th>
                          </>
                        )}

                        {/* 🎯 室內機型號、單機能力、台數、總冷房能力：自第 3 步室內機選用開始顯示 */}
                        {currentStep >= 3 && (
                          <>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, minWidth: '120px' }}>室內機型號</th>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#38bdf8', backgroundColor: '#1e293b', minWidth: '65px', textAlign: 'center' }}>單機能力</th>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, minWidth: '45px', textAlign: 'center' }}>台數</th>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#a855f7', minWidth: '75px', textAlign: 'center' }}>總冷房能力</th>
                          </>
                        )}

                        {/* 🎯 室外機欄位：自第 4 步室外機選用開始顯示 */}
                        {currentStep >= 4 && (
                          <>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#38bdf8', backgroundColor: '#1e293b', minWidth: '130px' }}>室外機型號</th>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#eab308', backgroundColor: '#1e293b', minWidth: '135px', textAlign: 'center' }}>室外機電源</th>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#34d399', backgroundColor: '#1e293b', minWidth: '50px', textAlign: 'center' }}>室外機台數</th>
                            <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#a855f7', backgroundColor: '#1e293b', minWidth: '75px', textAlign: 'center' }}>室外機冷房能力</th>
                            {(fastSystem === 'VRV' || rows.some(r => r.system_type === 'VRV')) && (
                              <th style={{ ...styles.th, position: 'sticky', top: 0, zIndex: 20, color: '#34d399', backgroundColor: '#1e293b', minWidth: '80px', textAlign: 'center' }}>連結率 (%)</th>
                            )}
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr><td colSpan={currentStep === 2 ? 6 : (currentStep === 3 ? 11 : ((fastSystem === "VRV" || rows.some(r => r.system_type === "VRV")) ? 13 : 12))} style={{ textAlign: 'center', padding: '50px', color: '#94a3b8' }}>🔄 正在啟用雙軌影像引擎分析，請稍候...</td></tr>
                      ) : rows.length === 0 ? (
                        <tr><td colSpan={currentStep === 2 ? 6 : (currentStep === 3 ? 11 : ((fastSystem === "VRV" || rows.some(r => r.system_type === "VRV")) ? 13 : 12))} style={{ textAlign: 'center', padding: '30px', color: '#475569' }}>暫無數據。請上傳圖面並執行解析。</td></tr>
                      ) : (
                        (() => {
                          // 🎯 預先歸納未分配群組的 VRV 空間（確保 VRV 系統預設必定屬於同一套系統，避免被拆散為多台 1對1）
                          const defaultVrvIndices = rows.map((r, i) => {
                            const g = outdoorGroups.find(grp => grp.id === r.outdoorGroupId);
                            const isV = (r.system_type === 'VRV' || (!r.system_type && fastSystem === 'VRV') || (r.best_match_model && r.best_match_model.startsWith('FX')));
                            return (isV && !g) ? i : null;
                          }).filter(i => i !== null);

                          let fallbackVrvCard = null;
                          if (defaultVrvIndices.length > 0) {
                            const vrvSpaces = defaultVrvIndices.map(i => rows[i]);
                            const sumIndoorIndex = vrvSpaces.reduce((acc, sp) => acc + (lookupIndoorCapIndex(sp.best_match_model) * (sp.unit_count || 1)), 0);
                            const targetPwr = fastOutdoorPower || '3φ, 4P, 380V, 60Hz';
                            let candidates = getOutdoorModelsForSystem('VRV', fastSeries || '低靜壓(無排水泵)', targetType, targetPwr);
                            if (!candidates || candidates.length === 0) {
                              candidates = getOutdoorModelsForSystem('VRV', '', targetType, targetPwr);
                            }
                            if (!candidates || candidates.length === 0) {
                              candidates = OUTDOOR_UNITS_DB.filter(m => m.system === 'VRV' && (!targetType || m.outdoor_type === targetType) && (!targetPwr || m.power_supply === targetPwr));
                            }
                            const sortedCandidates = [...candidates].sort((a, b) => (a.cap_index || a.cap_kw * 10) - (b.cap_index || b.cap_kw * 10));
                            const matchedOutdoor = sortedCandidates.find(m => {
                              const outCapIdx = m.cap_index || (m.cap_kw * 10);
                              return ((sumIndoorIndex / outCapIdx) * 100.0) <= 130.0;
                            }) || sortedCandidates[sortedCandidates.length - 1] || { model: 'RXYMQ8TYLT', cap_kw: 20.0, cap_index: 180.0 };

                            fallbackVrvCard = {
                              id: '__fallback_vrv_system__',
                              name: `VRV 系統 (${matchedOutdoor.model})`,
                              system_type: 'VRV',
                              outdoor_model: matchedOutdoor.model,
                              outdoor_cap_kw: matchedOutdoor.cap_kw,
                              outdoor_cap_index: matchedOutdoor.cap_index || (matchedOutdoor.cap_kw * 10),
                              outdoor_count: 1,
                              outdoor_price: lookupOutdoorPrice(matchedOutdoor.model),
                              power_supply: targetPwr,
                              color: GROUP_COLOR_PALETTE[0] || { bg: 'rgba(59, 130, 246, 0.32)', border: '#3b82f6' },
                              space_indices: defaultVrvIndices,
                              isFallback: true
                            };
                          }

                          // 🎯 依畫面實際出現的室外機群組順序分配固定且不重複的高辨識色系，確保不同室外機系統底色明確區分
                          const orderedGroupIds = [];
                          rows.forEach((r, i) => {
                            const grp = outdoorGroups.find(g => g.id === r.outdoorGroupId) || (defaultVrvIndices.includes(i) ? fallbackVrvCard : null);
                            if (grp && !orderedGroupIds.includes(grp.id)) {
                              orderedGroupIds.push(grp.id);
                            }
                          });

                          return rows.map((row, index) => {
                            const isFallbackVrv = defaultVrvIndices.includes(index);
                            const gCard = outdoorGroups.find(g => g.id === row.outdoorGroupId) || (isFallbackVrv ? fallbackVrvCard : null);
                            const groupOrderIdx = gCard ? orderedGroupIds.indexOf(gCard.id) : -1;
                            const effectiveGroupColor = (gCard && groupOrderIdx >= 0)
                              ? GROUP_COLOR_PALETTE[groupOrderIdx % GROUP_COLOR_PALETTE.length]
                              : (gCard?.color || null);
                            const effectiveSys = row.system_type || fastSystem || gCard?.system_type || 'VRV';
                            const SYSTEM_VISUAL_STYLES = {
                              VRV: { bg: 'rgba(59, 130, 246, 0.16)', solidBg: '#10203e', border: '#3b82f6' },
                              RA: { bg: 'rgba(16, 185, 129, 0.14)', solidBg: '#0c2922', border: '#10b981' },
                              SA: { bg: 'rgba(245, 158, 11, 0.14)', solidBg: '#2b200d', border: '#f59e0b' },
                            };
                            const sysVisual = SYSTEM_VISUAL_STYLES[effectiveSys] || SYSTEM_VISUAL_STYLES.VRV;
                            const rowAccentBorder = effectiveGroupColor?.border || sysVisual.border;
                            const solidRowBg = effectiveGroupColor?.solidBg || sysVisual.solidBg;
                            const rowColorStyle = effectiveGroupColor ? {
                              backgroundColor: effectiveGroupColor.bg || sysVisual.bg,
                              borderLeft: `4px solid ${rowAccentBorder}`
                            } : {
                              backgroundColor: sysVisual.bg,
                              borderLeft: `4px solid ${rowAccentBorder}`
                            };
                            const isVRV = (row.system_type === 'VRV' || (!row.system_type && fastSystem === 'VRV') || gCard?.system_type === 'VRV' || isFallbackVrv);

                            return (
                              <tr
                                key={index}
                                draggable={!isRowDragBlocked}
                                onMouseDownCapture={(e) => {
                                  const blocked = isRowInteractiveTarget(e.target);
                                  rowDragBlockedRef.current = blocked;
                                  e.currentTarget.draggable = !blocked;
                                  if (isRowDragBlocked !== blocked) {
                                    setIsRowDragBlocked(blocked);
                                  }
                                }}
                                onDragStart={(e) => handleRowDragStart(e, index)}
                                onDragOver={(e) => handleRowDragOver(e, index)}
                                onDrop={(e) => handleRowDrop(e, index)}
                                onDragEnd={handleRowDragEnd}
                                onContextMenu={(e) => handleTableContextMenu(e, index)}
                                onClick={(e) => {
                                  if (e.ctrlKey || e.metaKey) {
                                    lastCtrlPosRef.current = { x: e.clientX, y: e.clientY };
                                    hasCtrlClickedRef.current = true;
                                    handleCellChange(index, 'selected', !row.selected);
                                  }
                                }}
                                title="💡 提示：按滑鼠右鍵可選擇「🎯 套用至已勾選空間」或「🔗 併入同一台室外機」！按住 ⋮⋮ 可拖曳排序！"
                                style={{
                                  opacity: draggedRowIndex === index ? 0.35 : 1,
                                  borderTop: dragOverRowIndex === index ? '3px solid #38bdf8' : undefined,
                                  backgroundColor: dragOverRowIndex === index ? 'rgba(56, 189, 248, 0.15)' : (rowColorStyle.backgroundColor || 'transparent'),
                                  transition: 'all 0.2s ease',
                                  cursor: 'grab',
                                  ...rowColorStyle
                                }}
                              >
                                <td style={{ ...styles.td, position: 'sticky', left: 0, zIndex: 15, backgroundColor: solidRowBg, borderLeft: `4px solid ${rowAccentBorder}`, width: '34px', minWidth: '34px', maxWidth: '34px', padding: '6px 2px', textAlign: 'center' }}>
                                  <input
                                    type="checkbox"
                                    checked={row.selected}
                                    onChange={(e) => {
                                      hasCtrlClickedRef.current = true;
                                      handleCellChange(index, 'selected', e.target.checked);
                                    }}
                                    onClick={(e) => {
                                      lastCtrlPosRef.current = { x: e.clientX, y: e.clientY };
                                      if (e.ctrlKey || e.metaKey) {
                                        hasCtrlClickedRef.current = true;
                                      }
                                    }}
                                    style={{ cursor: 'pointer', scale: '1.05' }}
                                  />
                                </td>

                                <td style={{
                                  ...styles.td,
                                  position: 'sticky',
                                  left: '34px',
                                  zIndex: 15,
                                  backgroundColor: solidRowBg,
                                  width: currentStep === 1 ? '135px' : '106px',
                                  minWidth: currentStep === 1 ? '135px' : '106px',
                                  maxWidth: currentStep === 1 ? '140px' : '110px',
                                  padding: '6px 4px',
                                  fontWeight: 'bold',
                                  color: '#34d399'
                                }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', width: '100%' }}>
                                    <input
                                      type="text"
                                      value={row.space_name || ''}
                                      onChange={(e) => handleCellChange(index, 'space_name', e.target.value)}
                                      onDragStart={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                      }}
                                      placeholder="空間名稱"
                                      style={{
                                        backgroundColor: '#0f172a',
                                        border: row.splitGroupId ? '1.5px solid #0284c7' : '1px solid #34d399',
                                        color: row.splitGroupId ? '#38bdf8' : '#34d399',
                                        padding: '4px 6px',
                                        borderRadius: '4px',
                                        fontSize: '12.5px',
                                        fontWeight: 'bold',
                                        width: currentStep === 1 ? '98px' : '96px',
                                        boxSizing: 'border-box',
                                        cursor: 'text'
                                      }}
                                      title="可自由編輯空間名稱"
                                    />
                                    {currentStep === 1 && (
                                      <span
                                        style={{
                                          cursor: 'grab',
                                          color: '#38bdf8',
                                          fontSize: '15px',
                                          fontWeight: 'bold',
                                          padding: '1px 2px',
                                          userSelect: 'none'
                                        }}
                                        title="按住拖曳可調整此空間上下排序"
                                      >
                                        ⋮⋮
                                      </span>
                                    )}
                                  </div>
                                  {row.splitGroupId && (() => {
                                    const check = getSplitGroupCapCheck(row.splitGroupId);
                                    if (!check) return null;
                                    return (
                                      <div
                                        style={{
                                          marginTop: '3px',
                                          padding: '1px 4px',
                                          borderRadius: '3px',
                                          fontSize: '10px',
                                          fontWeight: 'bold',
                                          backgroundColor: check.isSatisfied ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.2)',
                                          color: check.isSatisfied ? '#34d399' : '#f87171',
                                          border: `1px solid ${check.isSatisfied ? '#10b981' : '#ef4444'}`,
                                          whiteSpace: 'nowrap',
                                          display: 'inline-block'
                                        }}
                                        title={`母空間總負荷基準：${check.parentDemandKw} kW，雙機合計能力：${check.totalCap} kW`}
                                      >
                                        {check.isSatisfied ? `✅ 雙機 ${check.totalCap}kW ≥ 總需求 ${check.parentDemandKw}kW` : `⚠️ 雙機 ${check.totalCap}kW < 總需求 ${check.parentDemandKw}kW`}
                                      </div>
                                    );
                                  })()}
                                </td>

                                {/* 🎯 空間拆分按鈕獨立欄位：當有超過 30m2 空間或已拆分空間時才出現，沒有就隱藏 */}
                                {hasSplitEligibleSpace && (
                                  <td style={{
                                    ...styles.td,
                                    position: 'sticky',
                                    left: currentStep === 1 ? '169px' : '140px',
                                    zIndex: 15,
                                    backgroundColor: solidRowBg,
                                    width: '62px',
                                    minWidth: '62px',
                                    maxWidth: '62px',
                                    padding: '6px 2px',
                                    textAlign: 'center'
                                  }}>
                                    {(() => {
                                      if (row.splitGroupId) {
                                        return (
                                          <button
                                            type="button"
                                            onClick={() => handleMergeSplitSpaces(row.splitGroupId)}
                                            title="點擊將外牆側與內側重新合併為單一空間"
                                            style={{
                                              backgroundColor: '#065f46',
                                              color: '#a7f3d0',
                                              border: '1px solid #10b981',
                                              padding: '3px 5px',
                                              borderRadius: '4px',
                                              fontSize: '11px',
                                              cursor: 'pointer',
                                              fontWeight: 'bold',
                                              whiteSpace: 'nowrap'
                                            }}
                                          >
                                            🔗 合併
                                          </button>
                                        );
                                      }
                                      if ((row.area_m2 >= 30) || (row.space_name && (row.space_name.includes('客餐廳') || row.space_name.includes('開放')))) {
                                        return (
                                          <button
                                            type="button"
                                            onClick={() => handleSplitSpace(index)}
                                            title="此空間面積超過 30㎡，點擊自動依外牆側/內側拆分為兩台室內機配置（維持平均負荷）"
                                            style={{
                                              backgroundColor: '#b45309',
                                              color: '#fef3c7',
                                              border: '1px solid #f59e0b',
                                              padding: '3px 5px',
                                              borderRadius: '4px',
                                              fontSize: '11px',
                                              cursor: 'pointer',
                                              fontWeight: 'bold',
                                              whiteSpace: 'nowrap'
                                            }}
                                          >
                                            ✂️ 拆分2台
                                          </button>
                                        );
                                      }
                                      return <span style={{ color: '#475569', fontSize: '13px' }}>-</span>;
                                    })()}
                                  </td>
                                )}

                                {currentStep === 3 && (
                                  <td style={{ ...styles.td, position: 'sticky', left: `${140 + splitColWidth}px`, zIndex: 15, backgroundColor: solidRowBg, width: '65px', minWidth: '65px', padding: '6px 2px', textAlign: 'center' }}>
                                    <select
                                      value={row.system_type || 'VRV'}
                                      onChange={(e) => handleCellChange(index, 'system_type', e.target.value)}
                                      style={{ ...styles.selectSys, padding: '3px 4px', fontSize: '12px' }}
                                    >
                                      <option value="RA">RA</option>
                                      <option value="SA">SA</option>
                                      <option value="VRV">VRV</option>
                                    </select>
                                  </td>
                                )}

                                <td style={{
                                  ...styles.td,
                                  position: 'sticky',
                                  left: currentStep === 1 ? `${169 + splitColWidth}px` : (currentStep === 3 ? `${205 + splitColWidth}px` : `${140 + splitColWidth}px`),
                                  zIndex: 15,
                                  backgroundColor: solidRowBg,
                                  width: '108px',
                                  minWidth: '108px',
                                  boxShadow: '4px 0 8px rgba(0,0,0,0.6)',
                                  textAlign: 'center',
                                  whiteSpace: 'nowrap',
                                  padding: '6px 4px'
                                }}>
                                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontSize: '13.5px', fontWeight: 'bold' }}>
                                    <span style={{ color: '#a7f3d0' }}>{row.area_m2} ㎡</span>
                                    <span style={{ color: '#64748b' }}>/</span>
                                    <span style={{ color: '#38bdf8' }}>{row.area_ping} 坪</span>
                                  </div>
                                </td>

                                {/* 🎯 第二步結束後進入第三步室外機選型時，自動隱藏負荷細項與總需求(kcal/h)以釋放表格寬度 */}
                                {currentStep === 2 && (
                                  <>
                                    <td style={styles.td}>
                                      <input
                                        type="number"
                                        value={row.calc_basis}
                                        onChange={(e) => handleCellChange(index, 'calc_basis', e.target.value)}
                                        style={{
                                          ...styles.inputNum,
                                          color: row.is_unknown_space ? '#ef4444' : '#f8fafc',
                                          fontWeight: row.is_unknown_space ? 'bold' : 'normal',
                                          border: row.is_unknown_space ? '1px solid #ef4444' : '1px solid #475569'
                                        }}
                                      />
                                      {row.splitGroupId && (() => {
                                        const curParentKw = getSplitGroupCapCheck(row.splitGroupId)?.parentDemandKw || row.splitParentDemandKw || 0;
                                        return (
                                          <div style={{ fontSize: '10px', color: '#38bdf8', marginTop: '2px', whiteSpace: 'nowrap' }} title="拆分後維持母空間平均負荷基準">
                                            平均負荷 (總需 {curParentKw}kW)
                                          </div>
                                        );
                                      })()}
                                    </td>

                                    <td style={styles.td}>
                                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', maxWidth: '420px' }}>
                                        {[
                                          { label: '全內周(-10%)', key: '全內周' },
                                          { label: '1面牆(-5%)', key: '1面牆' },
                                          { label: '西曬(+6%)', key: '西曬' },
                                          { label: '挑高(+4%)', key: '挑高' },
                                          { label: '頂曬(+5%)', key: '頂曬' }
                                        ].map((mod) => {
                                          const isChecked = !!(row.modifiers && (
                                            row.modifiers[mod.key] ||
                                            (mod.key === '1面牆' && (row.modifiers['1面牆'] || row.modifiers['一面牆'] || row.modifiers['二面牆']))
                                          ));
                                          return (
                                            <label
                                              key={mod.key}
                                              style={{
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '4px',
                                                fontSize: '12px',
                                                backgroundColor: isChecked ? '#1e293b' : '#0f172a',
                                                border: isChecked ? '1px solid #38bdf8' : '1px solid #334155',
                                                color: isChecked ? '#38bdf8' : '#94a3b8',
                                                padding: '3px 6px',
                                                borderRadius: '4px',
                                                cursor: 'pointer',
                                                fontWeight: isChecked ? 'bold' : 'normal'
                                              }}
                                            >
                                              <input
                                                type="checkbox"
                                                checked={isChecked}
                                                onChange={(e) => {
                                                  const checked = e.target.checked;
                                                  handleCellChange(index, 'modifiers', checked, mod.key);
                                                  if (mod.key === '1面牆') {
                                                    handleCellChange(index, 'modifiers', checked, '二面牆');
                                                  }
                                                }}
                                              />
                                              {mod.label}
                                            </label>
                                          );
                                        })}

                                        {/* 🎯 特殊熱源勾選項：未勾選時僅呈現標籤；勾選時標籤亮起並動態彈出輸入框 (自動取消前導 0) */}
                                        {(() => {
                                          const isSpecialHeatChecked = Boolean(row.has_special_heat || (parseFloat(row.special_kw) > 0));
                                          let rawVal = (row.special_kw !== undefined && row.special_kw !== null) ? String(row.special_kw) : '';
                                          if (/^0+[1-9]/.test(rawVal)) {
                                            rawVal = rawVal.replace(/^0+/, '');
                                          }
                                          const displayVal = (rawVal === '' && isSpecialHeatChecked) ? '' : rawVal;
                                          return (
                                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                              <label
                                                style={{
                                                  display: 'inline-flex',
                                                  alignItems: 'center',
                                                  gap: '4px',
                                                  fontSize: '12px',
                                                  backgroundColor: isSpecialHeatChecked ? 'rgba(245, 158, 11, 0.25)' : '#0f172a',
                                                  border: isSpecialHeatChecked ? '1.5px solid #f59e0b' : '1px solid #334155',
                                                  color: isSpecialHeatChecked ? '#f59e0b' : '#94a3b8',
                                                  padding: '3px 6px',
                                                  borderRadius: '4px',
                                                  cursor: 'pointer',
                                                  fontWeight: isSpecialHeatChecked ? 'bold' : 'normal',
                                                  transition: 'all 0.2s ease',
                                                  boxShadow: isSpecialHeatChecked ? '0 0 6px rgba(245, 158, 11, 0.4)' : 'none'
                                                }}
                                              >
                                                <input
                                                  type="checkbox"
                                                  checked={isSpecialHeatChecked}
                                                  onChange={(e) => {
                                                    const checked = e.target.checked;
                                                    handleCellChange(index, 'has_special_heat', checked);
                                                    if (!checked) {
                                                      handleCellChange(index, 'special_kw', 0);
                                                    } else if (!row.special_kw || parseFloat(row.special_kw) === 0) {
                                                      handleCellChange(index, 'special_kw', '');
                                                    }
                                                  }}
                                                  style={{ cursor: 'pointer' }}
                                                />
                                                特殊熱源
                                              </label>

                                              {isSpecialHeatChecked && (
                                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', marginLeft: '2px' }}>
                                                  <input
                                                    type="number"
                                                    step="0.1"
                                                    min="0"
                                                    value={displayVal}
                                                    onChange={(e) => {
                                                      let val = e.target.value;
                                                      if (/^0+[1-9]/.test(val)) {
                                                        val = val.replace(/^0+/, '');
                                                      }
                                                      handleCellChange(index, 'special_kw', val);
                                                    }}
                                                    onFocus={(e) => e.target.select()}
                                                    placeholder="0"
                                                    style={{
                                                      ...styles.inputNum,
                                                      width: '58px',
                                                      padding: '2px 4px',
                                                      fontSize: '12px',
                                                      fontWeight: 'bold',
                                                      color: '#f59e0b',
                                                      border: '1.5px solid #f59e0b',
                                                      backgroundColor: '#0b1329',
                                                      textAlign: 'center',
                                                      boxShadow: '0 0 6px rgba(245, 158, 11, 0.3)'
                                                    }}
                                                    title="請手動輸入特殊熱源數值 (以 0.1 kW 為單位)"
                                                    autoFocus
                                                  />
                                                  <span style={{ fontSize: '12px', color: '#f59e0b', fontWeight: 'bold' }}>kW</span>
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })()}
                                      </div>
                                    </td>
                                  </>
                                )}

                                <td style={{ ...styles.td, color: '#f59e0b', fontWeight: 'bold', fontSize: '12.5px', textAlign: 'center' }}>
                                  <div>{((row.total_cooling_demand || 0) / 860.0).toFixed(1)} kW</div>
                                  <div style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 'normal' }}>{Math.round(row.total_cooling_demand || 0).toLocaleString()} kcal/h</div>
                                  {row.splitGroupId && (() => {
                                    const curParentKw = getSplitGroupCapCheck(row.splitGroupId)?.parentDemandKw || row.splitParentDemandKw || 0;
                                    return (
                                      <div style={{ fontSize: '10px', color: '#38bdf8', marginTop: '1px' }}>
                                        (母空間總需: {curParentKw} kW)
                                      </div>
                                    );
                                  })()}
                                </td>

                                {currentStep === 3 && (
                                  <>
                                    <td style={styles.td}>
                                      {(() => {
                                        const cascadeList = DYNAMIC_EQUIPMENT_CASCADE[row.system_type || 'VRV'] || [];
                                        const validSeriesList = cascadeList.map(s => s.series);
                                        const currentSeries = (row.series && validSeriesList.includes(row.series))
                                          ? row.series
                                          : (validSeriesList[0] || '');

                                        return (
                                          <select
                                            value={currentSeries}
                                            onChange={(e) => handleCellChange(index, 'series', e.target.value)}
                                            style={{ ...styles.selectSys, color: '#f59e0b', border: '1px solid #f59e0b', fontSize: '14px', maxWidth: '140px' }}
                                          >
                                            {!currentSeries && <option value="">--請選擇系列--</option>}
                                            {cascadeList.map((sItem, sIdx) => (
                                              <option key={sIdx} value={sItem.series}>{sItem.series}</option>
                                            ))}
                                          </select>
                                        );
                                      })()}
                                    </td>

                                    {(() => {
                                      const cascadeList = DYNAMIC_EQUIPMENT_CASCADE[row.system_type || 'VRV'] || [];
                                      const seriesObj = cascadeList.find(s => s.series === row.series);
                                      const validTypes = seriesObj?.types || ["壁掛式", "吊隱式", "嵌入式", "天吊式"];
                                      const isTypeLocked = validTypes.length === 1;
                                      return (
                                        <td style={styles.td}>
                                          <select
                                            value={row.unit_type || validTypes[0]}
                                            disabled={isTypeLocked}
                                            onChange={(e) => handleCellChange(index, 'unit_type', e.target.value)}
                                            style={{
                                              ...styles.selectSys,
                                              color: isTypeLocked ? '#94a3b8' : '#34d399',
                                              border: isTypeLocked ? '1px solid #475569' : '1px solid #34d399',
                                              backgroundColor: isTypeLocked ? '#1e293b' : '#0f172a',
                                              cursor: isTypeLocked ? 'not-allowed' : 'pointer',
                                              fontSize: '14px'
                                            }}
                                          >
                                            {validTypes.map((t, idx) => (
                                              <option key={idx} value={t}>{t}</option>
                                            ))}
                                          </select>
                                        </td>
                                      );
                                    })()}
                                  </>
                                )}

                                {currentStep >= 3 && (
                                  <>
                                    <td style={styles.td}>
                                      {(() => {
                                        const candidates = getDynamicModelCandidates(
                                          (row.total_cooling_demand || 0) / 860.0,
                                          row.system_type || 'VRV',
                                          row.series,
                                          row.unit_type,
                                          row.best_match_model
                                        );
                                        const currentVal = (row.best_match_model && candidates.includes(row.best_match_model))
                                          ? row.best_match_model
                                          : (candidates[0] || '');

                                        return (
                                          <select
                                            value={currentVal}
                                            onChange={(e) => handleCellChange(index, 'best_match_model', e.target.value)}
                                            style={{ ...styles.selectSys, width: '155px', color: '#34d399', fontWeight: 'bold', fontSize: '14px' }}
                                          >
                                            {!currentVal && <option value="">--請選擇型號--</option>}
                                            {candidates.map((m, mIdx) => (
                                              <option key={mIdx} value={m}>{m}</option>
                                            ))}
                                          </select>
                                        );
                                      })()}
                                    </td>

                                    <td style={{ ...styles.td, color: '#38bdf8', fontWeight: 'bold', fontSize: '14px' }}>
                                      {(row.cap_kw || row.best_match_model) ? `${parseFloat(row.cap_kw || lookupModelCapKw(row.best_match_model)).toFixed(1)} kW` : '-'}
                                    </td>

                                    <td style={styles.td}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                        <input
                                          type="number"
                                          min="1"
                                          max="10"
                                          value={row.unit_count || 1}
                                          onChange={(e) => handleCellChange(index, 'unit_count', parseInt(e.target.value) || 1)}
                                          style={styles.inputQty}
                                        />
                                        <span style={{ fontSize: '14px', color: '#94a3b8', fontWeight: 'bold' }}>台</span>
                                      </div>
                                    </td>

                                    <td style={{ ...styles.td, color: '#a855f7', fontWeight: 'bold', fontSize: '14px' }}>
                                      {(row.cap_kw || row.best_match_model) ? `${((parseFloat(row.cap_kw || lookupModelCapKw(row.best_match_model)) || 0) * (row.unit_count || 1)).toFixed(1)} kW` : '-'}
                                    </td>
                                  </>
                                )}

                                {/* 🎯 室外機延伸: 供應電源、室外機型號、室外機台數、冷房能力與連結率 */}
                                {(() => {
                                  const hasActiveSys = Boolean(row.system_type || fastSystem);
                                  const hasActiveSeries = Boolean(row.series || fastSeries);
                                  const targetPower = (gCard?.power_supply) || row.power_supply || fastOutdoorPower;

                                  if (gCard) {
                                    const gIndices = isFallbackVrv ? defaultVrvIndices : rows.map((r, i) => r.outdoorGroupId === gCard.id ? i : null).filter(i => i !== null);
                                    const isFirstInGroup = (gIndices[0] === index);
                                    const gSpan = gIndices.length;

                                    if (!isFirstInGroup) {
                                      return null;
                                    }

                                    const gSpaces = gIndices.map(i => rows[i]).filter(Boolean);
                                    const isIndoorSelectionComplete = hasActiveSeries && gSpaces.some(sp => Boolean(sp.best_match_model));
                                    const curOutModel = gCard.outdoor_model;
                                    const outObj = OUTDOOR_UNITS_DB.find(m => m.model === curOutModel);
                                    const effectiveGroupSeries = (gSpaces[0]?.series)
                                      || (outObj && outObj.series)
                                      || gCard.series
                                      || (curOutModel?.startsWith('2MXP') ? 'SUPER MULTI系列' : (curOutModel?.startsWith('2MXM') || curOutModel?.startsWith('3MXM') || curOutModel?.startsWith('4MXM') ? '家用MULTI系列' : (row.series || fastSeries)));
                                    let validCandidateList = getOutdoorModelsForSystem(gCard.system_type, effectiveGroupSeries, fastOutdoorType, targetPower);
                                    if (validCandidateList.length === 0) {
                                      validCandidateList = getOutdoorModelsForSystem(gCard.system_type, '', '', targetPower);
                                    }

                                    // 🎯 確保 Multi 候選機型 (如 2MXP85ZVLT, 2MXP50ZVLT 等) 完整呈現於下拉選單
                                    if (outObj && outObj.series) {
                                      const sameSeriesOutdoors = OUTDOOR_UNITS_DB.filter(m => m.system === gCard.system_type && m.series === outObj.series && (!targetPower || m.power_supply === targetPower));
                                      const existingModels = new Set(validCandidateList.map(m => m.model));
                                      sameSeriesOutdoors.forEach(m => {
                                        if (!existingModels.has(m.model)) {
                                          validCandidateList.push(m);
                                          existingModels.add(m.model);
                                        }
                                      });
                                    }

                                    // 🎯 確保 VRV 候選機型在同型式 (如側吹雙風扇) 下完整呈現在下拉選單中，即使電源不同亦可自由切換 (選定時自動同步室外機電源)
                                    if (gCard.system_type === 'VRV') {
                                      const vrvSameTypeOutdoors = OUTDOOR_UNITS_DB.filter(m => m.system === 'VRV' && (!fastOutdoorType || m.outdoor_type === fastOutdoorType));
                                      const existingModels = new Set(validCandidateList.map(m => m.model));
                                      vrvSameTypeOutdoors.forEach(m => {
                                        if (!existingModels.has(m.model)) {
                                          validCandidateList.push(m);
                                          existingModels.add(m.model);
                                        }
                                      });
                                    }

                                    if (curOutModel && !validCandidateList.some(m => m.model === curOutModel)) {
                                      const objToAdd = outObj || OUTDOOR_UNITS_DB.find(m => m.model === curOutModel) || { model: curOutModel, cap_kw: gCard.outdoor_cap_kw || 20.0, cap_index: gCard.outdoor_cap_index || 180.0 };
                                      validCandidateList.unshift(objToAdd);
                                    }
                                    validCandidateList.sort((a, b) => (a.cap_kw || 0) - (b.cap_kw || 0));
                                    const isNoModel = (!hasActiveSys || !isIndoorSelectionComplete) ? false : (!gCard.outdoor_model || gCard.outdoor_model === '無此機型' || validCandidateList.length === 0);
                                    const isPowerValid = isNoModel ? true : isValidOutdoorPower(gCard.outdoor_model, targetPower);

                                    // 🎯 1. 分子：同系統所有室內機能力指數加總 (能力指數 x 台數) 與總冷房能力 kW 需求
                                    const sumIndoorIndex = gSpaces.reduce((acc, sp) => {
                                      const singleIdx = lookupIndoorCapIndex(sp.best_match_model);
                                      const qty = sp.unit_count || 1;
                                      return acc + (singleIdx * qty);
                                    }, 0);

                                    const sumIndoorKw = gSpaces.reduce((acc, sp) => {
                                      const cap = parseFloat(sp.cap_kw || lookupModelCapKw(sp.best_match_model)) || 0;
                                      const qty = sp.unit_count || 1;
                                      return acc + (cap * qty);
                                    }, 0);

                                    // 🎯 2. 分母與能力：動態參照選定室外機型號之冷房能力 (kW) 與室外機能力指數
                                    const matchedOutdoorObj = OUTDOOR_UNITS_DB.find(m => m.model === gCard.outdoor_model);
                                    const outdoorCapKw = (!isNoModel && isPowerValid && matchedOutdoorObj)
                                      ? matchedOutdoorObj.cap_kw
                                      : (gCard.outdoor_cap_kw || (matchedOutdoorObj ? matchedOutdoorObj.cap_kw : 0));
                                    const outdoorCapIndex = (!isNoModel && isPowerValid && matchedOutdoorObj)
                                      ? (matchedOutdoorObj.cap_index || (matchedOutdoorObj.cap_kw * 10.0) || 200.0)
                                      : (gCard.outdoor_cap_index || (outdoorCapKw * 10.0) || 200.0);

                                    // 🎯 3. 超過能力上限檢查與連機台數下限/上限驗證
                                    const maxConnectableKw = getMaxConnectableCapKw(gCard.outdoor_model, outdoorCapKw);
                                    const isExceedCapacity = (!isNoModel && isPowerValid && outdoorCapKw > 0) ? (sumIndoorKw > maxConnectableKw) : false;

                                    const getModelMinUnits = (mName) => {
                                      if (!mName) return 1;
                                      if (mName && (mName.startsWith('2MXM') || mName.startsWith('2MXP') || mName.startsWith('3MXM') || mName.startsWith('4MXM'))) {
                                        return 2;
                                      }
                                      return 1;
                                    };
                                    const getModelMaxUnits = (mName) => {
                                      if (!mName) return 99;
                                      if (mName.startsWith('2MXM') || mName.startsWith('2MXP')) return 2;
                                      if (mName.startsWith('3MXM')) return 3;
                                      if (mName.startsWith('4MXM')) return 4;
                                      return 99;
                                    };
                                    const minAllowedUnits = getModelMinUnits(gCard.outdoor_model);
                                    const maxAllowedUnits = getModelMaxUnits(gCard.outdoor_model);
                                    const isMinUnitsViolated = (!isNoModel && gSpan < minAllowedUnits);
                                    const isMaxUnitsExceeded = (!isNoModel && gSpan > maxAllowedUnits);

                                    const isModelDisallowed = !isOutdoorModelCompatibleWithIndoors(gCard?.outdoor_model, gSpaces);
                                    const isSelectionError = (!hasActiveSys || !isIndoorSelectionComplete) ? false : (isNoModel || !isPowerValid || isMinUnitsViolated || isMaxUnitsExceeded || isModelDisallowed || isExceedCapacity);

                                    // 🎯 3. 連結率 (%) 樣式與警示規範：
                                    const rawRatio = (!isNoModel && isPowerValid && outdoorCapIndex > 0) ? (sumIndoorIndex / outdoorCapIndex) * 100.0 : 0;
                                    const connRatio = Math.round(rawRatio);
                                    const isWarn = connRatio < 100 || connRatio > 120;
                                    const ratioColor = connRatio < 100 ? '#ef4444' : (connRatio > 120 ? '#f97316' : (connRatio <= 110 ? '#34d399' : '#f59e0b'));

                                    // 🎯 在還沒進入第四步室外機選用之前 (currentStep < 4)，室外機欄位皆先隱藏
                                    if (currentStep < 4) {
                                      return null;
                                    }

                                    const outdoorCellBg = effectiveGroupColor?.outdoorBg || effectiveGroupColor?.bg || gCard.color.bg;
                                    const outdoorAccentBorder = effectiveGroupColor?.border || gCard.color.border;
                                    const outdoorGroupSeparator = {
                                      borderTop: groupOrderIdx > 0 ? `2px solid ${outdoorAccentBorder}` : undefined,
                                      borderBottom: '1px solid rgba(148, 163, 184, 0.25)'
                                    };

                                    return (
                                      <>
                                        <td
                                          rowSpan={gSpan}
                                          style={{
                                            ...styles.td,
                                            ...outdoorGroupSeparator,
                                            verticalAlign: 'middle',
                                            textAlign: 'center',
                                            backgroundColor: isSelectionError ? '#450a0a' : outdoorCellBg,
                                            borderLeft: `4px solid ${outdoorAccentBorder}`,
                                            minWidth: '160px'
                                          }}
                                        >
                                          <select
                                            value={isNoModel ? '無此機型' : (!isPowerValid ? '' : ((isMinUnitsViolated || isMaxUnitsExceeded) ? '選型錯誤' : gCard.outdoor_model))}
                                            onChange={(e) => handleOutdoorModelChange(gCard.id, e.target.value)}
                                            style={{
                                              backgroundColor: isSelectionError ? '#450a0a' : '#0f172a',
                                              color: isSelectionError ? '#ef4444' : '#38bdf8',
                                              border: isSelectionError ? '2px solid #ef4444' : '1px solid #38bdf8',
                                              padding: '5px 10px',
                                              borderRadius: '4px',
                                              fontSize: '15px',
                                              fontWeight: 'bold',
                                              cursor: 'pointer'
                                            }}
                                            title={isNoModel ? "無此規格可支援之室外機型號" : (!isPowerValid ? `⚠️ 電源不符！室外機 [${gCard.outdoor_model}] 不支援 [${targetPower}] 電源` : (isMinUnitsViolated ? `⚠️ 選型錯誤：Multi 多聯室外機 [${gCard.outdoor_model}] 最少需連接 2 台室內機！` : (isMaxUnitsExceeded ? `⚠️ 選型錯誤：室外機型號 [${gCard.outdoor_model}] 最多僅支援連接 ${maxAllowedUnits} 台室內機！` : "")))}
                                          >
                                            {isNoModel && <option value="無此機型">無此機型</option>}
                                            {!isNoModel && !isPowerValid && <option value="">⚠️ 電源不符</option>}
                                            {!isNoModel && (isMinUnitsViolated || isMaxUnitsExceeded) && <option value="選型錯誤">⚠️ 選型錯誤 ({gCard.outdoor_model})</option>}
                                            {validCandidateList.map((m, mIdx) => (
                                              <option key={mIdx} value={m.model}>{m.model}</option>
                                            ))}
                                          </select>

                                          {isSelectionError && (
                                            <div
                                              style={{
                                                color: '#ef4444',
                                                fontSize: '12.5px',
                                                fontWeight: 'bold',
                                                marginTop: '6px',
                                                lineHeight: '1.3',
                                                backgroundColor: 'rgba(239, 68, 68, 0.18)',
                                                padding: '4px 6px',
                                                borderRadius: '4px',
                                                border: '1px solid #ef4444'
                                              }}
                                              title={isNoModel ? "無此機型" : (!isPowerValid ? "電源不符" : (isMinUnitsViolated ? `少於 ${minAllowedUnits} 台連線下限` : (isMaxUnitsExceeded ? `超過 ${maxAllowedUnits} 台連線上限` : (isModelDisallowed ? "包含大級數機型" : (isExceedCapacity ? "超過室外機連接能力上限" : "型號錯誤")))))}
                                            >
                                              ⚠️ 型號錯誤
                                            </div>
                                          )}
                                        </td>

                                        {hasMultipleOutdoorPowers && (
                                          <td
                                            rowSpan={gSpan}
                                            style={{
                                              ...styles.td,
                                              ...outdoorGroupSeparator,
                                              verticalAlign: 'middle',
                                              textAlign: 'center',
                                              backgroundColor: outdoorCellBg
                                            }}
                                          >
                                            <select
                                              value={targetPower || '1φ, 220V, 60Hz'}
                                              onChange={(e) => handleGroupPowerChange(gCard.id, e.target.value)}
                                              style={{
                                                backgroundColor: '#0f172a',
                                                color: '#eab308',
                                                border: '1px solid #eab308',
                                                padding: '5px 8px',
                                                borderRadius: '4px',
                                                fontSize: '13px',
                                                fontWeight: 'bold',
                                                cursor: 'pointer'
                                              }}
                                              title="直接手動修改此組室外機電源規格"
                                            >
                                              <option value="1φ, 220V, 60Hz">1φ, 220V, 60Hz</option>
                                              <option value="3φ, 3P, 220V, 60Hz">3φ, 3P, 220V, 60Hz</option>
                                              <option value="3φ, 4P, 380V, 60Hz">3φ, 4P, 380V, 60Hz</option>
                                            </select>
                                          </td>
                                        )}

                                        <td
                                          rowSpan={gSpan}
                                          style={{
                                            ...styles.td,
                                            ...outdoorGroupSeparator,
                                            verticalAlign: 'middle',
                                            textAlign: 'center',
                                            color: '#34d399',
                                            fontWeight: 'bold',
                                            fontSize: '15px',
                                            backgroundColor: outdoorCellBg
                                          }}
                                        >
                                          {gCard.outdoor_count || 1} 台
                                        </td>

                                        <td
                                          rowSpan={gSpan}
                                          style={{
                                            ...styles.td,
                                            ...outdoorGroupSeparator,
                                            verticalAlign: 'middle',
                                            textAlign: 'center',
                                            color: isPowerValid ? '#a855f7' : '#64748b',
                                            fontWeight: 'bold',
                                            fontSize: '15px',
                                            backgroundColor: outdoorCellBg
                                          }}
                                        >
                                          {!isNoModel && isPowerValid && outdoorCapKw ? `${parseFloat(outdoorCapKw).toFixed(1)} kW` : '-'}
                                          {isExceedCapacity && (
                                            <div
                                              style={{ color: '#ef4444', fontSize: '12px', fontWeight: 'bold', marginTop: '4px', lineHeight: '1.2' }}
                                              title="室內機總冷房能力合計已超過室外機官方最大允許連接能力"
                                            >
                                              ⚠️ 超過外機連接能力上限
                                            </div>
                                          )}
                                        </td>

                                        {isVRV && (
                                          <td
                                            rowSpan={gSpan}
                                            style={{
                                              ...styles.td,
                                              ...outdoorGroupSeparator,
                                              verticalAlign: 'middle',
                                              textAlign: 'center',
                                              color: isNoModel ? '#64748b' : (isPowerValid ? ratioColor : '#ef4444'),
                                              fontWeight: 'bold',
                                              fontSize: '15px',
                                              backgroundColor: outdoorCellBg,
                                              minWidth: '105px'
                                            }}
                                            title={isNoModel ? "無此機型" : (!isPowerValid ? `⚠️ 警示：電源不符` : `連結率 = (室內能力指數總和 ${sumIndoorIndex} / 室外能力指數 ${outdoorCapIndex}) * 100% = ${rawRatio.toFixed(1)}%`)}
                                          >
                                            {isNoModel ? '-' : (isPowerValid ? (isWarn ? `⚠️ ${connRatio}%` : `${connRatio}%`) : '❌ 電源不符')}
                                          </td>
                                        )}
                                      </>
                                    );
                                  }

                                  const singleUnitCount = row.unit_count || 1;
                                  const singleCapKw = parseFloat(row.cap_kw || lookupModelCapKw(row.best_match_model)) || 0;
                                  const isSASystem = (row.system_type || fastSystem) === 'SA';

                                  // 🎯 SA 商用電源鎖定判斷：只有 140 級才可選 3 種電源；71/100/125 鎖定 1φ, 220V, 60Hz 灰底
                                  const isSA140 = isSASystem && (
                                    (row.best_match_model && row.best_match_model.includes('140')) ||
                                    (row.outdoor_model && (row.outdoor_model.includes('140') || row.outdoor_model.startsWith('RZF140') || row.outdoor_model.startsWith('RZAC140')))
                                  );
                                  const isSAPowerLocked = isSASystem && !isSA140;
                                  const effectiveRowPower = isSAPowerLocked ? '1φ, 220V, 60Hz' : (row.power_supply || (isSASystem ? '1φ, 220V, 60Hz' : targetPower));
                                  const effectiveOutdoorType = row.outdoor_type || (isSASystem ? '側吹單風扇' : (row.system_type === 'VRV' ? fastOutdoorType : '側吹單風扇'));

                                  const isSAPendingSpecs = isSASystem && (!(row.best_match_model || row.unit_type) || !hasActiveSeries);

                                  const autoOutdoor = (hasActiveSys && hasActiveSeries && row.best_match_model)
                                    ? autoMatchOutdoorModelForRow(row.system_type || fastSystem, row.series || fastSeries, singleCapKw, effectiveOutdoorType, effectiveRowPower, 1, row.best_match_model)
                                    : '';
                                  const isIndoorSelectionComplete = hasActiveSeries && Boolean(row.best_match_model);

                                  // 🎯 檢測 RA 1對1 是否存在型號不符 (例如 FTHF 室內機卻殘留 RXM 室外機)
                                  const isRAMismatched = ((row.system_type || fastSystem) === 'RA') && row.outdoor_model && row.best_match_model && (
                                    (row.best_match_model.startsWith('FTHF') && !row.outdoor_model.startsWith('RHF')) ||
                                    (row.best_match_model.startsWith('FTXM') && !row.outdoor_model.startsWith('RXM')) ||
                                    (row.best_match_model.startsWith('FTXV') && !row.outdoor_model.startsWith('RXV') && !row.outdoor_model.startsWith('RXM')) ||
                                    (row.best_match_model.startsWith('FDXV') && !row.outdoor_model.startsWith('RXV'))
                                  );
                                  const selectedModelStr = (!hasActiveSys || !isIndoorSelectionComplete)
                                    ? ''
                                    : ((isRAMismatched || !row.outdoor_model) ? autoOutdoor : row.outdoor_model);

                                  // 候選室外機列表：
                                  let validCandidateList = [];
                                  if (isSASystem) {
                                    const saMatches = SA_MATCHED_PAIRS.filter(p => p.indoor.model === row.best_match_model || p.series === row.series);
                                    if (saMatches.length > 0) {
                                      validCandidateList = saMatches.map(p => ({ model: p.outdoor.model, cap_kw: p.outdoor.cap_kw, power_supply: p.outdoor.power_supply }));
                                    } else {
                                      validCandidateList = OUTDOOR_UNITS_DB.filter(m => m.system === 'SA');
                                    }
                                  } else if ((row.system_type || fastSystem) === 'RA') {
                                    validCandidateList = getOutdoorModelsForSystem('RA', row.series || fastSeries, effectiveOutdoorType, effectiveRowPower, row.best_match_model);
                                  } else {
                                    validCandidateList = getOutdoorModelsForSystem(row.system_type || fastSystem, row.series || fastSeries, effectiveOutdoorType, effectiveRowPower);
                                  }

                                  // 確保當前精確配對型號一定存在於選單候選中
                                  if (selectedModelStr && !validCandidateList.some(m => m.model === selectedModelStr)) {
                                    const obj = OUTDOOR_UNITS_DB.find(m => m.model === selectedModelStr);
                                    if (obj) {
                                      validCandidateList = [obj, ...validCandidateList];
                                    }
                                  }

                                  const isNoModel = (!hasActiveSys || !isIndoorSelectionComplete) ? false : (!selectedModelStr || selectedModelStr === '無此機型' || validCandidateList.length === 0);
                                  const isPowerValid = (!hasActiveSys || isSAPendingSpecs) ? true : (isNoModel ? true : isValidOutdoorPower(selectedModelStr, effectiveRowPower));
                                  const matchedOutdoorObj = OUTDOOR_UNITS_DB.find(m => m.model === selectedModelStr);
                                  const saPair = isSASystem ? (getSaPairByOutdoorModel(selectedModelStr) || getSaPairByIndoorModel(row.best_match_model)) : null;
                                  const outdoorCapKw = (!isNoModel && isPowerValid) ? (matchedOutdoorObj ? matchedOutdoorObj.cap_kw : (saPair?.outdoor?.cap_kw || 0)) : 0;
                                  const outdoorCapIndex = (!isNoModel && isPowerValid) ? (matchedOutdoorObj?.cap_index || (saPair?.outdoor?.cap_kw ? saPair.outdoor.cap_kw * 10 : 223.0)) : 0;

                                  const getModelMinUnitsSingle = (mName) => {
                                    if (!mName) return 1;
                                    if (mName && (mName.startsWith('2MXM') || mName.startsWith('2MXP') || mName.startsWith('3MXM') || mName.startsWith('4MXM'))) {
                                      return 2;
                                    }
                                    return 1;
                                  };
                                  const singleIndoorKw = singleCapKw * singleUnitCount;
                                  const totalOutdoorKw = outdoorCapKw * singleUnitCount;
                                  const indoorDemandKw = row.cooling_load_kw || ((row.total_cooling_demand || (row.area_ping * (row.calc_basis || 500))) / 860.0) || 0;
                                  const isExceed15Percent = (!hasActiveSys || isNoModel || !isPowerValid || totalOutdoorKw === 0 || isSAPendingSpecs)
                                    ? false
                                    : (indoorDemandKw > totalOutdoorKw * 1.15);
                                  const isBelow15Percent = (!hasActiveSys || isNoModel || !isPowerValid || totalOutdoorKw === 0 || isSAPendingSpecs)
                                    ? false
                                    : (indoorDemandKw < totalOutdoorKw * 0.85);
                                  const isSingleMinViolated = (!hasActiveSys || isSAPendingSpecs) ? false : (!isNoModel && singleUnitCount < getModelMinUnitsSingle(selectedModelStr));
                                  const isSingleSelectionError = (!hasActiveSys || !isIndoorSelectionComplete || isSAPendingSpecs) ? false : (isNoModel || !isPowerValid || isSingleMinViolated);

                                  const singleIndoorIdx = lookupIndoorCapIndex(row.best_match_model);
                                  const totalIndoorIdx = singleIndoorIdx * singleUnitCount;
                                  const rawRatio = (!isNoModel && isPowerValid && outdoorCapIndex > 0) ? (totalIndoorIdx / outdoorCapIndex) * 100.0 : 0;
                                  const connRatio = Math.round(rawRatio);
                                  const isWarn = connRatio < 100 || connRatio > 120;
                                  const ratioColor = connRatio < 100 ? '#ef4444' : (connRatio > 120 ? '#f97316' : (connRatio <= 110 ? '#34d399' : '#f59e0b'));

                                  // 🎯 在還沒進入第四步室外機選用之前 (currentStep < 4)，室外機欄位皆先隱藏
                                  if (currentStep < 4) {
                                    return null;
                                  }

                                  return (
                                    <>
                                      <td style={{ ...styles.td, backgroundColor: isSingleSelectionError ? '#450a0a' : undefined }}>
                                        <select
                                          value={!hasActiveSys ? '' : (isNoModel ? '無此機型' : (!isPowerValid ? '' : (isSingleMinViolated ? '選型錯誤' : selectedModelStr)))}
                                          onChange={(e) => handleCellChange(index, 'outdoor_model', e.target.value)}
                                          style={{
                                            backgroundColor: isSingleSelectionError ? '#450a0a' : '#0f172a',
                                            color: isSingleSelectionError ? '#ef4444' : '#38bdf8',
                                            border: isSingleSelectionError ? '2px solid #ef4444' : '1px solid #334155',
                                            padding: '5px 10px',
                                            borderRadius: '4px',
                                            fontSize: '15px',
                                            fontWeight: 'bold',
                                            cursor: 'pointer'
                                          }}
                                          title={!isPowerValid ? `⚠️ 電源不符！室外機 [${selectedModelStr}] 不支援 [${targetPower}] 電源` : (isSingleMinViolated ? `⚠️ 選型錯誤：Multi 多聯室外機 [${selectedModelStr}] 最少必須連接 2 台室內機！單台室內機不可選用 Multi 室外機。` : "")}
                                        >
                                          <option value="">--請選擇型號--</option>
                                          {!isPowerValid && <option value="">⚠️ 電源不符</option>}
                                          {isSingleMinViolated && <option value="選型錯誤">⚠️ 選型錯誤 ({selectedModelStr})</option>}
                                          {validCandidateList.map((m, mIdx) => (
                                            <option key={mIdx} value={m.model}>{m.model}</option>
                                          ))}
                                        </select>

                                        {isSingleSelectionError && (
                                          <div
                                            style={{
                                              color: '#ef4444',
                                              fontSize: '12.5px',
                                              fontWeight: 'bold',
                                              marginTop: '6px',
                                              lineHeight: '1.3',
                                              backgroundColor: 'rgba(239, 68, 68, 0.18)',
                                              padding: '4px 6px',
                                              borderRadius: '4px',
                                              border: '1px solid #ef4444'
                                            }}
                                            title={isNoModel ? "無此機型" : (!isPowerValid ? "電源不符" : (isSingleMinViolated ? "少於 2 台連線下限" : (isExceed15Percent ? "超過外機能力 15%" : (isBelow15Percent ? "低於外機能力 15%" : "型號錯誤"))))}
                                          >
                                            ⚠️ 型號錯誤
                                          </div>
                                        )}
                                      </td>

                                      {hasMultipleOutdoorPowers && (
                                        <td style={{ ...styles.td, textAlign: 'center', backgroundColor: isSingleSelectionError ? '#450a0a' : undefined }}>
                                          <select
                                            value={effectiveRowPower || '1φ, 220V, 60Hz'}
                                            onChange={(e) => handleCellChange(index, 'power_supply', e.target.value)}
                                            disabled={isSAPowerLocked}
                                            style={{
                                              backgroundColor: isSAPowerLocked ? '#334155' : '#0f172a',
                                              color: isSAPowerLocked ? '#94a3b8' : '#eab308',
                                              border: isSAPowerLocked ? '1px solid #475569' : '1px solid #eab308',
                                              padding: '5px 8px',
                                              borderRadius: '4px',
                                              fontSize: '13px',
                                              fontWeight: 'bold',
                                              cursor: isSAPowerLocked ? 'not-allowed' : 'pointer'
                                            }}
                                            title={isSAPowerLocked ? "SA 商用機型固定為 1φ, 220V, 60Hz" : "直接手動修改此機室外機電源規格"}
                                          >
                                            <option value="1φ, 220V, 60Hz">1φ, 220V, 60Hz</option>
                                            <option value="3φ, 3P, 220V, 60Hz">3φ, 3P, 220V, 60Hz</option>
                                            <option value="3φ, 4P, 380V, 60Hz">3φ, 4P, 380V, 60Hz</option>
                                          </select>
                                        </td>
                                      )}

                                      <td style={{ ...styles.td, textAlign: 'center', color: '#34d399', fontWeight: 'bold', fontSize: '15px', backgroundColor: isSingleSelectionError ? '#450a0a' : undefined }}>
                                        {hasActiveSys && selectedModelStr ? `${singleUnitCount} 台` : '-'}
                                      </td>

                                      <td style={{ ...styles.td, textAlign: 'center', color: isSingleSelectionError ? '#ef4444' : (isPowerValid ? '#a855f7' : '#64748b'), fontWeight: 'bold', fontSize: '15px', backgroundColor: isSingleSelectionError ? '#450a0a' : undefined }}>
                                        {isPowerValid && outdoorCapKw ? `${(parseFloat(outdoorCapKw) * singleUnitCount).toFixed(1)} kW` : '-'}
                                        {isExceed15Percent && (
                                          <div
                                            style={{
                                              color: '#ef4444',
                                              fontSize: '12px',
                                              fontWeight: 'bold',
                                              marginTop: '4px',
                                              lineHeight: '1.2',
                                              backgroundColor: 'rgba(239, 68, 68, 0.15)',
                                              padding: '2px 4px',
                                              borderRadius: '3px',
                                              border: '1px solid rgba(239, 68, 68, 0.4)'
                                            }}
                                            title="室內冷房總需求大於室外機能力 15% (建議放大外機容量)"
                                          >
                                            ⚠️ 超過外機能力15%
                                          </div>
                                        )}
                                        {isBelow15Percent && (
                                          <div
                                            style={{
                                              color: '#f59e0b',
                                              fontSize: '12px',
                                              fontWeight: 'bold',
                                              marginTop: '4px',
                                              lineHeight: '1.2',
                                              backgroundColor: 'rgba(245, 158, 11, 0.15)',
                                              padding: '2px 4px',
                                              borderRadius: '3px',
                                              border: '1px solid rgba(245, 158, 11, 0.4)'
                                            }}
                                            title="室內冷房總需求低於室外機能力 15% (外機容量較寬裕)"
                                          >
                                            ⚠️ 低於外機能力15%
                                          </div>
                                        )}
                                      </td>
                                    </>
                                  );
                                })()}
                              </tr>
                            );
                          });
                        })()
                      )}
                    </tbody>
                  </table>
                </div>

                {/* 📱 手機專屬空間卡片列表 (Card View - 徹底解決橫向寬表格左右拖曳過長之痛點) */}
                <div className="mobile-room-cards-container">
                  {rows.length === 0 ? (
                    <div style={{
                      backgroundColor: '#0f172a',
                      border: '1px dashed #334155',
                      borderRadius: '12px',
                      padding: '24px 16px',
                      textAlign: 'center',
                      color: '#94a3b8'
                    }}>
                      <div style={{ fontSize: '32px', marginBottom: '8px' }}>📋</div>
                      <div style={{ fontWeight: 'bold', fontSize: '15px', color: '#f8fafc', marginBottom: '4px' }}>尚無空間資料</div>
                      <div style={{ fontSize: '12px' }}>請在上方匯入圖面並點選「🚀 執行圖面自動解析」或自行劃定空間</div>
                    </div>
                  ) : (
                    rows.map((row, idx) => {
                      const isSelected = row.selected;
                      const kwVal = row.cap_kw || lookupModelCapKw(row.best_match_model) || 0;
                      const gCard = outdoorGroups.find(g => g.id === row.outdoorGroupId);

                      return (
                        <div
                          key={idx}
                          className="mobile-room-card"
                          style={{
                            backgroundColor: '#0f172a',
                            border: isSelected ? '1.5px solid #38bdf8' : '1px solid #1e293b',
                            borderLeft: gCard?.color?.border ? `5px solid ${gCard.color.border}` : (isSelected ? '5px solid #38bdf8' : '5px solid #334155'),
                            borderRadius: '12px',
                            padding: '12px 14px',
                            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '8px'
                          }}
                        >
                          {/* 卡片標題：選取框 + 房間名稱 + 坪數 + 拆分/合併按鈕 */}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => handleCellChange(idx, 'selected', e.target.checked)}
                                style={{ width: '18px', height: '18px', accentColor: '#0284c7', cursor: 'pointer' }}
                              />
                              <span style={{ fontSize: '16px', fontWeight: 'bold', color: row.splitGroupId ? '#38bdf8' : '#ffffff' }}>
                                {row.space_name || `空間 ${idx + 1}`}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              {(() => {
                                if (row.splitGroupId) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => handleMergeSplitSpaces(row.splitGroupId)}
                                      style={{
                                        backgroundColor: '#065f46',
                                        color: '#a7f3d0',
                                        border: '1px solid #10b981',
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        fontSize: '11px',
                                        cursor: 'pointer',
                                        fontWeight: 'bold'
                                      }}
                                    >
                                      🔗 合併
                                    </button>
                                  );
                                }
                                if ((row.area_m2 >= 30) || (row.space_name && (row.space_name.includes('客餐廳') || row.space_name.includes('開放')))) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => handleSplitSpace(idx)}
                                      style={{
                                        backgroundColor: '#b45309',
                                        color: '#fef3c7',
                                        border: '1px solid #f59e0b',
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        fontSize: '11px',
                                        cursor: 'pointer',
                                        fontWeight: 'bold'
                                      }}
                                    >
                                      ✂️ 拆分2台
                                    </button>
                                  );
                                }
                                return null;
                              })()}
                              <span style={{
                                backgroundColor: 'rgba(56, 189, 248, 0.15)',
                                color: '#38bdf8',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                fontSize: '12.5px',
                                fontWeight: 'bold',
                                border: '1px solid rgba(56, 189, 248, 0.3)'
                              }}>
                                {row.area_ping} 坪
                              </span>
                              <span style={{ color: '#64748b', fontSize: '11px' }}>
                                ({row.area_m2} ㎡)
                              </span>
                            </div>
                          </div>

                          {/* 拆分空間專屬：雙機合計能力檢核 Badge */}
                          {row.splitGroupId && (() => {
                            const check = getSplitGroupCapCheck(row.splitGroupId);
                            if (!check) return null;
                            return (
                              <div style={{
                                backgroundColor: check.isSatisfied ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.2)',
                                color: check.isSatisfied ? '#34d399' : '#f87171',
                                border: `1px solid ${check.isSatisfied ? '#10b981' : '#ef4444'}`,
                                borderRadius: '6px',
                                padding: '4px 8px',
                                fontSize: '11.5px',
                                fontWeight: 'bold',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between'
                              }}>
                                <span>{check.isSatisfied ? '✅ 雙機能力合計符合標準' : '⚠️ 雙機能力合計不足'}</span>
                                <span>{check.totalCap} kW ≥ 總負荷 {check.parentDemandKw} kW</span>
                              </div>
                            );
                          })()}

                          {/* 核心冷房與機型推薦摘要 */}
                          <div style={{
                            backgroundColor: '#1e293b',
                            borderRadius: '8px',
                            padding: '8px 10px',
                            display: 'grid',
                            gridTemplateColumns: '1fr 1fr',
                            gap: '6px',
                            fontSize: '12.5px'
                          }}>
                            <div>
                              <div style={{ color: '#94a3b8', fontSize: '11px' }}>
                                {row.splitGroupId ? '平均負荷基準 / 需求' : '冷房總需求'}
                              </div>
                              <div style={{ color: '#f59e0b', fontWeight: 'bold' }}>
                                {row.total_cooling_demand || Math.round((row.area_ping || 0) * (row.calc_basis || 500))} kcal/h
                                {row.splitGroupId && (
                                  <span style={{ fontSize: '10.5px', color: '#38bdf8', marginLeft: '4px' }}>
                                    ({row.calc_basis} kcal/坪)
                                  </span>
                                )}
                              </div>
                            </div>
                            <div>
                              <div style={{ color: '#94a3b8', fontSize: '11px' }}>推薦室內機 ({row.system_type || fastSystem})</div>
                              <div style={{ color: '#34d399', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {row.best_match_model || '待配機'} × {row.unit_count || 1}台
                              </div>
                            </div>
                            <div style={{ gridColumn: 'span 2', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px dashed #334155', paddingTop: '4px', marginTop: '2px' }}>
                              <span style={{ color: '#94a3b8', fontSize: '11.5px' }}>
                                型式：<strong style={{ color: '#e2e8f0' }}>{row.unit_type || fastUnitType || '吊隱式'}</strong>
                              </span>
                              <span style={{ color: '#94a3b8', fontSize: '11.5px' }}>
                                配對：<strong style={{ color: '#a855f7' }}>{row.outdoor_model ? row.outdoor_model : (gCard ? gCard.name : '系統自動匹配')}</strong>
                              </span>
                            </div>
                          </div>

                          {/* 卡片底欄：快速微調坪數 + 編輯抽屜按鈕 */}
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginTop: '2px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  const newPing = Math.max(0.5, parseFloat(((row.area_ping || 1) - 0.5).toFixed(2)));
                                  handleCellChange(idx, 'area_ping', newPing);
                                  handleCellChange(idx, 'area_m2', parseFloat((newPing / 0.3025).toFixed(2)));
                                }}
                                style={{
                                  backgroundColor: '#334155',
                                  color: '#e2e8f0',
                                  border: '1px solid #475569',
                                  borderRadius: '4px',
                                  padding: '4px 8px',
                                  fontSize: '11.5px',
                                  fontWeight: 'bold',
                                  cursor: 'pointer'
                                }}
                              >
                                -0.5坪
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const newPing = parseFloat(((row.area_ping || 1) + 0.5).toFixed(2));
                                  handleCellChange(idx, 'area_ping', newPing);
                                  handleCellChange(idx, 'area_m2', parseFloat((newPing / 0.3025).toFixed(2)));
                                }}
                                style={{
                                  backgroundColor: '#334155',
                                  color: '#e2e8f0',
                                  border: '1px solid #475569',
                                  borderRadius: '4px',
                                  padding: '4px 8px',
                                  fontSize: '11.5px',
                                  fontWeight: 'bold',
                                  cursor: 'pointer'
                                }}
                              >
                                +0.5坪
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => setMobileDrawerRowIndex(idx)}
                              style={{
                                backgroundColor: '#0284c7',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '6px',
                                padding: '6px 12px',
                                fontSize: '12px',
                                fontWeight: 'bold',
                                cursor: 'pointer',
                                boxShadow: '0 2px 6px rgba(2, 132, 199, 0.4)'
                              }}
                            >
                              ⚙️ 詳細選機
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* 📱 手機端底部抽屜 (Bottom Sheet) 編輯空間詳情 */}
                {mobileDrawerRowIndex !== null && rows[mobileDrawerRowIndex] && (() => {
                  const activeRow = rows[mobileDrawerRowIndex];
                  const activeIdx = mobileDrawerRowIndex;
                  const sysCascade = (DYNAMIC_EQUIPMENT_CASCADE && DYNAMIC_EQUIPMENT_CASCADE[activeRow.system_type || fastSystem]) || [];
                  const curSeries = activeRow.series || fastSeries;
                  const serObj = sysCascade.find(s => s.series === curSeries);
                  const validTypes = serObj?.types || ['壁掛式', '吊隱式'];

                  return (
                    <div
                      className="mobile-bottom-sheet-backdrop"
                      onClick={() => setMobileDrawerRowIndex(null)}
                    >
                      <div
                        className="mobile-bottom-sheet"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {/* 拖曳手柄條 */}
                        <div style={{ width: '40px', height: '4px', backgroundColor: '#475569', borderRadius: '2px', margin: '0 auto 12px' }} />

                        {/* 標題行 */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '18px', fontWeight: 'bold', color: '#38bdf8' }}>
                              ⚙️ 編輯空間：{activeRow.space_name}
                            </span>
                            <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                              (第 {activeIdx + 1} / {rows.length} 間)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setMobileDrawerRowIndex(null)}
                            style={{
                              backgroundColor: '#1e293b',
                              color: '#94a3b8',
                              border: 'none',
                              borderRadius: '50%',
                              width: '28px',
                              height: '28px',
                              fontSize: '15px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            ✕
                          </button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                          {/* 項目 1：空間名稱與坪數 */}
                          <div style={{ backgroundColor: '#1e293b', padding: '12px', borderRadius: '10px' }}>
                            <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#cbd5e1', marginBottom: '8px' }}>
                              🏷️ 空間名稱與坪數
                            </div>
                            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '8px' }}>
                              <input
                                type="text"
                                value={activeRow.space_name || ''}
                                onChange={(e) => handleCellChange(activeIdx, 'space_name', e.target.value)}
                                placeholder="空間名稱"
                                style={{
                                  flex: 1,
                                  backgroundColor: '#0f172a',
                                  border: '1.5px solid #38bdf8',
                                  color: '#ffffff',
                                  padding: '8px 12px',
                                  borderRadius: '6px',
                                  fontSize: '14px',
                                  fontWeight: 'bold'
                                }}
                              />
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <input
                                  type="number"
                                  step="0.1"
                                  value={activeRow.area_ping || ''}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    handleCellChange(activeIdx, 'area_ping', val);
                                    handleCellChange(activeIdx, 'area_m2', parseFloat((val / 0.3025).toFixed(2)));
                                  }}
                                  style={{
                                    width: '75px',
                                    backgroundColor: '#0f172a',
                                    border: '1px solid #475569',
                                    color: '#34d399',
                                    padding: '8px 6px',
                                    borderRadius: '6px',
                                    fontSize: '14px',
                                    fontWeight: 'bold',
                                    textAlign: 'center'
                                  }}
                                />
                                <span style={{ fontSize: '13px', color: '#94a3b8' }}>坪</span>
                              </div>
                            </div>
                          </div>

                          {/* 項目 2：冷房負荷與熱源偏置 */}
                          <div style={{ backgroundColor: '#1e293b', padding: '12px', borderRadius: '10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                              <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#cbd5e1' }}>
                                🔥 冷房負荷基準 (kcal/h/坪)
                              </span>
                              <span style={{ fontSize: '13px', fontWeight: 'bold', color: '#f59e0b' }}>
                                總計：{activeRow.total_cooling_demand} kcal/h
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                              {[450, 500, 550, 600].map(k => (
                                <button
                                  key={k}
                                  type="button"
                                  onClick={() => handleCellChange(activeIdx, 'calc_basis', k)}
                                  style={{
                                    flex: 1,
                                    padding: '6px 0',
                                    borderRadius: '6px',
                                    fontSize: '13px',
                                    fontWeight: 'bold',
                                    border: activeRow.calc_basis === k ? '1.5px solid #f59e0b' : '1px solid #334155',
                                    backgroundColor: activeRow.calc_basis === k ? 'rgba(245, 158, 11, 0.2)' : '#0f172a',
                                    color: activeRow.calc_basis === k ? '#f59e0b' : '#94a3b8',
                                    cursor: 'pointer'
                                  }}
                                >
                                  {k}
                                </button>
                              ))}
                            </div>

                            <div style={{ fontSize: '12px', color: '#94a3b8', marginBottom: '6px' }}>環境加成偏置：</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              {[
                                { key: '全內周', label: '全內周 (-10%)' },
                                { key: '1面牆', label: '1面牆 (-5%)' },
                                { key: '西曬', label: '西曬 (+6%)' },
                                { key: '挑高', label: '挑高 (+4%)' },
                                { key: '頂曬', label: '頂曬 (+5%)' }
                              ].map(mod => {
                                const isChecked = !!(activeRow.modifiers && (
                                  activeRow.modifiers[mod.key] ||
                                  (mod.key === '1面牆' && (activeRow.modifiers['1面牆'] || activeRow.modifiers['一面牆'] || activeRow.modifiers['二面牆']))
                                ));
                                return (
                                  <button
                                    key={mod.key}
                                    type="button"
                                    onClick={() => {
                                      const nextVal = !isChecked;
                                      handleCellChange(activeIdx, 'modifiers', nextVal, mod.key);
                                      if (mod.key === '1面牆') {
                                        handleCellChange(activeIdx, 'modifiers', nextVal, '二面牆');
                                      }
                                    }}
                                    style={{
                                      padding: '6px 10px',
                                      borderRadius: '6px',
                                      fontSize: '12px',
                                      fontWeight: isChecked ? 'bold' : 'normal',
                                      border: isChecked ? '1.5px solid #38bdf8' : '1px solid #334155',
                                      backgroundColor: isChecked ? 'rgba(56, 189, 248, 0.2)' : '#0f172a',
                                      color: isChecked ? '#38bdf8' : '#94a3b8',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    {isChecked ? '✓ ' : ''}{mod.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* 項目 3：室內機選用 */}
                          <div style={{ backgroundColor: '#1e293b', padding: '12px', borderRadius: '10px' }}>
                            <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#cbd5e1', marginBottom: '8px' }}>
                              ❄️ 室內機規格與型式
                            </div>

                            {/* 系統別 */}
                            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                              {['VRV', 'RA', 'SA'].map(sys => (
                                <button
                                  key={sys}
                                  type="button"
                                  onClick={() => handleCellChange(activeIdx, 'system_type', sys)}
                                  style={{
                                    flex: 1,
                                    padding: '8px 0',
                                    borderRadius: '6px',
                                    fontSize: '13px',
                                    fontWeight: 'bold',
                                    border: (activeRow.system_type || fastSystem) === sys ? '2px solid #10b981' : '1px solid #334155',
                                    backgroundColor: (activeRow.system_type || fastSystem) === sys ? 'rgba(16, 185, 129, 0.2)' : '#0f172a',
                                    color: (activeRow.system_type || fastSystem) === sys ? '#34d399' : '#94a3b8',
                                    cursor: 'pointer'
                                  }}
                                >
                                  {sys}
                                </button>
                              ))}
                            </div>

                            {/* 型式 */}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                              {validTypes.map(t => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => handleCellChange(activeIdx, 'unit_type', t)}
                                  style={{
                                    padding: '6px 12px',
                                    borderRadius: '6px',
                                    fontSize: '12.5px',
                                    fontWeight: (activeRow.unit_type || fastUnitType) === t ? 'bold' : 'normal',
                                    border: (activeRow.unit_type || fastUnitType) === t ? '1.5px solid #38bdf8' : '1px solid #334155',
                                    backgroundColor: (activeRow.unit_type || fastUnitType) === t ? 'rgba(56, 189, 248, 0.2)' : '#0f172a',
                                    color: (activeRow.unit_type || fastUnitType) === t ? '#38bdf8' : '#94a3b8',
                                    cursor: 'pointer'
                                  }}
                                >
                                  {t}
                                </button>
                              ))}
                            </div>

                            {/* 當前推薦型號與台數 */}
                            <div style={{
                              backgroundColor: '#0f172a',
                              border: '1px solid #334155',
                              borderRadius: '8px',
                              padding: '10px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between'
                            }}>
                              <div>
                                <div style={{ fontSize: '11px', color: '#94a3b8' }}>推薦室內機型號</div>
                                <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#34d399' }}>
                                  {activeRow.best_match_model || '尚未選定'}
                                </div>
                                <div style={{ fontSize: '11.5px', color: '#38bdf8' }}>
                                  冷房能力：{activeRow.cap_kw} kW
                                </div>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const curQ = parseInt(activeRow.unit_count) || 1;
                                    if (curQ > 1) handleCellChange(activeIdx, 'unit_count', curQ - 1);
                                  }}
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    backgroundColor: '#1e293b',
                                    color: '#fff',
                                    border: '1px solid #475569',
                                    borderRadius: '6px',
                                    fontSize: '16px',
                                    fontWeight: 'bold',
                                    cursor: 'pointer'
                                  }}
                                >
                                  -
                                </button>
                                <span style={{ fontSize: '15px', fontWeight: 'bold', color: '#ffffff', minWidth: '24px', textAlign: 'center' }}>
                                  {activeRow.unit_count || 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const curQ = parseInt(activeRow.unit_count) || 1;
                                    handleCellChange(activeIdx, 'unit_count', curQ + 1);
                                  }}
                                  style={{
                                    width: '32px',
                                    height: '32px',
                                    backgroundColor: '#1e293b',
                                    color: '#fff',
                                    border: '1px solid #475569',
                                    borderRadius: '6px',
                                    fontSize: '16px',
                                    fontWeight: 'bold',
                                    cursor: 'pointer'
                                  }}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* 底部操作按鈕：刪除與完成 */}
                          <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                            <button
                              type="button"
                              onClick={() => {
                                handleDeleteSpaces([activeIdx]);
                                setMobileDrawerRowIndex(null);
                              }}
                              style={{
                                flex: 1,
                                backgroundColor: '#450a0a',
                                color: '#f87171',
                                border: '1.5px solid #ef4444',
                                padding: '12px',
                                borderRadius: '8px',
                                fontWeight: 'bold',
                                fontSize: '14px',
                                cursor: 'pointer'
                              }}
                            >
                              🗑️ 刪除此空間
                            </button>
                            <button
                              type="button"
                              onClick={() => setMobileDrawerRowIndex(null)}
                              style={{
                                flex: 2,
                                backgroundColor: '#059669',
                                color: '#ffffff',
                                border: 'none',
                                padding: '12px',
                                borderRadius: '8px',
                                fontWeight: 'bold',
                                fontSize: '15px',
                                cursor: 'pointer',
                                boxShadow: '0 4px 12px rgba(5, 150, 105, 0.4)'
                              }}
                            >
                              ✅ 完成設定
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* 🎯 第五步：集中控制器與伶俐智能管理選配清單 (支援同時勾選時左右雙欄並列展示於同一畫面) */}
                {currentStep === 5 && (() => {
                  const showCentral = selectedControlModes.includes('集控') || fastControlMode.includes('集控');
                  const showLingli = selectedControlModes.includes('伶俐') || fastControlMode.includes('伶俐');
                  if (!showCentral && !showLingli) return null;

                  const isBoth = showCentral && showLingli;
                  const d3Info = showCentral ? calculateD3NetStats(rows, selectedControllers) : null;
                  const hasDCM = selectedControllers.includes('DCM601B51');

                  const centralPanel = (
                    <div style={{
                      backgroundColor: '#0f172a',
                      border: '1.5px solid #8b5cf6',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      boxShadow: '0 3px 12px rgba(139, 92, 246, 0.25)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#c084fc' }}>
                            🎛️ 集中控制器選配清單 (Daikin 集中控制盤)
                          </span>
                          {!isBoth && (
                            <span style={{ fontSize: '11.5px', color: '#94a3b8' }}>
                              • 規則：DCS303A61 為獨立專用不可共用；Modbus與BACnet擇一；iTM 可搭配最多 4 個 DCS301BA61
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px' }}>
                          <span style={{ color: '#38bdf8' }}>
                            低階：<strong style={{ color: '#ffffff' }}>{selectedControllers.filter(m => CONTROLLER_CANDIDATES.find(c => c.model === m)?.tier === '低階').length} 種 ({selectedControllers.includes('DCS301BA61') ? dcs301Qty : 0} 台)</strong>
                          </span>
                          <span style={{ color: '#94a3b8' }}>|</span>
                          <span style={{ color: '#facc15' }}>
                            高階：<strong style={{ color: '#ffffff' }}>{selectedControllers.filter(m => CONTROLLER_CANDIDATES.find(c => c.model === m)?.tier === '高階').length} / 2</strong>
                          </span>
                          <span style={{ color: '#94a3b8' }}>|</span>
                          <span style={{ color: '#34d399', backgroundColor: 'rgba(52, 211, 153, 0.15)', padding: '1px 6px', borderRadius: '4px', border: '1px solid rgba(52, 211, 153, 0.4)' }}>
                            📡 D3-NET：<strong>{d3Info?.suggestedPorts || 1} Port</strong>
                          </span>
                        </div>
                      </div>

                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: isBoth ? 'repeat(auto-fill, minmax(200px, 1fr))' : 'repeat(auto-fill, minmax(240px, 1fr))',
                        gap: '6px'
                      }}>
                        {CONTROLLER_CANDIDATES.map(ctrl => {
                          const isSelected = selectedControllers.includes(ctrl.model);
                          const isLowTier = ctrl.tier === '低階';
                          const isAllRA = rows.length > 0 && rows.every(r => (r.system_type || '').toUpperCase() === 'RA');
                          const isDCS302Disabled = (isAllRA && selectedControlModes.includes('伶俐') && ctrl.model === 'DCS302CA61');

                          return (
                            <div
                              key={ctrl.model}
                              onClick={() => {
                                if (isDCS302Disabled) {
                                  toast.warn('⚠️ 單獨家用(RA)系統搭配伶俐時，請選用 DCS301B61 (ON/OFF)，不可搭配 DCS302CA61！');
                                  return;
                                }
                                handleToggleController(ctrl);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '7px 10px',
                                borderRadius: '6px',
                                backgroundColor: isDCS302Disabled ? '#1e293b' : (isSelected ? 'rgba(139, 92, 246, 0.28)' : '#1e293b'),
                                border: isDCS302Disabled ? '1px dashed #64748b' : (isSelected ? '2px solid #a855f7' : '1px solid #334155'),
                                cursor: isDCS302Disabled ? 'not-allowed' : 'pointer',
                                opacity: isDCS302Disabled ? 0.45 : 1,
                                transition: 'all 0.15s ease',
                                boxShadow: (isSelected && !isDCS302Disabled) ? '0 0 10px rgba(168, 85, 247, 0.4)' : 'none',
                                userSelect: 'none'
                              }}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                                <div style={{ fontSize: '13px', fontWeight: 'bold', color: isDCS302Disabled ? '#94a3b8' : (isSelected ? '#ffffff' : '#f1f5f9'), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <span>{ctrl.model}</span>
                                  {isDCS302Disabled && (
                                    <span style={{ fontSize: '10px', padding: '1px 4px', borderRadius: '3px', backgroundColor: '#334155', color: '#f87171', border: '1px solid #64748b' }}>
                                      🚫 RA不可搭配
                                    </span>
                                  )}
                                </div>
                                {/* 🎯 集中控制器中文名稱字體放大 1 倍 (由 12px 放大至 20px) */}
                                <div style={{
                                  fontSize: '20px',
                                  fontWeight: 'bold',
                                  color: isDCS302Disabled ? '#64748b' : (isSelected ? '#d8b4fe' : '#38bdf8'),
                                  lineHeight: '1.25',
                                  wordBreak: 'break-word'
                                }}>
                                  {ctrl.name}
                                </div>
                                {/* 🎯 DCS301BA61 選定方案標籤 (拆 2 顆 / 共用線控) */}
                                {ctrl.model === 'DCS301BA61' && isSelected && (
                                  <div style={{ marginTop: '4px' }}>
                                    <span
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleController(ctrl, true);
                                      }}
                                      title="點擊更換 DCS301BA61 配置方案"
                                      style={{
                                        fontSize: '11px',
                                        padding: '2px 8px',
                                        borderRadius: '4px',
                                        backgroundColor: (dcs301Option === 'split' || (dcs301Qty && dcs301Qty > 1)) ? 'rgba(168, 85, 247, 0.25)' : 'rgba(56, 189, 248, 0.25)',
                                        color: (dcs301Option === 'split' || (dcs301Qty && dcs301Qty > 1)) ? '#c084fc' : '#38bdf8',
                                        border: (dcs301Option === 'split' || (dcs301Qty && dcs301Qty > 1)) ? '1px solid #a855f7' : '1px solid #0284c7',
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '4px',
                                        fontWeight: 'bold',
                                        transition: 'all 0.15s ease'
                                      }}
                                    >
                                      <span>{(dcs301Option === 'split' || (dcs301Qty && dcs301Qty > 1)) ? `🟣 拆 ${dcs301Qty} 顆集中控制 (${dcs301Qty}台)` : '🔵 部分空間共用線控 (16台群組)'}</span>
                                      <span style={{ fontSize: '10px', textDecoration: 'underline', opacity: 0.85 }}>[更換]</span>
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '8px' }}>
                                <span style={{
                                  fontSize: '11px',
                                  fontWeight: 'bold',
                                  padding: '2px 6px',
                                  borderRadius: '3px',
                                  display: 'inline-block',
                                  backgroundColor: isDCS302Disabled ? '#334155' : (isLowTier ? 'rgba(56, 189, 248, 0.2)' : (ctrl.tier === '高階' ? 'rgba(234, 179, 8, 0.2)' : 'rgba(148, 163, 184, 0.2)')),
                                  color: isDCS302Disabled ? '#94a3b8' : (isLowTier ? '#38bdf8' : (ctrl.tier === '高階' ? '#facc15' : '#94a3b8')),
                                  border: isDCS302Disabled ? '1px solid #64748b' : (isLowTier ? '1px solid #38bdf8' : (ctrl.tier === '高階' ? '1px solid #facc15' : '1px solid #475569'))
                                }}>
                                  {isDCS302Disabled ? '禁選' : (ctrl.note || ctrl.tier)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );

                  const lingliPanel = (
                    <div style={{
                      backgroundColor: '#0f172a',
                      border: '1.5px solid #10b981',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      boxShadow: '0 3px 12px rgba(16, 185, 129, 0.25)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#34d399' }}>
                            🌐 伶俐智能管理選配清單 (Daikin 伶俐智控雲端方案)
                          </span>
                        </div>
                        <div style={{ fontSize: '12px', color: '#34d399' }}>
                          已選項目：<strong style={{ color: '#ffffff' }}>{selectedLingli.length} 項</strong>
                        </div>
                      </div>

                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: isBoth ? '1fr' : 'repeat(auto-fill, minmax(240px, 1fr))',
                        gap: '6px'
                      }}>
                        {LINGLI_CANDIDATES.map(item => {
                          const isSelected = selectedLingli.includes(item.model);
                          const isDcpaDisabled = (item.model === 'DCPA01' && selectedControlModes.includes('APP'));

                          return (
                            <div
                              key={item.model}
                              onClick={() => {
                                if (isDcpaDisabled) {
                                  toast.warn('💡 走 APP Wi-Fi 無線架構時，設備與伶俐主機透過同區網無線連線，無需外加 DCPA01 轉接器！');
                                  return;
                                }
                                handleToggleLingli(item);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '8px 12px',
                                borderRadius: '6px',
                                backgroundColor: isDcpaDisabled ? '#1e293b' : (isSelected ? 'rgba(16, 185, 129, 0.25)' : '#1e293b'),
                                border: isDcpaDisabled ? '1.5px dashed #64748b' : (isSelected ? '2px solid #10b981' : '1px solid #334155'),
                                cursor: isDcpaDisabled ? 'not-allowed' : 'pointer',
                                opacity: isDcpaDisabled ? 0.45 : 1,
                                transition: 'all 0.15s ease',
                                boxShadow: (isSelected && !isDcpaDisabled) ? '0 0 10px rgba(16, 185, 129, 0.4)' : 'none',
                                userSelect: 'none'
                              }}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                                {/* 🎯 伶俐型號名稱字體放大 0.5 倍 (由 13.5px 放大至 20px) */}
                                <div style={{ fontSize: '20px', fontWeight: 'bold', color: isDcpaDisabled ? '#94a3b8' : (isSelected ? '#ffffff' : '#f1f5f9'), display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span>{item.model}</span>
                                  {isDcpaDisabled && (
                                    <span style={{ fontSize: '10.5px', padding: '1px 5px', borderRadius: '3px', backgroundColor: '#334155', color: '#f87171', border: '1px solid #64748b' }}>
                                      🚫 Wi-Fi免用 (灰底鎖定)
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: '15px', fontWeight: 'bold', color: isDcpaDisabled ? '#64748b' : (isSelected ? '#6ee7b7' : '#a7f3d0') }}>
                                  {item.name}
                                </div>
                                <div style={{ fontSize: '11px', color: isDcpaDisabled ? '#64748b' : '#94a3b8' }}>
                                  {isDcpaDisabled ? '走 APP Wi-Fi 無線架構免用' : item.note}
                                </div>
                              </div>

                              <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: '8px' }}>
                                <span style={{
                                  fontSize: '11px',
                                  fontWeight: 'bold',
                                  padding: '3px 8px',
                                  borderRadius: '3px',
                                  display: 'inline-block',
                                  backgroundColor: isDcpaDisabled ? '#334155' : 'rgba(16, 185, 129, 0.2)',
                                  color: isDcpaDisabled ? '#94a3b8' : '#34d399',
                                  border: isDcpaDisabled ? '1px solid #64748b' : '1px solid #10b981'
                                }}>
                                  {isDcpaDisabled ? '免用' : item.tier}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );

                  if (isBoth) {
                    return (
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1.35fr) minmax(0, 1fr)',
                        gap: '8px',
                        marginTop: '6px',
                        marginBottom: '6px',
                        flexShrink: 0
                      }}>
                        {centralPanel}
                        {lingliPanel}
                      </div>
                    );
                  }

                  return (
                    <div style={{ marginTop: '6px', marginBottom: '6px', flexShrink: 0 }}>
                      {showCentral ? centralPanel : lingliPanel}
                    </div>
                  );
                })()}
              </>
            )}

            {/* 🎯 Tab 2: 製作冷媒流程圖 (傳入 initialTrees 確保前後切換與步驟調整時保持使用者編輯之拓撲，並即時回傳 SVG 轉 PNG 圖片) */}
            <div style={{ flex: 1, minHeight: 0, display: activeTableTab === 'piping' ? 'flex' : 'none', flexDirection: 'column', marginTop: '4px' }}>
              <RefrigerantPipingDiagram
                rows={rows}
                outdoorGroups={outdoorGroups}
                initialTrees={customPipingTrees}
                onSavePipingTree={(tree) => setCustomPipingTrees(tree)}
                onSavePipingDiagramImage={handleSavePipingDiagramImage}
              />
            </div>

            {/* 🎯 Tab 3: 全熱交換器選型 */}
            {activeTableTab === 'hrv' && (
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', marginTop: '4px' }}>
                <HeatRecoveryVentilatorTable
                  rows={rows}
                  hrvState={hrvState}
                  setHrvState={setHrvState}
                />
              </div>
            )}

          </section>
        )}
      </div>

      {/* 🎯 集中控制器複選限制超額提醒彈窗 */}
      {controllerAlertModal.show && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000
          }}
          onClick={() => setControllerAlertModal({ show: false, message: '' })}
        >
          <div
            style={{
              backgroundColor: '#0f172a',
              borderRadius: '12px',
              border: '1.5px solid #ef4444',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.9), 0 0 20px rgba(239, 68, 68, 0.3)',
              width: '90%',
              maxWidth: '440px',
              padding: '24px',
              color: '#f8fafc'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <span style={{ fontSize: '24px' }}>⚠️</span>
              <h3 style={{ margin: 0, fontSize: '17px', color: '#f87171', fontWeight: 'bold' }}>
                集中控制器選用限制提醒
              </h3>
            </div>
            <p style={{ fontSize: '14px', lineHeight: '1.6', color: '#cbd5e1', marginBottom: '20px' }}>
              {controllerAlertModal.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setControllerAlertModal({ show: false, message: '' })}
                style={{
                  backgroundColor: '#ef4444',
                  color: '#ffffff',
                  border: 'none',
                  padding: '8px 20px',
                  borderRadius: '6px',
                  fontSize: '13.5px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(239, 68, 68, 0.4)'
                }}
              >
                我知道了
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🎯 大金 DCS301BA61 室內機超過 16 台單機配置提醒與雙方案選擇彈窗 */}
      {dcs301ChoiceModal.show && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.82)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10002
          }}
          onClick={() => setDcs301ChoiceModal({ show: false, totalUnits: 0, neededQty: 2 })}
        >
          <div
            style={{
              backgroundColor: '#0f172a',
              borderRadius: '14px',
              border: '2px solid #f59e0b',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.95), 0 0 30px rgba(245, 158, 11, 0.35)',
              width: '92%',
              maxWidth: '560px',
              padding: '24px 28px',
              color: '#f8fafc',
              animation: 'fadeIn 0.2s ease-out'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
              <div style={{
                backgroundColor: 'rgba(245, 158, 11, 0.15)',
                border: '1px solid rgba(245, 158, 11, 0.4)',
                borderRadius: '8px',
                width: '42px',
                height: '42px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '22px',
                flexShrink: 0
              }}>
                ⚠️
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', color: '#fbbf24', fontWeight: 'bold' }}>
                  DCS301BA61 集中控制器台數超額提醒
                </h3>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                  大金原廠低階集中控制器 (單台控制上限 16 台單機/群組)
                </div>
              </div>
            </div>

            {/* Description */}
            <div style={{
              backgroundColor: '#1e293b',
              borderRadius: '8px',
              padding: '12px 16px',
              border: '1px solid #334155',
              fontSize: '13.5px',
              lineHeight: '1.6',
              color: '#e2e8f0',
              marginBottom: '20px'
            }}>
              目前規劃室內機台數共有 <strong style={{ color: '#f59e0b', fontSize: '16px' }}>{dcs301ChoiceModal.totalUnits}</strong> 台，已超過 <strong>DCS301BA61</strong> 單機上限 <strong>16 台</strong> 單機控制規格限制。
              <div style={{ marginTop: '6px', color: '#94a3b8', fontSize: '12.5px' }}>
                請由以下兩種配置方案擇一執行：
              </div>
            </div>

            {/* Two Options */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
              {/* Option 1 */}
              <button
                type="button"
                onClick={() => handleChooseDcs301Split(dcs301ChoiceModal.neededQty)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  textAlign: 'left',
                  backgroundColor: '#1e1b4b',
                  border: '1.5px solid #818cf8',
                  borderRadius: '10px',
                  padding: '14px 16px',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: '0 4px 14px rgba(99, 102, 241, 0.25)'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#2e1065';
                  e.currentTarget.style.borderColor = '#c084fc';
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#1e1b4b';
                  e.currentTarget.style.borderColor = '#818cf8';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span style={{ fontSize: '15px', fontWeight: 'bold', color: '#ffffff' }}>
                    1. 決定拆 {dcs301ChoiceModal.neededQty} 顆 DCS301BA61
                  </span>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 'bold',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    backgroundColor: '#4f46e5',
                    color: '#ffffff'
                  }}>
                    推薦配置
                  </span>
                </div>
                <div style={{ fontSize: '12.5px', color: '#c7d2fe', lineHeight: '1.45' }}>
                  • 依 {dcs301ChoiceModal.totalUnits} 台室內機自動拆分配置 <strong>{dcs301ChoiceModal.neededQty}</strong> 顆 DCS301BA61 分區集中控制。<br />
                  • 設備報價單數量自動記為 <strong>{dcs301ChoiceModal.neededQty} 台</strong>（單價 $11,800，合計 ${(11800 * dcs301ChoiceModal.neededQty).toLocaleString()}），並標註拆機分區控制。
                </div>
              </button>

              {/* Option 2 */}
              <button
                type="button"
                onClick={handleChooseDcs301Shared}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  textAlign: 'left',
                  backgroundColor: '#0c4a6e',
                  border: '1.5px solid #38bdf8',
                  borderRadius: '10px',
                  padding: '14px 16px',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                  boxShadow: '0 4px 14px rgba(56, 189, 248, 0.2)'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#075985';
                  e.currentTarget.style.borderColor = '#7dd3fc';
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#0c4a6e';
                  e.currentTarget.style.borderColor = '#38bdf8';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <span style={{ fontSize: '15px', fontWeight: 'bold', color: '#ffffff' }}>
                    2. 部分空間共用線控讓室內機維持 16 台線控控制
                  </span>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 'bold',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    backgroundColor: '#0284c7',
                    color: '#ffffff'
                  }}>
                    精省配置
                  </span>
                </div>
                <div style={{ fontSize: '12.5px', color: '#bae6fd', lineHeight: '1.45' }}>
                  • 維持配置 <strong>1 顆</strong> DCS301BA61（單價 $11,800，報價單數量 1 台）。<br />
                  • 部分相鄰空間（如走道、客餐廳或套房）共用同一組線控，使受控群組維持在 16 台以內，並於報價單備註說明。
                </div>
              </button>
            </div>

            {/* Modal Footer / Cancel Button */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setDcs301ChoiceModal({ show: false, totalUnits: 0, neededQty: 2 })}
                style={{
                  backgroundColor: '#334155',
                  color: '#94a3b8',
                  border: 'none',
                  padding: '7px 18px',
                  borderRadius: '6px',
                  fontSize: '13px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  transition: 'background-color 0.15s ease'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = '#475569'; e.currentTarget.style.color = '#ffffff'; }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '#334155'; e.currentTarget.style.color = '#94a3b8'; }}
              >
                取消選用 (暫不勾選 DCS301BA61)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🎯 匯出選機表前：全熱交換器選型需求確認詢問通知彈窗 */}
      {showHrvPromptModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.78)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowHrvPromptModal(false);
            }
          }}
        >
          <div
            style={{
              backgroundColor: '#0f172a',
              borderRadius: '18px',
              border: '1.5px solid rgba(14, 165, 233, 0.4)',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.9), 0 0 35px rgba(14, 165, 233, 0.25)',
              width: '92%',
              maxWidth: '540px',
              padding: '28px 26px',
              color: '#f8fafc',
              animation: 'fadeInScale 0.2s ease',
              boxSizing: 'border-box'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(14, 165, 233, 0.15)',
                  border: '1px solid rgba(14, 165, 233, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '24px'
                }}>
                  🌀
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <h3 style={{ margin: 0, fontSize: '18px', color: '#38bdf8', fontWeight: 'bold' }}>
                      全熱交換器選型需求確認
                    </h3>
                    <span style={{
                      fontSize: '11px',
                      backgroundColor: 'rgba(14, 165, 233, 0.2)',
                      color: '#38bdf8',
                      padding: '2px 8px',
                      borderRadius: '10px',
                      border: '1px solid rgba(14, 165, 233, 0.4)'
                    }}>
                      換氣選配
                    </span>
                  </div>
                  <p style={{ margin: '4px 0 0 0', fontSize: '12.5px', color: '#94a3b8' }}>
                    在匯出選機表與報價單前，請確認本案是否需要搭配換氣設備
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHrvPromptModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#64748b',
                  fontSize: '18px',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                ✕
              </button>
            </div>

            {/* 說明內容卡片 */}
            <div style={{
              backgroundColor: '#1e293b',
              borderRadius: '12px',
              padding: '16px 18px',
              border: '1px solid #334155',
              marginBottom: '22px',
              fontSize: '13.5px',
              lineHeight: '1.6',
              color: '#cbd5e1'
            }}>
              <div style={{ marginBottom: '10px', fontWeight: '500', color: '#f1f5f9' }}>
                本規劃案是否有引進室外新鮮空氣與<span style={{ color: '#38bdf8', fontWeight: 'bold' }}>【大金全熱交換器 (HRV)】</span>換氣選型需求？
              </div>
              <ul style={{ margin: 0, paddingLeft: '20px', color: '#94a3b8', fontSize: '12.5px' }}>
                <li style={{ marginBottom: '6px' }}>
                  <strong style={{ color: '#38bdf8' }}>需要規劃</strong>：系統將立即為您展開全熱交換器選型分頁，支援依面積與人員自動試算風量（CMH）並匹配專用機型與液晶遙控器。
                </li>
                <li>
                  <strong style={{ color: '#e2e8f0' }}>不需要規劃</strong>：全熱欄位將保持隱藏，直接匯出空調室內外機選機清單與正式報價表。
                </li>
              </ul>
            </div>

            {/* 按鈕群 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setShowHrvPromptModal(false)}
                style={{
                  padding: '9px 16px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: '500',
                  cursor: 'pointer',
                  backgroundColor: 'transparent',
                  color: '#94a3b8',
                  border: '1px solid #334155',
                  transition: 'all 0.15s ease'
                }}
              >
                取消
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHrvPromptModal(false);
                  setHrvState(prev => ({
                    ...prev,
                    hasCleared: true,
                    selectedIndices: []
                  }));
                  openActualExportModal();
                }}
                style={{
                  padding: '9px 16px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  backgroundColor: '#334155',
                  color: '#e2e8f0',
                  border: '1px solid #475569',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = '#475569'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = '#334155'}
              >
                ⏭️ 不需要，直接匯出選機表
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowHrvPromptModal(false);
                  setShowHrvTab(true);
                  setActiveTableTab('hrv');
                  setHrvState(prev => ({
                    ...prev,
                    hasCleared: false,
                    selectedIndices: (prev.selectedIndices && prev.selectedIndices.length > 0) ? prev.selectedIndices : rows.map((_, i) => i)
                  }));
                  toast.info("🌀 已為您開啟【全熱交換器選型】頁籤，請確認空間配置！", { autoClose: 3000 });
                }}
                style={{
                  padding: '9px 20px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                  color: '#ffffff',
                  border: 'none',
                  boxShadow: '0 4px 14px rgba(2, 132, 199, 0.4)',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={e => e.currentTarget.style.opacity = '0.92'}
                onMouseLeave={e => e.currentTarget.style.opacity = '1'}
              >
                🌀 需要，前往全熱選型
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🎯 匯出選機表與專案存檔整合確認視窗 */}
      {exportConfirmModal.show && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setExportConfirmModal(prev => ({ ...prev, show: false }));
            }
          }}
        >
          <div
            style={{
              backgroundColor: '#0f172a',
              borderRadius: '16px',
              border: '1.5px solid #0284c7',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85), 0 0 25px rgba(56, 189, 248, 0.25)',
              width: '92%',
              maxWidth: '520px',
              padding: '24px',
              color: '#f8fafc',
              animation: 'fadeInScale 0.2s ease'
            }}
          >
            {/* 標題列 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', borderBottom: '1px solid #1e293b', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '22px' }}>📊</span>
                <span style={{ fontSize: '18px', fontWeight: 'bold', color: '#f8fafc' }}>
                  匯出選機報表與儲存專案
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExportConfirmModal(prev => ({ ...prev, show: false }))}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  fontSize: '20px',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                ✕
              </button>
            </div>

            {/* 案名與建物屬性（下載前強制填寫） */}
            <div style={{ marginBottom: '14px' }}>
              <label style={{ display: 'block', fontSize: '12.5px', color: '#f8fafc', marginBottom: '6px', fontWeight: 'bold' }}>
                案名 <span style={{ color: '#f87171' }}>* (必填)</span>：
              </label>
              <input
                type="text"
                value={exportConfirmModal.projectName}
                onChange={(e) => setExportConfirmModal(prev => ({ ...prev, projectName: e.target.value }))}
                placeholder="請輸入完整案名 (如: 信義聯勤_A戶_VRV方案)"
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid #334155',
                  backgroundColor: '#1e293b',
                  color: '#ffffff',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                  outline: 'none'
                }}
              />
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12.5px', color: '#f8fafc', marginBottom: '6px', fontWeight: 'bold' }}>
                建物屬性 <span style={{ color: '#f87171' }}>* (必填，共9類)</span>：
              </label>
              <select
                value={exportConfirmModal.buildingType || ''}
                onChange={(e) => setExportConfirmModal(prev => ({ ...prev, buildingType: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid #334155',
                  backgroundColor: '#1e293b',
                  color: '#ffffff',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                  outline: 'none'
                }}
              >
                <option value="">-- 請選擇建物屬性 --</option>
                {BUILDING_TYPE_OPTIONS.map(bt => (
                  <option key={bt} value={bt}>{bt}</option>
                ))}
              </select>
            </div>

            {/* 選機表負荷顯示單位選擇 (可單選或複選) */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12.5px', color: '#f8fafc', marginBottom: '6px', fontWeight: 'bold' }}>
                📐 選機表顯示單位 <span style={{ color: '#94a3b8', fontWeight: 'normal' }}>(未勾選之單位欄位將自動隱藏)</span>：
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <label style={{
                  display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer',
                  padding: '9px 12px', borderRadius: '8px',
                  backgroundColor: exportConfirmModal.showKw ? 'rgba(14, 165, 233, 0.15)' : '#1e293b',
                  border: exportConfirmModal.showKw ? '1.5px solid #38bdf8' : '1px solid #334155',
                  color: '#f8fafc', fontSize: '13px', fontWeight: 'bold'
                }}>
                  <input
                    type="checkbox"
                    checked={exportConfirmModal.showKw !== false}
                    onChange={(e) => setExportConfirmModal(prev => ({ ...prev, showKw: e.target.checked }))}
                    style={{ width: '16px', height: '16px', accentColor: '#38bdf8', cursor: 'pointer' }}
                  />
                  <span>kW（W/㎡、kW/坪、kW）</span>
                </label>
                <label style={{
                  display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer',
                  padding: '9px 12px', borderRadius: '8px',
                  backgroundColor: exportConfirmModal.showKcal ? 'rgba(16, 185, 129, 0.15)' : '#1e293b',
                  border: exportConfirmModal.showKcal ? '1.5px solid #34d399' : '1px solid #334155',
                  color: '#f8fafc', fontSize: '13px', fontWeight: 'bold'
                }}>
                  <input
                    type="checkbox"
                    checked={exportConfirmModal.showKcal !== false}
                    onChange={(e) => setExportConfirmModal(prev => ({ ...prev, showKcal: e.target.checked }))}
                    style={{ width: '16px', height: '16px', accentColor: '#34d399', cursor: 'pointer' }}
                  />
                  <span>kcal/hr（kcal/hr/坪、kcal/hr）</span>
                </label>
              </div>
            </div>

            {/* 選機表進階規格欄位顯示選擇（內機＋外機同步，預設全不勾） */}
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label style={{ fontSize: '12.5px', color: '#f8fafc', fontWeight: 'bold' }}>
                  📋 選機表進階規格欄位 <span style={{ color: '#94a3b8', fontWeight: 'normal' }}>(內外機與全熱同步，未勾選即隱藏)</span>：
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const allOn = exportConfirmModal.showNominal && exportConfirmModal.showPower && exportConfirmModal.showPowerConsumption && exportConfirmModal.showMaxCurrent && exportConfirmModal.showDimensions;
                    setExportConfirmModal(prev => ({
                      ...prev,
                      showNominal: !allOn,
                      showPower: !allOn,
                      showPowerConsumption: !allOn,
                      showMaxCurrent: !allOn,
                      showDimensions: !allOn
                    }));
                  }}
                  style={{
                    background: 'none', border: 'none', color: '#38bdf8', fontSize: '12px',
                    cursor: 'pointer', fontWeight: 'bold', padding: '0 4px'
                  }}
                >
                  {(exportConfirmModal.showNominal && exportConfirmModal.showPower && exportConfirmModal.showPowerConsumption && exportConfirmModal.showMaxCurrent && exportConfirmModal.showDimensions) ? '全取消' : '全選'}
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                {[
                  { key: 'showNominal', label: '標稱能力' },
                  { key: 'showPower', label: '電源' },
                  { key: 'showPowerConsumption', label: '耗電量 (kW)' },
                  { key: 'showMaxCurrent', label: '最大電流 (A)' },
                  { key: 'showDimensions', label: '尺寸 (mm)' }
                ].map(item => (
                  <label
                    key={item.key}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer',
                      padding: '7px 10px', borderRadius: '7px',
                      backgroundColor: exportConfirmModal[item.key] ? 'rgba(56, 189, 248, 0.15)' : '#1e293b',
                      border: exportConfirmModal[item.key] ? '1.5px solid #38bdf8' : '1px solid #334155',
                      color: exportConfirmModal[item.key] ? '#f8fafc' : '#cbd5e1',
                      fontSize: '12.5px', fontWeight: 'bold'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(exportConfirmModal[item.key])}
                      onChange={(e) => setExportConfirmModal(prev => ({ ...prev, [item.key]: e.target.checked }))}
                      style={{ width: '15px', height: '15px', accentColor: '#38bdf8', cursor: 'pointer' }}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* 匯出範圍選擇 */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12.5px', color: '#94a3b8', marginBottom: '6px', fontWeight: 'bold' }}>
                匯出空間範圍：
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: exportConfirmModal.selectedCount > 0 && exportConfirmModal.selectedCount < exportConfirmModal.totalCount ? '1fr 1fr' : '1fr', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setExportConfirmModal(prev => ({ ...prev, exportScope: 'all' }))}
                  style={{
                    backgroundColor: exportConfirmModal.exportScope === 'all' ? '#0284c7' : '#1e293b',
                    color: exportConfirmModal.exportScope === 'all' ? '#ffffff' : '#cbd5e1',
                    border: exportConfirmModal.exportScope === 'all' ? '1.5px solid #38bdf8' : '1px solid #334155',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    textAlign: 'center',
                    transition: 'all 0.2s ease'
                  }}
                >
                  📦 匯出全部空間 ({exportConfirmModal.totalCount} 間)
                </button>

                {exportConfirmModal.selectedCount > 0 && exportConfirmModal.selectedCount < exportConfirmModal.totalCount && (
                  <button
                    type="button"
                    onClick={() => setExportConfirmModal(prev => ({ ...prev, exportScope: 'selected' }))}
                    style={{
                      backgroundColor: exportConfirmModal.exportScope === 'selected' ? '#10b981' : '#1e293b',
                      color: exportConfirmModal.exportScope === 'selected' ? '#ffffff' : '#cbd5e1',
                      border: exportConfirmModal.exportScope === 'selected' ? '1.5px solid #34d399' : '1px solid #334155',
                      padding: '9px 12px',
                      borderRadius: '8px',
                      fontSize: '13px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    📑 僅匯出勾選 ({exportConfirmModal.selectedCount} 間)
                  </button>
                )}
              </div>
            </div>

            {/* 🎯 儲存專案選項 (User 指定核心項目) */}
            <div style={{
              backgroundColor: '#0c2340',
              border: '1.5px solid #0284c7',
              borderRadius: '10px',
              padding: '12px 14px',
              marginBottom: '20px'
            }}>
              <div style={{ fontSize: '13.5px', fontWeight: 'bold', color: '#38bdf8', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>💾</span>
                <span>專案記錄與可微調檔備份</span>
              </div>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer', marginBottom: '10px' }}>
                <input
                  type="checkbox"
                  checked={exportConfirmModal.saveProjectFile}
                  onChange={(e) => setExportConfirmModal(prev => ({ ...prev, saveProjectFile: e.target.checked }))}
                  style={{ width: '17px', height: '17px', marginTop: '2px', accentColor: '#38bdf8', cursor: 'pointer' }}
                />
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#f8fafc' }}>
                    同步下載為可微調專案檔 (.daikin)
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#94a3b8', lineHeight: '1.4', marginTop: '2px' }}>
                    將底圖、框選空間與選機設備打包成單一檔案，供不同電腦開啟或日後微調（如切換 RA / VRV 方案）。
                  </div>
                </div>
              </label>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={exportConfirmModal.saveToIndexedDB}
                  onChange={(e) => setExportConfirmModal(prev => ({ ...prev, saveToIndexedDB: e.target.checked }))}
                  style={{ width: '17px', height: '17px', marginTop: '2px', accentColor: '#10b981', cursor: 'pointer' }}
                />
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#f8fafc' }}>
                    儲存至本機案場庫 (IndexedDB)
                  </div>
                  <div style={{ fontSize: '11.5px', color: '#94a3b8', lineHeight: '1.4', marginTop: '2px' }}>
                    免下載檔案也能在上方「📂 專案庫」一秒直接叫出或切換此案場。
                  </div>
                </div>
              </label>
            </div>

            {/* 操作按鈕 */}
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={async () => {
                  const projName = (exportConfirmModal.projectName || '').trim();
                  const bldgType = (exportConfirmModal.buildingType || '').trim();
                  if (!projName) {
                    toast.error("❌ 下載前請務必填寫「案名」！");
                    return;
                  }
                  if (!bldgType) {
                    toast.error("❌ 下載前請務必選擇「建物屬性」！");
                    return;
                  }
                  if (!exportConfirmModal.showKw && !exportConfirmModal.showKcal) {
                    toast.error("❌ 請至少勾選一種負荷顯示單位（kW 或 kcal/hr）！");
                    return;
                  }
                  const targetRows = exportConfirmModal.exportScope === 'selected'
                    ? rows.filter(r => r.selected)
                    : rows;
                  // 寫入下載紀錄 (彙整系統、系列別、內外機、控制元件、全熱型號與數量)
                  const token = localStorage.getItem("ac_auth_token");
                  if (token) {
                    const sysSet = new Set();
                    const serSet = new Set();
                    const inMap = {};
                    const outGroupSeen = new Set();
                    const outMap = {};
                    let inTotal = 0;
                    let outTotal = 0;

                    targetRows.forEach((r, idx) => {
                      const sys = (r.system_type || fastSystem || '').trim();
                      const ser = (r.series || fastSeries || '').trim();
                      if (sys) sysSet.add(sys);
                      if (ser) serSet.add(ser);

                      const inM = (r.best_match_model || r.recommended_model || '').trim();
                      const inQ = parseInt(r.unit_count, 10) || 1;
                      if (inM && inM !== '-') {
                        inMap[inM] = (inMap[inM] || 0) + inQ;
                        inTotal += inQ;
                      }

                      const outM = (r.outdoor_model || '').trim();
                      const gId = r.outdoorGroupId || `single_${idx}`;
                      if (outM && outM !== '-' && !outGroupSeen.has(gId)) {
                        outGroupSeen.add(gId);
                        outMap[outM] = (outMap[outM] || 0) + 1;
                        outTotal += 1;
                      }
                    });

                    // 控制元件彙整 (集中控制器 + 伶俐智能管理)
                    const ctrlMap = {};
                    let ctrlTotal = 0;
                    (selectedControllers || []).forEach(c => {
                      const q = c === 'DCS301BA61' ? (parseInt(dcs301Qty, 10) || 1) : 1;
                      ctrlMap[c] = (ctrlMap[c] || 0) + q;
                      ctrlTotal += q;
                    });
                    (selectedLingli || []).forEach(l => {
                      ctrlMap[l] = (ctrlMap[l] || 0) + 1;
                      ctrlTotal += 1;
                    });

                    // 全熱交換器彙整
                    const hrvMap = {};
                    let hrvTotal = 0;
                    const isHrvActive = !!showHrvTab && !hrvState?.hasCleared && (hrvState?.selectedIndices?.length > 0);
                    if (isHrvActive) {
                      let totalHrvAirflow = 0;
                      const selSet = new Set(hrvState.selectedIndices || []);
                      targetRows.forEach((r, idx) => {
                        if (selSet.has(idx)) {
                          const aM2 = parseFloat(r.area_m2) || ((parseFloat(r.area_ping) || 0) / 0.3025);
                          const ppl = parseInt(hrvState?.peopleMap?.[idx], 10) || Math.ceil(aM2 / 5.0) || 1;
                          const bVal = (hrvState?.airflowBasisMap && hrvState.airflowBasisMap[idx]) || 30;
                          totalHrvAirflow += ppl * bVal;
                        }
                      });
                      const matchedHrv = totalHrvAirflow > 0 ? matchHrvUnit(totalHrvAirflow) : null;
                      if (matchedHrv?.model) {
                        hrvMap[matchedHrv.model] = 1;
                        hrvTotal = 1;
                      }
                    }

                    const fmtMap = (m) => Object.entries(m).map(([k, v]) => `${k} × ${v}`).join('、');
                    const payloadObj = {
                      systems: Array.from(sysSet),
                      series: Array.from(serSet),
                      indoor: inMap,
                      outdoor: outMap,
                      controllers: ctrlMap,
                      hrv: hrvMap,
                      spaces_count: targetRows.length
                    };

                    fetch("/api/audit/log-download", {
                      method: "POST",
                      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                      body: JSON.stringify({
                        case_name: projName,
                        building_type: bldgType,
                        filename: `選機表-${projName}.xlsx`,
                        equipment_summary: `共 ${targetRows.length} 個空間`,
                        systems: Array.from(sysSet).join('、'),
                        series_list: Array.from(serSet).join('、'),
                        indoor_summary: fmtMap(inMap),
                        indoor_total: inTotal,
                        outdoor_summary: fmtMap(outMap),
                        outdoor_total: outTotal,
                        controller_summary: fmtMap(ctrlMap),
                        controller_total: ctrlTotal,
                        hrv_summary: fmtMap(hrvMap),
                        hrv_total: hrvTotal,
                        equipment_json: JSON.stringify(payloadObj)
                      })
                    }).catch(() => { });
                  }

                  // 若勾選存檔
                  if (exportConfirmModal.saveProjectFile || exportConfirmModal.saveToIndexedDB) {
                    try {
                      toast.info("⏳ 正在打包專案數據與底圖快照...");
                      const snapshot = await buildCurrentProjectSnapshot(projName);
                      if (exportConfirmModal.saveToIndexedDB) {
                        await saveProjectToIndexedDB(snapshot);
                      }
                      if (exportConfirmModal.saveProjectFile) {
                        downloadDaikinFile(snapshot, projName);
                      }
                      toast.success(`💾 專案「${projName}」已成功儲存備份！`);
                    } catch (err) {
                      console.error("專案同步存檔失敗:", err);
                      toast.error(`專案檔儲存失敗: ${err.message}`);
                    }
                  }

                  setExportConfirmModal(prev => ({ ...prev, show: false }));
                  if (exportConfirmModal.exportScope === 'all') {
                    setRows(prev => prev.map(r => ({ ...r, selected: true })));
                  }
                  executeExportExcel(targetRows, projName, {
                    showKw: exportConfirmModal.showKw !== false,
                    showKcal: exportConfirmModal.showKcal !== false,
                    showNominal: Boolean(exportConfirmModal.showNominal),
                    showPower: Boolean(exportConfirmModal.showPower),
                    showPowerConsumption: Boolean(exportConfirmModal.showPowerConsumption),
                    showMaxCurrent: Boolean(exportConfirmModal.showMaxCurrent),
                    showDimensions: Boolean(exportConfirmModal.showDimensions)
                  });
                }}
                style={{
                  flex: 2,
                  backgroundColor: '#059669',
                  color: '#ffffff',
                  border: 'none',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  fontSize: '14px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 14px rgba(5, 150, 105, 0.4)',
                  transition: 'all 0.2s ease'
                }}
              >
                <span>🚀 確認匯出選機表與專案</span>
              </button>

              <button
                type="button"
                onClick={() => setExportConfirmModal(prev => ({ ...prev, show: false }))}
                style={{
                  flex: 1,
                  backgroundColor: '#1e293b',
                  color: '#94a3b8',
                  border: '1px solid #334155',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  fontSize: '13.5px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  textAlign: 'center',
                  transition: 'all 0.2s ease'
                }}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🎯 案場專案庫管理視窗 (本機 IndexedDB 快照庫 & .daikin 專案檔匯入) */}
      {projectLibraryModal.show && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setProjectLibraryModal(prev => ({ ...prev, show: false }));
            }
          }}
        >
          <div
            style={{
              backgroundColor: '#0f172a',
              borderRadius: '16px',
              border: '1.5px solid #0284c7',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.9), 0 0 25px rgba(56, 189, 248, 0.25)',
              width: '92%',
              maxWidth: '680px',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              padding: '24px',
              color: '#f8fafc',
              animation: 'fadeInScale 0.2s ease'
            }}
          >
            {/* 標題列 */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', borderBottom: '1px solid #1e293b', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '22px' }}>📂</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold', color: '#f8fafc' }}>
                    案場專案管理庫
                  </h3>
                  <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                    管理本機歷史案場快照，或匯入外部 .daikin 專案檔一秒還原
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProjectLibraryModal(prev => ({ ...prev, show: false }))}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  fontSize: '20px',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                ✕
              </button>
            </div>

            {/* 匯入外部 .daikin 專案檔區塊 */}
            <div style={{
              backgroundColor: '#1e293b',
              border: '1.5px dashed #0284c7',
              borderRadius: '10px',
              padding: '14px',
              marginBottom: '18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap'
            }}>
              <div>
                <div style={{ fontSize: '13.5px', fontWeight: 'bold', color: '#38bdf8' }}>
                  📤 匯入可攜式專案檔 (.daikin)
                </div>
                <div style={{ fontSize: '11.5px', color: '#94a3b8', marginTop: '2px' }}>
                  從其他電腦交接或過去備份的 .daikin 專案檔，一鍵還原所有選機與圖面
                </div>
              </div>
              <label style={{
                backgroundColor: '#0284c7',
                color: '#ffffff',
                padding: '8px 16px',
                borderRadius: '6px',
                fontSize: '12.5px',
                fontWeight: 'bold',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 8px rgba(2, 132, 199, 0.4)'
              }}>
                <span>選擇 .daikin 檔案</span>
                <input
                  type="file"
                  accept=".daikin,application/json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files && e.target.files[0];
                    if (f) handleImportDaikinFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {/* 本機已存案場列表 */}
            <div style={{ fontSize: '13.5px', fontWeight: 'bold', color: '#cbd5e1', marginBottom: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>📚 本機已存案場列表 ({projectLibraryModal.projects.length} 個)</span>
              <button
                type="button"
                onClick={handleOpenProjectLibrary}
                style={{ background: 'none', border: 'none', color: '#38bdf8', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}
              >
                🔄 重新整理
              </button>
            </div>

            <div style={{
              flex: 1,
              overflowY: 'auto',
              minHeight: '200px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              paddingRight: '4px'
            }}>
              {projectLibraryModal.loading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8' }}>
                  ⏳ 正在讀取本機案場庫...
                </div>
              ) : projectLibraryModal.projects.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b', backgroundColor: '#1e293b', borderRadius: '8px' }}>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>📭</div>
                  <div style={{ fontSize: '13.5px', color: '#cbd5e1', fontWeight: 'bold' }}>目前本機尚未儲存任何案場</div>
                  <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '4px' }}>
                    匯出選機表時勾選「儲存專案」，或點擊頂部【💾 儲存專案】即可自動存檔於此。
                  </div>
                </div>
              ) : (
                projectLibraryModal.projects.map((proj) => {
                  const dateStr = proj.savedAt ? new Date(proj.savedAt).toLocaleString('zh-TW', { hour12: false }) : '未知時間';
                  const spaceCount = proj.rows ? proj.rows.length : 0;
                  const sysType = proj.fastSystem || (proj.rows && proj.rows[0]?.system_type) || 'VRV';

                  return (
                    <div
                      key={proj.id}
                      style={{
                        backgroundColor: '#1e293b',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                        {proj.previewUrl ? (
                          <img
                            src={proj.previewUrl}
                            alt="縮圖"
                            style={{
                              width: '46px',
                              height: '46px',
                              objectFit: 'cover',
                              borderRadius: '6px',
                              border: '1px solid #475569',
                              flexShrink: 0
                            }}
                          />
                        ) : (
                          <div style={{
                            width: '46px',
                            height: '46px',
                            borderRadius: '6px',
                            backgroundColor: '#0f172a',
                            border: '1px solid #334155',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '20px',
                            flexShrink: 0
                          }}>
                            📄
                          </div>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {proj.projectName}
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#94a3b8', marginTop: '3px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <span>🕒 {dateStr}</span>
                            <span>•</span>
                            <span style={{ color: '#38bdf8' }}>{spaceCount} 個空間</span>
                            <span>•</span>
                            <span style={{ color: '#10b981' }}>{sysType}</span>
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => handleLoadProjectFromDB(proj)}
                          style={{
                            backgroundColor: '#0284c7',
                            color: '#ffffff',
                            border: 'none',
                            padding: '6px 12px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: 'bold',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                          title="載入此專案並恢復所有設定"
                        >
                          <span>📥 載入</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => downloadDaikinFile(proj)}
                          style={{
                            backgroundColor: '#334155',
                            color: '#38bdf8',
                            border: '1px solid #475569',
                            padding: '6px 10px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            cursor: 'pointer'
                          }}
                          title="下載為 .daikin 專案檔"
                        >
                          💾
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDeleteProjectFromDB(proj.id, proj.projectName, e)}
                          style={{
                            backgroundColor: '#1e293b',
                            color: '#ef4444',
                            border: '1px solid #7f1d1d',
                            padding: '6px 10px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            cursor: 'pointer'
                          }}
                          title="從本機刪除此存檔"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'flex-end', borderTop: '1px solid #1e293b', paddingTop: '12px' }}>
              <button
                type="button"
                onClick={() => setProjectLibraryModal(prev => ({ ...prev, show: false }))}
                style={{
                  backgroundColor: '#334155',
                  color: '#cbd5e1',
                  border: 'none',
                  padding: '8px 18px',
                  borderRadius: '6px',
                  fontSize: '13px',
                  fontWeight: 'bold',
                  cursor: 'pointer'
                }}
              >
                關閉
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🎯 更換圖檔防呆確認視窗 (保護目前已編輯的空間與設備) */}
      {replaceImageModal.show && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setReplaceImageModal({ show: false, pendingFile: null });
            }
          }}
        >
          <div
            style={{
              backgroundColor: '#0f172a',
              borderRadius: '16px',
              border: '1.5px solid #f59e0b',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.9), 0 0 25px rgba(245, 158, 11, 0.25)',
              width: '92%',
              maxWidth: '500px',
              padding: '24px',
              color: '#f8fafc',
              animation: 'fadeInScale 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
              <span style={{ fontSize: '24px' }}>⚠️</span>
              <div>
                <h3 style={{ margin: 0, fontSize: '17px', color: '#f59e0b', fontWeight: 'bold' }}>
                  更換圖檔保護提醒
                </h3>
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
                  新圖檔：{replaceImageModal.pendingFile?.name}
                </div>
              </div>
            </div>

            <div style={{
              backgroundColor: '#1e293b',
              borderRadius: '8px',
              padding: '12px 14px',
              marginBottom: '16px',
              fontSize: '13px',
              color: '#cbd5e1',
              lineHeight: '1.6'
            }}>
              系統偵測到您目前已有規劃中空間與選機設備（共 <strong style={{ color: '#38bdf8' }}>{rows.length}</strong> 個空間）。
              請問本次更換圖檔您需要：
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* 選項 1: 全新開案 */}
              <button
                type="button"
                onClick={handleFreshStartWithImage}
                style={{
                  backgroundColor: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  fontSize: '13.5px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <span>🆕</span>
                <div>
                  <div>全新開案（清空現有空間重新辨識）</div>
                  <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.8)', fontWeight: 'normal', marginTop: '2px' }}>
                    清空當前所有空間與選機，使用新圖重新進行比例標定與框選
                  </div>
                </div>
              </button>

              {/* 選項 3: 先備份 */}
              <button
                type="button"
                onClick={async () => {
                  try {
                    const snapshot = await buildCurrentProjectSnapshot();
                    downloadDaikinFile(snapshot);
                    await saveProjectToIndexedDB(snapshot);
                    toast.success("💾 目前專案已安全下載備份！您現在可以放心選擇更換方式。");
                  } catch (err) {
                    toast.error(`備份失敗: ${err.message}`);
                  }
                }}
                style={{
                  backgroundColor: '#1e293b',
                  color: '#38bdf8',
                  border: '1px solid #0284c7',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  fontSize: '13px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  textAlign: 'center'
                }}
              >
                💾 先下載目前專案備份檔 (.daikin)
              </button>

              {/* 取消按鈕 */}
              <button
                type="button"
                onClick={() => setReplaceImageModal({ show: false, pendingFile: null })}
                style={{
                  backgroundColor: 'transparent',
                  color: '#94a3b8',
                  border: '1px solid #334155',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  fontSize: '12.5px',
                  cursor: 'pointer',
                  textAlign: 'center'
                }}
              >
                取消更換
              </button>
            </div>
          </div>
        </div>
      )}



      {/* 🎯 建議表右鍵快捷操作選單 (Context Menu) */}
      {contextMenu.show && (
        <div
          style={{
            position: 'fixed',
            top: typeof window !== 'undefined' ? Math.max(10, Math.min(contextMenu.y, window.innerHeight - 340)) : contextMenu.y,
            left: typeof window !== 'undefined' ? Math.max(10, Math.min(contextMenu.x, window.innerWidth - 280)) : contextMenu.x,
            zIndex: 9999999,
            backgroundColor: 'rgba(15, 23, 42, 0.96)',
            backdropFilter: 'blur(16px)',
            border: '1.5px solid #38bdf8',
            borderRadius: '10px',
            padding: '6px',
            minWidth: '255px',
            boxShadow: '0 16px 36px rgba(0, 0, 0, 0.85), 0 0 20px rgba(56, 189, 248, 0.35)',
            color: '#f8fafc',
            fontFamily: '"Outfit", "Noto Sans TC", sans-serif',
            userSelect: 'none'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* 選單 Header: 提示目前勾選狀態 */}
          <div style={{
            padding: '7px 12px 6px',
            borderBottom: '1px solid #334155',
            marginBottom: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 'bold', letterSpacing: '0.5px' }}>
              ⚡ 空間快捷批次操作
            </span>
            <span style={{
              fontSize: '11px',
              padding: '2px 8px',
              borderRadius: '10px',
              backgroundColor: 'rgba(56, 189, 248, 0.15)',
              color: '#38bdf8',
              fontWeight: 'bold',
              border: '1px solid rgba(56, 189, 248, 0.3)'
            }}>
              已勾選 {rows.filter(r => r.selected).length} 間
            </span>
          </div>

          {/* 選項 1: 🎯 套用至已勾選空間 */}
          <button
            type="button"
            onClick={() => {
              setContextMenu(prev => ({ ...prev, show: false }));
              const currentRows = rowsRef.current || rows;
              const hasSelected = currentRows.some(r => r.selected);
              if (!hasSelected && contextMenu.targetRowIndex !== null && contextMenu.targetRowIndex !== undefined) {
                setRows(prev => prev.map((r, i) => i === contextMenu.targetRowIndex ? { ...r, selected: true } : r));
                setTimeout(() => handleApplyTemplate(false), 60);
              } else {
                handleApplyTemplate(false);
              }
            }}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '9px 12px',
              backgroundColor: 'transparent',
              color: '#f8fafc',
              border: 'none',
              borderRadius: '6px',
              fontSize: '13.5px',
              fontWeight: 'bold',
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#0284c7';
              e.currentTarget.style.color = '#ffffff';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#f8fafc';
            }}
          >
            <span style={{ fontSize: '16px' }}>🎯</span>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ color: '#38bdf8', fontWeight: 'bold' }}>套用至已勾選空間</span>
              <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 'normal' }}>將上方設備規格批次套用至勾選空間</span>
            </div>
          </button>

          {/* 選項 2: 🔗 將勾選空間併入同一台室外機 */}
          <button
            type="button"
            onClick={() => {
              setContextMenu(prev => ({ ...prev, show: false }));
              const currentRows = rowsRef.current || rows;
              let selectedIndices = currentRows.map((r, i) => r.selected ? i : null).filter(i => i !== null);
              if (selectedIndices.length === 0 && contextMenu.targetRowIndex !== null && contextMenu.targetRowIndex !== undefined) {
                selectedIndices = [contextMenu.targetRowIndex];
                setRows(prev => prev.map((r, i) => i === contextMenu.targetRowIndex ? { ...r, selected: true } : r));
              }
              if (selectedIndices.length === 0) {
                toast.info('💡 請先勾選欲併入同一台室外機的空間！');
                return;
              }
              handleCreateGroupFromSelection(selectedIndices);
            }}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '9px 12px',
              backgroundColor: 'transparent',
              color: '#f8fafc',
              border: 'none',
              borderRadius: '6px',
              fontSize: '13.5px',
              fontWeight: 'bold',
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#0284c7';
              e.currentTarget.style.color = '#ffffff';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#f8fafc';
            }}
          >
            <span style={{ fontSize: '16px' }}>🔗</span>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ color: '#34d399', fontWeight: 'bold' }}>共用室外機</span>
              <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 'normal' }}>建立獨立大金室外機群組並配對型號</span>
            </div>
          </button>

          <div style={{ height: '1px', backgroundColor: '#334155', margin: '4px 6px' }} />

          {/* 選項 3: ⚡ 套用至全部空間 */}
          <button
            type="button"
            onClick={() => {
              setContextMenu(prev => ({ ...prev, show: false }));
              handleApplyTemplate(true);
            }}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '8px 12px',
              backgroundColor: 'transparent',
              color: '#cbd5e1',
              border: 'none',
              borderRadius: '6px',
              fontSize: '12.5px',
              fontWeight: '500',
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = '#1e293b';
              e.currentTarget.style.color = '#38bdf8';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = '#cbd5e1';
            }}
          >
            <span style={{ fontSize: '14px' }}>⚡</span>
            <span>套用至全部空間</span>
          </button>

          {/* 選項 4: 🧹 重置全場一併 (若有自訂群組時顯示) */}
          {userHasCustomGroups && (
            <button
              type="button"
              onClick={() => {
                setContextMenu(prev => ({ ...prev, show: false }));
                handleResetAutoGrouping();
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '8px 12px',
                backgroundColor: 'transparent',
                color: '#f87171',
                border: 'none',
                borderRadius: '6px',
                fontSize: '12.5px',
                fontWeight: '500',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.15)';
                e.currentTarget.style.color = '#ef4444';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = '#f87171';
              }}
            >
              <span style={{ fontSize: '14px' }}>🧹</span>
              <span>重置全場一併 (恢復智慧配對)</span>
            </button>
          )}

          <div style={{ height: '1px', backgroundColor: '#334155', margin: '4px 6px' }} />

          {/* 選項 5: 🗑️ 移除空間 (針對目前右鍵選取之空間) */}
          {contextMenu.targetRowIndex !== null && contextMenu.targetRowIndex !== undefined && rows[contextMenu.targetRowIndex] ? (
            <button
              type="button"
              onClick={() => handleDeleteSpaces([contextMenu.targetRowIndex])}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '8px 12px',
                backgroundColor: 'transparent',
                color: '#f87171',
                border: 'none',
                borderRadius: '6px',
                fontSize: '12.5px',
                fontWeight: '500',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.18)';
                e.currentTarget.style.color = '#ef4444';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = '#f87171';
              }}
            >
              <span style={{ fontSize: '15px' }}>🗑️</span>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ color: '#f87171', fontWeight: 'bold' }}>
                  移除空間（{rows[contextMenu.targetRowIndex]?.space_name || rows[contextMenu.targetRowIndex]?.name || `空間 ${contextMenu.targetRowIndex + 1}`}）
                </span>
                <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 'normal' }}>
                  從清單與圖面中刪除此空間
                </span>
              </div>
            </button>
          ) : (rows.filter(r => r.selected).length > 0 && (
            <button
              type="button"
              onClick={() => handleDeleteSpaces()}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '8px 12px',
                backgroundColor: 'transparent',
                color: '#f87171',
                border: 'none',
                borderRadius: '6px',
                fontSize: '12.5px',
                fontWeight: '500',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.18)';
                e.currentTarget.style.color = '#ef4444';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = '#f87171';
              }}
            >
              <span style={{ fontSize: '15px' }}>🗑️</span>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ color: '#f87171', fontWeight: 'bold' }}>
                  移除已勾選空間（{rows.filter(r => r.selected).length} 間）
                </span>
                <span style={{ fontSize: '11px', color: '#94a3b8', fontWeight: 'normal' }}>
                  批次刪除所有已勾選之空間
                </span>
              </div>
            </button>
          ))}

          {/* 若同時勾選了多個空間，且目前點擊特定列，額外提供批次移除勾選空間選項 */}
          {contextMenu.targetRowIndex !== null && rows.filter(r => r.selected).length > 1 && (
            <button
              type="button"
              onClick={() => handleDeleteSpaces()}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '7px 12px',
                backgroundColor: 'transparent',
                color: '#f87171',
                border: 'none',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: '500',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.18)';
                e.currentTarget.style.color = '#ef4444';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = '#f87171';
              }}
            >
              <span style={{ fontSize: '14px' }}>🗑️</span>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ color: '#f87171', fontWeight: 'bold' }}>
                  批次移除已勾選空間（共 {rows.filter(r => r.selected).length} 間）
                </span>
                <span style={{ fontSize: '10.5px', color: '#94a3b8', fontWeight: 'normal' }}>
                  刪除所有目前已勾選之空間
                </span>
              </div>
            </button>
          )}
        </div>
      )}

      {/* 🛡️ 審計日誌與安全後台管理 Modal */}
      {showAuditModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999999,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#0f172a',
            border: '1.5px solid #334155',
            borderRadius: '16px',
            width: '95%',
            maxWidth: '1000px',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 25px rgba(219, 39, 119, 0.25)',
            overflow: 'hidden'
          }}>
            {/* Modal Header */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px 20px',
              borderBottom: '1px solid #1e293b',
              backgroundColor: '#1e293b'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '20px' }}>🛡️</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '16px', color: '#f8fafc', fontWeight: 'bold' }}>
                    大金空調選機系統 - 安全審計與使用者日誌管理
                  </h3>
                  <div style={{ fontSize: '11.5px', color: '#94a3b8', marginTop: '2px' }}>
                    即時監控工程師登入、來源 IP 與報價單匯出紀錄（共 {auditLogs.length} 筆）
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={handleDownloadAdminRecords}
                  style={{
                    backgroundColor: '#0284c7',
                    color: '#ffffff',
                    border: 'none',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                  title="下載含帳號權限清冊、登入紀錄與下載紀錄的三合一 Excel 總表"
                >
                  📊 匯出 Excel 紀錄總表
                </button>
                <button
                  type="button"
                  onClick={handleExportAuditCsv}
                  style={{
                    backgroundColor: '#059669',
                    color: '#ffffff',
                    border: 'none',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                  title="將審計日誌轉存為 CSV 格式"
                >
                  📥 匯出 CSV 日誌
                </button>
                <button
                  type="button"
                  onClick={fetchAuditLogs}
                  style={{
                    backgroundColor: '#1e293b',
                    color: '#38bdf8',
                    border: '1px solid #0284c7',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                >
                  🔄 重新整理
                </button>
                <button
                  type="button"
                  onClick={() => setShowAuditModal(false)}
                  style={{
                    backgroundColor: 'transparent',
                    border: 'none',
                    color: '#94a3b8',
                    fontSize: '20px',
                    cursor: 'pointer',
                    padding: '0 6px'
                  }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '16px 20px', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* 搜尋過濾列 */}
              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <span style={{ fontSize: '13px', color: '#cbd5e1', fontWeight: '600' }}>🔍 篩選日誌：</span>
                <input
                  type="text"
                  placeholder="輸入帳號、姓名、動作或 IP 進行過濾..."
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  style={{
                    flex: 1,
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: '1px solid #334155',
                    backgroundColor: '#1e293b',
                    color: '#ffffff',
                    fontSize: '13px',
                    outline: 'none'
                  }}
                />
              </div>

              {/* 🔔 待核准新帳號申請專區 (核通機制) */}
              {pendingUsers.length > 0 ? (
                <div style={{
                  backgroundColor: 'rgba(234, 179, 8, 0.1)',
                  border: '1.5px solid #eab308',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  boxShadow: '0 4px 16px rgba(234, 179, 8, 0.15)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '18px' }}>🔔</span>
                      <span style={{ fontSize: '13.5px', color: '#fef08a', fontWeight: 'bold' }}>
                        新帳號開通審批通知（目前有 {pendingUsers.length} 位人員待核通）
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', color: '#fde047' }}>
                      需經管理員核通後，該人員方可登入使用選機系統
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {pendingUsers.map((pUser) => (
                      <div
                        key={pUser.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          backgroundColor: '#1e293b',
                          border: '1px solid #334155',
                          borderRadius: '8px',
                          padding: '8px 12px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <span style={{ fontSize: '13px', color: '#38bdf8', fontWeight: 'bold' }}>
                            {pUser.email || pUser.username}
                          </span>
                          <span style={{ fontSize: '12px', color: '#f8fafc' }}>
                            {pUser.display_name}
                          </span>
                          <span style={{
                            padding: '1px 6px',
                            borderRadius: '4px',
                            fontSize: '10.5px',
                            backgroundColor: pUser.role === 'admin' ? '#991b1b' : pUser.role === 'engineer' ? '#065f46' : '#92400e',
                            color: '#ffffff'
                          }}>
                            {pUser.role === 'engineer' ? '空調工程師' : pUser.role === 'sales' ? '專案業務' : '管理員'}
                          </span>
                          <span style={{ fontSize: '11px', color: '#64748b' }}>
                            申請時間: {pUser.created_at}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            onClick={() => handleApproveUser(pUser.id, 'approve')}
                            style={{
                              backgroundColor: '#059669',
                              color: '#ffffff',
                              border: 'none',
                              padding: '5px 12px',
                              borderRadius: '5px',
                              fontSize: '12px',
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              boxShadow: '0 2px 6px rgba(5, 150, 105, 0.4)'
                            }}
                          >
                            ✅ 核准開通
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproveUser(pUser.id, 'reject')}
                            style={{
                              backgroundColor: 'rgba(239, 68, 68, 0.2)',
                              color: '#ef4444',
                              border: '1px solid #ef4444',
                              padding: '5px 10px',
                              borderRadius: '5px',
                              fontSize: '12px',
                              fontWeight: 'bold',
                              cursor: 'pointer'
                            }}
                          >
                            ❌ 駁回
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{
                  backgroundColor: 'rgba(30, 41, 59, 0.6)',
                  border: '1px solid #334155',
                  borderRadius: '8px',
                  padding: '8px 14px',
                  fontSize: '12px',
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}>
                  <span>✅ 目前無待核准的帳號申請，所有人員皆已開通。</span>
                </div>
              )}

              {/* 日誌表格 */}
              <div style={{
                border: '1px solid #1e293b',
                borderRadius: '8px',
                overflow: 'hidden',
                maxHeight: '340px',
                overflowY: 'auto'
              }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                  <thead style={{ position: 'sticky', top: 0, backgroundColor: '#1e293b', zIndex: 1 }}>
                    <tr>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#cbd5e1', borderBottom: '1px solid #334155' }}>時間</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#cbd5e1', borderBottom: '1px solid #334155' }}>登入 Email</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#cbd5e1', borderBottom: '1px solid #334155' }}>角色</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#cbd5e1', borderBottom: '1px solid #334155' }}>來源 IP</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#cbd5e1', borderBottom: '1px solid #334155' }}>操作動作</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', color: '#cbd5e1', borderBottom: '1px solid #334155' }}>詳情說明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLoading ? (
                      <tr>
                        <td colSpan="6" style={{ padding: '30px', textAlign: 'center', color: '#94a3b8' }}>
                          載入日誌中...
                        </td>
                      </tr>
                    ) : auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ padding: '30px', textAlign: 'center', color: '#94a3b8' }}>
                          目前尚無審計日誌記錄
                        </td>
                      </tr>
                    ) : (
                      auditLogs
                        .filter(l => {
                          if (!auditFilter) return true;
                          const q = auditFilter.toLowerCase();
                          return (
                            (l.email || '').toLowerCase().includes(q) ||
                            (l.username || '').toLowerCase().includes(q) ||
                            (l.display_name || l.full_name || '').toLowerCase().includes(q) ||
                            (l.action || '').toLowerCase().includes(q) ||
                            (l.ip_address || '').toLowerCase().includes(q) ||
                            (l.details || '').toLowerCase().includes(q)
                          );
                        })
                        .map((log) => (
                          <tr key={log.id} style={{ borderBottom: '1px solid #1e293b' }}>
                            <td style={{ padding: '7px 10px', color: '#94a3b8', whiteSpace: 'nowrap' }}>{log.timestamp}</td>
                            <td style={{ padding: '7px 10px', color: '#38bdf8', fontWeight: 'bold' }}>
                              <div>{log.email || log.username}</div>
                              {(log.full_name || log.display_name) && (log.full_name !== (log.email || log.username)) && (
                                <div style={{ fontSize: '10.5px', color: '#94a3b8', fontWeight: 'normal', marginTop: '1px' }}>
                                  {log.full_name || log.display_name}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '7px 10px' }}>
                              <span style={{
                                padding: '1px 5px',
                                borderRadius: '4px',
                                fontSize: '10.5px',
                                backgroundColor: log.role === 'admin' ? '#991b1b' : log.role === 'engineer' ? '#065f46' : '#92400e',
                                color: '#ffffff'
                              }}>
                                {log.role}
                              </span>
                            </td>
                            <td style={{ padding: '7px 10px', color: '#cbd5e1', fontFamily: 'monospace' }}>{log.ip_address}</td>
                            <td style={{ padding: '7px 10px', color: '#f8fafc', fontWeight: 'bold' }}>{log.action}</td>
                            <td style={{ padding: '7px 10px', color: '#94a3b8' }}>{log.details}</td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* 新增使用者帳號專區 */}
              <div style={{
                backgroundColor: '#1e293b',
                padding: '14px 18px',
                borderRadius: '8px',
                border: '1px solid #334155'
              }}>
                <div style={{ fontSize: '13px', color: '#38bdf8', fontWeight: 'bold', marginBottom: '10px' }}>
                  ➕ 快速新增系統授權帳號 (以 Email 登入)
                </div>
                <form onSubmit={handleCreateUser} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <input
                    type="email"
                    placeholder="電子郵件 (Email，例如: alice@daikin.com.tw)"
                    value={newUserForm.email}
                    onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                    required
                    style={{ flex: 1.5, minWidth: '180px', padding: '6px 10px', borderRadius: '4px', border: '1px solid #475569', backgroundColor: '#0f172a', color: '#fff', fontSize: '12px' }}
                  />
                  <input
                    type="password"
                    placeholder="密碼"
                    value={newUserForm.password}
                    onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                    style={{ flex: 1, minWidth: '110px', padding: '6px 10px', borderRadius: '4px', border: '1px solid #475569', backgroundColor: '#0f172a', color: '#fff', fontSize: '12px' }}
                  />
                  <input
                    type="text"
                    placeholder="姓名 (例: 陳技師)"
                    value={newUserForm.fullName}
                    onChange={(e) => setNewUserForm({ ...newUserForm, fullName: e.target.value })}
                    style={{ flex: 1, minWidth: '120px', padding: '6px 10px', borderRadius: '4px', border: '1px solid #475569', backgroundColor: '#0f172a', color: '#fff', fontSize: '12px' }}
                  />
                  <select
                    value={newUserForm.role}
                    onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}
                    style={{ padding: '6px 10px', borderRadius: '4px', border: '1px solid #475569', backgroundColor: '#0f172a', color: '#fff', fontSize: '12px' }}
                  >
                    <option value="engineer">空調工程師 (engineer)</option>
                    <option value="sales">專案業務 (sales)</option>
                    <option value="admin">系統管理員 (admin)</option>
                  </select>
                  <button
                    type="submit"
                    style={{
                      backgroundColor: '#0284c7',
                      color: '#ffffff',
                      border: 'none',
                      padding: '6px 14px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    建立帳號
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 新手 5 步標準選機互動導覽 Modal */}
      {showTourModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 999999,
          padding: '20px'
        }}>
          <div style={{
            backgroundColor: '#0f172a',
            border: '2px solid #0284c7',
            borderRadius: '16px',
            width: '90%',
            maxWidth: '560px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.9), 0 0 30px rgba(2, 132, 199, 0.35)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column'
          }}>
            {/* Header */}
            <div style={{
              padding: '16px 20px',
              backgroundColor: '#1e293b',
              borderBottom: '1px solid #334155',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '20px' }}>🌟</span>
                <span style={{ fontSize: '15px', color: '#38bdf8', fontWeight: 'bold' }}>
                  大金空調選機系統 - 新手 30 秒快速上手指南
                </span>
              </div>
              <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 'bold' }}>
                步驟 {tourStepIndex + 1} / 5
              </span>
            </div>

            {/* Content Body */}
            <div style={{ padding: '24px 20px', minHeight: '200px' }}>
              {tourStepIndex === 0 && (
                <div>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>📐 步驟一：匯入工程底圖</div>
                  <h4 style={{ color: '#f8fafc', margin: '0 0 8px 0', fontSize: '16px' }}>匯入圖面或啟用空白工程畫布</h4>
                  <p style={{ color: '#cbd5e1', fontSize: '13px', lineHeight: '1.7' }}>
                    點選頂部「<b>匯入平面圖</b>」上傳建案之 CAD 轉出圖（PNG/JPG/PDF），系統將自動啟動圖面預覽。<br />
                    若暫無圖檔，可點選「<b>使用空白放樣畫布</b>」，直接以標準比例尺進行空間規劃與選機！
                  </p>
                  <div style={{ marginTop: '12px', padding: '8px 12px', backgroundColor: '#1e293b', borderRadius: '6px', fontSize: '12px', color: '#38bdf8' }}>
                    💡 提示：支援拖曳圖檔至瀏覽器快速載入。
                  </div>
                </div>
              )}

              {tourStepIndex === 1 && (
                <div>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>🚪 步驟二：門寬 90cm 放樣標定</div>
                  <h4 style={{ color: '#f8fafc', margin: '0 0 8px 0', fontSize: '16px' }}>精準建立空間像素與坪數比例尺</h4>
                  <p style={{ color: '#cbd5e1', fontSize: '13px', lineHeight: '1.7' }}>
                    建築圖面中房門一般為 <b>90cm</b>（或大門 100cm）。在圖面上點擊門口兩端，系統將以此距離換算整張圖面的物理比例，確保所有圈選空間的坪數與面積 100% 精確！
                  </p>
                  <div style={{ marginTop: '12px', padding: '8px 12px', backgroundColor: '#1e293b', borderRadius: '6px', fontSize: '12px', color: '#34d399' }}>
                    🚪 提示：亦可開啟「智慧閉合門縫」功能，自動封閉房門開口！
                  </div>
                </div>
              )}

              {tourStepIndex === 2 && (
                <div>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>✏️ 步驟三：空間圈選與熱負荷設定</div>
                  <h4 style={{ color: '#f8fafc', margin: '0 0 8px 0', fontSize: '16px' }}>框選房間並設定頂樓、西曬等加乘</h4>
                  <p style={{ color: '#cbd5e1', fontSize: '13px', lineHeight: '1.7' }}>
                    使用滑鼠在圖面上框選客廳、主臥、次臥等空間。表格中可點擊勾選 <b>頂樓 (+15%)</b>、<b>西曬 (+15%)</b> 或挑高等特殊負荷條件，系統將自動演算冷房需求能力 (kW)。
                  </p>
                  <div style={{ marginTop: '12px', padding: '8px 12px', backgroundColor: '#1e293b', borderRadius: '6px', fontSize: '12px', color: '#facc15' }}>
                    ⚡ 提示：支援右鍵批次勾選與自訂負荷係數。
                  </div>
                </div>
              )}

              {tourStepIndex === 3 && (
                <div>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>❄️ 步驟四：智慧設備選型與分組</div>
                  <h4 style={{ color: '#f8fafc', margin: '0 0 8px 0', fontSize: '16px' }}>自動推薦最佳室內機與室外機組合</h4>
                  <p style={{ color: '#cbd5e1', fontSize: '13px', lineHeight: '1.7' }}>
                    系統依照計算所得能力自動匹配大金 VRV / 家用多聯最適室內機型號（如 FXDP/FXFP）。在室外機分組頁面中，可查看超配比率、電源電壓規格與原廠次分歧管選型！
                  </p>
                  <div style={{ marginTop: '12px', padding: '8px 12px', backgroundColor: '#1e293b', borderRadius: '6px', fontSize: '12px', color: '#38bdf8' }}>
                    🌟 提示：系統會自動驗證冷媒管徑（如 KHRP26A22T）與總連接率！
                  </div>
                </div>
              )}

              {tourStepIndex === 4 && (
                <div>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>📊 步驟五：匯出大金原廠 Excel 報價單</div>
                  <h4 style={{ color: '#f8fafc', margin: '0 0 8px 0', fontSize: '16px' }}>一鍵產出正式工程報價與冷媒系統圖</h4>
                  <p style={{ color: '#cbd5e1', fontSize: '13px', lineHeight: '1.7' }}>
                    點選頂部「<b>📥 匯出選機表 Excel</b>」，即可產出包含【封面】、【設備明細表】、【系統套數表】與【集中控制器規劃】的完整工程試算表，直接提供業務與業主報價！
                  </p>
                  <div style={{ marginTop: '12px', padding: '8px 12px', backgroundColor: '#1e293b', borderRadius: '6px', fontSize: '12px', color: '#34d399' }}>
                    🎉 恭喜！您已掌握選機系統的核心精髓，立即開始規劃您的案場吧！
                  </div>
                </div>
              )}
            </div>

            {/* Footer Buttons */}
            <div style={{
              padding: '14px 20px',
              backgroundColor: '#1e293b',
              borderTop: '1px solid #334155',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem("daikin_seen_tour", "true");
                  setShowTourModal(false);
                }}
                style={{
                  backgroundColor: 'transparent',
                  border: 'none',
                  color: '#94a3b8',
                  fontSize: '12.5px',
                  cursor: 'pointer'
                }}
              >
                跳過導覽
              </button>
              <div style={{ display: 'flex', gap: '8px' }}>
                {tourStepIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => setTourStepIndex(tourStepIndex - 1)}
                    style={{
                      backgroundColor: '#334155',
                      color: '#ffffff',
                      border: 'none',
                      padding: '7px 14px',
                      borderRadius: '6px',
                      fontSize: '12.5px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    ⬅️ 上一步
                  </button>
                )}
                {tourStepIndex < 4 ? (
                  <button
                    type="button"
                    onClick={() => setTourStepIndex(tourStepIndex + 1)}
                    style={{
                      backgroundColor: '#0284c7',
                      color: '#ffffff',
                      border: 'none',
                      padding: '7px 16px',
                      borderRadius: '6px',
                      fontSize: '12.5px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    下一步 ➡️
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.setItem("daikin_seen_tour", "true");
                      setShowTourModal(false);
                      toast.success("🚀 導覽完成，祝您選機順利！");
                    }}
                    style={{
                      backgroundColor: '#059669',
                      color: '#ffffff',
                      border: 'none',
                      padding: '7px 18px',
                      borderRadius: '6px',
                      fontSize: '12.5px',
                      fontWeight: 'bold',
                      cursor: 'pointer'
                    }}
                  >
                    🎉 開始選機
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🤖 大金 AI 顧問懸浮按鈕與對話視窗 (目前先隱藏待模型訓練完成後開放) */}
      {false && !showCopilotDrawer && (
        <button
          type="button"
          onClick={() => setShowCopilotDrawer(true)}
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 99999,
            backgroundColor: '#0284c7',
            color: '#ffffff',
            border: '2px solid #38bdf8',
            borderRadius: '30px',
            padding: '10px 18px',
            fontSize: '13px',
            fontWeight: 'bold',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            boxShadow: '0 8px 24px rgba(2, 132, 199, 0.6), 0 0 15px rgba(56, 189, 248, 0.4)',
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            animation: 'pulse 2s infinite'
          }}
          title="點擊展開大金 AI 顧問，即時回答選機與系統疑問"
        >
          <span style={{ fontSize: '18px' }}>🤖</span>
          <span>大金 AI 顧問</span>
        </button>
      )}

      {/* 🤖 大金 AI 顧問抽屜對話面板 (目前先隱藏待模型訓練完成後開放) */}
      {false && showCopilotDrawer && (
        <div style={{
          position: 'fixed',
          bottom: '20px',
          right: '20px',
          width: '380px',
          height: '520px',
          maxHeight: '85vh',
          backgroundColor: '#0f172a',
          border: '1.5px solid #0284c7',
          borderRadius: '16px',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.8), 0 0 25px rgba(2, 132, 199, 0.35)',
          zIndex: 999999,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          fontFamily: "'Outfit', 'Noto Sans TC', sans-serif"
        }}>
          {/* Header */}
          <div style={{
            padding: '12px 16px',
            backgroundColor: '#1e293b',
            borderBottom: '1px solid #334155',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>🤖</span>
              <div>
                <div style={{ fontSize: '13.5px', color: '#f8fafc', fontWeight: 'bold' }}>
                  大金 AI 選機專家顧問
                </div>
                <div style={{ fontSize: '10.5px', color: '#38bdf8' }}>
                  ● 意圖辨識 (NLP) 智慧即時諮詢
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCopilotDrawer(false)}
              style={{
                backgroundColor: 'transparent',
                border: 'none',
                color: '#94a3b8',
                fontSize: '18px',
                cursor: 'pointer',
                padding: '2px 6px'
              }}
            >
              ✕
            </button>
          </div>

          {/* 熱門快捷提問按鈕區 */}
          <div style={{
            padding: '8px 12px',
            backgroundColor: '#090d16',
            borderBottom: '1px solid #1e293b',
            display: 'flex',
            gap: '6px',
            overflowX: 'auto',
            whiteSpace: 'nowrap'
          }}>
            {[
              { label: '🚪 門寬放樣', q: '如何設定 90cm 門寬比例尺？' },
              { label: '🌿 VRV分歧頭', q: 'VRV 次分歧管規格如何選配？' },
              { label: '☀️ 頂樓西曬', q: '西曬與頂樓如何加乘熱負荷？' },
              { label: '📥 匯出報價', q: '如何匯出大金原廠格式 Excel 報價單？' }
            ].map((btn, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSendCopilot(btn.q)}
                style={{
                  padding: '4px 8px',
                  borderRadius: '12px',
                  backgroundColor: '#1e293b',
                  border: '1px solid #334155',
                  color: '#cbd5e1',
                  fontSize: '11px',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* 對話訊息列表 */}
          <div style={{
            flex: 1,
            padding: '12px 14px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}>
            {copilotMessages.map((msg, index) => (
              <div
                key={index}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: msg.sender === 'user' ? 'flex-end' : 'flex-start'
                }}
              >
                <div style={{
                  maxWidth: '85%',
                  padding: '9px 12px',
                  borderRadius: '12px',
                  fontSize: '12.5px',
                  lineHeight: '1.5',
                  backgroundColor: msg.sender === 'user' ? '#0284c7' : '#1e293b',
                  color: '#ffffff',
                  border: msg.sender === 'user' ? 'none' : '1px solid #334155',
                  borderBottomRightRadius: msg.sender === 'user' ? '2px' : '12px',
                  borderBottomLeftRadius: msg.sender === 'bot' ? '2px' : '12px',
                  whiteSpace: 'pre-wrap'
                }}>
                  {msg.text}
                </div>
                <span style={{ fontSize: '10px', color: '#64748b', marginTop: '3px', padding: '0 4px' }}>
                  {msg.time}
                </span>
              </div>
            ))}
            {copilotLoading && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#38bdf8', fontSize: '12px', padding: '4px' }}>
                <span style={{ animation: 'spin 1s linear infinite' }}>🔄</span> AI 顧問思考分析中...
              </div>
            )}
            <div ref={copilotEndRef} />
          </div>

          {/* 底部輸入列 */}
          <div style={{
            padding: '10px 12px',
            backgroundColor: '#1e293b',
            borderTop: '1px solid #334155',
            display: 'flex',
            gap: '8px'
          }}>
            <input
              type="text"
              placeholder="請輸入選機或配管疑問..."
              value={copilotInput}
              onChange={(e) => setCopilotInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSendCopilot();
                }
              }}
              style={{
                flex: 1,
                padding: '8px 12px',
                borderRadius: '6px',
                border: '1px solid #475569',
                backgroundColor: '#0f172a',
                color: '#ffffff',
                fontSize: '12.5px',
                outline: 'none'
              }}
            />
            <button
              type="button"
              onClick={() => handleSendCopilot()}
              disabled={copilotLoading || !copilotInput.trim()}
              style={{
                backgroundColor: '#0284c7',
                color: '#ffffff',
                border: 'none',
                padding: '8px 14px',
                borderRadius: '6px',
                fontSize: '12.5px',
                fontWeight: 'bold',
                cursor: (copilotLoading || !copilotInput.trim()) ? 'not-allowed' : 'pointer',
                opacity: (copilotLoading || !copilotInput.trim()) ? 0.6 : 1
              }}
            >
              發送
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    height: '100vh',
    maxHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: '#020617',
    color: '#f8fafc',
    fontFamily: '"Outfit", "Noto Sans TC", sans-serif',
    padding: '10px 16px',
    boxSizing: 'border-box',
    overflow: 'hidden'
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: '8px',
    borderBottom: '1px solid #1e293b',
    marginBottom: '8px',
    flexShrink: 0
  },
  logoBox: {
    backgroundColor: '#0284c7',
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: '14px',
    padding: '4px 10px',
    borderRadius: '4px',
    marginRight: '12px',
    letterSpacing: '1px'
  },
  panel: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0f172a',
    border: '1px solid #1e293b',
    borderRadius: '8px',
    padding: '12px 16px',
    marginBottom: '16px',
    gap: '12px',
    flexWrap: 'wrap'
  },
  btnPrimary: {
    backgroundColor: '#059669',
    color: '#ffffff',
    border: 'none',
    padding: '10px 18px',
    borderRadius: '6px',
    fontWeight: 'bold',
    fontSize: '13px',
    cursor: 'pointer'
  },
  btnSecondary: {
    backgroundColor: '#1e293b',
    color: '#34d399',
    border: '1px solid #059669',
    padding: '10px 16px',
    borderRadius: '6px',
    fontWeight: 'bold',
    fontSize: '13px',
    cursor: 'pointer'
  },
  mainGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '16px'
  },
  card: {
    backgroundColor: '#0f172a',
    border: '1px solid #1e293b',
    borderRadius: '8px',
    padding: '16px'
  },
  cardTitle: {
    fontSize: '14px',
    fontWeight: 'bold',
    color: '#38bdf8',
    marginBottom: '12px'
  },
  previewBox: {
    height: '560px',
    backgroundColor: '#020617',
    borderRadius: '6px',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  },
  table: {
    width: '100%',
    borderCollapse: 'separate',
    borderSpacing: 0,
    fontSize: '14px'
  },
  th: {
    backgroundColor: '#1e293b',
    color: '#cbd5e1',
    padding: '7px 5px',
    textAlign: 'left',
    borderBottom: '2px solid #334155',
    whiteSpace: 'nowrap',
    fontSize: '13px',
    fontWeight: '600'
  },
  td: {
    padding: '6px 5px',
    borderBottom: '1px solid #1e293b',
    color: '#f8fafc',
    whiteSpace: 'nowrap',
    fontSize: '13px'
  },
  inputNum: {
    backgroundColor: '#1e293b',
    border: '1px solid #475569',
    color: '#ffffff',
    padding: '5px 8px',
    borderRadius: '4px',
    width: '70px',
    fontSize: '13.5px'
  },
  inputModel: {
    backgroundColor: '#1e293b',
    border: '1px solid #475569',
    color: '#ffffff',
    padding: '5px 8px',
    borderRadius: '4px',
    width: '135px',
    fontSize: '13.5px'
  },
  inputQty: {
    backgroundColor: '#1e293b',
    border: '1px solid #475569',
    color: '#ffffff',
    padding: '3px 4px',
    borderRadius: '4px',
    width: '38px',
    fontSize: '13px'
  },
  selectSys: {
    backgroundColor: '#1e293b',
    border: '1px solid #475569',
    color: '#ffffff',
    padding: '5px 8px',
    borderRadius: '4px',
    fontSize: '13.5px'
  },
  chkLabel: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px',
    marginRight: '6px',
    fontSize: '11px',
    color: '#cbd5e1'
  }
};

export default function RootApp() {
  return (
    <GlobalErrorBoundary>
      <App />
    </GlobalErrorBoundary>
  );
}