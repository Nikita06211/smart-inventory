from fastapi import APIRouter

from alerts import low_stock_alerts
from inventory import dashboard_snapshot

router = APIRouter(tags=["Dashboard"])


@router.get("/dashboard")
def dashboard():
    stock, recent = dashboard_snapshot()
    return {"stock": stock, "alerts": low_stock_alerts(stock), "recent_movements": recent}
