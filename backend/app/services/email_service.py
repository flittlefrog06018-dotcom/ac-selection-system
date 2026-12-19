import os
import hmac
import hashlib
import smtplib
import threading
import requests
import urllib.parse
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
load_dotenv(os.path.join(BASE_DIR, "config.env"))


def _get_secret() -> str:
    return os.getenv("AUTH_SECRET_KEY", "DAIKIN_HOTAI_AUTH_2026_SECRET")


def generate_review_signature(email: str, action: str) -> str:
    payload = f"{email.lower()}:{action}"
    return hmac.new(_get_secret().encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()


def verify_review_signature(email: str, action: str, signature: str) -> bool:
    expected = generate_review_signature(email, action)
    return hmac.compare_digest(expected, signature or "")


def send_admin_approval_email(applicant_email: str, applicant_name: str, department: str, applied_at: str) -> dict:
    """寄送含綠色通過與紅色拒絕按鈕的審核信給管理者 Gmail"""
    admin_email = os.getenv("ADMIN_NOTIFY_EMAIL", "flittlefrog06018@gmail.com").strip()
    smtp_user = os.getenv("SMTP_USER", admin_email).strip()
    smtp_password = os.getenv("SMTP_APP_PASSWORD", "").replace(" ", "").strip()
    base_url = os.getenv("APP_BASE_URL", "http://localhost:8000").rstrip("/")

    sig_approve = generate_review_signature(applicant_email, "approve")
    sig_reject = generate_review_signature(applicant_email, "reject")

    q_email = urllib.parse.quote(applicant_email)
    approve_url = f"{base_url}/api/auth/email-review?email={q_email}&action=approve&sig={sig_approve}"
    reject_url = f"{base_url}/api/auth/email-review?email={q_email}&action=reject&sig={sig_reject}"

    subject = f"【大金空調選機系統】新帳號申請審核：{applicant_name}（{department}）"
    html_body = f"""
    <!DOCTYPE html>
    <html lang="zh-Hant">
    <body style="margin:0;padding:24px;background:#f1f5f9;font-family:'Microsoft JhengHei',sans-serif;color:#0f172a;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
        <div style="padding:20px 24px;background:#0f172a;color:#f8fafc;">
          <div style="font-size:18px;font-weight:bold;">🔐 大金空調選機系統 — 帳號開通審核通知</div>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">
            管理者您好，系統收到一筆新的帳號申請，請確認資料後點擊下方按鈕進行核准或拒絕：
          </p>
          <table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:24px;">
            <tr><td style="padding:10px 14px;color:#64748b;font-weight:bold;width:110px;border-bottom:1px dashed #e2e8f0;">申請人姓名</td><td style="padding:10px 14px;font-weight:bold;border-bottom:1px dashed #e2e8f0;">{applicant_name}</td></tr>
            <tr><td style="padding:10px 14px;color:#64748b;font-weight:bold;border-bottom:1px dashed #e2e8f0;">公司 Email</td><td style="padding:10px 14px;font-weight:bold;border-bottom:1px dashed #e2e8f0;">{applicant_email}</td></tr>
            <tr><td style="padding:10px 14px;color:#64748b;font-weight:bold;border-bottom:1px dashed #e2e8f0;">所屬單位</td><td style="padding:10px 14px;font-weight:bold;border-bottom:1px dashed #e2e8f0;">{department}</td></tr>
            <tr><td style="padding:10px 14px;color:#64748b;font-weight:bold;">申請時間</td><td style="padding:10px 14px;font-weight:bold;">{applied_at}</td></tr>
          </table>
          <table style="width:100%;border-collapse:separate;border-spacing:12px 0;">
            <tr>
              <td style="width:50%;text-align:center;">
                <a href="{approve_url}" style="display:block;padding:14px 16px;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;border-radius:8px;">
                  ✔ 通過核准
                </a>
              </td>
              <td style="width:50%;text-align:center;">
                <a href="{reject_url}" style="display:block;padding:14px 16px;background:#dc2626;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;border-radius:8px;">
                  ✖ 拒絕申請
                </a>
              </td>
            </tr>
          </table>
          <p style="margin:24px 0 0;font-size:12px;color:#94a3b8;line-height:1.5;">
            ※ 通過核准後，申請人即可在系統登入頁設定新密碼並開通使用。
          </p>
        </div>
      </div>
    </body>
    </html>
    """

    webhook_url = os.getenv("GMAIL_WEBHOOK_URL", "").strip()

    if not webhook_url and not smtp_password:
        print("\n" + "=" * 60, flush=True)
        print(f"⚠️ [GMAIL_WEBHOOK_URL 與 SMTP_APP_PASSWORD 均未設定] 未實際寄出 Gmail，但已產生審核連結：", flush=True)
        print(f"   申請人：{applicant_name} ({applicant_email}) / 單位：{department}", flush=True)
        print(f"   🟢 通過核准：{approve_url}", flush=True)
        print(f"   🔴 拒絕申請：{reject_url}", flush=True)
        print("=" * 60 + "\n", flush=True)
        return {"sent": False, "reason": "SMTP_APP_PASSWORD_NOT_SET", "approve_url": approve_url, "reject_url": reject_url}

    def _send_async():
        # 優先使用 Google Apps Script HTTPS Webhook (繞過 Render Free SMTP 587/465 封鎖)
        if webhook_url:
            try:
                resp = requests.post(
                    webhook_url,
                    json={"to": admin_email, "subject": subject, "htmlBody": html_body},
                    timeout=15
                )
                print(f"✅ [背景寄信-Webhook] status={resp.status_code} body={resp.text[:120]}", flush=True)
                return
            except Exception as e:
                print(f"❌ [背景寄信-Webhook] 失敗：{e}", flush=True)

        if not smtp_password:
            return
        try:
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = f"大金空調選機系統 <{smtp_user}>"
            msg["To"] = admin_email
            msg.attach(MIMEText(html_body, "html", "utf-8"))

            with smtplib.SMTP("smtp.gmail.com", 587, timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.login(smtp_user, smtp_password)
                server.sendmail(smtp_user, [admin_email], msg.as_string())

            print(f"✅ [背景寄信-SMTP] 已寄出審核信至 {admin_email}（申請人：{applicant_email}）", flush=True)
        except Exception as e:
            print(f"❌ [背景寄信-SMTP] 寄送 Gmail 審核信失敗：{e}", flush=True)

    threading.Thread(target=_send_async, daemon=True).start()
    return {"sent": True, "approve_url": approve_url, "reject_url": reject_url}


def send_applicant_approved_email(applicant_email: str, applicant_name: str) -> bool:
    """核通後背景寄信通知申請人可回系統設定新密碼"""
    webhook_url = os.getenv("GMAIL_WEBHOOK_URL", "").strip()
    smtp_user = os.getenv("SMTP_USER", "flittlefrog06018@gmail.com").strip()
    smtp_password = os.getenv("SMTP_APP_PASSWORD", "").replace(" ", "").strip()
    if not webhook_url and not smtp_password:
        return False

    subject = "【大金空調選機系統】您的帳號已審核通過，請設定新密碼開通"
    html = f"""
    <div style="font-family:'Microsoft JhengHei',sans-serif;padding:20px;color:#0f172a;">
      <h3>🎉 {applicant_name} 您好：</h3>
      <p>您的帳號（<b>{applicant_email}</b>）已通過管理者審核！</p>
      <p>請回到「大金空調選機系統」登入畫面輸入您的 Email，系統將引導您設定新密碼並立即開通使用。</p>
    </div>
    """

    def _send_notify():
        if webhook_url:
            try:
                requests.post(webhook_url, json={"to": applicant_email, "subject": subject, "htmlBody": html}, timeout=15)
                return
            except Exception as e:
                print(f"⚠️ [開通通知-Webhook] 失敗：{e}", flush=True)
        if not smtp_password:
            return
        try:
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = f"大金空調選機系統 <{smtp_user}>"
            msg["To"] = applicant_email
            msg.attach(MIMEText(html, "html", "utf-8"))
            with smtplib.SMTP("smtp.gmail.com", 587, timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.login(smtp_user, smtp_password)
                server.sendmail(smtp_user, [applicant_email], msg.as_string())
        except Exception as e:
            print(f"⚠️ 寄送開通通知給申請人失敗：{e}", flush=True)

    threading.Thread(target=_send_notify, daemon=True).start()
    return True


def send_password_reset_email(recipient_email: str, display_name: str, reset_code: str) -> dict:
    """寄送 6 位數忘記密碼驗證碼至使用者公司信箱（優先走 Google Apps Script Webhook，備援 SMTP）"""
    admin_email = os.getenv("ADMIN_NOTIFY_EMAIL", "flittlefrog06018@gmail.com").strip()
    smtp_user = os.getenv("SMTP_USER", admin_email).strip()
    smtp_password = os.getenv("SMTP_APP_PASSWORD", "").replace(" ", "").strip()
    webhook_url = os.getenv("GMAIL_WEBHOOK_URL", "").strip()

    subject = "【大金空調選機系統】密碼重設驗證碼通知"
    html_body = f"""
    <!DOCTYPE html>
    <html lang="zh-Hant">
    <body style="margin:0;padding:24px;background:#f1f5f9;font-family:'Microsoft JhengHei',sans-serif;color:#0f172a;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
        <div style="padding:20px 24px;background:#0f172a;color:#f8fafc;">
          <div style="font-size:18px;font-weight:bold;">🔑 大金空調選機系統 — 忘記密碼驗證碼</div>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">
            <b>{display_name or recipient_email}</b> 您好：
          </p>
          <p style="margin:0 0 18px;font-size:14px;color:#475569;line-height:1.6;">
            您正在申請重設「大金空調選機系統」登入密碼，請於 <b>15 分鐘內</b>在系統頁面輸入以下 6 位數驗證碼：
          </p>
          <div style="text-align:center;padding:18px;background:#f0f9ff;border:2px dashed #0284c7;border-radius:10px;margin-bottom:20px;">
            <span style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#0369a1;font-family:monospace;">{reset_code}</span>
          </div>
          <p style="margin:0;font-size:12px;color:#94a3b8;line-height:1.6;">
            ※ 若非您本人操作，請忽略此信件，您的原密碼將不會變更。
          </p>
        </div>
      </div>
    </body>
    </html>
    """

    if not webhook_url and not smtp_password:
        print("\n" + "=" * 60, flush=True)
        print(f"⚠️ [未設定寄信參數] 忘記密碼驗證碼已產生（僅本機測試顯示）：", flush=True)
        print(f"   信箱：{recipient_email} / 6 位數驗證碼：{reset_code}（15 分鐘內有效）", flush=True)
        print("=" * 60 + "\n", flush=True)
        return {"sent": False, "reason": "MAIL_NOT_CONFIGURED"}

    def _send_reset():
        if webhook_url:
            try:
                resp = requests.post(
                    webhook_url,
                    json={"to": recipient_email, "subject": subject, "htmlBody": html_body},
                    timeout=15
                )
                print(f"✅ [密碼重設信-Webhook] to={recipient_email} status={resp.status_code}", flush=True)
                return
            except Exception as e:
                print(f"❌ [密碼重設信-Webhook] 失敗：{e}", flush=True)
        if not smtp_password:
            return
        try:
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = f"大金空調選機系統 <{smtp_user}>"
            msg["To"] = recipient_email
            msg.attach(MIMEText(html_body, "html", "utf-8"))
            with smtplib.SMTP("smtp.gmail.com", 587, timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.login(smtp_user, smtp_password)
                server.sendmail(smtp_user, [recipient_email], msg.as_string())
        except Exception as e:
            print(f"❌ [密碼重設信-SMTP] 失敗：{e}", flush=True)

    threading.Thread(target=_send_reset, daemon=True).start()
    return {"sent": True}
