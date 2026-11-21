from flask_appbuilder.api import expose
from flask_login import login_required
from superset import event_logger
from superset.superset_typing import FlaskResponse
from .base import BaseSupersetView

class MySavesView(BaseSupersetView):
    route_base = "/my-saves"

    # Вкладки — вложенные пути, их разбирает сама страница
    @expose("/")
    @expose("/<tab>/")
    @login_required
    @event_logger.log_this
    def root(self, tab: str = "") -> FlaskResponse:
        return self.render_app_template()
