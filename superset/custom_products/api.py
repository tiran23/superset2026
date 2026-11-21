import logging

from flask import g, request, Response
from flask_appbuilder.api import expose, protect, safe
from marshmallow import ValidationError

from superset.extensions import event_logger
from superset.constants import MODEL_API_RW_METHOD_PERMISSION_MAP
from superset.views.base_api import BaseSupersetApi, requires_json, statsd_metrics
from superset.korus_plugin.exceptions import NotFoundError, ForbiddenError
from superset.user_selectors.constants import ShareType
from superset.custom_products.helpers import CustomProductsHelpers
from superset.custom_products.schemas import (
    CustomProductsCreateSchema,
    CustomProductsResponseSchema,
    CustomProductsGetListQuerySchema,
    CustomProductsListResponseSchema,
    CustomProductsPatchUpdateSchema,
    CustomProductsDeleteSchema,
    CustomProductsDeleteResponseSchema,
    CustomProductsShareAllSchema,
    CustomProductsShareResponseSchema,
    CustomProductsShareIntSchema,
    CustomProductsCopyTypeSchema,
    CustomProductsListBodySchema,
    CustomProductsListPageSchema,
)
from superset.user_saves.schemas import UserSavesListQuerySchema
from superset.user_saves.services.filter_params import FilterParamsError


logger = logging.getLogger(__name__)


class CustomProductsRestApi(BaseSupersetApi, CustomProductsHelpers):
    # общую мапу не трогаем, post_list только для этого класса
    method_permission_name = {**MODEL_API_RW_METHOD_PERMISSION_MAP, "post_list": "read"}
    allow_browser_login = True
    class_permission_name = "CustomProductsList"
    resource_name = "custom_products"
    openapi_spec_tag = "Custom Products"
    openapi_spec_component_schemas = (
        CustomProductsCreateSchema,
        CustomProductsResponseSchema,
        CustomProductsGetListQuerySchema,
        CustomProductsListResponseSchema,
        CustomProductsPatchUpdateSchema,
        CustomProductsDeleteSchema,
        CustomProductsDeleteResponseSchema,
        CustomProductsShareAllSchema,
        CustomProductsShareResponseSchema,
        CustomProductsShareIntSchema,
        CustomProductsCopyTypeSchema,
        CustomProductsListBodySchema,
        CustomProductsListPageSchema,
    )

    def __init__(self, *args, **kwargs):
        BaseSupersetApi.__init__(self, *args, **kwargs)
        CustomProductsHelpers.__init__(self)
        self.create_schema = CustomProductsCreateSchema()
        self.response_schema = CustomProductsResponseSchema()
        self.get_list_query_schema = CustomProductsGetListQuerySchema()
        self.get_list_response_schema = CustomProductsListResponseSchema()
        self.patch_update_schema = CustomProductsPatchUpdateSchema()
        self.delete_schema = CustomProductsDeleteSchema()
        self.delete_response_schema = CustomProductsDeleteResponseSchema()
        self.share_all_schema = CustomProductsShareAllSchema()
        self.share_response_schema = CustomProductsShareResponseSchema()
        self.share_int_schema = CustomProductsShareIntSchema()
        self.copy_type_schema = CustomProductsCopyTypeSchema()
        self.user_saves_query_schema = UserSavesListQuerySchema()
        self.user_saves_body_schema = CustomProductsListBodySchema()
        self.user_saves_response_schema = CustomProductsListPageSchema()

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
        """Create a new custom product
        ---
        post:
          summary: Create a new custom product
          security:
            - jwt: []
          requestBody:
            description: Custom product data
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/CustomProductsCreateSchema'
                example:
                  name: "My Custom Product"
                  company_id: 1
                  order_id: 1
                  product_base_type: "advanced"
                  static_value: ["tag1", "tag2"]
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/CustomProductsResponseSchema'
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
        try:
            data = self.create_schema.load(request.json)
            result = self.create_custom_product(data, g.user.id)
            return self.response(201, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except ValueError as e:
            logger.error("Error creating custom product: %s", str(e), exc_info=True)
            return self.response(409, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error creating custom product: %s", str(e), exc_info=True)
            return self.response(500, message="Error creating custom product")

    @expose("/<int:id>/copy", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.copy",
        log_to_statsd=True,
    )
    def copy(self, id: int) -> Response:
        """Copy a custom product
        ---
        post:
          summary: Copy a custom product
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the custom product to copy
          requestBody:
            description: Copy type
            required: false
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/CustomProductsCopyTypeSchema'
                example:
                  copy_type: "mine"
          responses:
            201:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/CustomProductsResponseSchema'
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
        try:
            data = self.copy_type_schema.load(request.json or {})
            result = self.copy_custom_product(id, g.user.id, data["copy_type"])
            return self.response(201, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except ValueError as e:
            logger.error("Error copying custom product: %s", str(e), exc_info=True)
            return self.response(409, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error copying custom product: %s", str(e), exc_info=True)
            return self.response(500, message="Error copying custom product")
    
    @expose("/", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get_list",
        log_to_statsd=False,
    )
    def get_list(self) -> Response:
        """Get list of custom products
        ---
        get:
          summary: Get list of custom products
          security:
            - jwt: []
          parameters:
            - in: query
              name: order_id
              required: true
              schema:
                type: integer
              description: Order ID to filter custom products
            - in: query
              name: company_id
              required: true
              schema:
                type: integer
              description: Company ID to filter custom products
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/CustomProductsListResponseSchema'
            401:
              $ref: '#/components/responses/401'
            404:
              $ref: '#/components/responses/404'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            query_params = self.get_list_query_schema.load(request.args)
            result = self.get_custom_products(g.user.id, query_params)
            return self.response(200, result=self.get_list_response_schema.dump(result))

        except NotFoundError as e:
            return self.response(404, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error getting custom products: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting custom products")

    @expose("/list/", methods=("POST",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.post_list",
        log_to_statsd=False,
    )
    def post_list(self) -> Response:
        """Get page of custom products for "My saves" page
        ---
        post:
          summary: Get page of custom products for "My saves" page
          description: >-
            Own custom products and shared ones from available orders,
            with search, filter tree, sorting and pagination.
          security:
            - jwt: []
          parameters:
            - in: query
              name: search_string
              required: false
              schema:
                type: string
              description: Substring in name, order, company or author
            - in: query
              name: page_number
              required: false
              schema:
                type: integer
                default: 0
            - in: query
              name: page_size
              required: false
              schema:
                type: integer
                default: 50
          requestBody:
            required: false
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/CustomProductsListBodySchema'
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    type: object
                    properties:
                      result:
                        $ref: '#/components/schemas/CustomProductsListPageSchema'
            401:
              $ref: '#/components/responses/401'
            422:
              $ref: '#/components/responses/422'
            500:
              $ref: '#/components/responses/500'
        """
        try:
            query_params = self.user_saves_query_schema.load(request.args)
            body = self.user_saves_body_schema.load(request.get_json(silent=True) or {})
            results = self.get_user_saves(g.user.id, query_params, body)
            return self.response(200, result=self.user_saves_response_schema.dump(results))

        except ValidationError as e:
            logger.error("Validation error in post list of custom products: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except FilterParamsError as e:
            logger.error("Filter params error in post list of custom products: %s", e.message)
            return self.response(422, message=e.message)

        except Exception as e:
            logger.error("Error in post list of custom products: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting page of custom products")

    @expose("/<int:id>", methods=("GET",))
    @protect()
    @safe
    @statsd_metrics
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.get",
        log_to_statsd=False,
    )
    def get(self, id: int) -> Response:
        """Get a custom product
        ---
        get:
          summary: Get a custom product
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the custom product
              example: 1
            - in: query
              name: full_data
              required: false
              schema:
                type: boolean
                default: false
              description: Return product names for tags
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/CustomProductsResponseSchema'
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
            full_data = request.args.get("full_data", "false").lower() == "true"
            result = self.get_custom_product_by_id(id, g.user.id, full_data=full_data)
            return self.response(200, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except Exception as e:
            logger.error("Error getting custom product: %s", str(e), exc_info=True)
            return self.response(500, message="Error getting custom product")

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
        """Rename a custom product
        ---
        patch:
          summary: Rename a custom product
          security:
            - jwt: []
          parameters:
            - in: path
              name: id
              required: true
              schema:
                type: integer
              description: ID of the custom product
              example: 1
          requestBody:
            description: New name for the custom product
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/CustomProductsPatchUpdateSchema'
                example:
                  name: "New Product Name"
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/CustomProductsResponseSchema'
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
        try:
            data = self.patch_update_schema.load(request.json)
            result = self.update_custom_product(id, data, g.user.id)
            return self.response(200, result=self.response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except NotFoundError as e:
            return self.response(404, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error updating custom product: %s", str(e), exc_info=True)
            return self.response(500, message="Error updating custom product")

    @expose("/", methods=("DELETE",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.delete",
        log_to_statsd=True,
    )
    def delete(self) -> Response:
        """Delete custom products
        ---
        delete:
          summary: Delete custom products
          security:
            - jwt: []
          requestBody:
            description: IDs of custom products to delete
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/CustomProductsDeleteSchema'
                example:
                  ids: [1, 2]
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/CustomProductsDeleteResponseSchema'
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
            data = self.delete_schema.load(request.json)
            result = self.delete_custom_product(data, g.user.id)
            return self.response(200, result=self.delete_response_schema.dump(result))

        except ForbiddenError as e:
            return self.response(403, message=str(e))
        except ValidationError as e:
            return self.response(422, message=e.normalized_messages())
        except Exception as e:
            logger.error("Error deleting custom product: %s", str(e), exc_info=True)
            return self.response(500, message="Error deleting custom product")

    @expose("/share_all", methods=("PATCH",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.share_all",
        log_to_statsd=True,
    )
    def share_all(self) -> Response:
        """Share custom products externally
        ---
        patch:
          summary: Share custom products externally
          security:
            - jwt: []
          requestBody:
            description: IDs of custom products to share
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/CustomProductsShareAllSchema'
                example:
                  ids: [1, 2]
                  is_shared: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/CustomProductsShareResponseSchema'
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
            data = self.share_all_schema.load(request.json)
            result = self.share_custom_product(data, g.user.id, ShareType.ALL)
            serialized_results = self.share_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error sharing custom products to all: %s", str(e))
            return self.response(403, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in share_all custom products: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error sharing custom products to all: %s", str(e), exc_info=True)
            return self.response(500, message="Error sharing custom products")

    @expose("/share_int", methods=("PATCH",))
    @protect()
    @safe
    @statsd_metrics
    @requires_json
    @event_logger.log_this_with_context(
        action=lambda self, *args, **kwargs: f"{self.__class__.__name__}.share_int",
        log_to_statsd=True,
    )
    def share_int(self) -> Response:
        """Share custom products internally
        ---
        patch:
          summary: Share custom products internally
          security:
            - jwt: []
          requestBody:
            description: IDs of custom products to share internally
            required: true
            content:
              application/json:
                schema:
                  $ref: '#/components/schemas/CustomProductsShareIntSchema'
                example:
                  ids: [1, 2]
                  is_shared_internal: true
          responses:
            200:
              description: Success
              content:
                application/json:
                  schema:
                    $ref: '#/components/schemas/CustomProductsShareResponseSchema'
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
            data = self.share_int_schema.load(request.json)
            result = self.share_custom_product(data, g.user.id, ShareType.INTERNAL)
            serialized_results = self.share_response_schema.dump(result)
            logger.debug("Response serialized successfully: %s", serialized_results)
            return self.response(200, result=serialized_results)

        except ForbiddenError as e:
            logger.error("Error sharing custom products to all: %s", str(e))
            return self.response(403, message=str(e))

        except ValidationError as e:
            logger.error("Validation error in share_all custom products: %s", e.normalized_messages())
            return self.response(422, message=e.normalized_messages())

        except Exception as e:
            logger.error("Error sharing custom products to all: %s", str(e), exc_info=True)
            return self.response(500, message="Error sharing custom products")
