"""Проверка прав на дашборд перед проксированием запроса в сервис AI Insights.

Запуск: ``pytest tests/unit_tests/ai_insights/api_test.py``
"""
from http import HTTPStatus

from pytest_mock import MockerFixture

from superset.ai_insights.api import _raise_for_dashboard_access
from superset.commands.dashboard.exceptions import (
    DashboardAccessDeniedError,
    DashboardNotFoundError,
)


def test_no_dashboard_id_is_allowed() -> None:
    # вопрос вне дашборда проверять не по чему — пропускаем как раньше
    assert _raise_for_dashboard_access(None) is None


def test_accessible_dashboard_is_allowed(mocker: MockerFixture) -> None:
    mocker.patch(
        "superset.ai_insights.api.DashboardDAO.get_by_id_or_slug",
        return_value=object(),
    )
    assert _raise_for_dashboard_access(1) is None


def test_forbidden_dashboard_gives_403(mocker: MockerFixture) -> None:
    mocker.patch(
        "superset.ai_insights.api.DashboardDAO.get_by_id_or_slug",
        side_effect=DashboardAccessDeniedError(),
    )
    assert _raise_for_dashboard_access(1) == HTTPStatus.FORBIDDEN


def test_missing_dashboard_gives_404(mocker: MockerFixture) -> None:
    mocker.patch(
        "superset.ai_insights.api.DashboardDAO.get_by_id_or_slug",
        side_effect=DashboardNotFoundError(),
    )
    assert _raise_for_dashboard_access(1) == HTTPStatus.NOT_FOUND
