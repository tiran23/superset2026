Как пере‑применить / обновить данные

ClickHouse (korus_bi):
docker compose cp tools/seed_korus_ch.sql clickhouse:/tmp/seed_korus_ch.sql
docker compose exec clickhouse bash -c "clickhouse-client --multiquery < /tmp/seed_korus_ch.sql"
Важно: не использовать Get-Content | pipe на Windows — кодировка ломается, русский текст превращается в ????.

Postgres + Superset метаданные:
docker compose -f docker-compose.dev.yml cp tools/seed_korus_mock.sql db:/tmp/seed_korus_mock.sql
docker compose -f docker-compose.dev.yml exec -T db psql -v ON_ERROR_STOP=1 -U examples -d examples -f /tmp/seed_korus_mock.sql
docker compose -f docker-compose.dev.yml cp tools/seed_korus_mock.py superset:/tmp/seed_korus_mock.py
docker compose -f docker-compose.dev.yml exec -T superset python /tmp/seed_korus_mock.py
Оба скрипта идемпотентны (SQL делает DROP SCHEMA … CASCADE в начале, Python проверяет наличие датасетов и колонок перед вставкой).

Что теперь должно заработать
/api/v1/me/companies/ вернёт Demo Company (и ACME, если админ).
/api/v1/me/orders/?q=(company_id:1) вернёт Demo Order — selectedValue на фронте перестанет быть null, rls_restriction уйдёт не пустой.
/api/v1/chart/check_selectors больше не будет падать в 400 из‑за отсутствия датасетов: get_datasource_by_name("period_order" / "product2" / "market_order" / "prod_chars") теперь находит реальные таблицы с ожидаемыми колонками (per_tag, prod_tag/prod_name/prod_level/..., mkt_tag/mkt_name/..., и т. д.).
Для графиков, которые реально ходят в datamart_postview с фильтром order_id=1, есть 576 fact‑строк.
Что осталось делать руками
Чтобы увидеть селекторы в UI, открой дашборд в edit‑режиме → добавь виджет‑селектор или галочку «100% Рынок». На фоне он уже должен подтягивать mkt_tag/prod_tag/per_tag из новой схемы.
Если хочешь, чтобы конкретный дашборд привязывался к ACME, а не к Demo Order:
-- пример: дашборд 13 → ACME Retail Q1
INSERT INTO extra_meta.lnk_dashboard_orders (id_dashboard, id_order) VALUES (13, 2)
ON CONFLICT DO NOTHING;
Если понадобится Keycloak (OIDC flow) — скажи, подниму контейнером и напишу минимальный keycloak_security_manager.py. Пока остаёмся на admin/admin.
