# Smart Inventory

A React dashboard and FastAPI API for tracking stock by product and warehouse. Record stock in or out, review movement history, and see automatic low-stock warnings. The dashboard includes a stock-versus-limit chart built from current inventory data.

## Run with Docker

Start Docker Desktop (or Docker Engine with Compose) and run this from the project root:

```sh
docker compose up --build
```

Open <http://127.0.0.1:8088>. Compose starts PostgreSQL, applies the initial schema, and serves the React dashboard. If port 8088 is unavailable, set `INVENTORY_PORT` to another free port before starting (`$env:INVENTORY_PORT = '8090'` in PowerShell). Run `docker compose down` to stop the app; data is kept in a Docker volume. The Docker defaults are for local development only.

## Run without Docker

Requirements: Python 3.12, Node.js 22.12+ and npm, and a running PostgreSQL instance.

1. Create an empty PostgreSQL database and set `DATABASE_URL` in the backend terminal to its connection URL, e.g. `postgresql://USER:PASSWORD@127.0.0.1:5432/inventory`. Use `export DATABASE_URL='...'` in Bash or `$env:DATABASE_URL = '...'` in PowerShell.
2. Run the backend:
   ```sh
   cd backend
   python -m venv ../.venv
   # Activate: source ../.venv/bin/activate (macOS/Linux)
   # Activate: ..\.venv\Scripts\Activate.ps1 (Windows PowerShell)
   python -m pip install -r requirements.txt
   python db.py
   python -m uvicorn main:app --reload
   ```
   `python db.py` applies the initial schema. API docs: <http://127.0.0.1:8000/docs>.
3. In another terminal, from the project root:
   ```sh
   cd frontend
   npm ci
   npm run dev
   ```
   Open <http://localhost:5173>. Vite proxies `/api` requests to FastAPI on port 8000.

## Quick demo

1. Add a product named **USB Cable** with SKU **USB-01** and add **North** and **South** warehouses.
2. In **Stock Movements**, record **20 in** and then **12 out** for USB Cable in North. Optionally record **30 in** for South.
3. Open **Dashboard**. North shows **8** left and a **Low stock** warning. South has a separate balance. Attempting to remove 9 from North is rejected, and no movement is logged.
4. Edit the North low-stock limit to **7**. The warning clears without altering the stock balance.

## Data model

| Table | Role |
| --- | --- |
| `products` | Product ID, name and unique SKU. |
| `warehouses` | Warehouse ID and unique name. |
| `inventory` | One row per product–warehouse pair (composite primary key). Holds quantity and reorder level. The first successful stock-in creates the row. |
| `stock_movements` | Movement direction, positive quantity, resulting balance, and timestamp. The pair references an inventory row. |

Products and warehouses each have a one-to-many relationship with inventory. An inventory row has many movements. PostgreSQL constraints enforce uniqueness, references, and nonnegative balances.

## Architecture and trade-offs

**Backend layout:** `backend/main.py` creates the app and registers the routers in `backend/routes/`. The routers handle HTTP requests and errors, `backend/schemas.py` validates inputs, and `backend/catalog_store.py` and `backend/inventory.py` handle database operations.

**Alerts:** `backend/alerts.py` derives alerts from committed stock in the dashboard snapshot. A row is flagged when quantity is at or below its reorder level (default 10). The movement writer in `backend/inventory.py` never calls the alert rule. Alerts need no second database write, so there is no risk of a stored alert falling out of sync with its balance. A future worker could consume committed movement events for notifications or fast-depletion detection.

**Real-time across users:** The dashboard polls every five seconds after the previous fetch completes. This works with multiple API instances and needs no persistent connections, but users see changes on the next poll and unchanged data still costs a request. For instant updates, a WebSocket could send a small inventory-changed event after the write commits, then clients could re-fetch the snapshot. Multiple API instances would need a shared message channel; clients should re-fetch after reconnecting to recover missed events.

**Concurrent writes:** A movement creates the inventory row if missing, then locks it with PostgreSQL `SELECT … FOR UPDATE`. It checks available stock and saves both the new balance and movement in one transaction. A second withdrawal of the same item in the same warehouse must wait and then sees the committed balance; it gets HTTP 409 if the remaining quantity is too low. Updates to different product–warehouse pairs don’t take the same row lock. The dashboard reads balances and recent movements in one consistent database snapshot.

## Checks

- Frontend production build: `cd frontend && npm ci && npm run build`.
- Backend integration tests: from `backend`, run `python -m pip install -r requirements-dev.txt`, set `TEST_DATABASE_URL` to a local PostgreSQL test database whose user can create schemas, and run `python -m unittest -v`. Tests create and clean up isolated schemas. They cover low-stock alerts, independent warehouse balances, rejected movements, threshold changes, and simultaneous withdrawals.

## Known limitations

Local demo only: no login or roles, warehouse transfers, notifications, persistent alert history, forecasting, or WebSockets. History displays the most recent 100 movements. The dashboard loads all stock records and the API opens connections per request; a larger deployment would need pagination, a connection pool, and a migration tool for schema changes.
