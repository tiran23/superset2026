import logging
from typing import Any, Optional

from superset import security_manager
from superset.extensions import db
from superset.korus_plugin.custom_models import CustomProducts
from superset.korus_plugin.exceptions import NotFoundError, ForbiddenError
from superset.custom_products.services import CustomProductsRepository
from superset.bi_facts.services import DataMartRepository
from superset.user_selectors.services import (
    OrderRepository,
    CompaniesRepository,
    ExtIntUserRepository,
    AbUserRoleRepository,
    AddRoleSettingsRepository,
)

from superset.user_selectors.constants import ShareType
from superset.user_saves.constants import build_actions
from superset.user_saves.services.saves_access import SavesAccess


logger = logging.getLogger(__name__)

class CustomProductsHelpers:

    def __init__(self):
        self._session = db.session
        self._security_manager = security_manager
        self.custom_products_repository = CustomProductsRepository(self._session)
        self.order_repository = OrderRepository(self._session)
        self.companies_repository = CompaniesRepository(self._session)
        self.ext_int_user_repository = ExtIntUserRepository(self._session) # для проверки внешний или внутренний
        self.ab_user_role_repository = AbUserRoleRepository(self._session) # для получения ролей пользователя
        self.add_role_settings_repository = AddRoleSettingsRepository(self._session) # для лимита у роли
        self.datamart_repository = DataMartRepository() # для получения имен тегов из product

    def _can_edit(self) -> None:
        # проверяем права на работу с кастомными продуктами
        if not self._security_manager.can_access("can_edit_custom_products", "CustomProductsList"):
            raise ForbiddenError("You do not have permission to work with custom products")

    def create_custom_product(self, data: dict, user_id: int) -> dict:
        # добавляем owner_id и создаём экземпляр модели
        data["owner_id"] = user_id
        custom_product = CustomProducts(**data)

        # валидируем и сохраняем
        self._validate_create_data(custom_product)
        self.custom_products_repository.create(custom_product)

        product = self.custom_products_repository.get_by_id(custom_product.id)
        tags = product.static_value or []

        return {
            "id": product.id,
            "name": product.name,
            "updated_at": product.updated_at,
            "company_id": product.company_id,
            "order_id": product.order_id,
            "owner_username": product.owner.username,
            "product_base_type": product.product_base_type,
            "is_shared": product.is_shared,
            "is_shared_internal": product.is_shared_internal,
            "static_value": [{"tag": tag} for tag in tags],
            "dynamic_value": product.dynamic_value,
        }

    def _validate_create_data(self, data: CustomProducts) -> None:
        # проверяем права
        self._can_edit()

        # проверяем существование order и company
        if not self.order_repository.exists(data.order_id):
            raise NotFoundError("Order with this id does not exist")

        if not self.companies_repository.exists(data.company_id):
            raise NotFoundError("Company with this id does not exist")

        # проверяем дубликат по уникальному constraint
        if self.custom_products_repository.get_by_data(
            data.owner_id, data.company_id, data.order_id, data.name, data.product_base_type
        ) is not None:
            raise ValueError("Custom product with this name already exists")

        # проверяем лимит
        can_create, _ = self.__can_create(data.owner_id)

        if not can_create:
            raise ValueError("User has reached the limit of custom products")

    def get_custom_products(self, user_id: int, query_params: dict) -> dict:
        # проверяем существование order и company из query_params
        if not self.order_repository.exists(query_params.get("order_id")):
            raise NotFoundError("Order with this id does not exist")

        if not self.companies_repository.exists(query_params.get("company_id")):
            raise NotFoundError("Company with this id does not exist")

        # проверка типа пользователя (внутренний или внешний)
        is_user_external = self.ext_int_user_repository.get_by_id(user_id).is_external

        # получаем все продукты, которыми владеет пользователь
        owned = self.custom_products_repository.get_by_owner_id_with_query_params(user_id, query_params)
        # получаем продукты, которыми поделились с пользователем
        shared = self.custom_products_repository.get_shared_with_query_params(user_id, query_params, is_user_external)

        # формируем ответ
        result = []
        for product in owned:
            result.append({
                "id": product.id,
                "name": product.name,
                "updated_at": product.updated_at,
                "product_base_type": product.product_base_type,
                "is_mine": True,
                "is_shared": product.is_shared,
                "is_shared_internal": product.is_shared_internal,
                "owner_username": product.owner.username,
            })
        
        for product in shared:
            result.append({
                "id": product.id,
                "name": product.name,
                "updated_at": product.updated_at,
                "product_base_type": product.product_base_type,
                "is_mine": False,
                "is_shared": product.is_shared,
                "is_shared_internal": product.is_shared_internal,
                "owner_username": product.owner.username,
            })
        
        result.sort(key=lambda x: x["updated_at"], reverse=True)

        # добавляем мета-информацию о лимите
        can_create, created_count = self.__can_create(user_id)
        limit = self.__get_limit(user_id)
        return {
            "result": result,
            "can_create": can_create,
            "created_count": created_count,
            "custom_products_limit": limit,
        }

    def get_user_saves(
        self, user_id: int, query_params: dict[str, Any], body: dict[str, Any]
    ) -> dict[str, Any]:
        """
        Page of custom products for "My saves" page with counters and limit.

        Raises:
            FilterParamsError: invalid filter_params
        """
        page = self.custom_products_repository.get_user_saves_page(
            user_id=user_id,
            access=SavesAccess(),
            search_string=query_params["search_string"],
            filter_params=body["filter_params"],
            order_by=body["order_by"],
            page_number=query_params["page_number"],
            page_size=query_params["page_size"],
        )
        _, created_count = self.__can_create(user_id)

        return {
            "count": page["count"],
            "selectable_ids": page["selectable_ids"],
            "created_count": created_count,
            "limit": self.__get_limit(user_id),
            "result": [self._build_user_saves_item(row) for row in page["rows"]],
        }

    @staticmethod
    def _build_user_saves_item(row: Any) -> dict[str, Any]:
        return {
            "id": row.id,
            "name": row.name,
            "updated_at": row.updated_at,
            "owner_username": row.owner_username,
            "is_mine": row.is_mine,
            "is_shared": row.is_shared,
            "is_shared_internal": row.is_shared_internal,
            "product_base_type": row.product_base_type.value,
            "order": {"id": row.order_id, "name": row.order_name, "available": row.order_available},
            "company": {
                "id": row.company_id,
                "name": row.company_name,
                "available": row.company_available,
            },
            "actions": build_actions(row.is_mine, row.available, can_open=False),
        }

    def get_custom_product_by_id(self, id: int, user_id: int, full_data: bool = False) -> dict:
        # получаем продукт и проверяем доступ
        custom_product = self.custom_products_repository.get_by_id(id)

        if not custom_product:
            raise NotFoundError("Custom product with this id does not exist")

        # # владелец — всегда может видеть свои продукты
        # if custom_product.owner_id != user_id:
        #     # чужой продукт — проверяем расшарен ли и может ли этот пользователь видеть
        #     is_user_external = self.ext_int_user_repository.get_by_id(user_id).is_external
            
        #     can_see = (
        #         custom_product.is_shared  # расшарен всем
        #         or (custom_product.is_shared_internal and not is_user_external)  # расшарен внутренним и юзер внутренний
        #     )

        #     if not can_see:
        #         raise ForbiddenError("You are not allowed to see this custom product")

        tags = custom_product.static_value or []

        if full_data and tags:
            tag_to_name = self.datamart_repository.get_product_names_by_tags(tags, custom_product.order_id)
            static_value = [
                {"tag": tag, "name": tag_to_name.get(tag)}
                for tag in tags
            ]
        else:
            static_value = [{"tag": tag} for tag in tags]
        
        return {
            "id": custom_product.id,
            "name": custom_product.name,
            "updated_at": custom_product.updated_at,
            "company_id": custom_product.company_id,
            "order_id": custom_product.order_id,
            "owner_username": custom_product.owner.username,
            "product_base_type": custom_product.product_base_type,
            "is_shared": custom_product.is_shared,
            "is_shared_internal": custom_product.is_shared_internal,
            "static_value": static_value,
            "dynamic_value": custom_product.dynamic_value,
        }

    def update_custom_product(self, id: int, data: dict, user_id: int) -> dict:
        self._can_edit()

        # получаем продукт и проверяем владельца
        custom_product = self.custom_products_repository.get_by_id(id)

        if not custom_product:
            raise NotFoundError("Custom product with this id does not exist")

        if custom_product.owner_id != user_id:
            raise ForbiddenError("You are not allowed to update this custom product")

        product = self.custom_products_repository.update(custom_product, data)
        tags = product.static_value or []

        return {
            "id": product.id,
            "name": product.name,
            "updated_at": product.updated_at,
            "company_id": product.company_id,
            "order_id": product.order_id,
            "owner_username": product.owner.username,
            "product_base_type": product.product_base_type,
            "is_shared": product.is_shared,
            "is_shared_internal": product.is_shared_internal,
            "static_value": [{"tag": tag} for tag in tags],
            "dynamic_value": product.dynamic_value,
        }

    def delete_custom_product(self, data: dict, user_id: int) -> dict:
        self._can_edit()

        errors = []
        deleted_ids = []

        # удаляем каждый продукт из списка, собираем ошибки
        for id in data["ids"]:
            try:
                custom_product = self.custom_products_repository.get_by_id(id)

                if not custom_product:
                    raise NotFoundError("Custom product with this id does not exist")

                if custom_product.owner_id != user_id:
                    raise ForbiddenError("You are not allowed to delete this custom product")

                self.custom_products_repository.delete(id)
                deleted_ids.append(id)

            except Exception as e:
                errors.append({"id": id, "error_message": str(e)})

        return {"deleted_ids": deleted_ids, "errors": errors}

    def _validate_share_data(self,
        custom_product: Optional[CustomProducts],
        user_id: int,
        share_type: ShareType,
        data: dict
    ) -> None:
        # проверяем возможности юзера по шерингу продуктов

        # не нашли продукт по айди
        if not custom_product:
            raise NotFoundError("Custom product with this id does not exist")

        # если юзер не владеет продуктом, то шерить его не может
        if custom_product.owner_id != user_id:
            raise ForbiddenError("You are not allowed to share this custom product")

        # если шеринг на всех и продукт уже расшарен или наоборот, то мы не повторяем операцию
        if share_type == ShareType.ALL and custom_product.is_shared == data.get("is_shared"):
            if data.get("is_shared"):
                raise ValueError("Custom product is already shared externally")
            raise ValueError("Custom product is already not shared externally")
        
        # если шеринг внутренний и продукт уже расшарен или наоборот, то мы не повторяем операцию
        if share_type == ShareType.INTERNAL and custom_product.is_shared_internal == data.get("is_shared_internal"):
            if data.get("is_shared_internal"):
                raise ValueError("Custom product is already shared internally")
            raise ValueError("Custom product is already not shared internally")
    
    def share_custom_product(self, data: dict, user_id: int, share_type: ShareType) -> dict:
        # проверяем права
        self._can_edit()

        errors = []
        shared_ids = []

        # является ли юзер внешним или внутренним
        is_user_external = self.ext_int_user_repository.get_by_id(user_id).is_external
        
        for id in data["ids"]:
            try:
                # получаем все столбцы кастомного продукта по id
                custom_product = self.custom_products_repository.get_by_id(id)
                # проверяем, существует ли продукт, владеет ли им пытающийся пошерить
                # меняется ли статус шеринга или нет
                self._validate_share_data(custom_product, user_id, share_type, data)
                # если мы шерим для всех, то записываем это в таблицу с кастомными продуктами
                if share_type == ShareType.ALL:
                    self.custom_products_repository.update(custom_product, {"is_shared": data["is_shared"]})
                # если шерим внутри
                elif share_type == ShareType.INTERNAL:
                    # внешним пользователям нельзя пошерить внутри
                    if is_user_external:
                        raise ForbiddenError("You are not allowed to share internally")
                    # если юзер внутренний, то шерим внутри ноу проблем
                    self.custom_products_repository.update(custom_product, {"is_shared_internal": data["is_shared_internal"]})
                
                shared_ids.append(id)
            except Exception as e:
                errors.append({
                    "id": id,
                    "error_message": str(e)
                })

        return {
            "shared_ids": shared_ids,
            "errors": errors
        }

    def __get_limit(self, user_id: int) -> int:
        # получаем все роли пользователя
        roles = self.ab_user_role_repository.get_user_roles(user_id)
        
        total = 0
        # суммируем лимиты по каждой роли
        for role in roles:
            settings = self.add_role_settings_repository.get_by_role_id(role.id)
            if settings:
                total += settings.limit_custom_products_owned
        return total

    def __can_create(self, user_id: int) -> tuple[bool, int]:
        # определяем тип пользователя
        ext_int_user = self.ext_int_user_repository.get_by_id(user_id)
        is_external = ext_int_user.is_external if ext_int_user else False

        # получаем order_id всех продуктов пользователя
        existing = self.custom_products_repository.get_by_owner_id(user_id)
        existing_order_ids = [product.order_id for product in existing]

        # получаем доступные ордера пользователя
        accessible_pairs = self.ab_user_role_repository.get_accessible_order_pairs(
            user_id, include_non_actual=not is_external
        )
        
        # оставляем только продукты в доступных ордерах
        filtered = [order_id for order_id in existing_order_ids if order_id in accessible_pairs]
        created_count = len(filtered)

        # сравниваем с лимитом
        limit = self.__get_limit(user_id)
        if limit == 0:
            return False, 0
        if created_count >= limit:
            return False, created_count
        
        return True, created_count

    def _get_custom_product_by_id_model(self, id: int, user_id: int) -> CustomProducts:
        """Возвращает объект модели с проверкой доступа."""
        # получаем продукт и проверяем доступ
        custom_product = self.custom_products_repository.get_by_id(id)

        if not custom_product:
            raise NotFoundError("Custom product with this id does not exist")

        # владелец — всегда может видеть свои продукты
        if custom_product.owner_id != user_id:
            # чужой продукт — проверяем расшарен ли и может ли этот пользователь видеть
            is_user_external = self.ext_int_user_repository.get_by_id(user_id).is_external
            
            can_see = (
                custom_product.is_shared  # расшарен всем
                or (custom_product.is_shared_internal and not is_user_external)  # расшарен внутренним и юзер внутренний
            )

            if not can_see:
                raise ForbiddenError("You are not allowed to see this custom product")
        
        return custom_product
    
    def _generate_copy_name(self, original_name: str, owner_id: int, company_id: int, order_id: int, product_base_type: str, copy_type: str, author_username: str) -> str:
        """Генерирует уникальное имя копии: NAME_COPY / NAME_COPY(2) либо NAME (ОТ AUTHOR) / NAME (ОТ AUTHOR)(2)."""
        if copy_type == "shared":
            suffix = f" (ОТ {author_username.upper()})"
        else:
            suffix = "_COPY"
        base = f"{original_name}{suffix}"
        candidate = base
        counter = 2
        # пока в бд не находится cp с предложенным именем, добавляем (+1) к имени
        while self.custom_products_repository.get_by_data(
            owner_id=owner_id,
            company_id=company_id,
            order_id=order_id,
            name=candidate,
            product_base_type=product_base_type,
        ):
            candidate = f"{base}({counter})"
            counter += 1
        return candidate
    
    def copy_custom_product(self, id: int, user_id: int, copy_type: str) -> dict:
        """Создаёт копию кастомного продукта с новым именем и owner_id текущего пользователя."""
        original = self._get_custom_product_by_id_model(id, user_id)

        data = {
            "name": self._generate_copy_name(
                original.name, user_id, original.company_id, original.order_id, 
                original.product_base_type.value, copy_type, original.owner.username
            ),
            "company_id": original.company_id,
            "order_id": original.order_id,
            "product_base_type": original.product_base_type.value,
            "static_value": original.static_value,
            "dynamic_value": original.dynamic_value,
        }
        return self.create_custom_product(data, user_id)
    