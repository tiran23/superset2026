# README

## Назначение

Модуль `user_custom_selectors` даёт пользователям Superset возможность собирать собственные наборы фильтров (селекторы рынков, продуктов, периодов и т.д.) и переиспользовать их в интерфейсе. Данные селекторы хранятся отдельно от «базовых» пресетов в таблице `extra_meta.user_custom_selectors`, имеют строгую типизацию и управляются через единый набор бизнес-правил (лимиты, доступы, шаринг).

## Архитектура модуля

### Хранение и модель
- Таблица `extra_meta.user_custom_selectors` описана в миграции `2025-11-20_14-02_8e1ba0cd9e2e_.py` и агрегирует связи с компаниями, заказами, владельцами, а также JSON с фактическим набором фильтров.
- Модель `UserCustomSelectors` определена в `superset/korus_plugin/custom_models.py`; там же расширен `AddRoleSettings` полем `limit_user_custom_selectors_owned`, задающим кумулятивный лимит селекторов на пользователя через роли.

### Доменные примитивы
- `AppStringEnum/AppNumberEnum` вынесены в `superset/constants.py` и используются во всех связанных перечислениях.
- `UserCustomSelectorsValueType` (`superset/user_custom_selectors/constants/value_type.py`) фиксирует допустимые типы (MARKET, PRODUCT, PERIOD и т.п.).
- В `superset/user_custom_selectors/constants/typing.py` собраны `TypedDict`-структуры запросов/ответов, алиасы типов сущностей и фильтров репозитория — они исключают «магические» словари и служат основой для Marshmallow-схем.

### Репозитории и сервисы
- `UserCustomSelectorsRepository` (`superset/user_custom_selectors/services/user_custom_selectors_repository.py`) инкапсулирует CRUD, фильтрацию по компании/заказу/типу значения, работу с флагами шаринга. Репозиторий экспортируется из `services/__init__.py`.
- В модуле `superset/user_selectors/services/` добавлены вспомогательные репозитории (`AbUserRoleRepository`, `CompaniesRepository`, `OrderRepository`, `AddRoleSettingsRepository`, `ExtIntUserRepository`). `AbUserRoleRepository` отвечает за вычисление доступных заказов и пар заказ–дашборд на основе ролей, `AddRoleSettingsRepository` — за получение лимитов.
- Файл `superset/user_custom_selectors/helpers.py` — центральная бизнес-логика. Здесь реализованы проверки прав (`can_edit_custom_selectors` на `UserCustomSelectorList`), валидации сущностей, подсчёт лимитов, построение ответов, массовое удаление/шаринг и фильтрация выдачи по внешним/внутренним пользователям.
- REST-контроллер `UserCustomSelectorsRestApi` (`superset/user_custom_selectors/api.py`) наследуется от `BaseSupersetApi` и `UserCustomSelectorsHelpers`, подключает Marshmallow-схемы, регистрирует OpenAPI-компоненты и проксирует бизнес-методы наружу.

### Схемы и API-контракты
- `superset/user_custom_selectors/schemas/*.py` описывают Marshmallow-схемы для CRUD-операций, шаринга и листингов. `schemas/__init__.py` переэкспортирует публичный набор схем.
- В `MODEL_API_RW_METHOD_PERMISSION_MAP` зарегистрировано действие `get_list_of_user_custom_selectors` с правом `read`, чтобы REST-слой мог обслуживать новые эндпоинты.
- `UserCustomSelectorsRestApi` использует эти схемы напрямую, поэтому модель OpenAPI из коробки отражает все поля запросов/ответов.

## Потоки использования

### Создание селектора
1. Пользователь вызывает метод `create_user_custom_selector`.
2. Хелпер проверяет право `can_edit_custom_selectors`, валидирует существование заказа и компании, уникальность имени и остаток лимита через `AddRoleSettings`.
3. После записи в БД возвращается свежий объект, чтобы фронт получил фактический `id` и `updated_at`.

### Получение списка
1. Метод `get_user_custom_selectors` валидирует `company_id/order_id/value_type`.
2. Репозиторий возвращает два множества: свои и расшаренные селекторы. Для внешних пользователей доступны только внешние шары; для внутренних — внешние и внутренние.
3. Ответ содержит `result`, `can_create`, `created_count`, `set_limit`, что позволяет UI решить, показывать ли кнопку «Создать».

### Обновление
- `update_user_custom_selector` проверяет право редактирования, существование записи и отсутствие конфликтов по имени. Далее репозиторий применяет патч.

### Удаление
- `delete_user_custom_selector` принимает список идентификаторов, по каждому проверяет владение и собирает подробные ошибки. Возвращается отчёт `deleted_ids/errors`, чтобы UI мог подсветить частичные ошибки.

### Шаринг
- `share_user_custom_selector` работает в двух режимах:
  - `ShareType.ALL` — внешний шаринг (флаг `is_shared`), доступен всем пользователям.
  - `ShareType.INTERNAL` — внутренний шаринг (`is_shared_internal`), запрещён для внешних пользователей.
- Каждая операция проверяет владение и то, что нужный флаг действительно меняется (нельзя повторно шарить уже расшаренный селектор).

## API
- Базовый URL: `/api/v1/user_custom_selectors`, контроллер `UserCustomSelectorsRestApi`.
- Эндпоинты:
  - `POST /` — создание селектора. Валидация через `UserCustomSelectorsCreateSchema`, все ошибки `ValidationError` -> 422.
  - `GET /` — листинг с фильтрами `order_id/company_id/value_type`, ответ сериализуется `UserCustomSelectorsGetListResponseWithCanCreateSchema`.
  - `PATCH /<id>` — обновление имени/значений/типов; требует `UserCustomSelectorsPatchUpdateSchema`.
  - `DELETE /` — массовое удаление по списку `ids`, возвращает структуру `deleted_ids/errors`.
  - `PATCH /share_all` — включение/отключение внешнего шаринга (флаг `is_shared`) множеству селекторов.
  - `PATCH /share_int` — управление внутренним шарингом (`is_shared_internal`); доступно только внутренним пользователям.
- Все методы защищены `@protect`, логируются в `event_logger`, оборачиваются `statsd_metrics`. Схемы и ответы экспонируются в OpenAPI через атрибут `openapi_spec_component_schemas`.

## Изменения в проекте
- Добавлены универсальные перечисления `AppStringEnum`/`AppNumberEnum` в `superset/constants.py`, чтобы переиспользовать их в разных подсистемах.
- В `superset/user_selectors/constants/share.py` импорт `AppStringEnum` теперь берётся из общего модуля.
- В `superset/user_custom_selectors/constants/value_type.py` описан Enum `UserCustomSelectorsValueType` с типами значений селекторов.
- `superset/user_custom_selectors/schemas/*.py` покрывают все типы запросов/ответов; `schemas/__init__.py` переэкспортирует их для внешнего кода.
- `superset/user_custom_selectors/constants/typing.py` содержит TypedDict-типы, алиасы сущностей и фильтров репозитория.
- `superset/user_custom_selectors/services/user_custom_selectors_repository.py` реализует CRUD и фильтрацию, экспортируется через `services/__init__.py`.
- `superset/user_selectors/services/ab_user_role_repository.py` рассчитывает доступные пары заказ–дашборд/заказ и выдаёт список ролей пользователя.
- В `superset/korus_plugin/custom_models.py` создана модель `UserCustomSelectors` и поле `limit_user_custom_selectors_owned` у `AddRoleSettings`.
- В миграции `2025-11-20_14-02_8e1ba0cd9e2e_.py` добавлены таблица `extra_meta.user_custom_selectors`, перечисление типов значений и лимит в `extra_meta.add_role_settings`.
- В `MODEL_API_RW_METHOD_PERMISSION_MAP` добавлено действие `get_list_of_user_custom_selectors` с правом `read`.
- В `superset/user_custom_selectors/api.py` реализован REST-контроллер с CRUD/шарингом и OpenAPI-аннотациями.
- Миграция `2025-11-20_16-05_add_user_custom_selector_permissions.py` создаёт/подвязывает permissions (`can_read`, `can_write`, `can_patch`, `can_edit_custom_selectors`) к view `UserCustomSelectorList` и назначает их роли `Admin`.

## Требования и ограничения
- Все операции доступны только пользователям с `can_edit_custom_selectors` на `UserCustomSelectorList`.
- Пользователь не может превысить суммарный лимит `limit_user_custom_selectors_owned`, вычисляемый по всем его ролям.
- Внешние пользователи видят и создают селекторы только в пределах актуальных заказов и не могут расшаривать их «внутрь» компании.
- Любые операции по конкретному селектору требуют владения; для массовых операций система возвращает индивидуальные ошибки.
- Миграция прав гарантирует, что роль `Admin` автоматически получает полный набор CRUD/шаринг-действий; для остальных ролей требуется ручная выдача соотв. permission view.

## Дополнительно
- Бизнес-логика и модель были подготовлены в ветке `task/NIQ-601-add-custom-selector-set-3`. REST API и миграция прав добавлены в ветке `task/NIQ-601-add-custom-selector-set-4`.
- UI теперь может использовать полный CRUD и механику шаринга поверх описанных сервисов, опираясь на единый справочник типов значений и ограничений.
