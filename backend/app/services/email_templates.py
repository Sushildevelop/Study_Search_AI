from datetime import datetime
from html import escape

from app.core.config import settings
from app.services.email import EmailMessage

_DEFAULT_FOOTER = "If you did not request this, you can safely ignore this email."


def _layout(title: str, body_html: str, footer: str = _DEFAULT_FOOTER) -> str:
    return f"""<!doctype html>
<html><body style="margin:0;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;padding:32px">
<tr><td>
<div style="font-size:14px;font-weight:bold;color:#0891b2;letter-spacing:.04em">{escape(settings.app_name)}</div>
<h1 style="font-size:22px;margin:16px 0 12px">{escape(title)}</h1>
{body_html}
<p style="font-size:12px;color:#64748b;margin-top:32px">{escape(footer)}</p>
</td></tr></table>
</td></tr></table>
</body></html>"""


def _code_block(code: str) -> str:
    return (
        '<div style="font-size:32px;font-weight:bold;letter-spacing:10px;background:#ecfeff;'
        f'border-radius:10px;padding:16px;text-align:center;margin:20px 0">{escape(code)}</div>'
    )


def verification_code_email(to: str, name: str, code: str) -> EmailMessage:
    minutes = settings.otp_expire_minutes
    text = (
        f"Hi {name},\n\nYour {settings.app_name} verification code is: {code}\n\n"
        f"It expires in {minutes} minutes. Never share this code with anyone."
    )
    html = _layout(
        "Verify your email",
        f"<p>Hi {escape(name)},</p><p>Use this code to verify your email address:</p>{_code_block(code)}"
        f"<p>It expires in {minutes} minutes. Never share this code with anyone.</p>",
    )
    return EmailMessage(to=to, subject=f"{code} is your {settings.app_name} verification code", text=text, html=html)


def password_reset_code_email(to: str, name: str, code: str) -> EmailMessage:
    minutes = settings.otp_expire_minutes
    text = (
        f"Hi {name},\n\nUse this code to reset your {settings.app_name} password: {code}\n\n"
        f"It expires in {minutes} minutes. If you did not ask to reset your password, ignore this email."
    )
    html = _layout(
        "Reset your password",
        f"<p>Hi {escape(name)},</p><p>Use this code to reset your password:</p>{_code_block(code)}"
        f"<p>It expires in {minutes} minutes.</p>",
    )
    return EmailMessage(to=to, subject=f"Your {settings.app_name} password reset code", text=text, html=html)


def password_changed_email(to: str, name: str) -> EmailMessage:
    text = (
        f"Hi {name},\n\nThe password for your {settings.app_name} account was just changed and all other "
        "devices were signed out.\n\nIf this was not you, reset your password immediately and contact support."
    )
    html = _layout(
        "Your password was changed",
        f"<p>Hi {escape(name)},</p><p>The password for your account was just changed and all other devices "
        "were signed out.</p><p>If this was not you, reset your password immediately and contact support.</p>",
    )
    return EmailMessage(to=to, subject=f"Your {settings.app_name} password was changed", text=text, html=html)


def staff_invitation_email(to: str, name: str, role: str, temporary_password: str | None) -> EmailMessage:
    login_url = f"{settings.frontend_url.rstrip('/')}/login"
    credentials_text = (
        f"Temporary password: {temporary_password}\n" if temporary_password
        else "Your administrator will share your temporary password with you.\n"
    )
    credentials_html = (
        f"<p>Temporary password:</p>{_code_block(temporary_password)}" if temporary_password
        else "<p>Your administrator will share your temporary password with you.</p>"
    )
    text = (
        f"Hi {name},\n\nAn administrator created a {role.lower()} account for you on {settings.app_name}.\n\n"
        f"Email: {to}\n{credentials_text}\nSign in at {login_url}. You will be asked to choose a new password."
    )
    html = _layout(
        f"Welcome to {settings.app_name}",
        f"<p>Hi {escape(name)},</p><p>An administrator created a <strong>{escape(role.lower())}</strong> account "
        f"for you.</p><p>Email: <strong>{escape(to)}</strong></p>{credentials_html}"
        f'<p><a href="{escape(login_url)}" style="display:inline-block;background:#0891b2;color:#ffffff;'
        'padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Sign in</a></p>'
        "<p>You will be asked to choose a new password at first sign-in.</p>",
    )
    return EmailMessage(to=to, subject=f"Your {settings.app_name} {role.lower()} account", text=text, html=html)


# --- Billing ------------------------------------------------------------------------------------

_BILLING_FOOTER = "Manage your plan any time from the Billing page of your account."


def _money(amount_paise: int, currency: str) -> str:
    symbol = "Rs. " if currency == "INR" else f"{currency} "
    return f"{symbol}{amount_paise / 100:,.2f}"


def _date(value: datetime) -> str:
    return value.strftime("%d %b %Y")


def _billing_email(to: str, subject: str, title: str, name: str, paragraphs: list[str]) -> EmailMessage:
    billing_url = f"{settings.frontend_url.rstrip('/')}/billing"
    text = f"Hi {name},\n\n" + "\n\n".join(paragraphs) + f"\n\nManage billing: {billing_url}"
    html = _layout(
        title,
        f"<p>Hi {escape(name)},</p>" + "".join(f"<p>{escape(paragraph)}</p>" for paragraph in paragraphs)
        + f'<p><a href="{escape(billing_url)}" style="display:inline-block;background:#0891b2;color:#ffffff;'
        'padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Manage billing</a></p>',
        footer=_BILLING_FOOTER,
    )
    return EmailMessage(to=to, subject=subject, text=text, html=html)


def trial_started_email(
    to: str, name: str, plan_name: str, trial_end: datetime, amount_paise: int, currency: str
) -> EmailMessage:
    return _billing_email(to, f"Your {settings.app_name} {plan_name} trial has started", "Your free trial has started", name, [
        f"Your {plan_name} trial is active until {_date(trial_end)}.",
        f"After the trial your subscription renews at {_money(amount_paise, currency)} per month. "
        "Cancel before the trial ends and you will not be charged.",
    ])


def payment_receipt_email(
    to: str, name: str, plan_name: str, amount_paise: int, currency: str, payment_id: str, paid_until: datetime | None
) -> EmailMessage:
    period = f" Your plan is paid until {_date(paid_until)}." if paid_until else ""
    return _billing_email(to, f"Payment received for {settings.app_name} {plan_name}", "Payment received", name, [
        f"We received your payment of {_money(amount_paise, currency)} for {plan_name}.{period}",
        f"Payment reference: {payment_id}",
    ])


def payment_failed_email(to: str, name: str, plan_name: str, access_until: datetime | None) -> EmailMessage:
    keep = f" You keep {plan_name} access until {_date(access_until)} while we retry." if access_until else ""
    return _billing_email(to, f"Action needed: your {settings.app_name} payment failed", "Your payment failed", name, [
        f"We could not charge your payment method for {plan_name}.{keep}",
        "Make sure your card, UPI mandate or bank account has sufficient balance and is still valid.",
    ])


def subscription_halted_email(to: str, name: str, plan_name: str) -> EmailMessage:
    return _billing_email(to, f"Your {settings.app_name} {plan_name} plan is on hold", "Your plan is on hold", name, [
        f"We could not collect payment for {plan_name} after several attempts, so your account is back on the Free plan.",
        "Subscribe again from the Billing page to restore access.",
    ])


def subscription_cancelled_email(to: str, name: str, plan_name: str, access_until: datetime | None) -> EmailMessage:
    keep = (
        f"You keep {plan_name} access until {_date(access_until)}, after which your account moves to the Free plan."
        if access_until else "Your account is now on the Free plan."
    )
    return _billing_email(to, f"Your {settings.app_name} {plan_name} subscription was cancelled", "Subscription cancelled", name, [
        f"Your {plan_name} subscription has been cancelled and you will not be charged again.",
        keep,
    ])
