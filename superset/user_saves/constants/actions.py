from superset.constants import AppStringEnum


class UserSavesAction(AppStringEnum):
    """Card actions on "My saves" page"""

    OPEN = "open"
    SHARE = "share"
    PREVIEW = "preview"
    DELETE = "delete"


def build_actions(is_mine: bool, available: bool, can_open: bool) -> list[str]:
    """
    Actions of a card. can_open: the save type can be opened on a dashboard (sets only).
    Open needs all data available, share and delete are for own saves only.
    """
    actions = []
    if can_open and available:
        actions.append(UserSavesAction.OPEN.value)
    if is_mine:
        actions.append(UserSavesAction.SHARE.value)
    actions.append(UserSavesAction.PREVIEW.value)
    if is_mine:
        actions.append(UserSavesAction.DELETE.value)
    return actions
