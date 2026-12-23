import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.rows import dict_row

from main import app

TEST_DSN = os.environ.get("TEST_DATABASE_URL")


@unittest.skipUnless(TEST_DSN, "Set TEST_DATABASE_URL to run PostgreSQL integration tests")
class InventoryTests(unittest.TestCase):
    def setUp(self):
        schema = "test_inventory_" + uuid4().hex
        with psycopg.connect(TEST_DSN) as conn:
            conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))

        def drop_schema():
            with psycopg.connect(TEST_DSN) as conn:
                conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))

        self.addCleanup(drop_schema)

        def connect_for_test():
            return psycopg.connect(TEST_DSN, options=f"-c search_path={schema}", row_factory=dict_row)

        with connect_for_test() as conn:
            conn.execute(Path(__file__).with_name("schema.sql").read_text(encoding="utf-8"))

        patcher = patch("db.connect", new=connect_for_test)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)
        response = self.client.post("/api/products", json={"name": "USB Cable", "sku": "USB-01"})
        self.assertEqual(response.status_code, 201)
        self.product = response.json()["id"]
        self.warehouse = self.create_warehouse("North")

    def create_warehouse(self, name):
        response = self.client.post("/api/warehouses", json={"name": name})
        self.assertEqual(response.status_code, 201)
        return response.json()["id"]

    def move(self, direction, quantity, warehouse=None, client=None):
        return (client or self.client).post(
            "/api/movements",
            json={
                "product_id": self.product,
                "warehouse_id": warehouse or self.warehouse,
                "direction": direction,
                "quantity": quantity,
            },
        )

    def test_catalog_updates_and_errors(self):
        product = {"name": "USB-C Cable", "sku": "USB-C"}
        warehouse = {"name": "North Depot"}
        self.assertEqual(self.client.put(f"/api/products/{self.product}", json=product).status_code, 200)
        self.assertEqual(self.client.put(f"/api/warehouses/{self.warehouse}", json=warehouse).status_code, 200)
        self.assertEqual(self.client.get("/api/products").json(), [{"id": self.product, **product}])
        self.assertEqual(self.client.get("/api/warehouses").json(), [{"id": self.warehouse, **warehouse}])
        self.assertEqual(self.client.post("/api/products", json=product).status_code, 409)
        self.assertEqual(self.client.post("/api/warehouses", json=warehouse).status_code, 409)
        self.assertEqual(self.client.put("/api/products/999", json=product).status_code, 404)
        self.assertEqual(self.client.put("/api/warehouses/0", json=warehouse).status_code, 422)

    def test_low_stock_and_multiple_warehouses(self):
        south = self.create_warehouse("South")
        self.assertEqual(self.move("in", 20).status_code, 201)
        self.assertEqual(self.move("out", 12).status_code, 201)
        self.assertEqual(self.move("in", 30, warehouse=south).status_code, 201)
        self.assertEqual(self.move("out", 9).status_code, 409)
        dashboard = self.client.get("/api/dashboard").json()
        self.assertEqual({row["warehouse_name"]: row["quantity"] for row in dashboard["stock"]},
                         {"North": 8, "South": 30})
        self.assertEqual([row["warehouse_name"] for row in dashboard["alerts"]], ["North"])
        self.assertEqual(len(self.client.get("/api/movements").json()), 3)
        result = self.client.put(f"/api/stock/{self.product}/{self.warehouse}/reorder-level",
                                 json={"reorder_level": 7})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(self.client.get("/api/dashboard").json()["alerts"], [])

    def test_concurrent_withdrawals_cannot_oversell(self):
        self.assertEqual(self.move("in", 10).status_code, 201)
        start = Barrier(2)

        def withdraw():
            with TestClient(app) as client:
                start.wait(timeout=5)
                return self.move("out", 7, client=client).status_code

        with ThreadPoolExecutor(max_workers=2) as pool:
            requests = [pool.submit(withdraw) for _ in range(2)]
            self.assertEqual(sorted(request.result(timeout=10) for request in requests), [201, 409])
        self.assertEqual(self.client.get("/api/dashboard").json()["stock"][0]["quantity"], 3)
        self.assertEqual(len(self.client.get("/api/movements").json()), 2)
