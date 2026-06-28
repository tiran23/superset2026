# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.  See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.  The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
"""Unit-тесты выпуска WS-тикета (superset/ai_insights/ws_ticket.py)."""
import base64
import hashlib
import hmac
import json
import time

from superset.ai_insights.ws_ticket import mint


def _decode(ticket: str, secret: str) -> dict:
    """Инлайн-зеркало проверки на стороне сервиса — гарантирует совместимость."""
    body_b64, sig_b64 = ticket.split(".", 1)
    expected = hmac.new(
        secret.encode(), body_b64.encode(), hashlib.sha256
    ).digest()
    provided = base64.urlsafe_b64decode(sig_b64 + "=" * (-len(sig_b64) % 4))
    assert hmac.compare_digest(provided, expected)
    return json.loads(base64.urlsafe_b64decode(body_b64 + "=" * (-len(body_b64) % 4)))


def test_mint_roundtrips_payload():
    ticket = mint("secret", user_id=3, dashboard_id=9, ttl=60)
    payload = _decode(ticket, "secret")
    assert payload["uid"] == 3
    assert payload["did"] == 9
    assert payload["exp"] > time.time()


def test_mint_allows_no_dashboard():
    ticket = mint("secret", user_id=1)
    payload = _decode(ticket, "secret")
    assert payload["did"] is None


def test_mint_signature_depends_on_secret():
    ticket = mint("secret", user_id=1)
    body_b64, sig_b64 = ticket.split(".", 1)
    forged = hmac.new("other".encode(), body_b64.encode(), hashlib.sha256).digest()
    provided = base64.urlsafe_b64decode(sig_b64 + "=" * (-len(sig_b64) % 4))
    assert not hmac.compare_digest(provided, forged)
