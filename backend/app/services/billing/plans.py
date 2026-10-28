"""The plan catalog. Two plans exist: Free (default for every customer) and Pro (monthly Razorpay subscription).

Prices and limits come from settings, so the catalog is rebuilt on each call rather than frozen at import.
"""

from dataclasses import dataclass

from app.core.config import settings
from app.core.exceptions import NotFoundError
from app.models.billing import PlanCode


@dataclass(frozen=True)
class Plan:
    code: PlanCode
    name: str
    description: str
    amount_paise: int
    currency: str
    interval: str | None
    trial_days: int
    daily_ai_question_limit: int
    features: tuple[str, ...]
    provider_plan_id: str | None = None

    @property
    def is_paid(self) -> bool:
        return self.amount_paise > 0


def free_plan() -> Plan:
    return Plan(
        code=PlanCode.FREE,
        name="Free",
        description="Learn with NCERT-grounded answers every day.",
        amount_paise=0,
        currency=settings.billing_currency,
        interval=None,
        trial_days=0,
        daily_ai_question_limit=settings.daily_ai_question_limit,
        features=(
            f"{settings.daily_ai_question_limit} AI questions per day",
            "NCERT-grounded answers",
            "English, Hindi and Hinglish",
        ),
    )


def pro_plan() -> Plan:
    return Plan(
        code=PlanCode.PRO,
        name="Pro",
        description="More questions every day for serious exam preparation.",
        amount_paise=settings.billing_pro_amount_paise,
        currency=settings.billing_currency,
        interval="month",
        trial_days=settings.billing_trial_days,
        daily_ai_question_limit=settings.pro_daily_ai_question_limit,
        features=(
            f"{settings.pro_daily_ai_question_limit} AI questions per day",
            "NCERT-grounded answers",
            "English, Hindi and Hinglish",
            "Priority access to new features",
        ),
        provider_plan_id=settings.razorpay_pro_plan_id or None,
    )


def list_plans() -> list[Plan]:
    return [free_plan(), pro_plan()]


def get_plan(code: PlanCode) -> Plan:
    for plan in list_plans():
        if plan.code == code:
            return plan
    raise NotFoundError("Unknown plan.", code="plan_not_found")
