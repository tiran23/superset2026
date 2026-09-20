import logging

from flask import request, Response
from flask_appbuilder.api import expose, permission_name, protect, safe
from marshmallow import ValidationError

import json
from datetime import datetime
from io import BytesIO
from flask import send_file

from superset.extensions import event_logger
from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics
from superset.korus_plugin.exceptions import NotFoundError, ForbiddenError
from superset.bi_fact_folders.helpers import FactFoldersHelpers, FactAlreadyLinkedError
from superset.bi_fact_folders.schemas import (
    FactFolderCreateSchema,
    FactFolderResponseSchema,
    FactFolderPatchUpdateSchema,
    FactFolderLinkUpsertSchema,
    FactFolderLinkResponseSchema,
    FactFoldersTreeResponseSchema,
    FactFolderLinkBulkSchema,
    FactFolderLinkBulkResponseSchema,
    FactFolderLinkItemSchema,
    FactFoldersImportResponseSchema,
    FactFoldersReplaceSchema,
    FactFoldersReplaceResponseSchema,
)

logger = logging.getLogger(__name__)


class FactFoldersRestApi(BaseSupersetApi, FactFoldersHelpers):
    method_permission_name = MODEL_API_RW_METHOD_PERMISSION_MAP
    allow_browser_login = True
    class_permission_name = "FactFolders"
    resource_name = "bi_fact_folders"
    openapi_spec_tag = "BI Fact Folders"
    openapi_spec_component_schemas = (
        FactFolderCreateSchema,
        FactFolderResponseSchema,
        FactFolderPatchUpdateSchema,
        FactFolderLinkUpsertSchema,
        FactFolderLinkResponseSchema,
        FactFoldersTreeResponseSchema,
        FactFolderLinkBulkSchema,
        FactFolderLinkBulkResponseSchema,
        FactFoldersReplaceSchema,
        FactFoldersReplaceResponseSchema,
    )

    def __init__(self, *args, **kwargs):
        BaseSupersetApi.__init__(self, *args, **kwargs)
        FactFoldersHelpers.__init__(self)
        self.create_schema = FactFolderCreateSchema()
        self.response_schema = FactFolderResponseSchema()
        self.patch_update_schema = FactFolderPatchUpdateSchema()
        self.link_upsert_schema = FactFolderLinkUpsertSchema()
        self.link_response_schema = FactFolderLinkResponseSchema()
        self.tree_response_schema = FactFoldersTreeResponseSchema()
        self.link_bulk_schema = FactFolderLinkBulkSchema()
        self.link_bulk_response_schema = FactFolderLinkBulkResponseSchema()
        self.import_response_schema = FactFoldersImportResponseSchema()
        self.replace_schema = FactFoldersReplaceSchema()
        self.replace_response_schema = FactFoldersReplaceResponseSchema()

    @expose("/", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.create",
        log_to_statsd=True,
    )
    def create(self) -> Response:
        """Create a new fact folder
        ---
        post:
          summary: Создать папку фактов
          description: "Создаёт папку в иерархии фактов.<br/><br/><b>Порядок отображения (display_order) необязателен:</b> если не указан, сохраняется пустым. Если указан — должен быть уникальным среди папок с тем же родителем, иначе возвращается 409 с указанием папки, которая его занимает.<br/><br/>Укажите parent_id = null или не передавайте это поле вовсе — для папки верхнего уровня. Либо укажите id существующей папки — для вложенной."
          security:
            - jwt: []
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/FactFolderCreateSchema'
                example:
                  name: "Продажи"
                  parent_id: 1
                  display_order: 1
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/FactFolderResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              description: Conflict
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            data = self.create_schema.load(request.json)
            result = self.create_fact_folder(data)
            return self.response(201, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except ValueError as e:
            logger.error("Error creating fact folder: %s", str(e), exc_info=True)
            return self.response(409, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error creating fact folder: %s", str(e), exc_info=True)
            return self.response(500, message="Error creating fact folder")

    @expose("/", methods=("GET",))
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_list",
        log_to_statsd=False,
    )
    def get_list(self) -> Response:
        """Get list of fact folders and fact links
        ---
        get:
          summary: Получить все папки и привязки фактов
          description: "Возвращает два плоских списка: folders — все папки иерархии, links — все привязки фактов к папкам.<br/><br/>Порядок отображения (display_order) уникален внутри своей группы — среди папок с общим родителем и среди фактов одной папки."
          security:
            - jwt: []
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/FactFoldersTreeResponseSchema'
            401:
              $ref: '#/components/responses/401'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            result = self.get_fact_folders()
            return self.response(200, result=self.tree_response_schema.dump(result))

        except Exception as e:
            logger.error("Error getting fact folders: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting fact folders")

    @expose("/<int:id>", methods=("GET",))
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get",
        log_to_statsd=False,
    )
    def get(self, id: int) -> Response:
        """Get a fact folder with its children
        ---
        get:
          summary: Получить папку с её содержимым
          description: "Возвращает саму папку, её непосредственные подпапки и привязанные к ней факты.<br/><br/>Вложенность только на один уровень — подпапки подпапок не включаются. Для получения всей иерархии используйте GET /."
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID папки
              example: 1
          responses:
            200:
              description: Успешно
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/FactFoldersTreeResponseSchema'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            result = self.get_fact_folder_with_children(id)
            return self.response(200, result=self.tree_response_schema.dump(result))

        except NotFoundError as e:
            return self.response(404, message=str(e))
        except Exception as e:
            logger.error("Error getting fact folder by id: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting fact folder")
    
    @expose("/<int:id>", methods=("PATCH",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.patch",
        log_to_statsd=True,
    )
    def patch(self, id: int) -> Response:
        """Update a fact folder
        ---
        patch:
          summary: Изменить папку — переименовать, переместить или сменить позицию
          description: "Изменяет папку. Все поля необязательны — передавайте только те, что нужно изменить.<br/><br/><b>Порядок отображения (display_order) должен быть уникальным</b> среди папок с тем же родителем. Если значение уже занято — возвращается 409 с указанием папки, которая его использует.<br/><br/><b>Изменение parent_id перемещает папку вместе со всем её содержимым</b> — подпапки и факты переезжают автоматически.<br/><br/>Попытка переместить папку внутрь себя или внутрь собственной подпапки возвращает 409 — это замкнуло бы иерархию в кольцо."
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              example: 1
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/FactFolderPatchUpdateSchema'
                example:
                  name: "Продажи в деньгах"
                  parent_id: 1
                  display_order: 2
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/FactFolderResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              description: Conflict
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            data = self.patch_update_schema.load(request.json)
            result = self.update_fact_folder(id, data)
            return self.response(200, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except ValueError as e:
            logger.error("Error updating fact folder: %s", str(e), exc_info=True)
            return self.response(409, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error updating fact folder: %s", str(e), exc_info=True)
            return self.response(500, message="Error updating fact folder")

    @expose("/<int:id>", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete",
        log_to_statsd=True,
    )
    def delete(self, id: int) -> Response:
        """Delete a fact folder
        ---
        delete:
          summary: Удалить папку
          description: "По умолчанию удаляет только пустую папку — без подпапок и без привязанных фактов. Иначе возвращает 409 с указанием, что именно мешает удалению.<br/><br/><b>Параметр cascade=true</b> удаляет папку вместе со всем содержимым: все вложенные подпапки на любой глубине и все привязки фактов внутри них.<br/><br/>Сами факты при этом остаются в справочнике bi_fact_list — удаляются только их привязки к папкам."
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              example: 1
            - in: query
              name: cascade
              required: false
              schema:
                type: boolean
                default: false
              description:  Удалить папку со всеми подпапками и привязками фактов
          responses:
            200:
              description: Success
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              description: Conflict
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
            500:
              $ref: '#/components/responses/500'
        """
        try:
            cascade = request.args.get("cascade", "false").lower() == "true"
            self.delete_fact_folder(id, cascade=cascade)
            return self.response(200, message="Fact folder deleted")

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except ValueError as e:
            logger.error("Error deleting fact folder: %s", str(e), exc_info=True)
            return self.response(409, message=str(e))
        except Exception as e:
            logger.error("Error deleting fact folder: %s", str(e), exc_info=True)
            return self.response(500, message="Error deleting fact folder")

    @expose("/facts", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.create_fact_links_bulk",
        log_to_statsd=True,
    )
    def create_fact_links_bulk_endpoint(self) -> Response:
        """Attach multiple facts to a folders
        ---
        post:
          summary: Привязать несколько фактов к папкам
          description: "Привязывает несколько фактов к папкам за один запрос. Каждая привязка указывается парой ext_code + id_folder, поэтому факты можно распределить по разным папкам.<br/><br/>Факт, уже привязанный к другой папке, не переносится — он попадает в errors вместе с путём до текущей папки.<br/><br/><b>Порядок отображения (display_order) необязателен:</b> если не указан, сохраняется пустым. Если указан — должен быть уникальным среди фактов этой папки. Занятое значение или дубль внутри самого запроса возвращаются в errors.<br/><br/>Ошибка в одной привязке не прерывает операцию: остальные факты привязываются.<br/><br/>Если один и тот же ext_code указан в списке несколько раз, применяется последняя запись — предыдущие игнорируются без ошибки."
          security:
            - jwt: []
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/FactFolderLinkBulkSchema'
                example:
                  links:
                    - ext_code: "V_CUR"
                      id_folder: 1
                      display_order: 1
                    - ext_code: "E_CUR"
                      id_folder: 1
                    - ext_code: "PE"
                      id_folder: 3
                      display_order: 1
          responses:
            200:
              description: Успешно
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/FactFolderLinkBulkResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            data = self.link_bulk_schema.load(request.json)
            result = self.create_fact_links_bulk(data)
            return self.response(200, result=self.link_bulk_response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error creating fact links in bulk: %s", str(e), exc_info=True)
            return self.response(500, message="Error creating fact links in bulk")
    
    @expose("/facts/<string:ext_code>", methods=("PUT",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.upsert_fact_link",
        log_to_statsd=True,
    )
    def upsert_fact_link_endpoint(self, ext_code: str) -> Response:
        """Attach a fact to a folder
        ---
        put:
          summary: Привязать факт к папке или перенести в другую
          description: "Привязывает факт к папке.<br/><br/><b>Если факт уже привязан к другой папке — возвращается 409</b> с путём по дереву до текущей папки в поле folder_path. Чтобы перенести факт, сначала отвяжите его через DELETE.<br/><br/><b>Порядок отображения (display_order) необязателен:</b> если не указан, сохраняется пустым. Если указан — должен быть уникальным среди фактов этой папки, иначе возвращается 409 с указанием факта, который его занимает.<br/><br/>Повторная привязка к той же папке ошибки не вызывает."
          security:
            - jwt: []
          parameters:
            - in: path
              name: ext_code
              required: true
              schema:
                type: string
              example: "E_CUR"
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/FactFolderLinkUpsertSchema'
                example:
                  id_folder: 1
                  display_order: 1
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/FactFolderLinkResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              description: Conflict
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            data = self.link_upsert_schema.load(request.json)
            result = self.upsert_fact_link(ext_code, data)
            return self.response(200, result=self.link_response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except FactAlreadyLinkedError as e:
            return self.response(409, message=str(e), folder_path=e.path)
        except ValueError as e:
            logger.error("Error attaching fact to folder: %s", str(e), exc_info=True)
            return self.response(409, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error attaching fact to folder: %s", str(e), exc_info=True)
            return self.response(500, message="Error attaching fact to folder")

    @expose("/facts/<string:ext_code>", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete_fact_link",
        log_to_statsd=True,
    )
    def delete_fact_link_endpoint(self, ext_code: str) -> Response:
        """Detach a fact from a folder
        ---
        delete:
          summary: Отвязать факт от папки
          description: "Убирает факт из иерархии папок. Сам факт остаётся в справочнике bi_fact_list — удаляется только его привязка к папке.<br/><br/>Отвязанный факт не отображается в модальном окне выбора фактов."
          security:
            - jwt: []
          parameters:
            - in: path
              name: ext_code
              required: true
              schema:
                type: string
              example: "E_CUR"
          responses:
            200:
              description: Success
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            self.delete_fact_link(ext_code)
            return self.response(200, message="Fact link deleted")

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except Exception as e:
            logger.error("Error detaching fact from folder: %s", str(e), exc_info=True)
            return self.response(500, message="Error detaching fact from folder")

    
    @expose("/export", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("read")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.export_fact_folders_data",
        log_to_statsd=True,
    )
    def export_fact_folders_data(self) -> Response:
        """Export fact folders structure
        ---
        get:
          summary: Выгрузить структуру каталогов в ZIP-архив
          description: "Выгружает полную структуру каталогов фактов и их связи с фактами в ZIP-архив.<br/><br/>Архив содержит metadata.yaml и fact_folders/data.json.<br/><br/>Выгружаются все папки, включая пустые."
          security:
            - jwt: []
          responses:
            200:
              description: ZIP-архив со структурой каталогов
              content:
                application/zip:
                  schema:
                    type: string
                    format: binary
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            zip_buffer = self.export_fact_folders()
            filename = f"fact_folders_export_{datetime.now().strftime('%Y%m%dT%H%M%S')}.zip"

            return send_file(
                zip_buffer,
                mimetype="application/zip",
                as_attachment=True,
                download_name=filename,
            )

        except Exception as e:
            logger.error("Error exporting fact folders: %s", str(e), exc_info=True)
            return self.response(500, message="Error exporting fact folders")

    @expose("/import", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @permission_name("write")
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.import_fact_folders_data",
        log_to_statsd=True,
    )
    def import_fact_folders_data(self) -> Response:
        """Import fact folders structure
        ---
        post:
          summary: Загрузить структуру каталогов из ZIP-архива
          description: "Полностью заменяет структуру каталогов данными из файла.<br/><br/><b>Внимание:</b> текущие папки и связи удаляются. То, чего нет в файле, будет потеряно.<br/><br/>Связи на факты, отсутствующие в справочнике, пропускаются — их коды возвращаются в поле skipped_facts."
          security:
            - jwt: []
          requestBody:
            required: true
            content:
              multipart/form-data:
                schema:
                  type: object
                  properties:
                    file:
                      type: string
                      format: binary
                      description: ZIP-архив, полученный через эндпоинт экспорта
          responses:
            200:
              description: Успешно
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/FactFoldersImportResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            409:
              description: Conflict
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
            500:
              $ref: '#/components/responses/500'
        """
        try:
            upload = request.files.get("file")
            if not upload:
                return self.response(409, message="File is required")

            result = self.import_fact_folders(upload)
            return self.response(200, result=self.import_response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except ValueError as e:
            logger.error("Error importing fact folders: %s", str(e), exc_info=True)
            return self.response(409, message=str(e))
        except Exception as e:
            logger.error("Error importing fact folders: %s", str(e), exc_info=True)
            return self.response(500, message="Error importing fact folders")
    
    @expose("/replace", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.replace_fact_folders",
        log_to_statsd=True,
    )
    def replace_fact_folders_endpoint(self) -> Response:
        """Replace fact folders structure
        ---
        post:
          summary: Полностью заменить структуру каталогов
          description: "Заменяет структуру каталогов и связи фактов данными из запроса.<br/><br/><b>Внимание:</b> текущие папки и связи удаляются полностью. То, чего нет в запросе, будет потеряно.<br/><br/>Поля folders и links обязательны.<br/><br/>Идентификаторы папок в запросе условные — на сервере создаются новые id, связи привязываются к ним автоматически.<br/><br/>Структура проверяется до удаления текущих данных: при ошибке в запросе возвращается 409, существующее дерево остаётся нетронутым.<br/><br/>Связи на факты, отсутствующие в справочнике, пропускаются — их коды возвращаются в поле skipped_facts."
          security:
            - jwt: []
          requestBody:
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/FactFoldersReplaceSchema'
                example:
                  folders:
                    - id: 1
                      name: "Продажи"
                      display_order: 1
                    - id: 2
                      parent_id: 1
                      name: "В деньгах"
                      display_order: 1
                    - id: 3
                      parent_id: 1
                      name: "В штуках"
                      display_order: 2
                  links:
                    - ext_code: "V_CUR"
                      id_folder: 2
                      display_order: 1
                    - ext_code: "E_CUR"
                      id_folder: 2
                      display_order: 2
          responses:
            200:
              description: Успешно
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/FactFoldersReplaceResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            409:
              description: Conflict
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            data = self.replace_schema.load(request.json)
            result = self.replace_fact_folders(data)
            return self.response(200, result=self.replace_response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except ValueError as e:
            logger.error("Error replacing fact folders: %s", str(e), exc_info=True)
            return self.response(409, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error replacing fact folders: %s", str(e), exc_info=True)
            return self.response(500, message="Error replacing fact folders")
    