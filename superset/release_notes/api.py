import logging

from flask import request, Response
from flask_appbuilder.api import expose, protect, safe
from marshmallow import ValidationError

from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP
from superset.extensions import event_logger
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics
from superset.release_notes.helpers import ReleaseNotesHelpers
from superset.release_notes.schemas import (
    ReleaseNotesCreateSchema,
    ReleaseNotesGetListQuerySchema,
    ReleaseNotesListResponseSchema,
    ReleaseNotesPatchUpdateSchema,
    ReleaseNotesResponseSchema,
    ReleaseNotesLastVersionResponseSchema,
)
from superset.korus_plugin.exceptions import ForbiddenError, NotFoundError

logger = logging.getLogger(__name__)


class ReleaseNotesRestApi(BaseSupersetApi, ReleaseNotesHelpers):
    method_permission_name = MODEL_API_RW_METHOD_PERMISSION_MAP
    allow_browser_login = True
    class_permission_name = "ReleaseNotes"
    resource_name = "release_notes"
    openapi_spec_tag = "Release Notes"
    openapi_spec_component_schemas = (
        ReleaseNotesCreateSchema,
        ReleaseNotesGetListQuerySchema,
        ReleaseNotesPatchUpdateSchema,
        ReleaseNotesResponseSchema,
        ReleaseNotesListResponseSchema,
        ReleaseNotesLastVersionResponseSchema,
    )

    def __init__(self, *args, **kwargs):
        BaseSupersetApi.__init__(self, *args, **kwargs)
        ReleaseNotesHelpers.__init__(self)
        self.create_schema = ReleaseNotesCreateSchema()
        self.get_list_query_schema = ReleaseNotesGetListQuerySchema()
        self.update_schema = ReleaseNotesPatchUpdateSchema()
        self.response_schema = ReleaseNotesResponseSchema()
        self.list_response_schema = ReleaseNotesListResponseSchema()
        self.version_response_schema = ReleaseNotesLastVersionResponseSchema()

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
        """Create a new release note
        ---
        post:
          summary: Create a new release note
          security:
            - jwt: []
          requestBody:
            description: Release note data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/ReleaseNotesCreateSchema'
                example:
                  release_date: "27-01-2026"
                  content: "Release notes content"
                  v_major: 1
                  v_minor: 0
                  v_patch: 0
                  v_suffix: "alpha"
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ReleaseNotesResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Creating release note")
        logger.info("Processing create request")
        
        try:
            data = self.create_schema.load(request.json)
            result = self.create_release_notes(data)
            serialized_results = self.response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(201, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error deleting user selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error creating release note: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error creating release note: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in create: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())
            
        except Exception as e:
            logger.error("Error creating release note: %s", str(e), exc_info=True)
            return self.response(500, message="Error creating release note")

    @expose("/<int:id>", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get",
        log_to_statsd=False,
    )
    def get(self, id: int) -> Response:
        """Get a release note
        ---
        get:
          summary: Get a release note
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the release note
              example: 1
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ReleaseNotesResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting release note")
        logger.info("Processing get request")
        
        try:
            result = self.get_release_note_by_id(id)
            serialized_result = self.response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_result)
            return self.response(200, result=serialized_result)

        except NotFoundError as e:
            logger.error("Error getting release note: %s", str(e))
            return self.response(404, message=str(e))

        except Exception as e:
            logger.error("Error getting release note: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting release note")
    
    @expose("/", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_list_of_release_notes",
        log_to_statsd=False,
    )
    def get_list_of_release_notes(self) -> Response:
        """Get list of release notes
        ---
        get:
          summary: Get list of release notes
          security:
            - jwt: []
          parameters:
            - in: query
              name: release_date_eq
              required: false
              schema:
                type: string
              description: Date equals (dd-mm-yyyy). Cannot be used with release_date_from/to.
              example: "26-01-2026"
            - in: query
              name: release_date_from
              required: false
              schema:
                type: string
              description: Date from (inclusive, dd-mm-yyyy)
              example: "01-01-2026"
            - in: query
              name: release_date_to
              required: false
              schema:
                type: string
              description: Date to (inclusive, dd-mm-yyyy)
              example: "31-01-2026"
            - in: query
              name: v_suffix_like
              required: false
              schema:
                type: string
              description: Case-insensitive substring search in v_suffix
              example: "alp"
            - in: query
              name: content_like
              required: false
              schema:
                type: string
              description: Case-insensitive substring search in content (content)
              example: "dashboard"
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    type: array
                    items:
                      $ref: '#/components/schemas/ReleaseNotesListResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting list of release notes")
        logger.info("Processing get list request")
        
        try:
            query_params = self.get_list_query_schema.load(request.args)
            results = self.get_release_notes_list_filtered(query_params)
            serialized_results = self.list_response_schema.dump(results, many=True)
            logger.debug("Response serialized successfully: %s items", len(serialized_results))
            return self.response(200, result=serialized_results)

        except ValidationError as e:
            logger.error("Validation error in get list of release notes: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error getting list of release notes: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting list of release notes")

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
        """Update a release note
        ---
        patch:
          summary: Update a release note
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the release note
              example: 1
          requestBody:
            description: Release note data (only content and v_suffix can be updated)
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/ReleaseNotesPatchUpdateSchema'
                example:
                  content: "Updated release notes content"
                  v_suffix: "beta"
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ReleaseNotesResponseSchema'
            400:
              $ref: '#/components/responses/400'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Updating release note")
        logger.info("Processing patch request")
        
        try:
            data = self.update_schema.load(request.json)
            result = self.update_release_note(id, data)
            serialized_results = self.response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error updating release note: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error updating release note: %s", str(e))
            return self.response(404, message=str(e))

        except ValueError as e:
            logger.error("Error updating release note: %s", str(e))
            return self.response(409, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in patch: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error updating release note: %s", str(e), exc_info=True)
            return self.response(500, message="Error updating release note")

    @expose("/<int:id>", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete",
        log_to_statsd=True,
    )
    def delete(self, id) -> Response:
        """Delete a release note
        ---
        delete:
          summary: Delete a release note
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the release note to delete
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
                        example: "Release note deleted successfully"
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            404:
              $ref: '#/components/responses/404'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug(f"Deleting release note with id: {id}")
        logger.info("Processing delete request")

        try:
            self.delete_release_note(id)
            return self.response(204, result="Release note deleted successfully")

        except ForbiddenError as e:
            logger.error("Error deleting user selector: %s", str(e))
            return self.response(403, message=str(e))

        except NotFoundError as e:
            logger.error("Error getting release note: %s", str(e))
            return self.response(404, message=str(e))

        except Exception as e:
            logger.error("Error deleting user selector: %s", str(e), exc_info=True)
            return self.response(500, message="Error deleting user selector")
        
    @expose("/last_release_version", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_last_release_version",
        log_to_statsd=False,
    )
    def get_last_release_version(self) -> Response:
        """Get last release version
        ---
        get:
          summary: Get last release version
          security:
            - jwt: []
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/ReleaseNotesLastVersionResponseSchema'
            401:
              $ref: '#/components/responses/401'
            403:
              $ref: '#/components/responses/403'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        logger.debug("Getting last release note")
        logger.info("Processing get request")

        try:
            
            result = self.get_latest_release_note()
            serialized_result = self.version_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_result)
            return self.response(200, result=serialized_result)

        except ValueError as e:
            logger.error("Error getting release note: %s", str(e))
            return self.response(404, message=str(e))

        except Exception as e:
            logger.error("Error getting release note: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting release note")