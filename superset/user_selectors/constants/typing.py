from typing import Dict, List, Optional, Union, Any, Tuple, TypedDict
from datetime import datetime

from sqlalchemy.orm import Session
from flask_appbuilder.security.sqla.models import User

from superset.korus_plugin.custom_models import UserSelectors, Company, Order, AddRoleSettings
from superset.models.dashboard import Dashboard
from superset.migrations.shared.security_converge import Role

# Basic types for UserSelectors
UserId = int

# Create request types - более точная типизация
class UserSelectorCreateData(TypedDict):
    name: str
    company_id: int
    order_id: int
    dashboard_id: int
    selectors_value: Dict[str, Any]

# Update request types - более точная типизация
class UserSelectorUpdateData(TypedDict, total=False):
    name: Optional[str]
    selectors_value: Optional[Dict[str, Any]]

# Response types - более точная типизация
class UserSelectorListResponse(TypedDict):
    id: int
    name: str
    updated_at: datetime
    selectors_value: Dict[str, Any]
    is_mine: bool
    is_shared: bool
    is_shared_internal: bool
    owner_username: str

# Response types with can_create
class UserSelectorListResponseWithCanCreate(TypedDict):
    result: List[UserSelectorListResponse]
    can_create: bool
    created_count: int
    set_limit: int

class UserSelectorErrorResponse(TypedDict):
    id: int
    error_message: str

# Delete request/response types
class UserSelectorDeleteRequest(TypedDict):
    ids: List[int]

class UserSelectorDeleteResponse(TypedDict):
    deleted_ids: List[int]
    errors: List[UserSelectorErrorResponse]

# Share request/response types
class UserSelectorShareExtRequest(TypedDict):
    ids: List[int]
    is_shared: bool

class UserSelectorShareIntRequest(TypedDict):
    ids: List[int]
    is_shared_internal: bool

class UserSelectorShareResponse(TypedDict):
    shared_ids: List[int]
    errors: List[UserSelectorErrorResponse]

# Validation and permission types
AccessiblePairs = set[Tuple[int, int]]
UserSelectorPairs = List[Tuple[int, int]]
UserSelectorPairsList = List[List[int]]

# Helper method return types
SelectorDictList = List[Dict[str, Union[int, str, datetime, Dict[str, Any], bool]]]
SortedSelectorList = List[Dict[str, Union[int, str, datetime, Dict[str, Any], bool]]]

# Repository session type
RepositorySession = Session

# Repository return types
UserSelectorsOptional = Optional[UserSelectors]
UserSelectorsList = List[UserSelectors]
CompanyOptional = Optional[Company]
DashboardOptional = Optional[Dashboard]
OrderOptional = Optional[Order]
AddRoleSettingsOptional = Optional[AddRoleSettings]
RoleList = List[Role]
UserList = List[User]
RoleNameList = List[str]

# Repository method parameter types
RepositoryUpdateData = Dict[str, Any]
RepositoryFilter = Dict[str, Any]
QueryParams = Dict[str, Optional[int]]