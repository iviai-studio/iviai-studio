from __future__ import annotations

import json
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from forgehub_backend import main as backend_main
from forgehub_backend.comfy_cloud_client import ComfyCloudClient
from forgehub_backend.config import SETTINGS
from forgehub_backend.runpod_client import get_account_balance


class _FakeResponse:
    def __init__(self, status: int, payload: Any):
        self.status = status
        self.ok = 200 <= status < 300
        self._payload = payload

    async def text(self) -> str:
        if isinstance(self._payload, str):
            return self._payload
        return json.dumps(self._payload)

    async def json(self, content_type: str | None = None) -> Any:
        return self._payload

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


class _FakeSession:
    def __init__(self, routes: dict[tuple[str, str], _FakeResponse]):
        self._routes = routes

    def get(self, url: str, **kwargs: Any):
        return self._routes[("GET", url)]

    def post(self, url: str, **kwargs: Any):
        return self._routes[("POST", url)]

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False


@pytest.mark.asyncio
async def test_runpod_balance_rest_v2():
    fake_session = _FakeSession(
        {
            ("GET", "https://api.runpod.io/v2/billing/balance"): _FakeResponse(
                200, {"balanceAmount": 42.75, "billingMode": "PREPAID"}
            )
        }
    )
    with patch("forgehub_backend.runpod_client.aiohttp.ClientSession", return_value=fake_session):
        res = await get_account_balance(api_key="rp_test_key")

    assert res["balance_usd"] == 42.75
    assert res["billing_mode"] == "PREPAID"
    assert res["source"] == "rest_v2"


@pytest.mark.asyncio
async def test_runpod_balance_graphql_fallback():
    fake_session = _FakeSession(
        {
            ("GET", "https://api.runpod.io/v2/billing/balance"): _FakeResponse(404, "Not found"),
            ("POST", "https://api.runpod.io/graphql"): _FakeResponse(
                200, {"data": {"myself": {"clientBalance": 19.5, "currentSpendPerHr": 0.44}}}
            ),
        }
    )
    with patch("forgehub_backend.runpod_client.aiohttp.ClientSession", return_value=fake_session):
        res = await get_account_balance(api_key="rp_test_key")

    assert res["balance_usd"] == 19.5
    assert res["spend_per_hr"] == 0.44
    assert res["source"] == "graphql"


@pytest.mark.asyncio
async def test_comfy_cloud_balance_available_and_fallback():
    client = ComfyCloudClient(api_key="comfy_test_key")
    ok_session = _FakeSession(
        {
            ("GET", "https://api.comfy.org/customers/balance"): _FakeResponse(
                200,
                {
                    "amount_cents": 412.3030694375,
                    "amount_micros": 412.3030694375,
                    "effective_balance_cents": 411.9442688975,
                    "effective_balance_micros": 411.9442688975,
                    "pending_charges_cents": 0.35880054,
                },
            )
        }
    )
    with patch("forgehub_backend.comfy_cloud_client.aiohttp.ClientSession", return_value=ok_session):
        res_ok = await client.get_balance()

    assert res_ok["available"] is True
    assert res_ok["credits"] == 869
    assert res_ok["usd"] == 4.12
    assert res_ok["pending_credits"] == 1
    assert res_ok["portal_url"] == "https://platform.comfy.org"

    fail_session = _FakeSession(
        {
            ("GET", "https://api.comfy.org/customers/balance"): _FakeResponse(401, "Unauthorized")
        }
    )
    with patch("forgehub_backend.comfy_cloud_client.aiohttp.ClientSession", return_value=fail_session):
        with patch.object(client, "get_user", new=AsyncMock(return_value={"id": "u1"})):
            res_fallback = await client.get_balance()

    assert res_fallback["available"] is False
    assert res_fallback["credits"] is None
    assert res_fallback["portal_url"] == "https://platform.comfy.org"
    await client.close()


def test_balances_endpoint_and_cache(monkeypatch: pytest.MonkeyPatch):
    backend_main._balances_cache = None
    backend_main._balances_cache_ts = 0.0

    monkeypatch.setattr(SETTINGS, "runpod_api_key", "rp_key")
    monkeypatch.setattr(SETTINGS, "comfy_cloud_api_key", "comfy_key")
    monkeypatch.setattr(SETTINGS, "translator_google_cloud_key", "gc_key")
    monkeypatch.setattr(SETTINGS, "translator_provider", "google_cloud")
    monkeypatch.setattr(backend_main, "_get_translator_gcloud_chars", lambda: 650_000)

    rp_mock = AsyncMock(return_value={"balance_usd": 12.34, "billing_mode": "PREPAID", "spend_per_hr": None, "source": "rest_v2"})
    comfy_mock = AsyncMock(return_value={"available": False, "credits": None, "usd": None, "portal_url": "https://platform.comfy.org", "reason": "api_unavailable"})

    with patch("forgehub_backend.runpod_client.get_account_balance", new=rp_mock):
        with patch("forgehub_backend.comfy_cloud_client.ComfyCloudClient.get_balance", new=comfy_mock):
            with TestClient(backend_main.app) as client:
                r1 = client.get("/balances")
                assert r1.status_code == 200
                data = r1.json()
                assert data["runpod"]["configured"] is True
                assert data["runpod"]["available"] is True
                assert data["runpod"]["balance_usd"] == 12.34
                assert data["comfy_cloud"]["configured"] is True
                assert data["comfy_cloud"]["available"] is False
                assert data["comfy_cloud"]["portal_url"] == "https://platform.comfy.org"
                assert data["google_translate"]["monthly_chars_used"] == 650_000
                assert data["google_translate"]["remaining_free_chars"] == 0
                assert data["google_translate"]["estimated_cost_usd"] == 3.0

                # Second call uses cache
                r2 = client.get("/balances")
                assert r2.status_code == 200
                assert rp_mock.await_count == 1

                # force=true bypasses cache
                r3 = client.get("/balances?force=true")
                assert r3.status_code == 200
                assert rp_mock.await_count == 2
                assert comfy_mock.await_count == 2

                # provider=comfy_cloud refreshes only comfy_cloud
                r4 = client.get("/balances?force=true&provider=comfy_cloud")
                assert r4.status_code == 200
                assert rp_mock.await_count == 2
                assert comfy_mock.await_count == 3
