"""Database reset and realistic demonstration dataset seeder for SEVA-LEDGER.

All records seeded here represent clearly labeled simulated/demonstration NGO data
for local evaluation and college project live presentations.
"""

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
import uuid
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import Base, engine
from app.core.ledger import append_ledger_entry
from app.core.security import (
    ROLE_INVENTORY_MANAGER,
    ROLE_NGO_ADMIN,
    ROLE_PUBLIC_DONOR,
    ROLE_VOLUNTEER,
    hash_password,
)
from app.models.entities import (
    Beneficiary,
    Campaign,
    DistributionRecord,
    Donation,
    Donor,
    Event,
    Expense,
    InventoryAllocation,
    InventoryBatch,
    InventoryItem,
    Notification,
    Payment,
    ReceiptRecord,
    Role,
    User,
    Volunteer,
    VolunteerAttendance,
    VolunteerSkill,
    VolunteerTask,
)
from app.services.volunteer_matcher import score_volunteer_for_task


def ensure_roles(db: Session) -> dict[str, Role]:
    role_specs = [
        (ROLE_NGO_ADMIN, "Full NGO management including campaigns, donations, expenses, ledger audits, and user roles"),
        (ROLE_INVENTORY_MANAGER, "Manages stock items, batches, FEFO allocations, and QR distributions"),
        (ROLE_VOLUNTEER, "Views matched field tasks and logs geolocation-verified attendance"),
        (ROLE_PUBLIC_DONOR, "Contributes to campaigns and tracks verified donation impact"),
    ]
    role_map: dict[str, Role] = {}
    for name, desc in role_specs:
        existing = db.execute(select(Role).where(Role.name == name)).scalar_one_or_none()
        if existing is None:
            existing = Role(name=name, description=desc)
            db.add(existing)
            db.flush()
        role_map[name] = existing
    return role_map


def init_clean_system(db: Session, *, reset: bool = False) -> dict:
    """Initialize ONLY roles and portal login accounts with zero fake/random numbers.

    Used on app startup and Clean Slate reset so every campaign, donation,
    expense, inventory item, and beneficiary reflects real actions on the web.
    """
    if reset:
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)

    roles = ensure_roles(db)
    existing_users = db.execute(select(func.count(User.id))).scalar_one()
    if existing_users > 0 and not reset:
        db.commit()
        return {"initialized": False, "message": "System accounts already present."}

    users_spec = [
        ("admin@sevaledger.org", "Meera Kulkarni", "+91-9820010002", "SevaAdmin@2026", ROLE_NGO_ADMIN),
        ("inventory@sevaledger.org", "Rohan Nair", "+91-9820010003", "SevaInventory@2026", ROLE_INVENTORY_MANAGER),
        ("volunteer@sevaledger.org", "Ananya Sharma", "+91-9820010004", "SevaVolunteer@2026", ROLE_VOLUNTEER),
        ("donor@sevaledger.org", "Vikramaditya Rao", "+91-9820010005", "SevaDonor@2026", ROLE_PUBLIC_DONOR),
    ]
    for email, name, phone, pwd, rname in users_spec:
        u = User(
            role_id=roles[rname].id,
            email=email,
            full_name=name,
            phone=phone,
            password_hash=hash_password(pwd),
            is_active=True,
        )
        db.add(u)
        db.flush()
        if rname == ROLE_VOLUNTEER:
            db.add(
                Volunteer(
                    user_id=u.id,
                    availability="WEEKENDS",
                    preferred_location="India",
                    total_hours=Decimal("0.00"),
                    status="ACTIVE",
                    bio="Portal volunteer account.",
                )
            )

    db.commit()
    return {
        "initialized": True,
        "message": "Clean database initialized with roles and login accounts only (zero demo numbers).",
    }


def seed_demo_data(db: Session, *, reset: bool = False) -> dict:
    """Populate realistic demonstration data if empty, or reset and re-seed when reset=True."""
    if reset:
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)

    existing_campaigns = db.execute(select(func.count(Campaign.id))).scalar_one()
    if existing_campaigns > 0 and not reset:
        ensure_roles(db)
        db.commit()
        return {"seeded": False, "message": "Database already populated."}

    now = datetime.now(timezone.utc)
    roles = ensure_roles(db)

    # 1. Core Users (Documented Demo Credentials)
    users_spec = [
        ("admin@sevaledger.org", "Meera Kulkarni", "+91-9820010002", "SevaAdmin@2026", ROLE_NGO_ADMIN),
        ("inventory@sevaledger.org", "Rohan Nair", "+91-9820010003", "SevaInventory@2026", ROLE_INVENTORY_MANAGER),
        ("volunteer@sevaledger.org", "Ananya Sharma", "+91-9820010004", "SevaVolunteer@2026", ROLE_VOLUNTEER),
        ("donor@sevaledger.org", "Vikramaditya Rao", "+91-9820010005", "SevaDonor@2026", ROLE_PUBLIC_DONOR),
    ]
    user_map: dict[str, User] = {}
    for email, name, phone, pwd, rname in users_spec:
        u = User(
            role_id=roles[rname].id,
            email=email,
            full_name=name,
            phone=phone,
            password_hash=hash_password(pwd),
            is_active=True,
        )
        db.add(u)
        db.flush()
        user_map[email] = u

    admin_user = user_map["admin@sevaledger.org"]
    inv_user = user_map["inventory@sevaledger.org"]

    # 2. Campaigns (5 real-world NGO programs)
    campaign_specs = [
        {
            "slug": "clean-water-maharashtra",
            "title": "Clean Water & Filtration — Rural Maharashtra",
            "category": "Water & Sanitation",
            "description": "Installing community bio-sand filtration units and distributing chlorine purification tablets across drought-prone villages in Marathwada.",
            "image_url": "https://images.unsplash.com/photo-1541844053589-346841d0b34c?auto=format&fit=crop&w=900&q=70",
            "location": "Jalna & Beed, Maharashtra",
            "target_amount": Decimal("450000.00"),
            "beneficiaries_target": 1200,
            "beneficiaries_reached": 780,
            "status": "ACTIVE",
        },
        {
            "slug": "poshan-midday-nutrition",
            "title": "Poshan Child Nutrition & Grain Rations",
            "category": "Food & Nutrition",
            "description": "Delivering fortified grain kits, pulses, and pediatric ORS hydration packs to anganwadi centers and migrant families.",
            "image_url": "https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?auto=format&fit=crop&w=900&q=70",
            "location": "Pune & Thane, Maharashtra",
            "target_amount": Decimal("600000.00"),
            "beneficiaries_target": 2000,
            "beneficiaries_reached": 1340,
            "status": "ACTIVE",
        },
        {
            "slug": "assam-flood-medical-relief",
            "title": "Assam Flood Emergency Medical Kits",
            "category": "Disaster & Healthcare",
            "description": "Rapid-response medical kits, ORS sachets, and emergency first-aid deployment for riverine communities impacted by monsoon floods.",
            "image_url": "https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=900&q=70",
            "location": "Guwahati & Kamrup, Assam",
            "target_amount": Decimal("500000.00"),
            "beneficiaries_target": 1500,
            "beneficiaries_reached": 610,
            "status": "ACTIVE",
        },
        {
            "slug": "kanya-stem-solar-study",
            "title": "Kanya STEM & Solar Study Lamps",
            "category": "Education",
            "description": "Equipping rural secondary school girls with solar study lamps, science workbooks, and weekend STEM mentorship.",
            "image_url": "https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=900&q=70",
            "location": "Bengaluru Rural, Karnataka",
            "target_amount": Decimal("320000.00"),
            "beneficiaries_target": 600,
            "beneficiaries_reached": 490,
            "status": "ACTIVE",
        },
        {
            "slug": "winter-shelter-blanket-drive",
            "title": "Winter Shelter & Thermal Blanket Drive",
            "category": "Shelter & Relief",
            "description": "Distributing high-density thermal blankets and dry shelter kits to night-shelter residents across northern districts.",
            "image_url": "https://images.unsplash.com/photo-1469571486292-0ba58a3f068b?auto=format&fit=crop&w=900&q=70",
            "location": "Jaipur, Rajasthan",
            "target_amount": Decimal("250000.00"),
            "beneficiaries_target": 900,
            "beneficiaries_reached": 900,
            "status": "COMPLETED",
        },
    ]

    campaigns: list[Campaign] = []
    for i, cspec in enumerate(campaign_specs):
        c = Campaign(
            **cspec,
            raised_amount=Decimal("0.00"),
            start_date=now - timedelta(days=170 - i * 15),
            created_by=admin_user.id,
        )
        db.add(c)
        db.flush()
        campaigns.append(c)

    # 3. Donors (12 donors including demo donor)
    donor_specs = [
        (user_map["donor@sevaledger.org"].id, "Vikramaditya Rao", "donor@sevaledger.org", "+91-9820010005", "Mumbai"),
        (None, "Priya Menon", "priya.menon@example.org", "+91-9811122334", "Bengaluru"),
        (None, "Siddharth Kapoor", "siddharth.k@example.org", "+91-9822233445", "Delhi"),
        (None, "Kavita Krishnan", "kavita.krishnan@example.org", "+91-9833344556", "Chennai"),
        (None, "Nikhil Joshi", "nikhil.joshi@example.org", "+91-9844455667", "Pune"),
        (None, "Farhan Akhtar", "farhan.a@example.org", "+91-9855566778", "Hyderabad"),
        (None, "Dr. Sunita Verma", "sunita.verma@example.org", "+91-9866677889", "Jaipur"),
        (None, "Ritu Malhotra", "ritu.m@example.org", "+91-9877788990", "Chandigarh"),
        (None, "Arjun Sengupta", "arjun.sg@example.org", "+91-9888899001", "Kolkata"),
        (None, "Deepak Chawla", "deepak.c@example.org", "+91-9899900112", "Ahmedabad"),
        (None, "Neha Bhatia", "neha.bhatia@example.org", "+91-9810011223", "Mumbai"),
        (None, "Pranav Kulkarni", "pranav.k@example.org", "+91-9821122334", "Nagpur"),
    ]
    donors: list[Donor] = []
    for uid, name, email, phone, city in donor_specs:
        d = Donor(user_id=uid, full_name=name, email=email, phone=phone, city=city)
        db.add(d)
        db.flush()
        donors.append(d)

    # 4. 34 Donations across 6 months (31 verified + 2 pending verification + 1 failed)
    amounts = [
        25000, 45000, 18000, 35000, 28000, 55000, 32000, 40000, 48000, 24500,
        62000, 47500, 54000, 50000, 36000, 29500, 56000, 41000, 60000, 35500,
        43500, 50000, 38500, 47500, 42000, 49000, 36500, 65000, 45000, 54000,
        37500, 19000, 14000, 11500,
    ]
    methods = ["UPI_SIM", "CARD_SIM", "NETBANKING_SIM", "BANK_TRANSFER"]

    for idx, amt in enumerate(amounts):
        donor = donors[idx % len(donors)]
        camp = campaigns[idx % len(campaigns)]
        days_ago = max(0, 155 - idx * 4)
        created_ts = now - timedelta(days=days_ago, hours=(idx * 3) % 24)
        don_code = f"SL-DON-2026-{idx + 1:04d}"

        if idx == 31 or idx == 32:
            status = "PENDING"
            pay_status = "CAPTURED"
            source_type = "SANDBOX_DEMO"
        elif idx == 33:
            status = "FAILED"
            pay_status = "FAILED"
            source_type = "SANDBOX_DEMO"
        else:
            status = "VERIFIED"
            pay_status = "CAPTURED"
            source_type = "ADMIN_RECORDED" if idx % 5 == 0 else "SANDBOX_DEMO"

        is_anon = idx % 7 == 0
        dec_amt = Decimal(f"{amt:.2f}")

        don = Donation(
            donation_code=don_code,
            donor_id=donor.id,
            campaign_id=camp.id,
            amount=dec_amt,
            currency="INR",
            is_anonymous=is_anon,
            status=status,
            source_type=source_type,
            message="Supporting transparent community impact (Demo Record).",
            verified_by=admin_user.id if status == "VERIFIED" else None,
            verified_at=created_ts + timedelta(hours=1) if status == "VERIFIED" else None,
            created_at=created_ts,
        )
        db.add(don)
        db.flush()

        pay = Payment(
            donation_id=don.id,
            provider="SANDBOX_GATEWAY" if source_type == "SANDBOX_DEMO" else "MANUAL_BANK",
            sandbox_order_id=f"SBX-ORD-{idx + 1:05d}",
            sandbox_payment_ref=f"SBX-PAY-{uuid.uuid4().hex[:10].upper()}" if pay_status == "CAPTURED" else None,
            payment_method=methods[idx % len(methods)],
            amount=dec_amt,
            status=pay_status,
            raw_metadata_json=json.dumps({"simulated": True, "gateway": "SEVA-SANDBOX"}),
            confirmed_at=created_ts if pay_status == "CAPTURED" else None,
            created_at=created_ts,
        )
        db.add(pay)

        if status == "VERIFIED":
            camp.raised_amount += dec_amt
            receipt = ReceiptRecord(
                receipt_number=f"SL-RCPT-2026-{idx + 1:04d}",
                donation_id=don.id,
                issued_to_name="Anonymous Well-Wisher" if is_anon else donor.full_name,
                amount=dec_amt,
                is_demo_receipt=True,
                verification_code=f"VER-{don_code[-4:]}-{uuid.uuid4().hex[:6].upper()}",
                generated_by=admin_user.id,
                generated_at=created_ts + timedelta(hours=1),
            )
            db.add(receipt)
            append_ledger_entry(
                db,
                transaction_id=don_code,
                transaction_type="DONATION_VERIFIED",
                amount=dec_amt,
                description=f"Verified donation to {camp.title} ({source_type})",
                actor_id=admin_user.id,
                created_at=created_ts + timedelta(hours=1),
            )

    # 5. Expenses (10 realistic expenses tied to campaigns & ledger)
    expense_specs = [
        (0, "Equipment & Filtration", Decimal("85000.00"), "JalShakti BioSystems", "12 community bio-sand water filters installed in Jalna", 90),
        (0, "Water Testing & Logistics", Decimal("32000.00"), "Sahyadri Rural Logistics", "Transport and water quality test kits for 18 villages", 45),
        (1, "Food & Rations", Decimal("115000.00"), "Maharashtra Agro Co-op", "Fortified rice, dal, and millet sacks for Pune anganwadis", 75),
        (1, "Nutrition Supplements", Decimal("48000.00"), "NutriCare India", "Pediatric ORS and micronutrient sachets", 28),
        (2, "Medical Supplies", Decimal("96000.00"), "MedRelief Distributors", "Emergency first-aid kits and antiseptics for Kamrup", 40),
        (2, "Field Transport", Decimal("39000.00"), "Brahmaputra Boat Charter", "Riverine boat transport for flood-affected relief camps", 18),
        (3, "Educational Hardware", Decimal("74000.00"), "SuryaLight Tech", "240 solar LED study lamps for rural STEM students", 52),
        (3, "Learning Materials", Decimal("29500.00"), "Vidya Prakashan", "Bilingual STEM workbooks and geometry kits", 21),
        (4, "Relief Supplies", Decimal("128000.00"), "Jaipur Woollen Co-op", "650 thermal woollen blankets for night shelters", 110),
        (4, "Distribution Ops", Decimal("22000.00"), "PinkCity Volunteers Trust", "Shelter camp distribution logistics", 95),
    ]
    for idx, (c_idx, cat, amt, vendor, desc, days_ago) in enumerate(expense_specs):
        exp_ts = now - timedelta(days=days_ago)
        exp_code = f"SL-EXP-2026-{idx + 1:04d}"
        exp = Expense(
            expense_code=exp_code,
            campaign_id=campaigns[c_idx].id,
            category=cat,
            amount=amt,
            vendor_name=vendor,
            description=desc,
            document_ref=f"INV-{202600 + idx + 1}.pdf",
            transaction_date=exp_ts,
            recorded_by=admin_user.id,
            is_simulated=True,
            created_at=exp_ts,
        )
        db.add(exp)
        db.flush()
        append_ledger_entry(
            db,
            transaction_id=exp_code,
            transaction_type="EXPENSE_RECORDED",
            amount=amt,
            description=f"{cat} — {vendor}: {desc}",
            actor_id=admin_user.id,
            created_at=exp_ts,
        )

    # 6. Beneficiaries (8 privacy-protected community cohorts / households)
    ben_specs = [
        ("SL-BEN-001", "Panchayat Ward 4 Water Collective", "Water & Sanitation", "Jalna Block", "Jalna", 45, "ASSISTED"),
        ("SL-BEN-002", "Anganwadi Center #18 Cohort", "Child Nutrition", "Mulshi Taluka", "Pune", 32, "ACTIVE"),
        ("SL-BEN-003", "Kamrup Riverine Cluster A", "Medical & Flood Relief", "Hajo Circle", "Kamrup", 28, "ASSISTED"),
        ("SL-BEN-004", "Kanya Vidyalaya Hostel Group", "STEM Education", "Devanahalli", "Bengaluru Rural", 40, "ACTIVE"),
        ("SL-BEN-005", "Rain Basera Shelter Unit 2", "Winter Shelter", "Sindhi Camp", "Jaipur", 55, "GRADUATED"),
        ("SL-BEN-006", "Beed Migrant Families Group", "Food & Nutrition", "Patoda", "Beed", 19, "ACTIVE"),
        ("SL-BEN-007", "Majuli Health Sub-Center", "Medical Supplies", "Garamur", "Majuli", 36, "ACTIVE"),
        ("SL-BEN-008", "Thane Tribal Hamlet Unit", "Water & Nutrition", "Shahapur", "Thane", 24, "ACTIVE"),
    ]
    beneficiaries: list[Beneficiary] = []
    for code, name, cat, loc, dist, hh, st in ben_specs:
        b = Beneficiary(
            beneficiary_code=code,
            full_name=name,
            support_category=cat,
            location=loc,
            district=dist,
            household_size=hh,
            status=st,
            notes="Public display uses cohort code only to protect individual beneficiary privacy.",
        )
        db.add(b)
        db.flush()
        beneficiaries.append(b)

    # 7. Inventory Items & Batches (with Expired, Expiring Soon, Healthy, Non-Perishable)
    item_specs = [
        ("SKU-ORS-001", "ORS Pediatric Hydration Packs", "Medical", "boxes", Decimal("25"), "Cool Dry (<25C)", "WHO-formula oral rehydration salts (20 sachets/box)"),
        ("SKU-GRN-002", "Fortified Grain & Dal Ration Kit", "Food", "kits", Decimal("30"), "Dry Warehouse", "10kg fortified rice + 3kg tur dal + cooking oil"),
        ("SKU-MED-003", "Emergency First-Aid Medical Kit", "Medical", "kits", Decimal("15"), "Climate Controlled", "Sterile dressings, antiseptics, analgesics, bandages"),
        ("SKU-WPT-004", "Chlorine Water Purification Tablets", "Water", "packs", Decimal("20"), "Sealed Dry", "100 tablets per pack; treats 2,000L water"),
        ("SKU-SOL-005", "Solar LED Study Lamp", "Education", "units", Decimal("15"), "Dry Shelf", "Rechargeable solar desk lamp with 12hr backup"),
        ("SKU-BLK-006", "High-Density Thermal Blanket", "Shelter", "units", Decimal("20"), "Dry Bale Storage", "Heavy-duty wool blend winter relief blanket"),
    ]
    items: list[InventoryItem] = []
    for sku, name, cat, unit, thresh, storage, desc in item_specs:
        it = InventoryItem(
            sku=sku,
            name=name,
            category=cat,
            unit=unit,
            reorder_threshold=thresh,
            storage_requirements=storage,
            description=desc,
        )
        db.add(it)
        db.flush()
        items.append(it)

    batch_specs = [
        # ORS: 1 expired, 1 expiring in 10 days, 1 healthy
        ("BCH-ORS-EXP", 0, 2, Decimal("18"), Decimal("18"), -12, "Guwahati Hub Rack A1"),
        ("BCH-ORS-10D", 0, 2, Decimal("60"), Decimal("45"), 10, "Guwahati Hub Rack A2"),
        ("BCH-ORS-180", 0, 2, Decimal("120"), Decimal("120"), 180, "Pune Central Store B1"),
        # Grain kits: 1 expiring in 18 days, 1 expiring in 65 days
        ("BCH-GRN-18D", 1, 1, Decimal("80"), Decimal("35"), 18, "Pune Central Store C1"),
        ("BCH-GRN-65D", 1, 1, Decimal("140"), Decimal("140"), 65, "Pune Central Store C2"),
        # First Aid: 1 expiring in 24 days, 1 expiring in 240 days
        ("BCH-MED-24D", 2, 2, Decimal("40"), Decimal("22"), 24, "Guwahati Medical Bay"),
        ("BCH-MED-240", 2, 2, Decimal("75"), Decimal("75"), 240, "Mumbai Depot Med-2"),
        # Water tablets: 1 expired, 1 expiring in 90 days
        ("BCH-WPT-EXP", 3, 0, Decimal("12"), Decimal("12"), -5, "Jalna Field Locker"),
        ("BCH-WPT-90D", 3, 0, Decimal("95"), Decimal("82"), 90, "Jalna Field Locker"),
        # Non-perishable Solar lamps & Blankets (expiry_date = None)
        ("BCH-SOL-NP1", 4, 3, Decimal("100"), Decimal("64"), None, "Bengaluru Hub Shelf D1"),
        ("BCH-BLK-NP1", 5, 4, Decimal("200"), Decimal("14"), None, "Jaipur Shelter Depot"),  # low stock!
    ]

    batches: list[InventoryBatch] = []
    for bcode, it_idx, c_idx, q_init, q_avail, exp_days, loc in batch_specs:
        exp_dt = (now + timedelta(days=exp_days)) if exp_days is not None else None
        if exp_dt is not None and exp_dt < now:
            b_status = "EXPIRED"
        elif exp_dt is not None and exp_dt <= now + timedelta(days=30):
            b_status = "EXPIRING_SOON"
        elif q_avail <= Decimal("15"):
            b_status = "LOW"
        else:
            b_status = "AVAILABLE"

        b = InventoryBatch(
            batch_code=bcode,
            item_id=items[it_idx].id,
            campaign_id=campaigns[c_idx].id,
            quantity_initial=q_init,
            quantity_available=q_avail,
            received_date=now - timedelta(days=35),
            expiry_date=exp_dt,
            storage_location=loc,
            status=b_status,
            qr_payload=f"SEVA-BATCH|{bcode}|{items[it_idx].sku}|{loc}",
        )
        db.add(b)
        db.flush()
        batches.append(b)

    # 8. Historical FEFO Distribution Records (4 records)
    dist_specs = [
        ("SL-DST-2026-0001", 2, 2, 0, 1, Decimal("15"), Decimal("15"), "Hajo Circle, Kamrup", 14),
        ("SL-DST-2026-0002", 1, 1, 1, 3, Decimal("45"), Decimal("45"), "Mulshi Taluka, Pune", 10),
        ("SL-DST-2026-0003", 0, 0, 3, 8, Decimal("13"), Decimal("13"), "Jalna Block, Jalna", 7),
        ("SL-DST-2026-0004", 3, 3, 4, 9, Decimal("36"), Decimal("36"), "Devanahalli, Bengaluru", 4),
    ]
    for dcode, c_idx, b_idx, it_idx, batch_idx, req_q, alloc_q, loc, days_ago in dist_specs:
        ts = now - timedelta(days=days_ago)
        dist = DistributionRecord(
            distribution_code=dcode,
            campaign_id=campaigns[c_idx].id,
            beneficiary_id=beneficiaries[b_idx].id,
            item_id=items[it_idx].id,
            requested_quantity=req_q,
            allocated_quantity=alloc_q,
            location=loc,
            notes="FEFO-verified distribution batch dispatch.",
            distributed_by=inv_user.id,
            distributed_at=ts,
            created_at=ts,
        )
        db.add(dist)
        db.flush()
        db.add(
            InventoryAllocation(
                distribution_id=dist.id,
                batch_id=batches[batch_idx].id,
                allocated_quantity=alloc_q,
                algorithm_used="PYTHON_FALLBACK",
                batch_expiry_snapshot=batches[batch_idx].expiry_date,
                allocated_at=ts,
            )
        )
        append_ledger_entry(
            db,
            transaction_id=dcode,
            transaction_type="INVENTORY_DISTRIBUTED",
            amount=Decimal("0.00"),
            description=f"FEFO allocated {alloc_q} {items[it_idx].unit} of {items[it_idx].name} to {beneficiaries[b_idx].beneficiary_code}",
            actor_id=inv_user.id,
            created_at=ts,
        )

    # 9. Volunteers (11 volunteers including demo volunteer@sevaledger.org)
    volunteer_specs = [
        (user_map["volunteer@sevaledger.org"], "WEEKENDS", "Pune, Maharashtra", 18.5204, 73.8567, Decimal("42.5"), [("Medical First Aid", 5), ("Logistics", 4), ("Nutrition", 4)]),
        (None, "FULL_TIME", "Guwahati, Assam", 26.1445, 91.7362, Decimal("68.0"), [("Crisis Response", 5), ("Medical First Aid", 4), ("Logistics", 5)]),
        (None, "ON_CALL", "Jalna, Maharashtra", 19.8347, 75.8816, Decimal("31.0"), [("Water Testing", 5), ("Community Outreach", 4)]),
        (None, "WEEKENDS", "Bengaluru, Karnataka", 12.9716, 77.5946, Decimal("27.5"), [("Teaching", 5), ("STEM Mentorship", 5), ("Data Entry", 4)]),
        (None, "WEEKDAYS", "Mumbai, Maharashtra", 19.0760, 72.8777, Decimal("51.0"), [("Logistics", 5), ("Inventory Audit", 4), ("Data Entry", 5)]),
        (None, "ON_CALL", "Guwahati, Assam", 26.1445, 91.7362, Decimal("39.0"), [("Boat Logistics", 4), ("Crisis Response", 4), ("Medical First Aid", 3)]),
        (None, "WEEKENDS", "Pune, Maharashtra", 18.5204, 73.8567, Decimal("19.5"), [("Nutrition", 5), ("Community Outreach", 4)]),
        (None, "WEEKDAYS", "Jaipur, Rajasthan", 26.9124, 75.7873, Decimal("44.0"), [("Shelter Ops", 5), ("Logistics", 4)]),
        (None, "FULL_TIME", "Bengaluru, Karnataka", 12.9716, 77.5946, Decimal("60.0"), [("Teaching", 4), ("Solar Hardware", 5), ("STEM Mentorship", 4)]),
        (None, "WEEKENDS", "Thane, Maharashtra", 19.2183, 72.9781, Decimal("22.0"), [("Nutrition", 4), ("Water Testing", 3), ("Community Outreach", 5)]),
        (None, "ON_CALL", "Jalna, Maharashtra", 19.8347, 75.8816, Decimal("34.5"), [("Water Testing", 4), ("Logistics", 4)]),
    ]
    vol_names = [
        None, "Bikram Bora", "Sneha Patil", "Karthik Iyer", "Zoya Merchant",
        "Hitesh Kalita", "Pooja Deshpande", "Mahendra Rathore", "Divya Hegde",
        "Omkar Sawant", "Vaishali Shinde",
    ]
    volunteers: list[Volunteer] = []
    for idx, (existing_u, avail, loc, lat, lng, hrs, skills) in enumerate(volunteer_specs):
        if existing_u is None:
            u = User(
                role_id=roles[ROLE_VOLUNTEER].id,
                email=f"vol{idx + 1}@sevaledger.org",
                full_name=vol_names[idx],
                phone=f"+91-98300{idx + 1:05d}",
                password_hash=hash_password("SevaVolunteer@2026"),
                is_active=True,
            )
            db.add(u)
            db.flush()
        else:
            u = existing_u

        v = Volunteer(
            user_id=u.id,
            availability=avail,
            preferred_location=loc,
            latitude=lat,
            longitude=lng,
            total_hours=hrs,
            status="ACTIVE",
            bio="Committed field volunteer verified for SEVA-LEDGER community operations.",
        )
        db.add(v)
        db.flush()
        for sname, prof in skills:
            db.add(VolunteerSkill(volunteer_id=v.id, skill_name=sname, proficiency_level=prof))
        volunteers.append(v)
    db.flush()

    # 10. Events (4 geo-fenced field events)
    event_specs = [
        ("Pune Anganwadi Nutrition Dispatch", 1, "Sorting and distributing fortified grain kits across Mulshi centers.", "Pune Central Relief Hub", 18.5204, 73.8567, 500, 1),
        ("Guwahati Flood Medical Camp", 2, "Emergency ORS & first-aid triage camp for flood-affected families.", "Kamrup Field Camp", 26.1445, 91.7362, 600, 3),
        ("Jalna Water Filter Installation", 0, "Installing bio-sand water filters and testing residual chlorine.", "Jalna Block Panchayat", 19.8347, 75.8816, 750, 5),
        ("Bengaluru STEM Mentorship Workshop", 3, "Hands-on solar lamp assembly and science tutoring for rural girls.", "Devanahalli Govt School", 13.2466, 77.7118, 500, 7),
    ]
    events: list[Event] = []
    for title, c_idx, desc, loc_name, lat, lng, rad, days_ahead in event_specs:
        ev = Event(
            title=title,
            campaign_id=campaigns[c_idx].id,
            description=desc,
            location_name=loc_name,
            latitude=lat,
            longitude=lng,
            allowed_radius_meters=rad,
            start_time=now + timedelta(days=days_ahead),
            end_time=now + timedelta(days=days_ahead, hours=6),
            status="ACTIVE" if days_ahead <= 2 else "UPCOMING",
            created_by=admin_user.id,
        )
        db.add(ev)
        db.flush()
        events.append(ev)

    # 11. Volunteer Tasks (with explainable skill match scores)
    task_specs = [
        (0, 1, "Anganwadi Ration Pack Verification & Dispatch", "Verify expiry batches and coordinate delivery of 35 fortified grain kits.", ["Nutrition", "Logistics"], "Pune, Maharashtra", "HIGH", 0, "ASSIGNED", 5.0),
        (1, 2, "Flood Camp Medical Triage Support", "Assist field nurses with ORS hydration packs and first-aid kit distribution.", ["Medical First Aid", "Crisis Response"], "Guwahati, Assam", "CRITICAL", 1, "IN_PROGRESS", 6.0),
        (2, 0, "Village Borewell Chlorine Water Testing", "Test drinking water TDS and chlorine levels post tablet distribution.", ["Water Testing", "Community Outreach"], "Jalna, Maharashtra", "HIGH", None, "OPEN", 4.5),
        (3, 3, "Solar Lamp Assembly & STEM Mentoring", "Guide students through solar study lamp setup and physics worksheets.", ["Teaching", "STEM Mentorship"], "Bengaluru, Karnataka", "MEDIUM", 3, "ASSIGNED", 4.0),
        (0, 1, "Pune Warehouse Barcode & Batch Audit", "Scan batch QR codes and reconcile stock ledger counts.", ["Inventory Audit", "Data Entry"], "Pune, Maharashtra", "MEDIUM", None, "OPEN", 3.5),
        (1, 2, "Boat Relief Dispatch Coordination", "Coordinate riverine boat loading for emergency medical kits.", ["Boat Logistics", "Crisis Response"], "Guwahati, Assam", "CRITICAL", 5, "COMPLETED", 8.0),
        (2, 0, "Community Hygiene Awareness Session", "Conduct safe-water storage briefing for village women's self-help groups.", ["Community Outreach", "Water Testing"], "Thane, Maharashtra", "MEDIUM", None, "OPEN", 3.0),
    ]
    for ev_idx, c_idx, title, desc, req_skills, loc, prio, vol_idx, st, hrs in task_specs:
        assigned_v = volunteers[vol_idx] if vol_idx is not None else None
        score, expl = (None, "")
        if assigned_v is not None:
            v_skills = [(s.skill_name, s.proficiency_level) for s in assigned_v.skills]
            score, expl = score_volunteer_for_task(
                volunteer_skills=v_skills,
                volunteer_availability=assigned_v.availability,
                volunteer_location=assigned_v.preferred_location,
                volunteer_status=assigned_v.status,
                task_required_skills=req_skills,
                task_location=loc,
                task_priority=prio,
            )
        db.add(
            VolunteerTask(
                event_id=events[ev_idx].id,
                campaign_id=campaigns[c_idx].id,
                title=title,
                description=desc,
                required_skills_json=json.dumps(req_skills),
                preferred_location=loc,
                priority=prio,
                assigned_volunteer_id=assigned_v.id if assigned_v else None,
                match_score=score,
                match_explanation=expl,
                estimated_hours=Decimal(str(hrs)),
                status=st,
                due_date=now + timedelta(days=5),
            )
        )

    # 12. Sample Volunteer Attendance Records
    db.add(
        VolunteerAttendance(
            volunteer_id=volunteers[0].id,
            event_id=events[0].id,
            check_in_time=now - timedelta(days=2),
            check_out_time=now - timedelta(days=2) + timedelta(hours=4),
            recorded_lat=18.5210,
            recorded_lng=73.8572,
            distance_meters=85.4,
            within_radius=True,
            is_demo_location=True,
            status="PRESENT",
            notes="Demo geolocation check-in within 500m radius.",
        )
    )
    db.add(
        VolunteerAttendance(
            volunteer_id=volunteers[1].id,
            event_id=events[1].id,
            check_in_time=now - timedelta(days=1),
            recorded_lat=26.1450,
            recorded_lng=91.7368,
            distance_meters=81.6,
            within_radius=True,
            is_demo_location=True,
            status="PRESENT",
            notes="Flood relief camp attendance verified.",
        )
    )

    # 13. Notifications
    notifs = [
        (ROLE_INVENTORY_MANAGER, "Expiring Batch Alert: BCH-ORS-10D", "45 boxes of ORS Pediatric Hydration Packs expire in 10 days. Prioritize via FEFO.", "WARNING", "/inventory/alerts"),
        (ROLE_INVENTORY_MANAGER, "Low Stock Alert: BCH-BLK-NP1", "High-Density Thermal Blanket stock (14 units) is below reorder threshold (20).", "ALERT", "/inventory/alerts"),
        (ROLE_NGO_ADMIN, "2 Pending Sandbox Donations", "Donations SL-DON-2026-0032 and SL-DON-2026-0033 are captured and awaiting verification.", "INFO", "/admin/donations"),
        (ROLE_VOLUNTEER, "New Task Assigned in Pune", "You are matched (92.5%) for Anganwadi Ration Pack Verification & Dispatch.", "SUCCESS", "/volunteer/tasks"),
    ]
    for role_t, title, msg, sev, link in notifs:
        db.add(Notification(role_target=role_t, title=title, message=msg, severity=sev, link_path=link))

    db.commit()
    return {
        "seeded": True,
        "message": "SEVA-LEDGER demonstration dataset initialized cleanly.",
        "counts": {
            "campaigns": len(campaigns),
            "donations": len(amounts),
            "expenses": len(expense_specs),
            "beneficiaries": len(beneficiaries),
            "inventory_items": len(items),
            "inventory_batches": len(batches),
            "volunteers": len(volunteers),
        },
    }
