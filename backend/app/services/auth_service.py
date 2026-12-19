import os
import io
import re
import sqlite3
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any, List
from dotenv import load_dotenv
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
load_dotenv(os.path.join(BASE_DIR, "config.env"))

DB_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DB_DIR, "auth.db")

ALLOWED_EMAIL_DOMAIN = "@hotaidev.com.tw"
ADMIN_DEFAULT_PASSWORD = os.getenv("ADMIN_PASSWORD", "$0168daikin2026")
TW_TZ = timezone(timedelta(hours=8))


def _now_tw() -> datetime:
    return datetime.now(TW_TZ)


def _now_tw_str() -> str:
    return _now_tw().strftime("%Y-%m-%d %H:%M:%S")


class _PgCursorWrapper:
    """讓 psycopg2 cursor 相容 SQLite 的 ? 佔位符與 dict-like 欄位存取"""
    def __init__(self, cur):
        self._cur = cur

    def execute(self, sql: str, params=()):
        pg_sql = sql.replace("?", "%s")
        return self._cur.execute(pg_sql, params or ())

    def fetchone(self):
        return self._cur.fetchone()

    def fetchall(self):
        return self._cur.fetchall()


class _PgConnWrapper:
    def __init__(self, conn):
        self._conn = conn

    def cursor(self):
        import psycopg2.extras
        return _PgCursorWrapper(self._conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor))

    def commit(self):
        self._conn.commit()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type:
            self._conn.rollback()
        else:
            self._conn.commit()
        self._conn.close()


class AuthService:
    _instance = None

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def __init__(self):
        self.database_url = os.getenv("DATABASE_URL", "").strip()
        if self.database_url.startswith("postgres://"):
            self.database_url = "postgresql://" + self.database_url[len("postgres://"):]
        self.use_postgres = bool(self.database_url)
        if not self.use_postgres:
            os.makedirs(DB_DIR, exist_ok=True)
        self._init_db()

    def _get_connection(self):
        if self.use_postgres:
            import psycopg2
            return _PgConnWrapper(psycopg2.connect(self.database_url))
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        return conn

    def _hash_password(self, password: str, salt: str) -> str:
        return hashlib.sha256((salt + password + "DAIKIN_SECRET_PEPPER_2026").encode("utf-8")).hexdigest()

    def _ensure_column(self, cursor, table: str, col_name: str, col_def: str):
        if self.use_postgres:
            cursor.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col_name} {col_def}")
        else:
            cursor.execute(f"PRAGMA table_info({table})")
            cols = [col["name"] if isinstance(col, sqlite3.Row) else col[1] for col in cursor.fetchall()]
            if col_name not in cols:
                cursor.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}")

    def _init_db(self):
        pk_def = "SERIAL PRIMARY KEY" if self.use_postgres else "INTEGER PRIMARY KEY AUTOINCREMENT"
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(f"""
                CREATE TABLE IF NOT EXISTS users (
                    id {pk_def},
                    username TEXT UNIQUE NOT NULL,
                    email TEXT,
                    password_hash TEXT NOT NULL,
                    salt TEXT NOT NULL,
                    display_name TEXT NOT NULL,
                    department TEXT NOT NULL DEFAULT '',
                    role TEXT NOT NULL DEFAULT 'engineer',
                    status TEXT NOT NULL DEFAULT 'approved',
                    is_active INTEGER NOT NULL DEFAULT 1,
                    reviewed_at TEXT DEFAULT '',
                    last_login_at TEXT DEFAULT '',
                    created_at TEXT NOT NULL
                )
            """)
            for col_name, col_def in [
                ("email", "TEXT"),
                ("department", "TEXT DEFAULT ''"),
                ("status", "TEXT DEFAULT 'approved'"),
                ("reviewed_at", "TEXT DEFAULT ''"),
                ("last_login_at", "TEXT DEFAULT ''"),
            ]:
                self._ensure_column(cursor, "users", col_name, col_def)

            cursor.execute(f"""
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id {pk_def},
                    username TEXT NOT NULL,
                    email TEXT,
                    display_name TEXT NOT NULL,
                    department TEXT DEFAULT '',
                    action TEXT NOT NULL,
                    ip_address TEXT NOT NULL,
                    user_agent TEXT NOT NULL,
                    details TEXT,
                    timestamp TEXT NOT NULL
                )
            """)
            self._ensure_column(cursor, "audit_logs", "email", "TEXT")
            self._ensure_column(cursor, "audit_logs", "department", "TEXT DEFAULT ''")

            cursor.execute(f"""
                CREATE TABLE IF NOT EXISTS download_logs (
                    id {pk_def},
                    email TEXT NOT NULL,
                    display_name TEXT NOT NULL,
                    department TEXT DEFAULT '',
                    case_name TEXT NOT NULL,
                    building_type TEXT NOT NULL,
                    systems TEXT DEFAULT '',
                    series_list TEXT DEFAULT '',
                    indoor_summary TEXT DEFAULT '',
                    indoor_total INTEGER DEFAULT 0,
                    outdoor_summary TEXT DEFAULT '',
                    outdoor_total INTEGER DEFAULT 0,
                    controller_summary TEXT DEFAULT '',
                    controller_total INTEGER DEFAULT 0,
                    hrv_summary TEXT DEFAULT '',
                    hrv_total INTEGER DEFAULT 0,
                    equipment_json TEXT DEFAULT '',
                    filename TEXT DEFAULT '',
                    equipment_summary TEXT DEFAULT '',
                    ip_address TEXT DEFAULT '',
                    timestamp TEXT NOT NULL
                )
            """)
            for col_name, col_def in [
                ("systems", "TEXT DEFAULT ''"),
                ("series_list", "TEXT DEFAULT ''"),
                ("indoor_summary", "TEXT DEFAULT ''"),
                ("indoor_total", "INTEGER DEFAULT 0"),
                ("outdoor_summary", "TEXT DEFAULT ''"),
                ("outdoor_total", "INTEGER DEFAULT 0"),
                ("controller_summary", "TEXT DEFAULT ''"),
                ("controller_total", "INTEGER DEFAULT 0"),
                ("hrv_summary", "TEXT DEFAULT ''"),
                ("hrv_total", "INTEGER DEFAULT 0"),
                ("equipment_json", "TEXT DEFAULT ''"),
            ]:
                self._ensure_column(cursor, "download_logs", col_name, col_def)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    username TEXT NOT NULL,
                    role TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
            """)

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS password_reset_codes (
                    email TEXT PRIMARY KEY,
                    code_hash TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    attempts INTEGER DEFAULT 0,
                    created_at TEXT NOT NULL
                )
            """)

            # 預設系統管理員帳號（密碼：$0168daikin2026）
            default_users = [
                ("flittlefrog06018@gmail.com", "flittlefrog06018@gmail.com", ADMIN_DEFAULT_PASSWORD, "系統管理員", "設計支援部", "admin"),
                ("admin", "admin@daikin.com.tw", ADMIN_DEFAULT_PASSWORD, "系統管理員", "設計支援部", "admin"),
            ]
            now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")

            for u, em, p, name, dept, role in default_users:
                cursor.execute("SELECT id FROM users WHERE username = ? OR email = ?", (u, em))
                row = cursor.fetchone()
                salt = secrets.token_hex(8)
                pwd_hash = self._hash_password(p, salt)
                if not row:
                    cursor.execute(
                        """INSERT INTO users
                           (username, email, password_hash, salt, display_name, department, role, status, is_active, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', 1, ?)""",
                        (u, em, pwd_hash, salt, name, dept, role, now_str)
                    )
                else:
                    cursor.execute(
                        "UPDATE users SET email = ?, department = ?, password_hash = ?, salt = ?, status = 'approved', is_active = 1 WHERE id = ?",
                        (em, dept, pwd_hash, salt, row["id"])
                    )

            conn.commit()

    def register_user(
        self,
        email: str,
        display_name: str,
        department: str,
        password: str = "",
        role: str = "engineer",
        ip: str = "",
        user_agent: str = "",
    ) -> Dict[str, Any]:
        email_clean = (email or "").strip().lower()
        name_clean = (display_name or "").strip()
        dept_clean = (department or "").strip()

        if not email_clean or not email_clean.endswith(ALLOWED_EMAIL_DOMAIN):
            return {"success": False, "message": f"僅限使用 {ALLOWED_EMAIL_DOMAIN} 公司信箱申請！"}
        if not name_clean:
            return {"success": False, "message": "請填寫申請人姓名"}
        if not dept_clean:
            return {"success": False, "message": "請選擇所屬單位"}

        now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT id, status FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(COALESCE(email, '')) = LOWER(?)",
                (email_clean, email_clean)
            )
            existing = cursor.fetchone()
            if existing:
                st = existing["status"]
                if st == "pending":
                    return {"success": False, "code": "PENDING", "message": "您的帳號正在審核中，請靜待管理者透過 Email 核准。"}
                if st == "approved_wait_pw":
                    return {"success": False, "code": "NEED_SET_PASSWORD", "message": "您的帳號已通過審核！請直接於登入頁設定新密碼開通。"}
                if st == "approved":
                    return {"success": False, "code": "APPROVED", "message": "此 Email 已開通使用，請直接輸入密碼登入。"}
                # 若先前被拒絕，允許重新提出申請
                temp_pw = password or secrets.token_hex(12)
                salt = secrets.token_hex(8)
                pwd_hash = self._hash_password(temp_pw, salt)
                cursor.execute(
                    """UPDATE users
                       SET password_hash = ?, salt = ?, display_name = ?, department = ?, status = 'pending', is_active = 0, created_at = ?
                       WHERE id = ?""",
                    (pwd_hash, salt, name_clean, dept_clean, now_str, existing["id"])
                )
            else:
                temp_pw = password or secrets.token_hex(12)
                salt = secrets.token_hex(8)
                pwd_hash = self._hash_password(temp_pw, salt)
                cursor.execute(
                    """INSERT INTO users
                       (username, email, password_hash, salt, display_name, department, role, status, is_active, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)""",
                    (email_clean, email_clean, pwd_hash, salt, name_clean, dept_clean, role or "engineer", now_str)
                )

            cursor.execute(
                """INSERT INTO audit_logs
                   (username, email, display_name, department, action, ip_address, user_agent, details, timestamp)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (email_clean, email_clean, name_clean, dept_clean, "USER_APPLY", ip, user_agent, f"單位：{dept_clean}，等待管理者 Gmail 核准", now_str)
            )
            conn.commit()

        from app.services.email_service import send_admin_approval_email
        mail_res = send_admin_approval_email(email_clean, name_clean, dept_clean, now_str)

        return {
            "success": True,
            "code": "PENDING",
            "email_sent": mail_res.get("sent", False),
            "approve_url_preview": None if mail_res.get("sent") else mail_res.get("approve_url"),
            "message": "帳號申請已送出！目前狀態為【審核中】，管理者將透過 Gmail 進行核通。"
        }

    def check_user_status(self, email: str) -> Dict[str, Any]:
        email_clean = (email or "").strip().lower()
        if not email_clean:
            return {"exists": False, "status": "none", "message": "請輸入 Email"}
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT id, email, display_name, department, status, is_active FROM users WHERE LOWER(username) = ? OR LOWER(COALESCE(email, '')) = ?",
                (email_clean, email_clean)
            )
            row = cursor.fetchone()
            if not row:
                return {"exists": False, "status": "not_found", "message": "查無此帳號，請先提出申請"}
            return {
                "exists": True,
                "status": row["status"],
                "email": row["email"],
                "display_name": row["display_name"],
                "department": row["department"] or ""
            }

    def set_new_password(self, email: str, new_password: str, ip: str = "", user_agent: str = "") -> Dict[str, Any]:
        email_clean = (email or "").strip().lower()
        pw = new_password or ""
        if not email_clean or len(pw) < 8:
            return {"success": False, "message": "新密碼長度至少需 8 個字元"}
        if not re.search(r"[A-Z]", pw) or not re.search(r"[a-z]", pw) or not re.search(r"[0-9]", pw) or not re.search(r"[^A-Za-z0-9]", pw):
            return {"success": False, "message": "新密碼須同時包含：英文大寫、英文小寫、數字及特殊符號"}

        now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(COALESCE(email, '')) = ?",
                (email_clean, email_clean)
            )
            user = cursor.fetchone()
            if not user:
                return {"success": False, "message": "查無此 Email 帳號"}
            if user["status"] not in ("approved_wait_pw", "approved"):
                if user["status"] == "pending":
                    return {"success": False, "code": "PENDING", "message": "您的帳號尚在審核中，請待管理者核通後再設定密碼"}
                return {"success": False, "message": "此帳號目前無法設定密碼"}

            salt = secrets.token_hex(8)
            pwd_hash = self._hash_password(new_password, salt)
            cursor.execute(
                "UPDATE users SET password_hash = ?, salt = ?, status = 'approved', is_active = 1, last_login_at = ? WHERE id = ?",
                (pwd_hash, salt, now_str, user["id"])
            )

            token = secrets.token_urlsafe(32)
            expires_at = (_now_tw() + timedelta(days=7)).strftime("%Y-%m-%d %H:%M:%S")
            cursor.execute(
                "INSERT INTO sessions (token, username, role, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
                (token, user["username"], user["role"], expires_at, now_str)
            )
            user_email = user["email"] or user["username"]
            cursor.execute(
                """INSERT INTO audit_logs
                   (username, email, display_name, department, action, ip_address, user_agent, details, timestamp)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (user_email, user_email, user["display_name"], user["department"] or "", "SET_PASSWORD_AND_LOGIN", ip, user_agent, "設定新密碼並完成開通登入", now_str)
            )
            conn.commit()

            return {
                "success": True,
                "token": token,
                "user": {
                    "username": user["username"],
                    "email": user_email,
                    "display_name": user["display_name"],
                    "department": user["department"] or "",
                    "role": user["role"]
                },
                "message": "🎉 新密碼設定完成，已開通並登入系統！"
            }

    def request_password_reset(self, email: str, ip: str = "", user_agent: str = "") -> Dict[str, Any]:
        """忘記密碼：產生 6 位數驗證碼並寄送至已開通帳號的信箱（15 分鐘有效）"""
        from app.services.email_service import send_password_reset_email
        email_clean = (email or "").strip().lower()
        if not email_clean:
            return {"success": False, "message": "請輸入您的公司 Email"}

        now_dt = _now_tw()
        now_str = now_dt.strftime("%Y-%m-%d %H:%M:%S")
        expires_str = (now_dt + timedelta(minutes=15)).strftime("%Y-%m-%d %H:%M:%S")

        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(COALESCE(email, '')) = ?",
                (email_clean, email_clean)
            )
            user = cursor.fetchone()
            if not user:
                return {"success": False, "message": "查無此 Email 帳號，請確認輸入是否正確或先提出申請"}
            if user["role"] == "admin":
                return {"success": False, "message": "系統管理員帳號不支援前台自助重設，請由管理者後台處理"}
            if user["status"] == "pending":
                return {"success": False, "message": "此帳號尚在審核中，通過核准後即可直接設定新密碼"}
            if user["status"] == "approved_wait_pw":
                return {"success": False, "code": "NEED_SET_PASSWORD", "message": "此帳號已通過審核，請直接返回登入頁輸入 Email 設定新密碼"}
            if user["status"] != "approved":
                return {"success": False, "message": "此帳號目前為停用或已拒絕狀態，無法重設密碼"}

            target_email = (user["email"] or user["username"]).strip().lower()
            reset_code = f"{secrets.randbelow(900000) + 100000}"
            code_hash = hashlib.sha256(f"{target_email}:{reset_code}:DAIKIN_RESET_2026".encode("utf-8")).hexdigest()

            cursor.execute("DELETE FROM password_reset_codes WHERE LOWER(email) = ?", (target_email,))
            cursor.execute(
                "INSERT INTO password_reset_codes (email, code_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, 0, ?)",
                (target_email, code_hash, expires_str, now_str)
            )
            cursor.execute(
                """INSERT INTO audit_logs
                   (username, email, display_name, department, action, ip_address, user_agent, details, timestamp)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (target_email, target_email, user["display_name"], user["department"] or "", "REQUEST_PASSWORD_RESET", ip, user_agent, "申請忘記密碼驗證碼", now_str)
            )
            conn.commit()

        mail_res = send_password_reset_email(target_email, user["display_name"], reset_code)
        msg = f"📧 已寄出 6 位數驗證碼至 {target_email}（15 分鐘內有效），請至信箱查收！"
        if not mail_res.get("sent"):
            msg = f"已產生 6 位數驗證碼（本機未設定寄信服務，請於後端終端機查看驗證碼）。"
        return {"success": True, "email": target_email, "message": msg}

    def reset_password_with_code(self, email: str, code: str, new_password: str, ip: str = "", user_agent: str = "") -> Dict[str, Any]:
        """驗證 6 位數驗證碼並重設為 8 位強密碼"""
        email_clean = (email or "").strip().lower()
        code_clean = (code or "").strip()
        pw = new_password or ""

        if not email_clean or not code_clean:
            return {"success": False, "message": "請輸入 Email 與 6 位數驗證碼"}
        if len(pw) < 8:
            return {"success": False, "message": "新密碼長度至少需 8 個字元"}
        if not re.search(r"[A-Z]", pw) or not re.search(r"[a-z]", pw) or not re.search(r"[0-9]", pw) or not re.search(r"[^A-Za-z0-9]", pw):
            return {"success": False, "message": "新密碼須同時包含：英文大寫、英文小寫、數字及特殊符號"}

        now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM password_reset_codes WHERE LOWER(email) = ?", (email_clean,))
            rec = cursor.fetchone()
            if not rec:
                return {"success": False, "message": "尚未申請驗證碼或驗證碼已失效，請重新寄送"}
            if now_str > rec["expires_at"]:
                cursor.execute("DELETE FROM password_reset_codes WHERE LOWER(email) = ?", (email_clean,))
                conn.commit()
                return {"success": False, "message": "驗證碼已過期（超過 15 分鐘），請重新寄送"}
            if int(rec["attempts"] or 0) >= 5:
                cursor.execute("DELETE FROM password_reset_codes WHERE LOWER(email) = ?", (email_clean,))
                conn.commit()
                return {"success": False, "message": "驗證碼錯誤次數過多，請重新寄送新驗證碼"}

            expected_hash = hashlib.sha256(f"{email_clean}:{code_clean}:DAIKIN_RESET_2026".encode("utf-8")).hexdigest()
            if not secrets.compare_digest(expected_hash, rec["code_hash"]):
                new_attempts = int(rec["attempts"] or 0) + 1
                cursor.execute("UPDATE password_reset_codes SET attempts = ? WHERE LOWER(email) = ?", (new_attempts, email_clean))
                conn.commit()
                remain = max(0, 5 - new_attempts)
                return {"success": False, "message": f"驗證碼錯誤（剩餘 {remain} 次嘗試機會）"}

            cursor.execute(
                "SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(COALESCE(email, '')) = ?",
                (email_clean, email_clean)
            )
            user = cursor.fetchone()
            if not user:
                return {"success": False, "message": "查無此 Email 帳號"}

            salt = secrets.token_hex(8)
            pwd_hash = self._hash_password(pw, salt)
            cursor.execute(
                "UPDATE users SET password_hash = ?, salt = ?, status = 'approved', is_active = 1 WHERE id = ?",
                (pwd_hash, salt, user["id"])
            )
            cursor.execute("DELETE FROM password_reset_codes WHERE LOWER(email) = ?", (email_clean,))
            cursor.execute("DELETE FROM sessions WHERE LOWER(username) = ?", (str(user["username"]).lower(),))
            user_email = user["email"] or user["username"]
            cursor.execute(
                """INSERT INTO audit_logs
                   (username, email, display_name, department, action, ip_address, user_agent, details, timestamp)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (user_email, user_email, user["display_name"], user["department"] or "", "RESET_PASSWORD", ip, user_agent, "透過忘記密碼驗證碼重設密碼", now_str)
            )
            conn.commit()

        return {"success": True, "email": user_email, "message": "🎉 密碼已成功重設！請使用新密碼登入系統。"}

    def get_pending_users(self) -> List[Dict[str, Any]]:
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT id, username, COALESCE(email, username) as email, display_name, department, role, status, is_active, created_at
                FROM users
                WHERE status IN ('pending', 'approved_wait_pw') OR is_active = 0
                ORDER BY id DESC
            """)
            return [dict(r) for r in cursor.fetchall()]

    def approve_user(self, identifier_or_id: Any, action: str, admin_name: str, ip: str = "", user_agent: str = "", wait_new_password: bool = True) -> Dict[str, Any]:
        now_str = _now_tw_str()
        with self._get_connection() as conn:
            cursor = conn.cursor()
            ident_str = str(identifier_or_id).strip()
            if isinstance(identifier_or_id, int) or ident_str.isdigit():
                cursor.execute(
                    "SELECT id, username, email, display_name, department, role FROM users WHERE id = ?",
                    (int(ident_str),)
                )
            else:
                cursor.execute(
                    "SELECT id, username, email, display_name, department, role FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(COALESCE(email, '')) = LOWER(?)",
                    (ident_str, ident_str)
                )
            target_user = cursor.fetchone()
            if not target_user:
                return {"success": False, "message": "查無此待審核使用者"}

            user_email = target_user["email"] or target_user["username"]
            dept = target_user["department"] or ""
            if action == "approve":
                new_status = "approved_wait_pw" if wait_new_password else "approved"
                active_flag = 0 if wait_new_password else 1
                cursor.execute(
                    "UPDATE users SET is_active = ?, status = ?, reviewed_at = ? WHERE id = ?",
                    (active_flag, new_status, now_str, target_user["id"])
                )
                cursor.execute(
                    """INSERT INTO audit_logs
                       (username, email, display_name, department, action, ip_address, user_agent, details, timestamp)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (user_email, user_email, target_user["display_name"], dept, "USER_APPROVED", ip, user_agent, f"管理者 {admin_name} 已通過核准（待設定新密碼）", now_str)
                )
                conn.commit()
                from app.services.email_service import send_applicant_approved_email
                send_applicant_approved_email(user_email, target_user["display_name"])
                return {
                    "success": True,
                    "applicant_name": target_user["display_name"],
                    "applicant_email": user_email,
                    "department": dept,
                    "message": f"已通過核准：{target_user['display_name']}（{user_email}），申請人可立即設定新密碼開通。"
                }
            else:
                cursor.execute(
                    "UPDATE users SET is_active = 0, status = 'rejected', reviewed_at = ? WHERE id = ?",
                    (now_str, target_user["id"])
                )
                cursor.execute(
                    """INSERT INTO audit_logs
                       (username, email, display_name, department, action, ip_address, user_agent, details, timestamp)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (user_email, user_email, target_user["display_name"], dept, "USER_REJECTED", ip, user_agent, f"管理者 {admin_name} 已拒絕此帳號申請", now_str)
                )
                conn.commit()
                return {
                    "success": True,
                    "applicant_name": target_user["display_name"],
                    "applicant_email": user_email,
                    "department": dept,
                    "message": f"已拒絕帳號申請：{target_user['display_name']}（{user_email}）"
                }

    def login(self, identifier: str, password: str, ip: str, user_agent: str) -> Dict[str, Any]:
        identifier = (identifier or "").strip()
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT * FROM users
                WHERE LOWER(username) = LOWER(?) OR LOWER(COALESCE(email, '')) = LOWER(?)
            """, (identifier, identifier))
            user = cursor.fetchone()
            now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")

            if not user:
                cursor.execute(
                    "INSERT INTO audit_logs (username, email, display_name, department, action, ip_address, user_agent, details, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (identifier or "未知Email", identifier or "未知Email", "未知人員", "", "LOGIN_FAILED", ip, user_agent, "帳號不存在", now_str)
                )
                conn.commit()
                return {"success": False, "code": "NOT_FOUND", "message": "查無此 Email，請確認或先申請帳號"}

            user_email = user["email"] or user["username"]
            dept = user["department"] or ""
            user_status = user["status"] if "status" in user.keys() else ("approved" if user["is_active"] == 1 else "pending")

            # 先檢查審核狀態
            if user_status == "pending":
                cursor.execute(
                    "INSERT INTO audit_logs (username, email, display_name, department, action, ip_address, user_agent, details, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (user_email, user_email, user["display_name"], dept, "LOGIN_BLOCKED", ip, user_agent, "審核中攔截", now_str)
                )
                conn.commit()
                return {
                    "success": False,
                    "code": "PENDING",
                    "message": "審核中：您的帳號申請正在等待管理者透過 Gmail 核通，通過後方可設定密碼登入。"
                }

            if user_status == "approved_wait_pw":
                return {
                    "success": False,
                    "code": "NEED_SET_PASSWORD",
                    "email": user_email,
                    "display_name": user["display_name"],
                    "message": "您的帳號已通過審核！請先設定您的新密碼即可開通使用。"
                }

            if user_status == "rejected":
                return {
                    "success": False,
                    "code": "REJECTED",
                    "message": "❌ 您的帳號申請已被管理者拒絕。如有疑問請聯繫系統管理員。"
                }

            # 驗證密碼
            expected_hash = self._hash_password(password, user["salt"])
            if user["password_hash"] != expected_hash:
                cursor.execute(
                    "INSERT INTO audit_logs (username, email, display_name, department, action, ip_address, user_agent, details, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (user_email, user_email, user["display_name"], dept, "LOGIN_FAILED", ip, user_agent, "密碼錯誤", now_str)
                )
                conn.commit()
                return {"success": False, "code": "WRONG_PASSWORD", "message": "密碼錯誤，請確認後重試"}

            token = secrets.token_urlsafe(32)
            expires_at = (_now_tw() + timedelta(days=7)).strftime("%Y-%m-%d %H:%M:%S")
            cursor.execute(
                "INSERT INTO sessions (token, username, role, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
                (token, user["username"], user["role"], expires_at, now_str)
            )
            cursor.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now_str, user["id"]))
            cursor.execute(
                "INSERT INTO audit_logs (username, email, display_name, department, action, ip_address, user_agent, details, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (user_email, user_email, user["display_name"], dept, "LOGIN_SUCCESS", ip, user_agent, f"登入成功 ({dept})", now_str)
            )
            conn.commit()

            return {
                "success": True,
                "token": token,
                "user": {
                    "username": user["username"],
                    "email": user_email,
                    "display_name": user["display_name"],
                    "department": dept,
                    "role": user["role"]
                }
            }

    def verify_token(self, token: str) -> Optional[Dict[str, Any]]:
        if not token:
            return None
        with self._get_connection() as conn:
            cursor = conn.cursor()
            now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")
            cursor.execute("""
                SELECT s.token, s.username, s.role, u.display_name, u.department, COALESCE(u.email, u.username) as email, s.expires_at
                FROM sessions s
                JOIN users u ON s.username = u.username
                WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1
            """, (token, now_str))
            row = cursor.fetchone()
            if row:
                return {
                    "token": row["token"],
                    "username": row["username"],
                    "email": row["email"],
                    "display_name": row["display_name"],
                    "department": row["department"] or "",
                    "role": row["role"]
                }
        return None

    def logout(self, token: str, ip: str = "", user_agent: str = ""):
        if not token:
            return
        user_info = self.verify_token(token)
        now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("DELETE FROM sessions WHERE token = ?", (token,))
            if user_info:
                user_email = user_info.get("email") or user_info.get("username")
                cursor.execute(
                    "INSERT INTO audit_logs (username, email, display_name, department, action, ip_address, user_agent, details, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (user_email, user_email, user_info["display_name"], user_info.get("department", ""), "LOGOUT", ip, user_agent, "主動登出", now_str)
                )
            conn.commit()

    def log_action(self, username: str, display_name: str, action: str, ip: str, user_agent: str, details: str = "", email: str = "", department: str = ""):
        now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")
        log_email = email or username or "未知Email"
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "INSERT INTO audit_logs (username, email, display_name, department, action, ip_address, user_agent, details, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (log_email, log_email, display_name or "未具名", department or "", action, ip, user_agent, details, now_str)
            )
            conn.commit()

    def log_download(
        self,
        email: str,
        display_name: str,
        department: str,
        case_name: str,
        building_type: str,
        filename: str = "",
        equipment_summary: str = "",
        systems: str = "",
        series_list: str = "",
        indoor_summary: str = "",
        indoor_total: int = 0,
        outdoor_summary: str = "",
        outdoor_total: int = 0,
        controller_summary: str = "",
        controller_total: int = 0,
        hrv_summary: str = "",
        hrv_total: int = 0,
        equipment_json: str = "",
        ip_address: str = "",
        user_agent: str = "",
    ) -> Dict[str, Any]:
        now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """INSERT INTO download_logs
                   (email, display_name, department, case_name, building_type,
                    systems, series_list, indoor_summary, indoor_total,
                    outdoor_summary, outdoor_total, controller_summary, controller_total,
                    hrv_summary, hrv_total, equipment_json,
                    filename, equipment_summary, ip_address, timestamp)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    email, display_name, department, case_name, building_type,
                    systems, series_list, indoor_summary, int(indoor_total or 0),
                    outdoor_summary, int(outdoor_total or 0), controller_summary, int(controller_total or 0),
                    hrv_summary, int(hrv_total or 0), equipment_json,
                    filename, equipment_summary, ip_address, now_str
                )
            )
            cursor.execute(
                """INSERT INTO audit_logs
                   (username, email, display_name, department, action, ip_address, user_agent, details, timestamp)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    email, email, display_name, department, "EXPORT_EXCEL", ip_address, user_agent,
                    f"案名：{case_name}｜建物屬性：{building_type}｜系統：{systems}｜內機：{indoor_total}台｜外機：{outdoor_total}台｜控：{controller_total}｜全熱：{hrv_total}",
                    now_str
                )
            )
            conn.commit()
        return {"success": True, "timestamp": now_str}

    def get_download_logs(self, limit: int = 300) -> List[Dict[str, Any]]:
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM download_logs ORDER BY id DESC LIMIT ?", (limit,))
            return [dict(r) for r in cursor.fetchall()]

    def get_audit_logs(self, limit: int = 300) -> List[Dict[str, Any]]:
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT id, username, COALESCE(email, username) as email, display_name, department, action, ip_address, user_agent, details, timestamp
                FROM audit_logs
                ORDER BY id DESC
                LIMIT ?
            """, (limit,))
            return [dict(r) for r in cursor.fetchall()]

    def list_users(self) -> List[Dict[str, Any]]:
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT id, username, COALESCE(email, username) as email, display_name, department, role, status, is_active, reviewed_at, last_login_at, created_at
                FROM users
                ORDER BY id ASC
            """)
            return [dict(r) for r in cursor.fetchall()]

    def create_user(self, email_or_username: str, password: str, display_name: str, role: str, department: str = "") -> Dict[str, Any]:
        identifier = email_or_username.strip()
        if not identifier or not password:
            return {"success": False, "message": "Email 與密碼不能為空"}
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(COALESCE(email, '')) = LOWER(?)", (identifier, identifier))
            if cursor.fetchone():
                return {"success": False, "message": "此 Email / 帳號已存在"}
            salt = secrets.token_hex(8)
            pwd_hash = self._hash_password(password, salt)
            now_str = _now_tw().strftime("%Y-%m-%d %H:%M:%S")
            cursor.execute(
                "INSERT INTO users (username, email, password_hash, salt, display_name, department, role, status, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', 1, ?)",
                (identifier, identifier, pwd_hash, salt, display_name or identifier, department, role or "engineer", now_str)
            )
            conn.commit()
            return {"success": True, "message": f"成功建立帳號：{identifier}"}

    def export_admin_records_excel(self) -> bytes:
        """匯出含「帳號權限清冊」、「登入紀錄」、「下載紀錄」三個分頁的 Excel 報表"""
        wb = Workbook()
        header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
        header_font = Font(color="FFFFFF", bold=True, name="Microsoft JhengHei")

        def style_sheet(ws, headers, rows_data):
            ws.append(headers)
            for col_idx in range(1, len(headers) + 1):
                cell = ws.cell(row=1, column=col_idx)
                cell.fill = header_fill
                cell.font = header_font
                cell.alignment = Alignment(horizontal="center", vertical="center")
            for r in rows_data:
                ws.append(r)
            for col in ws.columns:
                max_len = max((len(str(c.value or "")) for c in col), default=10)
                ws.column_dimensions[col[0].column_letter].width = min(max_len * 1.4 + 4, 48)

        # 分頁1：帳號權限清冊
        ws_users = wb.active
        ws_users.title = "帳號權限清冊"
        status_map = {
            "pending": "審核中",
            "approved_wait_pw": "已核通(待設新密碼)",
            "approved": "已開通",
            "rejected": "已拒絕",
        }
        users = self.list_users()
        user_rows = [
            [
                u.get("created_at", ""),
                u.get("email", ""),
                u.get("display_name", ""),
                u.get("department", ""),
                status_map.get(u.get("status", ""), u.get("status", "")),
                u.get("reviewed_at", ""),
                u.get("last_login_at", ""),
            ]
            for u in users
        ]
        style_sheet(ws_users, ["申請時間", "Email", "申請人姓名", "單位", "目前狀態", "審核時間", "最後登入時間"], user_rows)

        # 分頁2：登入紀錄
        ws_login = wb.create_sheet("登入紀錄")
        logs = self.get_audit_logs(limit=1000)
        login_actions = {"LOGIN_SUCCESS", "LOGIN_FAILED", "LOGIN_BLOCKED", "SET_PASSWORD_AND_LOGIN", "USER_APPLY", "USER_APPROVED", "USER_REJECTED", "LOGOUT"}
        login_rows = [
            [
                l.get("id", ""),
                l.get("timestamp", ""),
                l.get("email", ""),
                l.get("display_name", ""),
                l.get("department", ""),
                l.get("action", ""),
                l.get("details", ""),
                l.get("ip_address", ""),
            ]
            for l in logs if l.get("action") in login_actions
        ]
        style_sheet(ws_login, ["紀錄ID", "時間", "Email", "姓名", "單位", "動作類型", "結果明細", "來源IP"], login_rows)

        # 分頁3：下載紀錄 (方案 B：單一總表含系統、系列別、內外機、控制元件與全熱明細)
        ws_dl = wb.create_sheet("下載紀錄")
        dls = self.get_download_logs(limit=1000)
        dl_rows = [
            [
                d.get("id", ""),
                d.get("timestamp", ""),
                d.get("email", ""),
                d.get("display_name", ""),
                d.get("department", ""),
                d.get("case_name", ""),
                d.get("building_type", ""),
                d.get("systems", "") or "-",
                d.get("series_list", "") or "-",
                d.get("indoor_summary", "") or d.get("equipment_summary", "") or "-",
                d.get("indoor_total", 0),
                d.get("outdoor_summary", "") or "-",
                d.get("outdoor_total", 0),
                d.get("controller_summary", "") or "-",
                d.get("controller_total", 0),
                d.get("hrv_summary", "") or "-",
                d.get("hrv_total", 0),
                d.get("filename", ""),
                d.get("ip_address", ""),
            ]
            for d in dls
        ]
        style_sheet(
            ws_dl,
            [
                "下載ID", "下載時間", "Email", "下載人姓名", "單位", "案名", "建物屬性",
                "選用系統", "選用系列別",
                "室內機明細 (型號×數量)", "室內機總台數",
                "室外機明細 (型號×數量)", "室外機總台數",
                "控制元件明細 (型號×數量)", "控制元件總數",
                "全熱交換器明細 (型號×數量)", "全熱總台數",
                "匯出檔名", "來源IP"
            ],
            dl_rows
        )

        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()
