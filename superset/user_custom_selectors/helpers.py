import logging
from typing import Optional, Union

from superset import security_manager
from superset.extensions import db
from superset.user_selectors.services import (
    CompaniesRepository,
    OrderRepository,
    AbUserRoleRepository,
    AddRoleSettingsRepository,
    ExtIntUserRepository
)
from superset.user_selectors.constants import ShareType
from superset.user_custom_selectors.services import UserCustomSelectorsRepository
from superset.korus_plugin.custom_models import UserCustomSelectors
from superset.korus_plugin.exceptions import NotFoundError, ForbiddenError
from superset.user_custom_selectors.constants import (
    AccessiblePairs,
    UserCustomSelectorCreateData,
    UserCustomSelectorPairs,
    UserCustomSelectorPairsList,
    UserCustomSelectorsValueType,
    UserId,
    CustomSelectorDictList,
    CustomSelectorsValue,
    UserCustomSelectorListResponseWithCanCreate,
    QueryParams,
    SortedCustomSelectorList,
    UserCustomSelectorUpdateData,
    UserCustomSelectorDeleteRequest,
    UserCustomSelectorDeleteResponse,
    UserCustomSelectorShareExtRequest,
    UserCustomSelectorShareIntRequest,
    UserCustomSelectorShareResponse
)


logger = logging.getLogger(__name__)


class UserCustomSelectorsHelpers:

    def __init__(self):
        self._session = db.session
        self._security_manager = security_manager
        self.user_custom_selectors_repository = UserCustomSelectorsRepository(self._session)
        self.companies_repository = CompaniesRepository(self._session)
        self.order_repository = OrderRepository(self._session)
        self.ab_user_role_repository = AbUserRoleRepository(self._session)
        self.add_role_settings_repository = AddRoleSettingsRepository(self._session)
        self.ext_int_user_repository = ExtIntUserRepository(self._session)


    def _can_edit_selectors_set(self) -> None:
        """
        Check if user has can_edit_selectors_set permission.

        Raises:
            ForbiddenError: If user does not have can_edit_selectors_set permission
        """
        if not self._security_manager.can_access("can_edit_custom_selectors", "UserCustomSelectorList"):
            raise ForbiddenError("You do not have permission to work with selectors set")

    def create_user_custom_selector(self, data: UserCustomSelectorCreateData, user_id: UserId) -> UserCustomSelectors:
        """
        Create a new user custom selector with validation and permission checks.

        Args:
            data: Dictionary containing user custom selector data (name, company_id, order_id, selectors_value, value_type)
            user_id: ID of the user creating the user custom selector

        Returns:
            UserCustomSelectors: The created user custom selector instance

        Raises:
            NotFoundError: If order, or company doesn't exist
            ValueError: If name already exists or user has reached selector limit
        """
        data["owner_id"] = user_id
        user_custom_selector = UserCustomSelectors(**data)

        self._validate_permission_to_create(user_custom_selector)

        self.user_custom_selectors_repository.create(user_custom_selector)

        result = self.user_custom_selectors_repository.get_by_id(user_custom_selector.id)
        return result

    def _validate_permission_to_create(self, data: UserCustomSelectors) -> None:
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
            raise ValueError("User has reached the limit of user custom selectors")

    def __validate_create_data(self, data: UserCustomSelectors) -> None:
        """
        Validate that all required entities exist and name is unique.

        Args:
            data: UserCustomSelectors instance to validate

        Raises:
            NotFoundError: If order, or company doesn't exist
            ValueError: If selector name already exists
        """
        if not self.order_repository.exists(data.order_id):
            raise NotFoundError("Order with this id does not exist")

        if self.user_custom_selectors_repository.get_by_data(data) is not None:
            raise ValueError("User selector with this name already exists")

        if not self.companies_repository.exists(data.company_id):
            raise NotFoundError("Company with this id does not exist")

    def __can_create_user_selector(self, user_id: UserId) -> Union[bool, int]:
        """
        Validate that user hasn't exceeded their user custom selector limit based on roles.

        Args:
            user_id: ID of the user to check limit for

        Raises:
            ValueError: If user has reached the limit of user custom selectors
        """

        ext_int_user = self.ext_int_user_repository.get_by_id(user_id)
        is_external = ext_int_user.is_external if ext_int_user else False

        accessible_user_custom_selectors_pairs = self.__get_accessible_user_custom_selectors_pairs(user_id)

        accessible_pairs = self.ab_user_role_repository.get_accessible_order_pairs(
            user_id, include_non_actual=not is_external
        )

        result_user_custom_selectors_pairs = self.__filter_user_presets_by_accessible_pairs(
            accessible_user_custom_selectors_pairs,
            accessible_pairs,
        )

        limit = self.__get_limit_user_custom_selectors_owned(user_id)
        if limit == 0:
            return False, 0
        if len(result_user_custom_selectors_pairs) >= limit:
            return False, len(result_user_custom_selectors_pairs)

        return True, len(result_user_custom_selectors_pairs)


    def __get_accessible_user_custom_selectors_pairs(self, user_id: UserId) -> UserCustomSelectorPairsList:
        """
        Collect order identifiers for all user-owned custom selectors.

        Args:
            user_id: ID of the user to get pairs for

        Returns:
            UserCustomSelectorPairsList: List of order IDs for user custom selectors
        """

        accessible_user_custom_selectors_pairs: UserCustomSelectorPairsList = []
        existing_quantity = self.user_custom_selectors_repository.get_by_owner_id(user_id)

        for selector in existing_quantity:
            accessible_user_custom_selectors_pairs.append(selector.order_id)

        return accessible_user_custom_selectors_pairs

    def __filter_user_presets_by_accessible_pairs(
        self,
        accessible_user_custom_selectors_pairs: UserCustomSelectorPairsList,
        accessible_pairs: AccessiblePairs,
    ) -> UserCustomSelectorPairs:
        """
        Filter user selector order IDs to only include those accessible to the user.

        Args:
            accessible_user_selectors_pairs: List of order IDs attached to user presets
            accessible_pairs: Set of order IDs available to the user

        Returns:
            UserSelectorPairs: Filtered list of accessible selector order IDs
        """
        return [
            order_id
            for order_id in accessible_user_custom_selectors_pairs
            if order_id in accessible_pairs
        ]

    def __get_limit_user_custom_selectors_owned(self, user_id: UserId) -> int:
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
                all_limit_user_selectors += add_role_settings.limit_user_custom_selectors_owned
        return all_limit_user_selectors

    def get_user_custom_selectors(self, user_id: UserId, query_params: QueryParams) -> UserCustomSelectorListResponseWithCanCreate:
        """
        Get all user custom selectors accessible to a user (owned + shared) with proper sorting.

        Args:
            user_id: ID of the user to get selectors for

        Returns:
            UserCustomSelectorListResponseWithCanCreate: List of user custom selectors sorted by updated_at (newest first) and can_create field
        """

        self._validate_get_query_params(query_params)
        user_custom_selectors = self.user_custom_selectors_repository.get_by_owner_id_with_query_params(user_id, query_params)
        shared_custom_selectors = self.user_custom_selectors_repository.get_shared_with_query_params(user_id, query_params)

        finally_result = {}
        result = []
        result.extend(self._build_custom_selector_dicts(user_custom_selectors, user_id=user_id, is_mine=True))
        result.extend(self._build_custom_selector_dicts(shared_custom_selectors, user_id=user_id, is_mine=False))

        finally_result["result"] = self._sort_custom_selectors_by_updated_at(result)

        can_create, created_count = self.__can_create_user_selector(user_id)
        finally_result["can_create"] = can_create
        finally_result["created_count"] = created_count
        finally_result["set_limit"] = self.__get_limit_user_custom_selectors_owned(user_id)

        return finally_result

    def _validate_get_query_params(self, query_params: QueryParams) -> None:
        """
        Validate get query params.
        """

        if query_params.get("order_id") is not None:
            if not self.order_repository.exists(query_params.get("order_id")):
                raise NotFoundError("Order with this id does not exist")
        if query_params.get("company_id") is not None:
            if not self.companies_repository.exists(query_params.get("company_id")):
                raise NotFoundError("Company with this id does not exist")

    def _build_custom_selector_dicts(
        self, 
        selectors: list[UserCustomSelectors], 
        user_id: UserId,
        is_mine: bool
    ) -> CustomSelectorDictList:
        """
        Build list of custom selector dictionaries with is_mine field for API response.

        Args:
            selectors: List of UserCustomSelectors instances to convert
            user_id: ID of the user to check if the custom selectors are owned by the user
            is_mine: Whether the custom selectors are owned by the user

        Returns:
            SelectorDictList: List of custom selector dictionaries with is_mine field
        """

        result = []
        for selector in selectors:
            selectors_value, selectors_count = self._build_custom_selectros_value(selector.selectors_value, selector.value_type)
            selector_dict = {
                'id': selector.id,
                'name': selector.name,
                'updated_at': selector.updated_at,
                'values_preview': selectors_value,
                'value_count': selectors_count,
                'value_type': selector.value_type,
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

    def _build_custom_selectros_value(self, selectors_value: CustomSelectorsValue, value_type: UserCustomSelectorsValueType) -> tuple[list[str], str]:
        """
        Build custom selectors value for API response.
        
        Returns:
            tuple: (list of first 5 labels, remaining count string like "+5")
        """
        if value_type == UserCustomSelectorsValueType.PERIOD:
            period = selectors_value.get("period", {})
            comparison_period = selectors_value.get("comparisonPeriod", {})
            
            period_label = period.get("selectedValue", {}).get("label", "")
            comparison_label = comparison_period.get("selectedValue", {}).get("label", "")
            
            result = []
            if period_label:
                result.append(f"{period_label}")
            if comparison_label:
                result.append(f"{comparison_label}")
            
            return result, ""
        
        if value_type == UserCustomSelectorsValueType.MARKET:
            values = selectors_value.get("market", {})
        elif value_type == UserCustomSelectorsValueType.MARKET_100:
            values = selectors_value.get("marketAll", {})
        elif value_type == UserCustomSelectorsValueType.PRODUCT:
            values = selectors_value.get("product", {})
        elif value_type == UserCustomSelectorsValueType.PRODUCT_100:
            values = selectors_value.get("productAll", {})
        
        values_list = values.get("values", [])
        labels = [
            item.get("title") or item.get("label", "")
            for item in values_list[:5]
        ]
        remaining_count = len(values_list) - 5
        remaining_str = f"{remaining_count}" if remaining_count > 0 else ""
        
        return labels, remaining_str

    def _sort_custom_selectors_by_updated_at(self, selectors: CustomSelectorDictList) -> SortedCustomSelectorList:
        """
        Sort custom selectors by updated_at in descending order (newest first).

        Args:
            selectors: List of selector dictionaries to sort

        Returns:
            SortedCustomSelectorList: List of custom selectors sorted by updated_at (newest first)
        """
        return sorted(selectors, key=lambda x: x['updated_at'], reverse=True)

    def __can_see_share_data(self, selector: UserCustomSelectors, user_id: UserId) -> bool:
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
    
    def update_user_custom_selector(self, id: int, data: UserCustomSelectorUpdateData, user_id: UserId) -> Optional[UserCustomSelectors]:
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

        user_custom_selector = self.user_custom_selectors_repository.get_by_id(id)

        self.user_custom_selectors_repository.update(user_custom_selector, data)
        return user_custom_selector

    def _validate_update_data(self, id: int, data: UserCustomSelectorUpdateData, user_id: UserId) -> None:
        """
        Validate update data for user custom selector.

        Args:
            id: ID of the user custom selector to update
            data: Dictionary containing fields to update

        Raises:
            NotFoundError: If user custom selector doesn't exist
            ValueError: If name already exists for another selector
        """
        self._can_edit_selectors_set()

        if not self.user_custom_selectors_repository.exists(id):
            raise NotFoundError("User custom selector with this id does not exist")

        if self.user_custom_selectors_repository.get_by_id(id).owner_id != user_id:
            raise ForbiddenError("You are not allowed to update this user custom selector")

        if user_custom_selector := self.user_custom_selectors_repository.get_by_data(UserCustomSelectors(**data)):
            if user_custom_selector.id != id:
                raise ValueError("User custom selector with this name already exists")
    
    def delete_user_custom_selector(
        self,
        data: UserCustomSelectorDeleteRequest,
        user_id: UserId
    ) -> UserCustomSelectorDeleteResponse:
        """
        Delete multiple user custom selectors with validation and error handling.

        Args:
            data: Dictionary containing list of user custom selector IDs to delete
            user_id: ID of the user requesting deletion

        Returns:
            UserCustomSelectorDeleteResponse: Dictionary with deleted_ids and errors lists

        Raises:
            NotFoundError: If any user custom selector doesn't exist
            ForbiddenError: If user doesn't own the user custom selector
        """
        self._can_edit_selectors_set()

        errors = []
        deleted_ids = []
        for id in data["ids"]:
            try:
                self._validate_delete_data(id, user_id)
                self.user_custom_selectors_repository.delete(id)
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
        Validate that user can delete the specified user custom selector.

        Args:
            id: ID of the user custom selector to delete
            user_id: ID of the user requesting deletion

        Raises:
            NotFoundError: If user custom selector doesn't exist
            ForbiddenError: If user doesn't own the user custom selector
        """
        if not self.user_custom_selectors_repository.exists(id):
            raise NotFoundError("User custom selector with this id does not exist")
        if self.user_custom_selectors_repository.get_by_id(id).owner_id != user_id:
            raise ForbiddenError("You are not allowed to delete this user custom selector")
    
    def share_user_custom_selector(self,
        data: Union[UserCustomSelectorShareExtRequest, UserCustomSelectorShareIntRequest],
        user_id: UserId,
        share_type: ShareType
    ) -> UserCustomSelectorShareResponse:
        """
        Share or unshare multiple user custom selectors with validation and error handling.

        Args:
            data: Dictionary containing user custom selector IDs and sharing settings
            user_id: ID of the user requesting sharing
            share_type: Type of sharing (ALL or INTERNAL)

        Returns:
            UserCustomSelectorShareResponse: Dictionary with shared_ids and errors lists

        Raises:
            NotFoundError: If any user custom selector doesn't exist
            ForbiddenError: If user doesn't own the user custom selector
            ValueError: If user custom selector is already in the requested sharing state
        """
        self._can_edit_selectors_set()

        errors = []
        shared_ids = []
        for id in data["ids"]:
            try:
                user_custom_selector = self.user_custom_selectors_repository.get_by_id(id)

                self._validate_share_data(user_custom_selector, user_id, share_type, data)
                is_user_external = self.ext_int_user_repository.get_by_id(user_id).is_external

                if share_type == ShareType.ALL:
                    self.user_custom_selectors_repository.update(user_custom_selector, {"is_shared": data["is_shared"]})

                elif share_type == ShareType.INTERNAL:

                    if is_user_external:
                        raise ForbiddenError("You are not allowed to share this user custom selector internally")

                    self.user_custom_selectors_repository.update(user_custom_selector, {"is_shared_internal": data["is_shared_internal"]})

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
        user_custom_selector: Optional[UserCustomSelectors],
        user_id: UserId,
        share_type: ShareType,
        data: Union[UserCustomSelectorShareExtRequest, UserCustomSelectorShareIntRequest]
    ) -> None:
        """
        Validate sharing data for user custom selector.

        Args:
            user_custom_selector: UserCustomSelectors instance to validate (can be None)
            user_id: ID of the user requesting sharing
            share_type: Type of sharing (EXTERNAL or INTERNAL)
            data: Dictionary containing sharing settings

        Raises:
            NotFoundError: If user custom selector doesn't exist
            ForbiddenError: If user doesn't own the user custom selector
            ValueError: If user custom selector is already in the requested sharing state
        """
        if not user_custom_selector:
            raise NotFoundError("User custom selector with this id does not exist")

        if user_custom_selector.owner_id != user_id:
            raise ForbiddenError("You are not allowed to share this user custom selector")

        if share_type == ShareType.ALL and user_custom_selector.is_shared == data.get("is_shared"):
            if data.get("is_shared"):
                raise ValueError("User custom selector is already shared externally")
            raise ValueError("User custom selector is already not shared externally")

        if share_type == ShareType.INTERNAL and user_custom_selector.is_shared_internal == data.get("is_shared_internal"):
            if data.get("is_shared_internal"):
                raise ValueError("User custom selector is already shared internally")
            raise ValueError("User custom selector is already not shared internally")
    
    def get_user_custom_selector_by_id(self, id: int, user_id: UserId) -> UserCustomSelectors:
        """
        Get a user custom selector by ID.
        """
        user_custom_selector = self.user_custom_selectors_repository.get_by_id(id)
        self._validate_user_custom_selector_by_id(user_custom_selector, user_id)
        return user_custom_selector
        
    def _validate_user_custom_selector_by_id(self, user_custom_selector: Optional[UserCustomSelectors], user_id: UserId) -> None:
        """
        Validate that user can get the specified user custom selector by id.
        """
        if not user_custom_selector:
            raise NotFoundError("User custom selector with this id does not exist")
        if (
            user_custom_selector.owner_id != user_id
            and not user_custom_selector.is_shared
            and not user_custom_selector.is_shared_internal
            and not self.__can_see_share_data(user_custom_selector, user_id)
        ):
            raise ForbiddenError("You are not allowed to see this user custom selector")