# README

## Назначение

Модуль `release_notes` предоставляет функционал для управления релизными заметками (release notes) в системе Superset. Позволяет создавать, просматривать, обновлять и удалять записи о релизах с версионированием и валидацией данных. Данные хранятся в таблице `extra_meta.release_notes` с уникальным ограничением на комбинацию версий.

## Архитектура модуля

### Хранение и модель
- Таблица `extra_meta.release_notes` описана в миграции `2026-01-26_14-16_create_release_notes_table.py` и содержит поля:
  - `id` — первичный ключ
  - `release_date` — дата релиза (DateTime, обязательное)
  - `content` — содержимое релизных заметок (Text, опциональное)
  - `v_major`, `v_minor`, `v_patch` — компоненты версии (Integer, обязательные, положительные)
  - `v_suffix` — суффикс версии (String, опциональное, по умолчанию пустая строка)
- Уникальное ограничение на комбинацию `(v_major, v_minor, v_patch, v_suffix)` гарантирует уникальность версий
- Модель `ReleaseNotes` определена в `superset/korus_plugin/custom_models.py`

### Доменные примитивы
- В `superset/release_notes/constants/typing.py` собраны типизированные структуры:
  - `ReleaseNoteId` — алиас для идентификатора (int)
  - `ReleaseNotesCreateData` (TypedDict) — структура данных для создания
  - `ReleaseNotesUpdateData` (TypedDict, total=False) — структура данных для обновления (только `content` и `v_suffix`)
  - `ReleaseNotesQueryParams` (TypedDict, total=False) — параметры фильтрации для списка
  - `ReleaseNotesOptional`, `ReleaseNotesList` — алиасы для опциональных и списковых типов
  - `RepositorySession`, `RepositoryUpdateData` — типы для работы с репозиторием
- В `superset/release_notes/utils.py` — утилитарные функции:
  - `validate_date_dd_mm_yyyy` — валидация формата даты dd-mm-yyyy

### Репозитории и сервисы
- `ReleaseNotesRepository` (`superset/release_notes/services/release_notes_repository.py`) инкапсулирует:
  - CRUD операции (`get_by_id`, `get_all`, `get_all_without_content`, `create`, `update`, `delete`)
  - Фильтрация списка (`get_filtered_without_content`) с поддержкой фильтров по дате, суффиксу и содержимому
  - Поиск по версии (`get_by_version`)
  - Получение последней версии (`get_latest`)
  - Получение последней даты релиза (`get_latest_release_date`)
- Репозиторий экспортируется из `services/__init__.py`
- Файл `superset/release_notes/helpers.py` — центральная бизнес-логика:
  - Проверки прав доступа (`_can_create_release_notes`)
  - Валидации данных при создании и обновлении
  - Парсинг даты из формата dd-mm-yyyy
  - Проверка уникальности версий
  - Проверка инкремента версий (новая версия должна быть больше предыдущей)
  - Валидация дат (не больше текущей, не меньше последней созданной)

### Схемы и API-контракты
- `superset/release_notes/schemas/requests.py`:
  - `ReleaseNotesCreateSchema` — схема для создания с валидацией:
    - `release_date` — строка в формате dd-mm-yyyy
    - `v_major`, `v_minor`, `v_patch` — целые положительные числа (≥ 0)
    - `v_suffix` — опциональная строка
    - `content` — опциональная строка
  - `ReleaseNotesPatchUpdateSchema` — схема для обновления (только `content` и `v_suffix`)
- `superset/release_notes/schemas/response.py`:
  - `ReleaseNotesResponseSchema` — полная схема ответа
  - `ReleaseNotesListResponseSchema` — схема для списка (без поля `content`, дата в формате dd-mm-yyyy)
- REST-контроллер `ReleaseNotesRestApi` (`superset/release_notes/api.py`) наследуется от `BaseSupersetApi` и `ReleaseNotesHelpers`

## Потоки использования

### Создание release note
1. Пользователь вызывает метод `create_release_notes` через `POST /api/v1/release_notes/`
2. Хелпер проверяет право `can_create_release_notes` на `ReleaseNotes`
3. Парсится дата из формата dd-mm-yyyy в datetime
4. Валидируются обязательные поля (`release_date`, `v_major`, `v_minor`, `v_patch`)
5. Проверяется уникальность комбинации версий
6. Проверяется, что новая версия больше последней (по приоритету: major → minor → patch)
7. Проверяется, что дата не больше текущей и не меньше последней созданной
8. После записи в БД возвращается созданный объект

### Получение списка
1. Метод `get_release_notes_list_filtered` возвращает release notes с опциональной фильтрацией
2. Поддерживаются фильтры:
   - По дате: точное совпадение (`release_date_eq`) или диапазон (`release_date_from`, `release_date_to`)
   - По суффиксу версии: частичное совпадение без учёта регистра (`v_suffix_like`)
   - По содержимому: частичное совпадение без учёта регистра (`content_like`)
3. Результаты возвращаются без загрузки поля `content` (оптимизация)
4. Дата форматируется в dd-mm-yyyy для удобства отображения
5. Эндпоинт: `GET /api/v1/release_notes/` с опциональными query-параметрами

### Получение по ID
1. Метод `get_release_note_by_id` валидирует существование записи
2. Возвращает полный объект с содержимым
3. Эндпоинт: `GET /api/v1/release_notes/<id>`

### Обновление
1. Метод `update_release_note` позволяет обновлять только `content` и `v_suffix`
2. Проверяется право доступа и существование записи
3. При изменении `v_suffix` проверяется уникальность новой комбинации версий
4. Эндпоинт: `PATCH /api/v1/release_notes/<id>`

### Удаление
1. Метод `delete_release_note` проверяет право доступа и существование записи
2. Эндпоинт: `DELETE /api/v1/release_notes/<id>`

## API

- Базовый URL: `/api/v1/release_notes`, контроллер `ReleaseNotesRestApi`
- Эндпоинты:
  - `POST /` — создание release note. Валидация через `ReleaseNotesCreateSchema`, все ошибки `ValidationError` → 422, `ValueError` → 409
  - `GET /` — получение списка без контента с опциональной фильтрацией:
    - Query-параметры:
      - `release_date_eq` — точное совпадение даты (dd-mm-yyyy), нельзя использовать вместе с `release_date_from/to`
      - `release_date_from` — дата начала диапазона включительно (dd-mm-yyyy)
      - `release_date_to` — дата конца диапазона включительно (dd-mm-yyyy)
      - `v_suffix_like` — частичный поиск по суффиксу версии (без учёта регистра)
      - `content_like` — частичный поиск по содержимому (без учёта регистра)
    - Ответ сериализуется `ReleaseNotesListResponseSchema` (массив)
    - Валидация через `ReleaseNotesGetListQuerySchema`, ошибки `ValidationError` → 422
  - `GET /<id>` — получение release note по ID с полным содержимым, ответ сериализуется `ReleaseNotesResponseSchema`
  - `PATCH /<id>` — обновление `content` и/или `v_suffix`, требует `ReleaseNotesPatchUpdateSchema`
  - `DELETE /<id>` — удаление release note, возвращает 204 при успехе
- Все методы защищены `@protect`, логируются в `event_logger`, оборачиваются `statsd_metrics`
- Схемы и ответы экспонируются в OpenAPI через атрибут `openapi_spec_component_schemas`

## Валидации

### При создании
- **Обязательные поля**: `release_date`, `v_major`, `v_minor`, `v_patch`
- **Опциональные поля**: `content`, `v_suffix` (по умолчанию пустая строка)
- **Формат даты**: строка в формате dd-mm-yyyy (например, "26-01-2026")
- **Версии**: целые неотрицательные числа (≥ 0)
- **Уникальность**: комбинация `(v_major, v_minor, v_patch, v_suffix)` должна быть уникальной
- **Инкремент версии**: новая версия должна быть больше последней по семантическому версионированию:
  - Если `v_major` больше — OK
  - Если `v_major` равен, то `v_minor` должен быть больше
  - Если `v_major` и `v_minor` равны, то `v_patch` должен быть больше
- **Дата**: не может быть больше текущей даты и не может быть меньше последней созданной даты

### При обновлении
- Можно обновлять только `content` и `v_suffix`
- При изменении `v_suffix` проверяется уникальность новой комбинации версий
- Версии (`v_major`, `v_minor`, `v_patch`) и дата (`release_date`) изменять нельзя

## Изменения в проекте

### Миграции
- `2026-01-26_14-16_create_release_notes_table.py` — создание таблицы `extra_meta.release_notes` с уникальным ограничением на версии
- `2026-01-26_14-17_add_release_notes_permissions.py` — создание permissions (`can_read`, `can_write`, `can_patch`, `can_create_release_notes`) для view `ReleaseNotes` и назначение их роли `Admin`

### Модели
- В `superset/korus_plugin/custom_models.py` добавлена модель `ReleaseNotes` с полями версионирования и содержимого

### Константы и типы
- `superset/release_notes/constants/typing.py` — типизированные структуры данных (`ReleaseNotesCreateData`, `ReleaseNotesUpdateData`)
- `superset/release_notes/constants/__init__.py` — экспорт типов для использования в других модулях

### Схемы
- `superset/release_notes/schemas/requests.py` — схемы для создания, обновления и фильтрации с валидацией формата даты и версий:
  - `ReleaseNotesCreateSchema` — создание
  - `ReleaseNotesPatchUpdateSchema` — обновление
  - `ReleaseNotesGetListQuerySchema` — фильтрация списка с валидацией комбинаций параметров
- `superset/release_notes/schemas/response.py` — схемы ответов (полная и для списка)
- `superset/release_notes/schemas/__init__.py` — экспорт схем

### Сервисы
- `superset/release_notes/services/release_notes_repository.py` — репозиторий с CRUD операциями и методами поиска
- `superset/release_notes/services/__init__.py` — экспорт репозитория

### Бизнес-логика
- `superset/release_notes/helpers.py` — центральная бизнес-логика с валидациями, проверками прав и обработкой данных
- Строгая типизация всех методов с использованием TypedDict

### API
- `superset/release_notes/api.py` — REST-контроллер с полным CRUD функционалом и OpenAPI-аннотациями
- `superset/release_notes/__init__.py` — экспорт API для регистрации в приложении

## Требования и ограничения

- Все операции создания, обновления и удаления доступны только пользователям с правом `can_create_release_notes` на `ReleaseNotes`
- Просмотр списка и получение по ID доступны всем авторизованным пользователям с правом `can_read`
- Версии должны следовать семантическому версионированию (major.minor.patch-suffix)
- Новая версия всегда должна быть больше предыдущей
- Дата релиза не может быть в будущем и не может быть раньше последней созданной даты
- При обновлении можно менять только содержимое (`content`) и суффикс версии (`v_suffix`)
- Миграция прав гарантирует, что роль `Admin` автоматически получает полный набор CRUD-действий

## Примеры использования

### Создание release note
```json
POST /api/v1/release_notes/
{
  "release_date": "26-01-2026",
  "content": "Добавлена поддержка новых дашбордов",
  "v_major": 1,
  "v_minor": 0,
  "v_patch": 0,
  "v_suffix": "alpha"
}
```

### Обновление содержимого
```json
PATCH /api/v1/release_notes/1
{
  "content": "Обновлённое содержимое релизных заметок",
  "v_suffix": "beta"
}
```

### Получение списка
```
GET /api/v1/release_notes/
```

### Получение списка с фильтрами
```
# Фильтр по точной дате
GET /api/v1/release_notes/?release_date_eq=26-01-2026

# Фильтр по диапазону дат
GET /api/v1/release_notes/?release_date_from=01-01-2026&release_date_to=31-01-2026

# Фильтр по суффиксу версии (частичное совпадение, без учёта регистра)
GET /api/v1/release_notes/?v_suffix_like=alp

# Фильтр по содержимому (частичное совпадение, без учёта регистра)
GET /api/v1/release_notes/?content_like=dashboard

# Комбинированные фильтры
GET /api/v1/release_notes/?release_date_from=01-01-2026&release_date_to=31-01-2026&v_suffix_like=beta
```

### Получение по ID
```
GET /api/v1/release_notes/1
```

## Дополнительно

- Все валидации выполняются на уровне бизнес-логики в helpers
- Репозиторий использует `defer()` для оптимизации запросов списка (не загружает поле `content`)
- Фильтрация выполняется на уровне SQL с использованием `func.lower()` для case-insensitive поиска
- Типизация обеспечивает безопасность типов и улучшает читаемость кода
- Общая валидация даты вынесена в `utils.py` для переиспользования
- OpenAPI документация генерируется автоматически на основе схем и аннотаций
