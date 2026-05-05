# Запуск Korus Superset локально (без реальных данных)

## Архитектура локального дева

| Сервис | Роль |
|---|---|
| **PostgreSQL** (`db`) | Метаданные Superset + `extra_meta` схема |
| **ClickHouse** (`clickhouse`) | `korus_bi` — данные (как на проде) |
| **Redis** | Celery очереди и кэш |
| **superset** | Веб-приложение + API |

## Что симулируется

| Слой | Содержимое |
|---|---|
| **korus_bi.product2** | 3-уровневая иерархия: Итог → Категория → SKU (Demo + ACME) |
| **korus_bi.market_order** | 2-уровневая: Весь рынок → Регионы |
| **korus_bi.period_order** | Месяцы 2022-2025 (`R YYYY MM`) + Недели 2022-2025 (`W YYYY WW`) |
| **korus_bi.datamart_postview** | U / V / E факты на всех комбо продукт×рынок×период |
| **korus_bi.db_fact_list** | Доступные ext_codes по iddb (для DbFactsRepository) |
| **extra_meta.companies** | Demo Company + ACME Pharma |
| **extra_meta.orders** | Demo Order (id=1), ACME Q1 (id=2), ACME Q2 (id=3, is_actual=false) |
| **extra_meta.bi_fact_list** | U, V, E (базовые), PU = V/U, MS_U (доля рынка) |
| **extra_meta.books/chapters** | Книга "Фармацевтика" → Глава "Обзор рынка" → все дашборды |

**Рынок 100%** — строки с `mkt_level=1` (тег `M-ALL`) в `market_order`.

---

## Шаг 1 — Собрать и запустить контейнеры

```bash
cd "C:\Program Files\My Projects\job\superset-4.0.2"

# Первый раз: пересобрать образ (добавили clickhouse-connect)
docker compose -f docker-compose.dev.yml build

# Запустить все сервисы (postgres + clickhouse + redis + superset)
docker compose -f docker-compose.dev.yml up -d

# Следить за инициализацией (ждать "Loading examples ... Complete")
docker compose -f docker-compose.dev.yml logs -f superset-init
```

Когда `superset-init` завершится → Superset доступен на http://localhost:8088  
Логин: `admin` / `admin`

---

## Шаг 2 — Загрузить mock SQL в ClickHouse

```bash
# Скопировать SQL в ClickHouse-контейнер
docker compose -f docker-compose.dev.yml cp tools/seed_korus_ch.sql clickhouse:/tmp/seed_korus_ch.sql

# Применить SQL (создаёт базу korus_bi + все таблицы + данные)
docker compose -f docker-compose.dev.yml exec clickhouse \
    clickhouse-client --multiquery --queries-file /tmp/seed_korus_ch.sql
```

Ожидаемый вывод в конце:
```
order                  3
product                17
product2 (view)        34
market                 9
market_order (view)    18
period_order (R)       144
period_order (W)       ~627
prod_chars             14
datamart_postview      ~4000+
db_fact_list           8
```

---

## Шаг 3 — Зарегистрировать ClickHouse DB и датасеты в Superset

```bash
# Копируем Python-скрипт в контейнер
docker compose -f docker-compose.dev.yml exec superset mkdir -p /tmp/korus_tools
docker compose -f docker-compose.dev.yml cp tools/seed_korus_mock.py superset:/tmp/korus_tools/seed_korus_mock.py

# Запускаем (регистрирует ClickHouse как Superset Database,
# datasets, bi_facts, books, chapters, extra_meta)
docker compose -f docker-compose.dev.yml exec superset \
    python /tmp/korus_tools/seed_korus_mock.py
```

---

## Шаг 4 — Проверить что всё работает

Открыть http://localhost:8088 → войти как `admin` / `admin`

### Проверка через API

```bash
# 1. JWT токен
TOKEN=$(curl -s -X POST http://localhost:8088/api/v1/security/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"admin","provider":"db"}' \
  | python -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# 2. Мои компании
curl -s http://localhost:8088/api/v1/me/companies/ \
  -H "Authorization: Bearer $TOKEN" | python -m json.tool

# 3. Мои ордера для компании 1
curl -s "http://localhost:8088/api/v1/me/orders/?q=(company_id:1)" \
  -H "Authorization: Bearer $TOKEN" | python -m json.tool

# 4. Дерево книг (order_id=1)
curl -s "http://localhost:8088/api/v1/books/tree/?q=(order_id:1)" \
  -H "Authorization: Bearer $TOKEN" | python -m json.tool

# 5. Проверка селекторов
curl -s -X POST http://localhost:8088/api/v1/chart/check_selectors \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"order_id": 1}' | python -m json.tool
```

---

## Типичные проблемы

### "Selectors are temporarily unavailable"
1. ClickHouse не запущен или SQL-seed не применён → проверь Шаг 2
2. Python-seed не запущен → датасеты не зарегистрированы → Шаг 3
3. Проверь логи: `docker compose -f docker-compose.dev.yml logs superset | grep ERROR`

### ClickHouse не отвечает
```bash
docker compose -f docker-compose.dev.yml ps clickhouse
# Если не healthy:
docker compose -f docker-compose.dev.yml logs clickhouse
```

### Пересеять данные с нуля
```bash
# ClickHouse (DROP DATABASE + CREATE)
docker compose -f docker-compose.dev.yml cp tools/seed_korus_ch.sql clickhouse:/tmp/seed_korus_ch.sql
docker compose -f docker-compose.dev.yml exec clickhouse \
    clickhouse-client --multiquery --queries-file /tmp/seed_korus_ch.sql

# Python seed (идемпотентно)
docker compose -f docker-compose.dev.yml exec superset \
    python /tmp/korus_tools/seed_korus_mock.py
```

### Остановить / удалить всё
```bash
docker compose -f docker-compose.dev.yml down          # данные сохранить
docker compose -f docker-compose.dev.yml down -v       # удалить volumes (свежий старт)
```

---

## Структура mock данных

### Продукты (order_id=1, Demo Order)
```
TOTAL — Весь рынок (уровень 1)
├── CAT-A — Кардиология (уровень 2)
│   ├── P-001 — Кардиолекс 10 мг
│   └── P-002 — Кардиолекс 20 мг
├── CAT-B — Антибиотики (уровень 2)
│   ├── P-003 — Бетамакс 500 мг
│   └── P-004 — Бетамакс 750 мг
└── CAT-C — Витамины (уровень 2)
    ├── P-005 — Витаплекс
    └── P-006 — Витаплекс Форте
```

### Рынки (order_id=1)
```
M-ALL — Весь рынок (mkt_level=1 = "Рынок 100%")
├── M-MSK — Москва
├── M-SPB — Санкт-Петербург
├── M-EKB — Екатеринбург
└── M-NSK — Новосибирск
```

### Периоды
- Месяцы: `R 2022 01` … `R 2025 12`
- Недели: `W 2022 01` … `W 2025 52`
