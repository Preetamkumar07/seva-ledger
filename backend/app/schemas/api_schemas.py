"""Pydantic v2 request & response schemas across all SEVA-LEDGER portals."""

from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, EmailStr, Field


# --- Auth & Users ---
class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=8, max_length=100)
    phone: str = Field(default="", max_length=30)
    role_name: str = Field(default="PUBLIC_DONOR")


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    phone: str
    role: str
    is_active: bool
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UpdateUserRoleRequest(BaseModel):
    role_name: str
    is_active: bool | None = None


# --- Campaigns ---
class CampaignCreate(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    category: str = Field(min_length=2, max_length=80)
    description: str = Field(min_length=10)
    image_url: str = Field(default="", max_length=500)
    location: str = Field(min_length=2, max_length=150)
    target_amount: Decimal = Field(gt=0)
    beneficiaries_target: int = Field(ge=0, default=100)
    status: str = Field(default="ACTIVE")


class CampaignUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    category: str | None = None
    description: str | None = None
    image_url: str | None = None
    location: str | None = None
    target_amount: Decimal | None = Field(default=None, gt=0)
    beneficiaries_target: int | None = Field(default=None, ge=0)
    beneficiaries_reached: int | None = Field(default=None, ge=0)
    status: str | None = None


# --- Donations & Sandbox Payments ---
class DonationCreateRequest(BaseModel):
    campaign_id: int
    amount: Decimal = Field(gt=0, le=10_000_000)
    donor_name: str = Field(min_length=2, max_length=150)
    donor_email: EmailStr
    donor_phone: str = Field(default="", max_length=30)
    donor_city: str = Field(default="", max_length=100)
    is_anonymous: bool = False
    payment_method: str = Field(default="UPI_SIM")
    message: str = Field(default="", max_length=500)


class SandboxPaymentConfirmRequest(BaseModel):
    sandbox_order_id: str
    outcome: str = Field(pattern="^(SUCCESS|FAIL)$")
    sandbox_utr: str | None = Field(default=None, max_length=60)


# --- Expenses & Beneficiaries ---
class ExpenseCreateRequest(BaseModel):
    campaign_id: int
    category: str = Field(min_length=2, max_length=80)
    amount: Decimal = Field(gt=0)
    vendor_name: str = Field(min_length=2, max_length=150)
    description: str = Field(min_length=5)
    document_ref: str = Field(default="", max_length=255)
    transaction_date: datetime | None = None


class BeneficiaryCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    support_category: str = Field(min_length=2, max_length=80)
    location: str = Field(min_length=2, max_length=150)
    district: str = Field(min_length=2, max_length=100)
    household_size: int = Field(ge=1, le=50, default=4)
    status: str = Field(default="ACTIVE")
    notes: str = Field(default="")


class BeneficiaryUpdateRequest(BaseModel):
    support_category: str | None = None
    location: str | None = None
    district: str | None = None
    household_size: int | None = Field(default=None, ge=1, le=50)
    status: str | None = None
    notes: str | None = None


# --- Inventory & FEFO ---
class InventoryItemCreate(BaseModel):
    sku: str = Field(min_length=2, max_length=50)
    name: str = Field(min_length=2, max_length=150)
    category: str = Field(min_length=2, max_length=80)
    unit: str = Field(min_length=1, max_length=30)
    reorder_threshold: Decimal = Field(ge=0, default=Decimal("10"))
    storage_requirements: str = Field(default="Dry Ambient", max_length=150)
    description: str = Field(default="")


class InventoryBatchCreate(BaseModel):
    item_id: int
    campaign_id: int | None = None
    quantity_initial: Decimal = Field(gt=0)
    expiry_date: datetime | None = None
    storage_location: str = Field(min_length=2, max_length=150)


class BatchAdjustRequest(BaseModel):
    delta_quantity: Decimal
    reason: str = Field(min_length=3, max_length=255)


class FefoDistributeRequest(BaseModel):
    campaign_id: int
    beneficiary_id: int
    item_id: int
    requested_quantity: Decimal = Field(gt=0)
    location: str = Field(min_length=2, max_length=150)
    notes: str = Field(default="")


# --- Volunteers & Geolocation ---
class VolunteerPublicRegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=8, max_length=100)
    phone: str = Field(min_length=6, max_length=30)
    availability: str = Field(default="WEEKENDS")
    preferred_location: str = Field(min_length=2, max_length=150)
    skills: list[str] = Field(default_factory=list)
    bio: str = Field(default="")


class VolunteerTaskCreate(BaseModel):
    event_id: int | None = None
    campaign_id: int | None = None
    title: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=5)
    required_skills: list[str] = Field(default_factory=list)
    preferred_location: str = Field(min_length=2, max_length=150)
    priority: str = Field(default="MEDIUM")
    estimated_hours: Decimal = Field(gt=0, default=Decimal("4"))


class AssignVolunteerRequest(BaseModel):
    volunteer_id: int


class TaskStatusUpdateRequest(BaseModel):
    status: str = Field(pattern="^(OPEN|ASSIGNED|IN_PROGRESS|COMPLETED)$")


class EventCreateRequest(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    campaign_id: int | None = None
    description: str = Field(min_length=5)
    location_name: str = Field(min_length=2, max_length=150)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    allowed_radius_meters: int = Field(gt=10, le=50000, default=500)
    start_time: datetime
    end_time: datetime


class AttendanceCheckInRequest(BaseModel):
    event_id: int
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    is_demo_location: bool = False
    notes: str = Field(default="")


# --- AI & Ledger ---
class AiAssistantQuery(BaseModel):
    question: str = Field(min_length=2, max_length=500)


class TamperDemoRequest(BaseModel):
    target_sequence_no: int = Field(ge=1, default=1)
    tamper_mode: str = Field(pattern="^(MODIFY_AMOUNT|DELETE_ENTRY|BREAK_HASH)$", default="MODIFY_AMOUNT")


# --- Physical Item Donations ---
class ItemDonationCreateRequest(BaseModel):
    campaign_id: int | None = None
    donor_name: str = Field(min_length=2, max_length=150)
    donor_email: EmailStr
    donor_phone: str = Field(default="", max_length=30)
    category: str = Field(min_length=2, max_length=80)
    item_name: str = Field(min_length=2, max_length=150)
    quantity: Decimal = Field(gt=0, le=100_000)
    unit: str = Field(default="pieces", min_length=1, max_length=30)
    condition: str = Field(pattern="^(New|Good Condition)$")
    notes: str = Field(default="", max_length=500)
    donation_method: str = Field(pattern="^(DROP_OFF|PICKUP)$")
    pickup_address: str = Field(default="", max_length=400)
    pickup_contact: str = Field(default="", max_length=40)


class ItemDonationReviewRequest(BaseModel):
    action: str = Field(pattern="^(APPROVE|REJECT|COLLECT)$")
    accepted_quantity: Decimal | None = Field(default=None, gt=0)
    notes: str | None = Field(default=None, max_length=500)


class ItemDonationToInventoryRequest(BaseModel):
    accepted_quantity: Decimal = Field(gt=0)
    inventory_item_id: int | None = None
    storage_location: str = Field(default="Central Relief Store", min_length=2, max_length=150)
    expiry_date: datetime | None = None


class DeliveryAssignRequest(BaseModel):
    volunteer_id: int
    beneficiary_id: int
    quantity: Decimal = Field(gt=0)
    delivery_location: str = Field(min_length=2, max_length=150)
    campaign_id: int | None = None
    notes: str = Field(default="", max_length=500)


class DeliveryProofVerifyRequest(BaseModel):
    action: str = Field(pattern="^(APPROVE|REJECT)$")
    remarks: str = Field(default="", max_length=500)


class DeliveryTaskStatusUpdateRequest(BaseModel):
    status: str = Field(pattern="^(OUT_FOR_DELIVERY|DELIVERED)$")
