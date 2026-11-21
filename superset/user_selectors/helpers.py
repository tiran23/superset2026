import logging
from typing import Any, Optional, Union
import copy

from superset import security_manager
from superset.extensions import db
from superset.user_selectors.services import (
    UserSelectorsRepository,
    CompaniesRepository,
    DashboardRepository,
    OrderRepository,
    AbUserRoleRepository,
    AddRoleSettingsRepository,
    ExtIntUserRepository
)
from superset.custom_products.services.custom_products_repository import CustomProductsRepository
from superset.korus_plugin.custom_models import UserSelectors, CustomProducts
from superset.korus_plugin.exceptions import NotFoundError, ForbiddenError
from superset.user_saves.constants import build_actions
from superset.user_saves.services.saves_access import SavesAccess
from superset.user_selectors.constants import (
    ShareType,
    UserSelectorCreateData,
    UserSelectorPairsList,
    AccessiblePairs,
    UserSelectorPairs,
    SelectorDictList,
    SortedSelectorList,
    UserSelectorDeleteRequest,
    UserSelectorDeleteResponse,
    UserSelectorShareExtRequest,
    UserSelectorShareIntRequest,
    UserSelectorShareResponse,
    UserSelectorUpdateData,
    UserId,
    QueryParams,
    UserSelectorListResponseWithCanCreate
)


logger = logging.getLogger(__name__)


class UserSelectorsHelpers:

    def __init__(self):
        self._session = db.session
        self._security_manager = security_manager
        self.user_selectors_repository = UserSelectorsRepository(self._session)
        self.companies_repository = CompaniesRepository(self._session)
        self.dashboard_repository = DashboardRepository(self._session)
        self.order_repository = OrderRepository(self._session)
        self.ab_user_role_repository = AbUserRoleRepository(self._session)
        self.add_role_settings_repository = AddRoleSettingsRepository(self._session)
        self.ext_int_user_repository = ExtIntUserRepository(self._session)
        self.custom_products_repository = CustomProductsRepository(self._session)


    def _can_edit_selectors_set(self) -> None:
        """
        Check if user has can_edit_selectors_set permission.

        Raises:
            ForbiddenError: If user does not have can_edit_selectors_set permission
        """
        if not self._security_manager.can_access("can_edit_selectors_set", "UserSelectorList"):
            raise ForbiddenError("You do not have permission to work with selectors set")

    def create_user_selector(self, data: UserSelectorCreateData, user_id: UserId) -> UserSelectors:
        """
        Create a new user selector with validation and permission checks.

        Args:
            data: Dictionary containing user selector data (name, company_id, order_id, dashboard_id, selectors_value)
            user_id: ID of the user creating the selector

        Returns:
            UserSelectors: The created user selector instance

        Raises:
            NotFoundError: If dashboard, order, or company doesn't exist
            ValueError: If name already exists or user has reached selector limit
        """
        data["owner_id"] = user_id
        selector_set = UserSelectors(**data)

        self._validate_permission_to_create(selector_set)

        self.user_selectors_repository.create(selector_set)

        result = self.user_selectors_repository.get_by_id(selector_set.id)

        return result


    def _validate_permission_to_create(self, data: UserSelectors) -> None:
        """
        Validate permissions and data for user selector creation.

        Args:
            data: UserSelectors instance to validate

        Raises:
            NotFoundError: If required entities don't exist
            ValueError: If validation fails or limit exceeded
        """
        self._can_edit_selectors_set()
        self.__validate_create_data(data)
        result, _ = self.__can_create_user_selector(data.owner_id)
        if result is False:
            raise ValueError("User has reached the limit of user selectors")

    def __validate_create_data(self, data: UserSelectors) -> None:
        """
        Validate that all required entities exist and name is unique.

        Args:
            data: UserSelectors instance to validate

        Raises:
            NotFoundError: If dashboard, order, or company doesn't exist
            ValueError: If selector name already exists
        """
        if not self.dashboard_repository.exists(data.dashboard_id):
            raise NotFoundError("Dashboard with this id does not exist")

        if not self.order_repository.exists(data.order_id):
            raise NotFoundError("Order with this id does not exist")

        if self.user_selectors_repository.get_by_data(data) is not None:
            raise ValueError("User selector with this name already exists")

        if not self.companies_repository.exists(data.company_id):
            raise NotFoundError("Company with this id does not exist")

    def __can_create_user_selector(self, user_id: UserId) -> Union[bool, int]:
        """
        Validate that user hasn't exceeded their selector limit based on roles.

        Args:
            user_id: ID of the user to check limit for

        Raises:
            ValueError: If user has reached the limit of user selectors
        """

        accessible_user_selectors_pairs = self.__get_accessible_user_selectors_pairs(user_id)

        accessible_pairs = self.ab_user_role_repository.get_accessible_dashboard_order_pairs(user_id)

        result_user_selectors_pairs = self.__filter_user_presets_by_accessible_pairs(
            accessible_user_selectors_pairs, accessible_pairs
        )

        limit = self.__get_limit_user_selectors_owned(user_id)
        if len(result_user_selectors_pairs) >= limit:
            return False, len(result_user_selectors_pairs)

        return True, len(result_user_selectors_pairs)


    def __get_accessible_user_selectors_pairs(self, user_id: UserId) -> UserSelectorPairsList:
        """
        Get accessible user selector pairs for limit validation.

        Args:
            user_id: ID of the user to get pairs for

        Returns:
            UserSelectorPairsList: List of [order_id, dashboard_id] pairs for all selectors created by user
        """

        accessible_user_selectors_pairs = []
        existing_quantity = self.user_selectors_repository.get_by_owner_id(user_id)

        for selector in existing_quantity:
            accessible_user_selectors_pairs.append([selector.order_id, selector.dashboard_id])

        return accessible_user_selectors_pairs

    def __filter_user_presets_by_accessible_pairs(
        self,
        accessible_user_selectors_pairs: UserSelectorPairsList,
        accessible_pairs: AccessiblePairs
    ) -> UserSelectorPairs:
        """
        Filter user selector pairs to only include those accessible to the user.

        Args:
            accessible_user_selectors_pairs: List of user selector pairs to filter
            accessible_pairs: Set of accessible dashboard-order pairs

        Returns:
            UserSelectorPairs: Filtered list of accessible selector pairs
        """
        filtered_presets = []
        for preset in accessible_user_selectors_pairs:
            preset_tuple = (preset[0], preset[1])

            if preset_tuple in accessible_pairs:
                filtered_presets.append(preset_tuple)
        return filtered_presets

    def __get_limit_user_selectors_owned(self, user_id: UserId) -> int:
        """
        Get the maximum number of user selectors a user can own based on their roles.

        Args:
            user_id: ID of the user to get limit for

        Returns:
            int: Maximum number of selectors the user can own
        """

        roles = self.ab_user_role_repository.get_user_roles(user_id)

        all_limit_user_selectors = 0
        for role in roles:
            add_role_settings = self.add_role_settings_repository.get_by_role_id(role.id)
            if add_role_settings:
                all_limit_user_selectors += add_role_settings.limit_user_selectors_owned
        return all_limit_user_selectors

    def get_user_selectors(self, user_id: UserId, query_params: QueryParams) -> UserSelectorListResponseWithCanCreate:
        """
        Get all user selectors accessible to a user (owned + shared) with proper sorting.

        Args:
            user_id: ID of the user to get selectors for

        Returns:
            UserSelectorListResponseWithCanCreate: List of user selectors sorted by updated_at (newest first) and can_create field
        """

        self._validate_get_query_params(query_params)
        user_selectors = self.user_selectors_repository.get_by_owner_id_with_query_params(user_id, query_params)
        shared_selectors = self.user_selectors_repository.get_shared_with_query_params(user_id, query_params)

        finally_result = {}
        result = []
        result.extend(self._build_selector_dicts(user_selectors, user_id=user_id, is_mine=True))
        result.extend(self._build_selector_dicts(shared_selectors, user_id=user_id, is_mine=False))

        finally_result["result"] = self._sort_selectors_by_updated_at(result)

        can_create, created_count = self.__can_create_user_selector(user_id)
        finally_result["can_create"] = can_create
        finally_result["created_count"] = created_count
        finally_result["set_limit"] = self.__get_limit_user_selectors_owned(user_id)

        limit_custom = self._get_custom_products_limit(user_id)
        created_custom = self._get_created_custom_products_count(user_id)
        finally_result["available_custom_count"] = max(0, limit_custom - created_custom)

        return finally_result

    def get_user_saves(
        self, user_id: UserId, query_params: dict[str, Any], body: dict[str, Any]
    ) -> dict[str, Any]:
        """
        Page of user selectors for "My saves" page with counters and limit.

        Raises:
            FilterParamsError: invalid filter_params
        """
        page = self.user_selectors_repository.get_user_saves_page(
            user_id=user_id,
            access=SavesAccess(),
            search_string=query_params["search_string"],
            filter_params=body["filter_params"],
            order_by=body["order_by"],
            page_number=query_params["page_number"],
            page_size=query_params["page_size"],
        )
        _, created_count = self.__can_create_user_selector(user_id)

        return {
            "count": page["count"],
            "selectable_ids": page["selectable_ids"],
            "created_count": created_count,
            "limit": self.__get_limit_user_selectors_owned(user_id),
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
            "dashboard": {
                "id": row.dashboard_id,
                "title": row.dashboard_title,
                "slug": row.dashboard_slug,
                "available": row.dashboard_available,
                "image_url": (
                    f"/api/v1/dashboard/{row.dashboard_id}/custom_image/"
                    if row.dashboard_has_image else None
                ),
                "description": row.dashboard_description,
            },
            "order": {"id": row.order_id, "name": row.order_name, "available": row.order_available},
            "company": {
                "id": row.company_id,
                "name": row.company_name,
                "available": row.company_available,
            },
            "actions": build_actions(row.is_mine, row.available, can_open=True),
        }

    def _validate_get_query_params(self, query_params: QueryParams) -> None:
        """
        Validate get query params.
        """
        if query_params.get("dashboard_id") is not None:
            if not self.dashboard_repository.exists(query_params.get("dashboard_id")):
                raise NotFoundError("Dashboard with this id does not exist")
        if query_params.get("order_id") is not None:
            if not self.order_repository.exists(query_params.get("order_id")):
                raise NotFoundError("Order with this id does not exist")
        if query_params.get("company_id") is not None:
            if not self.companies_repository.exists(query_params.get("company_id")):
                raise NotFoundError("Company with this id does not exist")

    def _build_selector_dicts(
        self, 
        selectors: list[UserSelectors], 
        user_id: UserId,
        is_mine: bool
    ) -> SelectorDictList:
        """
        Build list of selector dictionaries with is_mine field for API response.

        Args:
            selectors: List of UserSelectors instances to convert
            user_id: ID of the user to check if the selectors are owned by the user
            is_mine: Whether the selectors are owned by the user

        Returns:
            SelectorDictList: List of selector dictionaries with is_mine field
        """

        result = []
        for selector in selectors:
            contain_dynamic, custom_product_ids = self._extract_product_meta(
                selector.selectors_value or {}
            )
            selector_dict = {
                'id': selector.id,
                'name': selector.name,
                'updated_at': selector.updated_at,
                'contain_dynamic': contain_dynamic,
                'custom_product_ids': custom_product_ids,
                'is_mine': is_mine,
                'is_shared': selector.is_shared,
                'is_shared_internal': selector.is_shared_internal,
                'owner_username': selector.owner.username
            }
            if not is_mine:
                if self.__can_see_share_data(selector, user_id):
                    result.append(selector_dict)
            else:
                result.append(selector_dict)
        return result

    def _sort_selectors_by_updated_at(self, selectors: SelectorDictList) -> SortedSelectorList:
        """
        Sort selectors by updated_at in descending order (newest first).

        Args:
            selectors: List of selector dictionaries to sort

        Returns:
            SortedSelectorList: List of selectors sorted by updated_at (newest first)
        """
        return sorted(selectors, key=lambda x: x['updated_at'], reverse=True)

    def __can_see_share_data(self, selector: UserSelectors, user_id: UserId) -> bool:
        """
        Validate that the selector is shared with the user.
        """
        is_external = self.ext_int_user_repository.get_by_id(user_id).is_external
        if (selector.is_shared and is_external) or (
                (selector.is_shared_internal or selector.is_shared)
                and is_external is False
            ):
            return True
        return False

    def update_user_selector(self, id: int, data: UserSelectorUpdateData, user_id: UserId) -> Optional[UserSelectors]:
        """
        Update an existing user selector with validation.

        Args:
            id: ID of the user selector to update
            data: Dictionary containing fields to update (name, selectors_value, is_shared, is_shared_internal)

        Returns:
            Optional[UserSelectors]: The updated user selector instance or None if not found

        Raises:
            NotFoundError: If user selector doesn't exist
            ValueError: If name already exists for another selector
        """

        self._validate_update_data(id, data, user_id)

        user_selector = self.user_selectors_repository.get_by_id(id)

        self.user_selectors_repository.update(user_selector, data)
        return user_selector

    def _validate_update_data(self, id: int, data: UserSelectorUpdateData, user_id: UserId) -> None:
        """
        Validate update data for user selector.

        Args:
            id: ID of the user selector to update
            data: Dictionary containing fields to update

        Raises:
            NotFoundError: If user selector doesn't exist
            ValueError: If name already exists for another selector
        """
        self._can_edit_selectors_set()

        if not self.user_selectors_repository.exists(id):
            raise NotFoundError("User selector with this id does not exist")

        if self.user_selectors_repository.get_by_id(id).owner_id != user_id:
            raise ForbiddenError("You are not allowed to update this user selector")

        if user_selector := self.user_selectors_repository.get_by_data(UserSelectors(**data)):
            if user_selector.id != id:
                raise ValueError("User selector with this name already exists")

    def delete_user_selector(
        self,
        data: UserSelectorDeleteRequest,
        user_id: UserId
    ) -> UserSelectorDeleteResponse:
        """
        Delete multiple user selectors with validation and error handling.

        Args:
            data: Dictionary containing list of selector IDs to delete
            user_id: ID of the user requesting deletion

        Returns:
            UserSelectorDeleteResponse: Dictionary with deleted_ids and errors lists

        Raises:
            NotFoundError: If any selector doesn't exist
            ForbiddenError: If user doesn't own the selector
        """
        self._can_edit_selectors_set()

        errors = []
        deleted_ids = []
        for id in data["ids"]:
            try:
                self._validate_delete_data(id, user_id)
                self.user_selectors_repository.delete(id)
                deleted_ids.append(id)
            except Exception as e:
                errors.append({
                    "id": id,
                    "error_message": str(e)
                })
        return {
            "deleted_ids": deleted_ids,
            "errors": errors
        }

    def _validate_delete_data(self, id: int, user_id: UserId) -> None:
        """
        Validate that user can delete the specified selector.

        Args:
            id: ID of the user selector to delete
            user_id: ID of the user requesting deletion

        Raises:
            NotFoundError: If user selector doesn't exist
            ForbiddenError: If user doesn't own the selector
        """
        if not self.user_selectors_repository.exists(id):
            raise NotFoundError("User selector with this id does not exist")
        if self.user_selectors_repository.get_by_id(id).owner_id != user_id:
            raise ForbiddenError("You are not allowed to delete this user selector")

    def share_user_selector(self,
        data: Union[UserSelectorShareExtRequest, UserSelectorShareIntRequest],
        user_id: UserId,
        share_type: ShareType
    ) -> UserSelectorShareResponse:
        """
        Share or unshare multiple user selectors with validation and error handling.

        Args:
            data: Dictionary containing selector IDs and sharing settings
            user_id: ID of the user requesting sharing
            share_type: Type of sharing (EXTERNAL or INTERNAL)

        Returns:
            UserSelectorShareResponse: Dictionary with shared_ids and errors lists

        Raises:
            NotFoundError: If any selector doesn't exist
            ForbiddenError: If user doesn't own the selector
            ValueError: If selector is already in the requested sharing state
        """
        self._can_edit_selectors_set()

        errors = []
        shared_ids = []
        for id in data["ids"]:
            try:
                user_selector = self.user_selectors_repository.get_by_id(id)

                self._validate_share_data(user_selector, user_id, share_type, data)
                is_user_external = self.ext_int_user_repository.get_by_id(user_id).is_external

                if share_type == ShareType.ALL:
                    self.user_selectors_repository.update(user_selector, {"is_shared": data["is_shared"]})

                elif share_type == ShareType.INTERNAL:

                    if is_user_external:
                        raise ForbiddenError("You are not allowed to share this user selector internally")

                    self.user_selectors_repository.update(user_selector, {"is_shared_internal": data["is_shared_internal"]})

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

    def _validate_share_data(self,
        user_selector: Optional[UserSelectors],
        user_id: UserId,
        share_type: ShareType,
        data: Union[UserSelectorShareExtRequest, UserSelectorShareIntRequest]
    ) -> None:
        """
        Validate sharing data for user selector.

        Args:
            user_selector: UserSelectors instance to validate (can be None)
            user_id: ID of the user requesting sharing
            share_type: Type of sharing (EXTERNAL or INTERNAL)
            data: Dictionary containing sharing settings

        Raises:
            NotFoundError: If user selector doesn't exist
            ForbiddenError: If user doesn't own the selector
            ValueError: If selector is already in the requested sharing state
        """
        if not user_selector:
            raise NotFoundError("User selector with this id does not exist")

        if user_selector.owner_id != user_id:
            raise ForbiddenError("You are not allowed to share this user selector")

        if share_type == ShareType.ALL and user_selector.is_shared == data.get("is_shared"):
            if data.get("is_shared"):
                raise ValueError("User selector is already shared externally")
            raise ValueError("User selector is already not shared externally")

        if share_type == ShareType.INTERNAL and user_selector.is_shared_internal == data.get("is_shared_internal"):
            if data.get("is_shared_internal"):
                raise ValueError("User selector is already shared internally")
            raise ValueError("User selector is already not shared internally")

    def get_user_selector_by_id(self, id: int, user_id: UserId) -> UserSelectors:
        """
        Get a user selector by ID.
        """
        user_selector = self.user_selectors_repository.get_by_id(id)
        self._validate_user_selector_by_id(user_selector, user_id)
        return user_selector
    
    def _validate_user_selector_by_id(self, user_selector: Optional[UserSelectors], user_id: UserId) -> None:
        """
        Validate that user can get the specified selector by id.
        """
        if not user_selector:
            raise NotFoundError("User selector with this id does not exist")
        if (
            user_selector.owner_id != user_id
            and not user_selector.is_shared
            and not user_selector.is_shared_internal
            and not self.__can_see_share_data(user_selector, user_id)
        ):
            raise ForbiddenError("You are not allowed to see this user selector")

    def _extract_product_meta(self, selectors_value: dict) -> tuple[bool, list[int]]:
        """Парсит selectors_value, возвращает (contain_dynamic, custom_product_ids)."""
        contain_dynamic = False
        custom_product_ids: list[int] = []

        for key in ("product", "productAll"):
            selector_values = selectors_value.get(key, {})
            for values_key in ("values", "selectedValue"):
                values = selector_values.get(values_key, [])
                if isinstance(values, dict):
                    values = [values]
                if not isinstance(values, list):
                    logger.warning("selectors_value.%s.%s не список и не словарь: %r", key, values_key, values)
                    continue
                
                for item in values:
                    if not isinstance(item, dict):
                        logger.warning("Элемент в %s.%s не словарь: %r", key, values_key, item)
                        continue
                    mode = item.get("productMode")
                    if mode == "dynamic":
                        contain_dynamic = True
                    elif mode == "custom":
                        product_id = item.get("id")
                        if product_id is not None:
                            # дедуплицируем кастомный продукт, чтоб он не попал в список дважды и не посчитал неправильно лимит
                            if product_id not in custom_product_ids:
                                custom_product_ids.append(product_id)

        return contain_dynamic, custom_product_ids

    def _get_custom_products_limit(self, user_id: UserId) -> int:
        roles = self.ab_user_role_repository.get_user_roles(user_id)
        total = 0
        for role in roles:
            settings = self.add_role_settings_repository.get_by_role_id(role.id)
            if settings:
                total += settings.limit_custom_products_owned
        return total

    def _get_created_custom_products_count(self, user_id: UserId) -> int:
        ext_int_user = self.ext_int_user_repository.get_by_id(user_id)
        is_external = ext_int_user.is_external if ext_int_user else False

        existing = self.custom_products_repository.get_by_owner_id(user_id)
        existing_order_ids = [p.order_id for p in existing]

        accessible_pairs = self.ab_user_role_repository.get_accessible_order_pairs(
            user_id, include_non_actual=not is_external
        )
        return len([oid for oid in existing_order_ids if oid in accessible_pairs])

    def _build_copy_suffix(self, copy_type: str, author_username: str) -> str:
        """Строит суффикс для имени копии в зависимости от типа копирования."""
        if copy_type == "shared":
            return f" (от {author_username})"
        return "_copy"

    def _generate_copy_name(self, original_name: str, owner_id: int, copy_type: str, author_username: str) -> str:
        """Генерирует уникальное имя копии: name_copy / name_copy(2) либо name (от author) / name (от author)(2)."""
        suffix = self._build_copy_suffix(copy_type, author_username)
        base = f"{original_name}{suffix}"
        candidate = base
        counter = 2
        # если имя candidate есть в бд, то добаляем 1, если нет, то возвращаем
        while self.user_selectors_repository.name_exists_for_owner(candidate, owner_id):
            candidate = f"{base}({counter})"
            counter += 1
        return candidate

    def copy_user_selector(self, id: int, user_id: int, copy_type: str) -> UserSelectors:
        """Создаёт копию селектора с новым именем и owner_id текущего пользователя."""
        logger.info("COPY_DEBUG: start copy id=%s user_id=%s copy_type=%s", id, user_id, copy_type)
        original = self.get_user_selector_by_id(id, user_id)
        logger.info("COPY_DEBUG: passed get_by_id, owner_id=%s", original.owner_id)
        data = {
            "name": self._generate_copy_name(original.name, user_id, copy_type, original.owner.username),
            "company_id": original.company_id,
            "order_id": original.order_id,
            "dashboard_id": original.dashboard_id,
            "selectors_value": original.selectors_value,
        }
        logger.info("COPY_DEBUG: data built, calling create")
        result = self.create_user_selector(data, user_id)
        logger.info("COPY_DEBUG: create done, new id=%s", result.id)
        return result

    def _generate_cp_copy_name(self, original_name: str, owner_id: int, company_id: int, order_id: int, product_base_type: str, copy_type: str, author_username: str) -> str:
        """Генерирует уникальное имя копии CP: NAME_COPY / NAME_COPY(2) либо NAME (ОТ AUTHOR) / NAME (ОТ AUTHOR)(2)."""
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

    def _copy_custom_product(self, cp_id: int, user_id: int, copy_type: str, author_username: str) -> CustomProducts:
        """Копирует CP-запись с owner_id текущего пользователя, возвращает новый объект."""
        # получаем строку с кастомным продуктом по его айди (cp_id) из custom_product_ids из таблицы extra_meta.custom_products
        original = self.custom_products_repository.get_by_id(cp_id)
        if original is None:
            raise NotFoundError(f"Custom product with id {cp_id} does not exist")
        new_cp = CustomProducts(
            name=self._generate_cp_copy_name(
                original.name, user_id, original.company_id, original.order_id, 
                original.product_base_type.value, copy_type, author_username
            ),
            company_id=original.company_id,
            order_id=original.order_id,
            product_base_type=original.product_base_type,
            static_value=original.static_value,
            dynamic_value=original.dynamic_value,
            owner_id=user_id,
        )
        self.custom_products_repository.create(new_cp)
        return new_cp
    
    def _swap_custom_product_ids(self, selectors_value: dict, id_mapping: dict[int, int]) -> dict:
        """
        Свапает custom product id в selectors_value согласно маппингу. 
        id_mapping — словарь {старый_id: новый_id}, например {1: 3, 2: 4}
        """
        # создаем независимую копию selectors_value (не ссылку)
        result = copy.deepcopy(selectors_value)
        # меняем айди только для кастомных чз маппинг
        for key in ("product", "productAll"):
            # берем значения "values" и "selectedValue" для селектора
            selector_values = result.get(key, {})
            for values_key in ("values", "selectedValue"):
                # получаем выбранные значения или все значения селектора
                values = selector_values.get(values_key, {})
                for item in values:
                    # если элемент не кастомный - пропускаем
                    if item.get("productMode") != "custom":
                        continue
                    # получаем значение кастомного
                    old_id = item.get("id")
                    # если айди нет - пропускаем
                    if old_id is None:
                        continue
                    # если у айди есть маппинг на новый айди, то назначаем новый
                    if old_id in id_mapping:
                        item["id"] = id_mapping[old_id]
        return result

    def deep_copy_user_selector(self, id: int, user_id: int, copy_type: str) -> UserSelectors:
        """Deep copy селектора: копирует CP-записи и свапает id в selectors_value."""
        # получаем строку с селектором
        original = self.get_user_selector_by_id(id, user_id)
        author_username = original.owner.username
        
        # находим айди всех кастомных продуктов
        _, custom_product_ids = self._extract_product_meta(original.selectors_value or {})

        # проверяем лимит CP
        limit_custom = self._get_custom_products_limit(user_id)
        created_custom = self._get_created_custom_products_count(user_id)
        available = limit_custom - created_custom
        if len(custom_product_ids) > available:
            raise ValueError(
                f"Недостаточно слотов для кастомных продуктов: нужно {len(custom_product_ids)}, доступно {available}"
            )

        # копируем каждый CP, строим маппинг старый_id -> новый_id
        id_mapping: dict[int, int] = {}
        for cp_id in custom_product_ids:
            new_cp = self._copy_custom_product(cp_id, user_id, copy_type, author_username)
            id_mapping[cp_id] = new_cp.id
        
        # свапаем id в selectors_value
        new_selectors_value = self._swap_custom_product_ids(
            original.selectors_value or {}, id_mapping
        )

        data = {
            "name": self._generate_copy_name(original.name, user_id, copy_type, author_username),
            "company_id": original.company_id,
            "order_id": original.order_id,
            "dashboard_id": original.dashboard_id,
            "selectors_value": new_selectors_value,
        }
        return self.create_user_selector(data, user_id)
