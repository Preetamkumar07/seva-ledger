"""Comprehensive automated tests for SEVA-LEDGER."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
import subprocess

from tests.conftest import auth_headers
from app.core.ledger import GENESIS_HASH, verify_ledger_chain
from app.services.fefo_engine import BatchInput, allocate_fefo_python
from app.services.geolocation import haversine_distance_meters


def test_auth_and_rbac_boundaries(client):
    # Unauthenticated admin request -> 401
    assert client.get("/api/v1/admin/dashboard").status_code == 401

    # Public registration always assigns PUBLIC_DONOR even if role_name is tampered
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Test Donor",
            "email": "newdonor.test@example.org",
            "password": "Password123!",
            "role_name": "NGO_ADMIN",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["user"]["role"] == "PUBLIC_DONOR"

    # Volunteer cannot access admin or inventory portals -> 403
    vol_h = auth_headers(client, "volunteer@sevaledger.org", "SevaVolunteer@2026")
    assert client.get("/api/v1/admin/dashboard", headers=vol_h).status_code == 403
    assert client.get("/api/v1/inventory/dashboard", headers=vol_h).status_code == 403

    # Inventory manager can access inventory, not admin users -> 403
    inv_h = auth_headers(client, "inventory@sevaledger.org", "SevaInventory@2026")
    assert client.get("/api/v1/inventory/dashboard", headers=inv_h).status_code == 200
    assert client.get("/api/v1/admin/users", headers=inv_h).status_code == 403

    # Inventory manager cannot reset demo DB (NGO_ADMIN only)
    assert client.post("/api/v1/admin/settings/reset-demo", headers=inv_h).status_code == 403
    # NGO_ADMIN can access users governance
    ngo_h = auth_headers(client, "admin@sevaledger.org", "SevaAdmin@2026")
    assert client.get("/api/v1/admin/users", headers=ngo_h).status_code == 200


def test_sandbox_donation_lifecycle_tracking_and_receipt_pdf(client):
    camp_before = client.get("/api/v1/public/campaigns/1").json()
    raised_before = camp_before["raised_amount"]

    # Step 1: Initiate donation (does NOT increase campaign raised_amount yet)
    init_res = client.post(
        "/api/v1/public/donations",
        json={
            "campaign_id": 1,
            "amount": 5000,
            "donor_name": "Test Philanthropist",
            "donor_email": "philan@example.org",
            "is_anonymous": False,
            "payment_method": "UPI_SIM",
        },
    )
    assert init_res.status_code == 201
    order_id = init_res.json()["sandbox_order_id"]
    don_code = init_res.json()["donation_code"]
    assert init_res.json()["donation_status"] == "INITIATED"
    assert init_res.json()["sandbox_upi_id"] == "sevaledger.sandbox@okaxis"

    # Sandbox QR PNG generated cleanly for pending order
    qr_res = client.get(f"/api/v1{init_res.json()['sandbox_qr_url']}")
    assert qr_res.status_code == 200
    assert qr_res.content.startswith(b"\x89PNG")

    camp_mid = client.get("/api/v1/public/campaigns/1").json()
    assert camp_mid["raised_amount"] == raised_before

    # Step 2: Confirm sandbox payment -> transitions to VERIFIED + updates raised + appends ledger
    conf_res = client.post(
        "/api/v1/public/payments/sandbox/confirm",
        json={"sandbox_order_id": order_id, "outcome": "SUCCESS", "sandbox_utr": "SBX-UTR-112233"},
    )
    assert conf_res.status_code == 200
    assert conf_res.json()["donation_status"] == "VERIFIED"
    assert conf_res.json()["payment_status"] == "CAPTURED"
    assert conf_res.json()["sandbox_payment_ref"] == "SBX-UTR-112233"

    # Public impact reflects remaining balance, utilization, and latest verified donation
    imp_res = client.get("/api/v1/public/impact").json()
    assert imp_res["available_balance_inr"] == imp_res["total_donations_inr"] - imp_res["total_expenses_inr"]
    assert imp_res["latest_verified_donation"]["donation_code"] == don_code

    camp_after = client.get("/api/v1/public/campaigns/1").json()
    assert camp_after["raised_amount"] == raised_before + 5000

    # Step 3: Track 6-stage donation timeline
    track_res = client.get(f"/api/v1/public/donations/{don_code}/track")
    assert track_res.status_code == 200
    assert len(track_res.json()["timeline"]) == 6
    assert track_res.json()["timeline"][1]["completed"] is True

    # Step 4: Download ReportLab demonstration receipt PDF
    pdf_res = client.get(f"/api/v1/public/donations/{don_code}/receipt.pdf")
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF")


def test_campaign_constraints_and_expense_ledger(client):
    admin_h = auth_headers(client, "admin@sevaledger.org", "SevaAdmin@2026")

    # Deleting campaign 1 (which has donations) must safely archive instead of hard delete
    del_res = client.delete("/api/v1/admin/campaigns/1", headers=admin_h)
    assert del_res.status_code == 200
    assert del_res.json()["action"] == "ARCHIVED"

    # Restore campaign 1 status to ACTIVE
    patch_res = client.patch("/api/v1/admin/campaigns/1", headers=admin_h, json={"status": "ACTIVE"})
    assert patch_res.status_code == 200

    # Record expense and verify ledger grows & remains valid
    exp_res = client.post(
        "/api/v1/admin/expenses",
        headers=admin_h,
        json={
            "campaign_id": 1,
            "category": "Water Testing",
            "amount": 4200,
            "vendor_name": "AquaCheck Labs",
            "description": "Field reagent kits for Jalna blocks",
        },
    )
    assert exp_res.status_code == 201
    assert exp_res.json()["ledger_code"].startswith("SL-LDG-")


def test_fefo_python_and_c_cli_parity_and_negative_stock_prevention(client):
    now = datetime(2026, 12, 8, 12, 0, tzinfo=timezone.utc)
    now_epoch = int(now.timestamp())

    batches = [
        BatchInput(batch_id=1, expiry_date=now - timedelta(days=2), available_qty=Decimal("100")),  # expired
        BatchInput(batch_id=2, expiry_date=now + timedelta(days=5), available_qty=Decimal("30")),
        BatchInput(batch_id=3, expiry_date=now + timedelta(days=20), available_qty=Decimal("40")),
        BatchInput(batch_id=4, expiry_date=None, available_qty=Decimal("50")),  # non-expiring last
    ]
    slices, total, is_full = allocate_fefo_python(batches, Decimal("50"), now=now)
    assert is_full is True
    assert total == Decimal("50")
    assert [(s.batch_id, s.allocated_qty) for s in slices] == [(2, Decimal("30.00")), (3, Decimal("20.00"))]

    # Verify compiled C executable matches Python output identically if present
    c_exe = Path(__file__).resolve().parents[2] / "c_modules" / "fefo" / "fefo_cli.exe"
    if c_exe.exists():
        args = [str(c_exe), str(now_epoch), "50"] + [
            f"{b.batch_id}:{int(b.expiry_date.timestamp()) if b.expiry_date else 0}:{b.available_qty}"
            for b in batches
        ]
        proc = subprocess.run(args, capture_output=True, text=True, check=True)
        lines = proc.stdout.strip().splitlines()
        assert lines[0].startswith("STATUS:0 TOTAL:50.0000 COUNT:2")
        assert lines[1] == "2:30.0000"
        assert lines[2] == "3:20.0000"

    # API FEFO distribution & negative-stock adjustment guard
    inv_h = auth_headers(client, "inventory@sevaledger.org", "SevaInventory@2026")
    dist_res = client.post(
        "/api/v1/inventory/distribute",
        headers=inv_h,
        json={
            "campaign_id": 2,
            "beneficiary_id": 2,
            "item_id": 1,  # ORS: expired batch must be skipped, 10d batch (45) + 180d batch used
            "requested_quantity": 50,
            "location": "Kamrup Camp",
        },
    )
    assert dist_res.status_code == 201
    allocs = dist_res.json()["allocations"]
    assert allocs[0]["batch_code"] == "BCH-ORS-10D"
    assert allocs[0]["allocated_quantity"] == 45.0
    assert allocs[1]["batch_code"] == "BCH-ORS-180"
    assert allocs[1]["allocated_quantity"] == 5.0

    # Attempt negative stock adjustment -> 400
    bad_adj = client.post(
        "/api/v1/inventory/batches/2/adjust",
        headers=inv_h,
        json={"delta_quantity": -9999, "reason": "Invalid negative stock test"},
    )
    assert bad_adj.status_code == 400


def test_sha256_ledger_verification_and_controlled_tamper_detection(client):
    admin_h = auth_headers(client, "admin@sevaledger.org", "SevaAdmin@2026")

    verify_res = client.post("/api/v1/ledger/verify", headers=admin_h)
    assert verify_res.status_code == 200
    assert verify_res.json()["status"] == "LEDGER INTEGRITY VERIFIED"
    assert verify_res.json()["is_valid"] is True

    # Tamper simulation must detect tampering on disposable copy WITHOUT corrupting real ledger
    for mode in ("MODIFY_AMOUNT", "DELETE_ENTRY", "BREAK_HASH"):
        tamper_res = client.post(
            "/api/v1/ledger/tamper-demo",
            headers=admin_h,
            json={"target_sequence_no": 1, "tamper_mode": mode},
        )
        assert tamper_res.status_code == 200
        assert tamper_res.json()["real_ledger_untouched"] is True
        assert tamper_res.json()["verification"]["status"] == "TAMPERING DETECTED"

    # Real ledger must STILL be 100% intact
    reverify = client.post("/api/v1/ledger/verify", headers=admin_h)
    assert reverify.json()["status"] == "LEDGER INTEGRITY VERIFIED"

    # Unit check on empty chain
    assert verify_ledger_chain([])["is_valid"] is True
    assert GENESIS_HASH == "0" * 64


def test_volunteer_matching_and_haversine_geolocation(client):
    # Haversine math check
    assert haversine_distance_meters(18.5204, 73.8567, 18.5204, 73.8567) == 0.0
    dist = haversine_distance_meters(18.5204, 73.8567, 18.5210, 73.8572)
    assert 50 < dist < 120

    admin_h = auth_headers(client, "admin@sevaledger.org", "SevaAdmin@2026")
    matches = client.get("/api/v1/volunteers/tasks/3/matches", headers=admin_h)
    assert matches.status_code == 200
    assert len(matches.json()["matches"]) >= 10
    assert matches.json()["matches"][0]["match_score"] >= matches.json()["matches"][-1]["match_score"]

    vol_h = auth_headers(client, "volunteer@sevaledger.org", "SevaVolunteer@2026")
    # Inside radius check-in -> PRESENT
    ok_geo = client.post(
        "/api/v1/volunteers/attendance/check-in",
        headers=vol_h,
        json={"event_id": 1, "latitude": 18.5209, "longitude": 73.8570, "is_demo_location": True},
    )
    assert ok_geo.status_code == 200
    assert ok_geo.json()["within_radius"] is True
    assert ok_geo.json()["status"] == "PRESENT"

    # Outside radius check-in -> REJECTED_OUT_OF_RANGE
    far_geo = client.post(
        "/api/v1/volunteers/attendance/check-in",
        headers=vol_h,
        json={"event_id": 1, "latitude": 19.0, "longitude": 74.5, "is_demo_location": True},
    )
    assert far_geo.status_code == 200
    assert far_geo.json()["within_radius"] is False
    assert far_geo.json()["status"] == "REJECTED_OUT_OF_RANGE"


def test_pdf_reports_and_data_grounded_ai_assistant(client):
    admin_h = auth_headers(client, "admin@sevaledger.org", "SevaAdmin@2026")

    for rtype in ("donations", "expenses", "campaigns", "financial-summary", "inventory", "volunteers"):
        pdf = client.get(f"/api/v1/admin/reports/{rtype}.pdf", headers=admin_h)
        assert pdf.status_code == 200
        assert pdf.content.startswith(b"%PDF")

    dash = client.get("/api/v1/admin/dashboard", headers=admin_h).json()
    ai = client.post(
        "/api/v1/admin/ai/ask",
        headers=admin_h,
        json={"question": "How much did we receive this month?"},
    )
    assert ai.status_code == 200
    assert ai.json()["supporting_metrics"]["total_verified_donations"] == dash["kpis"]["total_donations"]

    # Notifications endpoint works cleanly for NGO_ADMIN and VOLUNTEER
    notif_admin = client.get("/api/v1/notifications", headers=admin_h)
    assert notif_admin.status_code == 200
    assert "items" in notif_admin.json()
    vol_h = auth_headers(client, "volunteer@sevaledger.org", "SevaVolunteer@2026")
    notif_vol = client.get("/api/v1/notifications", headers=vol_h)
    assert notif_vol.status_code == 200


def test_physical_item_donation_and_inventory_stocking(client):
    # Pickup without address/contact must fail validation
    bad_pickup = client.post(
        "/api/v1/public/item-donations",
        json={
            "donor_name": "Meera Donor",
            "donor_email": "meera.item@example.org",
            "category": "Food Grains and Ration",
            "item_name": "Rice",
            "quantity": 25,
            "unit": "kg",
            "condition": "New",
            "donation_method": "PICKUP",
        },
    )
    assert bad_pickup.status_code == 400

    # Valid pickup submission
    ok_res = client.post(
        "/api/v1/public/item-donations",
        json={
            "campaign_id": 1,
            "donor_name": "Meera Donor",
            "donor_email": "meera.item@example.org",
            "donor_phone": "+91-9876543210",
            "category": "Food Grains and Ration",
            "item_name": "Rice",
            "quantity": 25,
            "unit": "kg",
            "condition": "New",
            "notes": "Two sealed 12.5kg sacks",
            "donation_method": "PICKUP",
            "pickup_address": "14 MG Road, Pune",
            "pickup_contact": "+91-9876543210",
        },
    )
    assert ok_res.status_code == 201
    item_id = ok_res.json()["id"]
    don_code = ok_res.json()["donation_code"]
    assert don_code.startswith("SL-ITM-")

    # Donor donation history shows the item donation
    hist = client.get("/api/v1/public/donations/history?email=meera.item@example.org")
    assert hist.status_code == 200
    assert any(row["donation_code"] == don_code and row["type"] == "ITEM" for row in hist.json()["items"])

    # Admin workflow: Approve -> Collect -> Add accepted qty (20 kg) to inventory
    admin_h = auth_headers(client, "admin@sevaledger.org", "SevaAdmin@2026")
    assert client.post(
        f"/api/v1/admin/item-donations/{item_id}/review",
        headers=admin_h,
        json={"action": "APPROVE"},
    ).status_code == 200

    collect_res = client.post(
        f"/api/v1/admin/item-donations/{item_id}/review",
        headers=admin_h,
        json={"action": "COLLECT", "accepted_quantity": 20},
    )
    assert collect_res.status_code == 200
    assert collect_res.json()["status"] == "COLLECTED"

    stock_res = client.post(
        f"/api/v1/admin/item-donations/{item_id}/add-to-inventory",
        headers=admin_h,
        json={"accepted_quantity": 20, "storage_location": "Pune Grain Depot"},
    )
    assert stock_res.status_code == 200
    assert stock_res.json()["status"] == "ADDED_TO_INVENTORY"
    assert stock_res.json()["batch_code"].startswith("BCH-ITM-")
    assert stock_res.json()["delivery_status"] == "PENDING_DELIVERY"


def test_end_to_end_delivery_proof_workflow_and_security(client):
    from io import BytesIO
    from PIL import Image

    admin_h = auth_headers(client, "admin@sevaledger.org", "SevaAdmin@2026")
    donor_h = auth_headers(client, "donor@sevaledger.org", "SevaDonor@2026")
    vol_h = auth_headers(client, "volunteer@sevaledger.org", "SevaVolunteer@2026")

    # Register a second volunteer & second donor to test RBAC isolation
    other_vol_res = client.post(
        "/api/v1/volunteers/register",
        json={
            "full_name": "Unassigned Volunteer",
            "email": "other.vol@example.org",
            "phone": "+91-9000011111",
            "password": "OtherVolPassword@1",
            "availability": "DAILY",
            "preferred_location": "Delhi",
            "skills": ["Logistics"],
            "bio": "Test volunteer",
        },
    )
    assert other_vol_res.status_code == 201
    other_vol_h = {"Authorization": f"Bearer {other_vol_res.json()['access_token']}"}

    other_donor_res = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Other Donor",
            "email": "other.donor@example.org",
            "password": "OtherDonorPassword@1",
        },
    )
    assert other_donor_res.status_code == 201
    other_donor_h = {"Authorization": f"Bearer {other_donor_res.json()['access_token']}"}

    # 1. Donor submits physical item donation
    don_res = client.post(
        "/api/v1/public/item-donations",
        headers=donor_h,
        json={
            "campaign_id": 1,
            "donor_name": "Vikramaditya Rao",
            "donor_email": "donor@sevaledger.org",
            "donor_phone": "+91-9820010005",
            "category": "Clothes and Dresses",
            "item_name": "Winter Blankets",
            "quantity": 12,
            "unit": "pieces",
            "condition": "New",
            "notes": "Packed in 2 weatherproof cartons",
            "donation_method": "DROP_OFF",
        },
    )
    assert don_res.status_code == 201
    item_id = don_res.json()["id"]
    don_code = don_res.json()["donation_code"]

    # 2. Admin approves, marks collected, stocks into inventory
    assert client.post(f"/api/v1/admin/item-donations/{item_id}/review", headers=admin_h, json={"action": "APPROVE"}).status_code == 200
    assert client.post(
        f"/api/v1/admin/item-donations/{item_id}/review",
        headers=admin_h,
        json={"action": "COLLECT", "accepted_quantity": 12},
    ).status_code == 200
    assert client.post(
        f"/api/v1/admin/item-donations/{item_id}/add-to-inventory",
        headers=admin_h,
        json={"accepted_quantity": 12, "storage_location": "Bengaluru Hub"},
    ).status_code == 200

    # 3. Admin assigns volunteer@sevaledger.org and beneficiary cohort
    vols = client.get("/api/v1/volunteers", headers=admin_h).json()["items"]
    target_vol = next(v for v in vols if v["email"] == "volunteer@sevaledger.org")
    bens = client.get("/api/v1/admin/beneficiaries", headers=admin_h).json()["items"]
    assert len(bens) > 0
    target_ben = bens[0]

    assign_res = client.post(
        f"/api/v1/admin/item-donations/{item_id}/assign-delivery",
        headers=admin_h,
        json={
            "volunteer_id": target_vol["id"],
            "beneficiary_id": target_ben["id"],
            "quantity": 12,
            "delivery_location": f"{target_ben['location']}, {target_ben['district']}",
            "notes": "Deliver blankets before evening",
        },
    )
    assert assign_res.status_code == 200
    assert assign_res.json()["status"] == "ASSIGNED_TO_VOLUNTEER"

    # 4. Volunteer sees task on Volunteer Dashboard
    v_dash = client.get("/api/v1/volunteers/dashboard", headers=vol_h).json()
    dtasks = [dt for dt in v_dash["delivery_tasks"] if dt["donation_code"] == don_code]
    assert len(dtasks) == 1
    proof_id = dtasks[0]["id"]
    assert dtasks[0]["status"] == "ASSIGNED_TO_VOLUNTEER"

    # Volunteer advances status OUT_FOR_DELIVERY -> DELIVERED
    assert client.patch(
        f"/api/v1/volunteers/delivery-proofs/{proof_id}/status",
        headers=vol_h,
        json={"status": "OUT_FOR_DELIVERY"},
    ).json()["status"] == "OUT_FOR_DELIVERY"
    assert client.patch(
        f"/api/v1/volunteers/delivery-proofs/{proof_id}/status",
        headers=vol_h,
        json={"status": "DELIVERED"},
    ).json()["status"] == "DELIVERED"

    # Create a real valid PNG in memory
    img_buf = BytesIO()
    Image.new("RGB", (64, 64), color=(16, 185, 129)).save(img_buf, format="PNG")
    valid_png = img_buf.getvalue()

    # Security check: unassigned volunteer cannot upload proof for this task (403)
    forbidden_upload = client.post(
        f"/api/v1/volunteers/delivery-proofs/{proof_id}/submit",
        headers=other_vol_h,
        data={
            "delivered_quantity": "12",
            "delivery_description": "Unauthorized upload attempt",
            "proof_type": "ITEM_HANDOVER_PHOTO",
            "beneficiary_consent_confirmed": "true",
        },
        files={"photo": ("proof.png", valid_png, "image/png")},
    )
    assert forbidden_upload.status_code == 403

    # Security check: missing consent is blocked (400)
    no_consent = client.post(
        f"/api/v1/volunteers/delivery-proofs/{proof_id}/submit",
        headers=vol_h,
        data={
            "delivered_quantity": "12",
            "delivery_description": "Delivered 12 blankets",
            "proof_type": "ITEM_HANDOVER_PHOTO",
            "beneficiary_consent_confirmed": "false",
        },
        files={"photo": ("proof.png", valid_png, "image/png")},
    )
    assert no_consent.status_code == 400

    # Security check: invalid file extension / non-image rejected (400)
    bad_file = client.post(
        f"/api/v1/volunteers/delivery-proofs/{proof_id}/submit",
        headers=vol_h,
        data={
            "delivered_quantity": "12",
            "delivery_description": "Delivered 12 blankets",
            "proof_type": "ITEM_HANDOVER_PHOTO",
            "beneficiary_consent_confirmed": "true",
        },
        files={"photo": ("script.txt", b"not-an-image", "text/plain")},
    )
    assert bad_file.status_code == 400

    # 5. Assigned volunteer submits valid delivery proof
    ok_upload = client.post(
        f"/api/v1/volunteers/delivery-proofs/{proof_id}/submit",
        headers=vol_h,
        data={
            "delivered_quantity": "12",
            "delivery_description": "Handed over 12 sealed winter blankets at community center.",
            "proof_type": "ITEM_HANDOVER_PHOTO",
            "beneficiary_consent_confirmed": "true",
        },
        files={"photo": ("handover.png", valid_png, "image/png")},
    )
    assert ok_upload.status_code == 200
    assert ok_upload.json()["status"] == "PROOF_SUBMITTED"

    # Admin receives notification
    admin_notifs = client.get("/api/v1/notifications", headers=admin_h).json()["items"]
    assert any("New donation delivery proof submitted for verification." in n["message"] for n in admin_notifs)

    # Privacy check: Before verification, donor journey MUST NOT expose proof photo
    pre_journey = client.get(f"/api/v1/public/item-donations/{don_code}/journey").json()
    assert pre_journey["is_verified"] is False
    assert pre_journey["verified_delivery"] is None
    assert client.get(f"/api/v1/public/item-donations/{don_code}/proof-image", headers=donor_h).status_code == 403

    # 6. Admin rejects first -> requires remarks -> Volunteer re-uploads -> Admin approves
    assert client.post(
        f"/api/v1/admin/delivery-proofs/{proof_id}/verify",
        headers=admin_h,
        json={"action": "REJECT", "remarks": "Please include carton count tag in photo."},
    ).json()["status"] == "REJECTED"

    reupload = client.post(
        f"/api/v1/volunteers/delivery-proofs/{proof_id}/submit",
        headers=vol_h,
        data={
            "delivered_quantity": "12",
            "delivery_description": "Re-uploaded clear handover photograph showing all 12 blankets.",
            "proof_type": "SIGNED_ACKNOWLEDGEMENT",
            "beneficiary_consent_confirmed": "true",
        },
        files={"photo": ("handover_v2.png", valid_png, "image/png")},
    )
    assert reupload.status_code == 200
    assert reupload.json()["status"] == "PROOF_SUBMITTED"

    approve_res = client.post(
        f"/api/v1/admin/delivery-proofs/{proof_id}/verify",
        headers=admin_h,
        json={"action": "APPROVE", "remarks": "Quantity and handover confirmed."},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "VERIFIED"

    # 7. Donor receives notification & views verified journey + protected photograph
    donor_notifs = client.get("/api/v1/notifications", headers=donor_h).json()["items"]
    assert any("Great news! Your donated items have reached their beneficiary." in n["message"] for n in donor_notifs)

    post_journey = client.get(f"/api/v1/public/item-donations/{don_code}/journey").json()
    assert post_journey["is_verified"] is True
    assert all(s["completed"] is True for s in post_journey["timeline"])
    assert len(post_journey["timeline"]) == 8
    assert post_journey["verified_delivery"]["volunteer_name"] == "Ananya Sharma"
    assert target_ben["beneficiary_code"] in post_journey["verified_delivery"]["beneficiary_reference"]
    # Personal full name of beneficiary must NOT be leaked publicly
    assert target_ben["full_name"] not in post_journey["verified_delivery"]["beneficiary_reference"]

    # Photo access checks: unauthenticated -> 401, other donor -> 403, owning donor -> 200 PNG
    assert client.get(f"/api/v1/public/item-donations/{don_code}/proof-image").status_code == 401
    assert client.get(f"/api/v1/public/item-donations/{don_code}/proof-image", headers=other_donor_h).status_code == 403
    img_resp = client.get(f"/api/v1/public/item-donations/{don_code}/proof-image", headers=donor_h)
    assert img_resp.status_code == 200
    assert img_resp.headers["content-type"].startswith("image/png")

    # SHA-256 ledger integrity remains intact after all delivery proof transactions
    ledger_check = client.post("/api/v1/ledger/verify", headers=admin_h).json()
    assert ledger_check["is_valid"] is True
