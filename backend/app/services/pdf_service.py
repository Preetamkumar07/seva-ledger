"""ReportLab PDF generation and QR code generation service.

All generated donation receipts are explicitly labeled as DEMONSTRATION RECEIPTS
for local educational / project evaluation purposes and are NOT valid statutory
80G tax-exemption certificates or Form 10BE filings.
"""

from datetime import datetime, timezone
from io import BytesIO
import qrcode
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image as RLImage
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


EMERALD = colors.HexColor("#059669")
NAVY = colors.HexColor("#0F172A")
SLATE = colors.HexColor("#475569")
LIGHT_BG = colors.HexColor("#F8FAFC")
BORDER = colors.HexColor("#CBD5E1")


def generate_qr_png_bytes(payload: str, box_size: int = 8) -> bytes:
    """Render a QR code PNG into memory."""
    qr = qrcode.QRCode(version=1, box_size=box_size, border=2)
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0F172A", back_color="white")
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _header_styles():
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "SevaTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=NAVY,
        spaceAfter=4,
    )
    sub_style = ParagraphStyle(
        "SevaSub",
        parent=styles["Normal"],
        fontSize=9.5,
        textColor=SLATE,
        spaceAfter=10,
    )
    notice_style = ParagraphStyle(
        "SevaNotice",
        parent=styles["Normal"],
        fontSize=8.5,
        textColor=colors.HexColor("#991B1B"),
        backColor=colors.HexColor("#FEF2F2"),
        borderPadding=6,
        spaceAfter=10,
    )
    return title_style, sub_style, notice_style


def build_donation_receipt_pdf(
    *,
    receipt_number: str,
    donation_code: str,
    donor_name: str,
    campaign_title: str,
    amount: str,
    currency: str,
    payment_method: str,
    status: str,
    source_type: str,
    verification_code: str,
    created_at: datetime,
) -> bytes:
    """Generate a cleanly formatted demonstration donation receipt PDF with QR code."""
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm)
    title_style, sub_style, notice_style = _header_styles()

    qr_bytes = generate_qr_png_bytes(f"SEVA-RECEIPT|{receipt_number}|{donation_code}|{verification_code}", box_size=5)
    qr_img = RLImage(BytesIO(qr_bytes), width=28 * mm, height=28 * mm)

    elements = [
        Paragraph("SEVA-LEDGER — Donation Receipt (Demonstration)", title_style),
        Paragraph("Every Rupee Has a Purpose. Every Resource Creates an Impact.", sub_style),
        Paragraph(
            "<b>DEMONSTRATION NOTICE:</b> This document is a system-generated demonstration receipt "
            "for educational and project verification purposes only. It is <b>NOT</b> an official "
            "statutory Section 80G certificate or Form 10BE tax document.",
            notice_style,
        ),
        Spacer(1, 6),
    ]

    norm_ts = created_at.replace(tzinfo=timezone.utc) if created_at.tzinfo is None else created_at
    details = [
        ["Receipt Number", receipt_number],
        ["Donation Tracking ID", donation_code],
        ["Donor Name", donor_name],
        ["Campaign", campaign_title],
        ["Contribution Amount", f"{currency} {amount}"],
        ["Payment Mode", f"{payment_method} ({source_type})"],
        ["Donation Status", status],
        ["Verification Code", verification_code],
        ["Recorded Timestamp (UTC)", norm_ts.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")],
    ]

    table = Table(details, colWidths=[58 * mm, 112 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("TEXTCOLOR", (0, 0), (0, -1), NAVY),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(table)
    elements.append(Spacer(1, 14))

    qr_row = Table(
        [
            [
                qr_img,
                Paragraph(
                    f"<b>Public Audit Verification</b><br/>Track this contribution anytime at "
                    f"<b>/track-donation</b> using ID <b>{donation_code}</b>.<br/>"
                    f"Generated UTC: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
                    sub_style,
                ),
            ]
        ],
        colWidths=[34 * mm, 136 * mm],
    )
    qr_row.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    elements.append(qr_row)

    doc.build(elements)
    return buf.getvalue()


def build_tabular_report_pdf(
    *,
    report_title: str,
    subtitle: str,
    summary_lines: list[tuple[str, str]],
    headers: list[str],
    rows: list[list[str]],
    col_widths_mm: list[float] | None = None,
) -> bytes:
    """Generate a structured SaaS-grade NGO PDF report using ReportLab."""
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm)
    title_style, sub_style, notice_style = _header_styles()

    elements = [
        Paragraph(f"SEVA-LEDGER — {report_title}", title_style),
        Paragraph(
            f"{subtitle} | Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
            sub_style,
        ),
        Paragraph(
            "<b>PROJECT REPORT NOTICE:</b> Compiled live from SEVA-LEDGER database records. "
            "Includes clearly marked demonstration / simulated entries where applicable; not a statutory audit filing.",
            notice_style,
        ),
    ]

    if summary_lines:
        sum_table = Table(summary_lines, colWidths=[65 * mm, 117 * mm])
        sum_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        elements.append(sum_table)
        elements.append(Spacer(1, 10))

    table_data = [headers] + (rows if rows else [["No records available"] + [""] * (len(headers) - 1)])
    widths = [w * mm for w in col_widths_mm] if col_widths_mm else None
    data_table = Table(table_data, colWidths=widths, repeatRows=1)
    data_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG]),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(data_table)

    doc.build(elements)
    return buf.getvalue()
