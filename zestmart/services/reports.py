from __future__ import annotations

import csv
import io
from datetime import date, datetime, time

import openpyxl
from openpyxl.styles import Font

from zestmart.models import Order


def _parse_date_bound(value: str | date | datetime | None, *, end_of_day: bool = False) -> datetime | None:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        return value
    if isinstance(value, date):
        return datetime.combine(value, time.max if end_of_day else time.min)
    parsed = date.fromisoformat(str(value).strip())
    return datetime.combine(parsed, time.max if end_of_day else time.min)


def _filtered_orders(
    start_date: str | date | datetime | None = None,
    end_date: str | date | datetime | None = None,
    *,
    exclude_rejected: bool = True,
) -> list[Order]:
    query = Order.query
    if exclude_rejected:
        query = query.filter(Order.status != "Rejected")

    start_dt = _parse_date_bound(start_date, end_of_day=False)
    end_dt = _parse_date_bound(end_date, end_of_day=True)
    if start_dt is not None:
        query = query.filter(Order.created_at >= start_dt)
    if end_dt is not None:
        query = query.filter(Order.created_at <= end_dt)

    return query.order_by(Order.created_at.desc()).all()


def compute_profit_summary(
    start_date: str | date | datetime | None = None,
    end_date: str | date | datetime | None = None,
) -> dict:
    """Compute Revenue, COGS, Gross Profit, and per-item breakdown excluding Rejected orders."""
    orders = _filtered_orders(start_date, end_date, exclude_rejected=True)

    revenue = 0
    cogs = 0
    delivery_fees = 0
    total_collected = 0
    item_map: dict[tuple[str, str], dict] = {}

    for order in orders:
        delivery_fees += int(order.delivery_fee or 0)
        total_collected += int(order.total_amount or 0)
        for item in order.items:
            item_rev = int(item.line_total or 0)
            item_cogs = int(item.cost_price_snapshot or 0) * int(item.quantity or 0)
            revenue += item_rev
            cogs += item_cogs

            key = (item.product_name_snapshot, item.unit_label_snapshot)
            entry = item_map.setdefault(
                key,
                {
                    "product_name": item.product_name_snapshot,
                    "unit_label": item.unit_label_snapshot,
                    "qty_sold": 0,
                    "revenue": 0,
                    "cogs": 0,
                    "gross_profit": 0,
                },
            )
            entry["qty_sold"] += int(item.quantity or 0)
            entry["revenue"] += item_rev
            entry["cogs"] += item_cogs
            entry["gross_profit"] = entry["revenue"] - entry["cogs"]

    items = sorted(item_map.values(), key=lambda x: x["revenue"], reverse=True)
    return {
        "order_count": len(orders),
        "revenue": revenue,
        "delivery_fees": delivery_fees,
        "total_collected": total_collected,
        "cogs": cogs,
        "gross_profit": revenue - cogs,
        "items": items,
    }


def export_profit_xlsx(
    start_date: str | date | datetime | None = None,
    end_date: str | date | datetime | None = None,
) -> bytes:
    """Generate an Excel (.xlsx) workbook with Monthly_Dashboard and Item_Profit_Tracker sheets."""
    summary = compute_profit_summary(start_date, end_date)
    wb = openpyxl.Workbook()

    ws_dash = wb.active
    ws_dash.title = "Monthly_Dashboard"
    ws_dash.append(["Metric", "Value"])
    for cell in ws_dash[1]:
        cell.font = Font(bold=True)

    ws_dash.append(["Order Count", summary["order_count"]])
    ws_dash.append(["Product Revenue (₹)", summary["revenue"]])
    ws_dash.append(["Delivery Fees (₹)", summary["delivery_fees"]])
    ws_dash.append(["Total Collected (₹)", summary["total_collected"]])
    ws_dash.append(["COGS (₹)", summary["cogs"]])
    ws_dash.append(["Gross Profit (₹)", summary["gross_profit"]])

    ws_items = wb.create_sheet(title="Item_Profit_Tracker")
    ws_items.append(["Product", "Unit", "Qty Sold", "Revenue (₹)", "COGS (₹)", "Gross Profit (₹)"])
    for cell in ws_items[1]:
        cell.font = Font(bold=True)

    for row in summary["items"]:
        ws_items.append(
            [
                row["product_name"],
                row["unit_label"],
                row["qty_sold"],
                row["revenue"],
                row["cogs"],
                row["gross_profit"],
            ]
        )

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _sanitize_csv_cell(value: object) -> str:
    text = str(value if value is not None else "")
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + text
    return text


def export_orders_csv(
    start_date: str | date | datetime | None = None,
    end_date: str | date | datetime | None = None,
) -> str:
    """Export orders as CSV text with formula-injection sanitization."""
    orders = _filtered_orders(start_date, end_date, exclude_rejected=False)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Order Number",
            "Created At",
            "Customer Name",
            "Customer Phone",
            "Fulfillment",
            "Status",
            "Payment Method",
            "Payment Status",
            "Subtotal",
            "Delivery Fee",
            "Total Amount",
        ]
    )
    for order in orders:
        writer.writerow(
            [
                _sanitize_csv_cell(order.order_number),
                _sanitize_csv_cell(order.created_at.strftime("%Y-%m-%d %H:%M:%S") if order.created_at else ""),
                _sanitize_csv_cell(order.customer_name),
                _sanitize_csv_cell(order.customer_phone),
                _sanitize_csv_cell(order.fulfillment_type),
                _sanitize_csv_cell(order.status),
                _sanitize_csv_cell(order.payment_method),
                _sanitize_csv_cell(order.payment_status),
                order.subtotal,
                order.delivery_fee,
                order.total_amount,
            ]
        )
    return output.getvalue()
