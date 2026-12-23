from fastapi import FastAPI

from routes import catalog, dashboard, stock

app = FastAPI(title="Smart Inventory")

for router in (catalog.router, stock.router, dashboard.router):
    app.include_router(router, prefix="/api")
