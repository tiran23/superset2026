#!/bin/bash
set -e

# Шаг 1: ClickHouse — таблицы и мок-данные
echo "=== Seeding ClickHouse (korus_bi) ==="
docker compose cp tools/seed_korus_ch.sql clickhouse:/tmp/seed_korus_ch.sql
docker compose exec clickhouse bash -c "clickhouse-client --multiquery < /tmp/seed_korus_ch.sql"

# Шаг 2: Superset — датасеты, extra_meta, bi_facts, books
echo "=== Seeding Superset (datasets + extra_meta) ==="
docker compose exec superset mkdir -p /tmp/korus_tools
docker compose cp tools/seed_korus_mock.py superset:/tmp/korus_tools/seed_korus_mock.py
docker compose exec superset python /tmp/korus_tools/seed_korus_mock.py

echo "=== DONE ==="
