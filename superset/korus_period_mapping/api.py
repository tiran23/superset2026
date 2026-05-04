import logging
from datetime import datetime
from io import BytesIO

from flask import request, Response, send_file
from flask_appbuilder.api import expose, protect, safe
from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP
from superset.extensions import event_logger
from superset.korus_period_mapping.commands import ExportPeriodMapCommand, ImportPeriodMapCommand
from superset.korus_period_mapping.helpers import PeriodMapHelpers
from superset.korus_period_mapping.schemas import (
    PeriodMapCreateRequestSchema,
    PeriodMapFilterRequestSchema,
    PeriodMapResponseSchema,
    PeriodMapUpdateRequestSchema,
    PeriodMapImportResponseSchema,
)
from superset.korus_plugin.exceptions import ForbiddenError, NotFoundError
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics


logger = logging.getLogger(__name__)


class PeriodMapRestApi(BaseSupersetApi, PeriodMapHelpers):
    """REST API controller for PeriodMap model."""

    method_permission_name = MODEL_API_RW_METHOD_PERMISSION_MAP
    allow_browser_login = True
    class_permission_name = "BiFactList"
    resource_name = "period_mapping"
    openapi_spec_tag = "Period Mappping"
    openapi_spec_component_schemas = (
        PeriodMapResponseSchema,
        PeriodMapCreateRequestSchema,
        PeriodMapUpdateRequestSchema,
        PeriodMapFilterRequestSchema,
    )

    def __init__(self, *args, **kwargs) -> None:
        BaseSupersetApi.__init__(self, *args, **kwargs)
        PeriodMapHelpers.__init__(self)
        self.response_schema = PeriodMapResponseSchema()
        self.list_response_schema = PeriodMapResponseSchema()
        self.create_schema = PeriodMapCreateRequestSchema()
        self.update_schema = PeriodMapUpdateRequestSchema()
        self.import_schema = PeriodMapImportResponseSchema()
        self.request_find_by_key_schema = PeriodMapFilterRequestSchema()
        self.export_command = ExportPeriodMapCommand(self._period_map_repositary)
        self.import_command = ImportPeriodMapCommand(self._period_map_repositary)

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
        """Create a new period map
        ---
        post:
          summary: Create a new period map
          security:
            - jwt: []
          requestBody:
            description: Period map data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/PeriodMapCreateRequestSchema'
                example:
                  alias: "example_alias"
                  period_variant: "period_variant_example"
                  period_value: "period_value_example"
                  comparison_period_value: "comparison_period_value_example"
                  use_alias: true
                  use_last_period_date: true
                  use_label: false
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/PeriodMapResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              $ref: '#/components/responses/409'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Creating period map")
        logger.info("Processing create request")

        try:
            data = self.create_schema.load(request.json)
            result = self.create_period_map(data)
            serialized_results = self.response_schema.dump(result)
            logger.debug(f"Response serialized successfully: {serialized_results}")
            return self.response(201, result=serialized_results)

        except ForbiddenError as e:
            logger.error(f"Error creating period map: {e}")
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error(f"Error creating period map: {e}")
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error(f"Error creating period map: {e}")
            return self.response(409, message=str(e))

        except Exception as e:
            logger.error(f"Error creating period map: {e}", exc_info=True)
            return self.response(500, message="Error creating period map")

    @expose("/<int:id>", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get",
        log_to_statsd=False,
    )
    def get(self, id: int) -> Response:
        """Get a period map
        ---
        get:
          summary: Get a period map
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the period map
              example: 1
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/PeriodMapResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting period map")
        logger.info("Processing get request")

        try:
            result = self.get_period_map_by_id(id)
            serialized_result = self.response_schema.dump(result)
            logger.debug(f"Response serialized successfully: {serialized_result}")
            return self.response(200, result=serialized_result)

        except NotFoundError as e:
            logger.error(f"Error getting period map: {e}")
            return self.response(404, message=str(e))

        except Exception as e:
            logger.error(f"Error getting period map: {e}", exc_info=True)
            return self.response(500, message="Error getting period map")

    @expose("/", methods=("GET",))
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_list",
        log_to_statsd=False,
    )
    def get_list(self) -> Response:
        """Get list of period maps
        ---
        get:
          summary: Get list of period maps
          security:
            - jwt: []
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/PeriodMapResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting list of period maps")
        logger.info("Processing get list request")

        try:
            results = self.get_period_map_list()
            serialized_results = self.list_response_schema.dump(results, many=True)
            logger.debug(f"Response serialized successfully: {len(serialized_results)} items")
            return self.response(200, result=serialized_results)

        except Exception as e:
            logger.error(f"Error getting list of period maps: {e}", exc_info=True)
            return self.response(500, message="Error getting list of period maps")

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
        """Update a period map
        ---
        patch:
          summary: Update a period map
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the period map
              example: 1
          requestBody:
            description: Period map data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/PeriodMapUpdateRequestSchema'
                example:
                  alias: "updated_alias_example"
                  use_alias: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/PeriodMapResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              $ref: '#/components/responses/409'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Updating period map")
        logger.info("Processing patch request")

        try:
            data = self.update_schema.load(request.json)
            result = self.update_period_map(id, data)
            serialized_results = self.response_schema.dump(result)
            logger.debug(f"Response serialized successfully: {serialized_results}")
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error(f"Error updating period map: {e}")
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error(f"Error updating period map: {e}")
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error(f"Error updating period map: {e}")
            return self.response(409, message=str(e))

        except Exception as e:
            logger.error(f"Error updating period map: {e}", exc_info=True)
            return self.response(500, message="Error updating period map")

    @expose("/<int:id>", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete",
        log_to_statsd=True,
    )
    def delete(self, id: int) -> Response:
        """Delete a period map
        ---
        delete:
          summary: Delete a period map
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the period map to delete
              example: 1
          responses:
            204:
              description: No content
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      message:
                        type: string
                        example: "Period map deleted successfully"
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug(f"Deleting period map with id: {id}")
        logger.info("Processing delete request")

        try:
            self.delete_period_map(id)
            return self.response(204, result="Period map deleted successfully")

        except ForbiddenError as e:
            logger.error(f"Error deleting period map: {e}")
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error(f"Error deleting period map: {e}")
            return self.response(404, message=str(e))

        except Exception as e:
            logger.error(f"Error deleting period map: {e}", exc_info=True)
            return self.response(500, message="Error deleting period map")

    @expose("/find_by_key", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.period_map_find_by_key",
        log_to_statsd=True,
    )
    def period_map_find_by_key(self) -> Response:
        """Get period maps with filters
        ---
        post:
          summary: Get period maps with filters
          security:
            - jwt: []
          requestBody:
            description: Filters for period maps
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/PeriodMapFilterRequestSchema'
                example:
                  filters:
                    - key: "alias"
                      value: "updated_alias"
                      is_exact_match: true
                    - key: "use_alias"
                      value: true
                      is_exact_match: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/PeriodMapResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            409:
              $ref: '#/components/responses/409'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting period maps with filters")
        logger.info("Processing period_map_find_by_key request")

        try:
            validated_data = self.request_find_by_key_schema.load(request.get_json())
            filters_data = validated_data["filters"]
            results = self.get_period_map_list_filtered(filters_data)
            serialized_results = self.list_response_schema.dump(results, many=True)
            logger.debug(f"Response serialized successfully: {len(serialized_results)} items")
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error(f"Error getting period maps: {e}")
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error(f"Error getting period maps: {e}")
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error(f"Error getting period maps with filters: {e}")
            return self.response(409, message=str(e))

        except Exception as e:
            logger.error(f"Error getting period maps with filters: {e}", exc_info=True)
            return self.response(500, message="Error getting period maps with filters")


    @expose("/export", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.period_map_export_data",
        log_to_statsd=True,
    )
    def period_map_export_data(self) -> Response:
        """Exports all contents of period_map table to ZIP file
        ---
        get:
          summary: Exports all contents of period_map table to ZIP file
          security:
            - jwt: []
          responses:
            200:
              description: ZIP file with period_map export
              content:
                application/zip:
                  schema:
                    type: string
                    format: binary
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Exporting period_map contents to ZIP archive")
        logger.info("export_data request processing starting")
        
        try:
            logger.debug("Running export command")
            zip_content = self.export_command.run()

            timestamp = datetime.now().strftime("%Y%m%dT%H%M%S")
            filename = f"{self.resource_name}_export_{timestamp}.zip"
            filesize = len(zip_content)

            logger.debug(f"period_map contents exported to: {filename} , size: {filesize}")
            logger.info("export_data request processing finished")
            return send_file(
                BytesIO(zip_content),
                mimetype="application/zip",
                as_attachment=True,
                download_name=filename
            )
        
        except ValueError as e:
            logger.error(f"Value error during export_data processing:: {e}")
            return self.response(400, message=str(e))

        except Exception as e:
            logger.error(f"Error exporting period mapping: {e}", exc_info=True)
            return self.response(500, message="Error exporting period mapping")
        

    @expose("/import", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.period_map_import_data",
        log_to_statsd=True,
    )
    def period_map_import_data(self) -> Response:
        """Imports collection of PeriodMap objects from ZIP file
        ---
        post:
          summary: Imports collection of PeriodMap objects from ZIP file
          security:
            - jwt: []
          parameters:
            - in: query
              name: only_check
              required: false
              schema:
                type: boolean
                default: false
              description: Dry run mode. If set to true, the system validates the import file and returns the statistics of potential changes without applying them to the database
            - in: query
              name: validate_hash
              required: false
              schema:
                type: boolean
                default: true
              description: If set to true, hashsum between content and metadata should be same. otherwise skips checking hashsum
          requestBody:
            description: ZIP file with PeriodMap objects export
            required: true
            content:
              multipart/form-data:
                schema:
                  type: object
                  properties:
                    file:
                      type: string
                      format: binary
                      description: ZIP file containing metadata.yaml and period_map/mappings.json
          responses:
            200:
              description: Import completed successfully
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/PeriodMapImportResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Importing period_map contents to ZIP archive")
        logger.info("import_data request processing starting")

        only_check = request.args.get('only_check', 'false').lower() == 'true'
        logger.debug(f"only_check parameter: {only_check}")

        validate_hash = request.args.get('validate_hash', 'true').lower() == 'true'
        logger.debug(f"validate_hash parameter: {validate_hash}")

        try:
            self._can_write_period_map()

            if 'file' not in request.files:
                logger.debug("No file provided in import request")
                return self.response(400, message="No file provided")

            file = request.files['file']
            if file.filename == '':
                logger.debug("No file selected in import request")
                return self.response(400, message="No file selected")

            if not file.filename.endswith('.zip'):
                logger.debug(f"Invalid file type provided: {file.filename}", )
                return self.response(400, message="File must be a ZIP archive")

            logger.debug(f"Reading ZIP file: {file.filename}")
            zip_content = file.read()
            logger.debug(f"ZIP file size: {len(zip_content)} bytes")

            logger.debug("Running import command")
            self.import_command.update_params(
                zip_content=zip_content,
                only_check=only_check,
                validate_hash=validate_hash
            )
            stats = self.import_command.run()
            
            logger.debug(f"Import statistics: {stats}")

            stats_data = self.import_schema.dump(stats)
            logger.debug("Response serialized successfully")

            logger.info("Processing import_data request is finished")
            return self.response(200, result=stats_data)
        
        except TypeError as e:
            logger.error(f"Incorrect input parameters: {e}")
            return self.response(403, message=str(e))
        
        except ValueError as e:
            logger.error(f"Value error during import_data processing: {e}")
            return self.response(400, message=str(e))
        
        except ForbiddenError as e:
            logger.error(f"Error during import_data processing: {e}")
            return self.response(403, message=str(e))
      
        except Exception as e:
            logger.error(f"Error importing PeriodMap objects: {e}", exc_info=True)
            return self.response(500, message="Error importing PeriodMap objects")
        
