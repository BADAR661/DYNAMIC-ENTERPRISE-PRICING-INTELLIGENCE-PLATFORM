from datetime import date
from pathlib import Path

import pandas as pd


SALES_PATH = (
    Path(__file__).resolve().parents[2]
    / "data"
    / "processed"
    / "enriched_pricing_dataset.csv"
)


def summarize_sales(sales: pd.DataFrame) -> dict[str, int | float]:
    units = int(sales["quantity_sold"].sum())
    revenue = round(float(sales["revenue"].sum()), 2)
    return {
        "units": units,
        "revenue": revenue,
        "average_price": round(revenue / units, 2) if units else 0,
        "cost": round(float(sales["cost"].sum()), 2),
        "recommended_revenue": round(float(sales["recommended_revenue"].sum()), 2),
    }


def load_overview(
    months: int,
    product_id: str | None,
    start_date: date | None,
    end_date: date | None,
) -> dict[str, object]:
    sales = pd.read_csv(SALES_PATH, parse_dates=["sale_date"])
    if sales.empty:
        raise ValueError("The sales dataset is empty.")

    first_sale = sales["sale_date"].min()
    last_sale = sales["sale_date"].max()
    if start_date is not None and end_date is not None:
        start, end = pd.Timestamp(start_date), pd.Timestamp(end_date)
        previous_start = start - (end - start + pd.Timedelta(days=1))
    else:
        last_month = last_sale.to_period("M")
        last_complete_month = last_month if last_sale.is_month_end else last_month - 1
        if last_complete_month < first_sale.to_period("M"):
            last_complete_month = last_month
        first_month = last_complete_month - (months - 1)
        start = first_month.start_time
        end = min(last_complete_month.end_time.normalize(), last_sale)
        previous_start = (first_month - months).start_time

    if product_id:
        sales = sales[sales["product_id"] == product_id]
    sales = sales.assign(
        revenue=sales["quantity_sold"] * sales["selling_price"],
        cost=sales["quantity_sold"] * sales["cost_price"],
        recommended_revenue=sales["quantity_sold"] * sales["recommended_price"],
    )

    dates = sales["sale_date"]
    current = sales[dates.between(start, end)]
    previous = sales[(dates >= previous_start) & (dates < start)]
    monthly = []
    for month in pd.period_range(start, end, freq="M"):
        month_sales = current[current["sale_date"].dt.to_period("M") == month]
        weeks = (month_sales["sale_date"].dt.day - 1) // 7
        weekly_revenue = month_sales.groupby(weeks)["revenue"].sum()
        monthly.append({
            "month": str(month),
            **summarize_sales(month_sales),
            "weekly_revenue": [round(float(weekly_revenue.get(week, 0)), 2) for week in range(5)],
        })

    return {
        "start_date": start.date().isoformat(),
        "end_date": end.date().isoformat(),
        "first_sale_date": first_sale.date().isoformat(),
        "last_sale_date": last_sale.date().isoformat(),
        "totals": summarize_sales(current),
        "previous": summarize_sales(previous) if not previous.empty else None,
        "monthly": monthly,
        "regions": [
            {"city": city, **summarize_sales(region_sales)}
            for city, region_sales in current.groupby("region")
        ],
    }
