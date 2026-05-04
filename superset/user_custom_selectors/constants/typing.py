from datetime import datetime
from typing import Any, Dict, List, Optional, TypedDict, Union, TYPE_CHECKING

from flask_appbuilder.security.sqla.models import User
from sqlalchemy.orm import Session

from superset.migrations.shared.security_converge import Role
from superset.user_custom_selectors.constants.value_type import (
    UserCustomSelectorsValueType,
)

if TYPE_CHECKING:
    from superset.korus_plugin.custom_models import (
        AddRoleSettings,
        Company,
        Order,
        UserCustomSelectors,
    )
else:
    AddRoleSettings = Company = Order = UserCustomSelectors = Any

UserId = int
SelectorValue = Dict[str, Any]
CustomSelectorsValue = Dict[str, Dict[str, List[Dict[str, str]]]]


class UserCustomSelectorCreateData(TypedDict):
    """Typed payload for creating a user custom selector."""

    name: str
    company_id: int
    order_id: int
    selectors_value: SelectorValue
    value_type: UserCustomSelectorsValueType


class UserCustomSelectorUpdateData(TypedDict, total=False):
    """Typed payload for updating a user custom selector."""

    name: Optional[str]
    selectors_value: Optional[SelectorValue]
    value_type: Optional[UserCustomSelectorsValueType]


class UserCustomSelectorListResponse(TypedDict):
    """Response item representing a user custom selector."""

    id: int
    name: str
    updated_at: datetime
    selectors_value: SelectorValue
    value_type: UserCustomSelectorsValueType
    is_mine: bool
    is_shared: bool
    is_shared_internal: bool
    owner_username: str


class UserCustomSelectorListResponseWithCanCreate(TypedDict):
    """List response containing metadata about creation availability."""

    result: List[UserCustomSelectorListResponse]
    can_create: bool
    created_count: int
    set_limit: int


class UserCustomSelectorErrorResponse(TypedDict):
    """Typed error payload for user custom selector operations."""

    id: int
    error_message: str


class UserCustomSelectorDeleteRequest(TypedDict):
    """Delete request payload for user custom selectors."""

    ids: List[int]


class UserCustomSelectorDeleteResponse(TypedDict):
    """Delete response payload for user custom selectors."""

    deleted_ids: List[int]
    errors: List[UserCustomSelectorErrorResponse]


class UserCustomSelectorShareExtRequest(TypedDict):
    """External share request payload."""

    ids: List[int]
    is_shared: bool


class UserCustomSelectorShareIntRequest(TypedDict):
    """Internal share request payload."""

    ids: List[int]
    is_shared_internal: bool


class UserCustomSelectorShareResponse(TypedDict):
    """Share response payload."""

    shared_ids: List[int]
    errors: List[UserCustomSelectorErrorResponse]


AccessiblePairs = set[int]
UserCustomSelectorPairs = List[int]
UserCustomSelectorPairsList = List[int]

CustomSelectorDictList = List[
    Dict[
        str,
        Union[
            int,
            str,
            datetime,
            SelectorValue,
            bool,
            UserCustomSelectorsValueType,
        ],
    ]
]
SortedCustomSelectorList = CustomSelectorDictList

RepositorySession = Session

UserCustomSelectorsOptional = Optional[UserCustomSelectors]
UserCustomSelectorsList = List[UserCustomSelectors]
CompanyOptional = Optional[Company]
OrderOptional = Optional[Order]
AddRoleSettingsOptional = Optional[AddRoleSettings]
RoleList = List[Role]
UserList = List[User]
RoleNameList = List[str]

RepositoryUpdateData = Dict[str, Any]
RepositoryFilter = Dict[str, Any]


class QueryParams(TypedDict, total=False):
    """Optional query parameters supported by the repository."""

    company_id: Optional[int]
    order_id: Optional[int]
    value_type: Optional[UserCustomSelectorsValueType]