from marshmallow import fields, Schema


class UserSavesOrderSchema(Schema):
    """Order of a save with availability for current user"""
    id = fields.Integer()
    name = fields.String()
    available = fields.Boolean()

    class Meta:
        ordered = True


class UserSavesCompanySchema(Schema):
    """Company of a save with availability for current user"""
    id = fields.Integer()
    name = fields.String()
    available = fields.Boolean()

    class Meta:
        ordered = True


class UserSavesDashboardSchema(Schema):
    """Dashboard of a save with availability, preview image and description"""
    id = fields.Integer()
    title = fields.String()
    slug = fields.String(allow_none=True)
    available = fields.Boolean()
    image_url = fields.String(allow_none=True)
    description = fields.String(allow_none=True)

    class Meta:
        ordered = True


class UserSavesItemSchema(Schema):
    """Common fields of a card on "My saves" page"""
    id = fields.Integer()
    name = fields.String()
    updated_at = fields.DateTime()
    owner_username = fields.String()
    is_mine = fields.Boolean()
    is_shared = fields.Boolean()
    is_shared_internal = fields.Boolean()
    order = fields.Nested(UserSavesOrderSchema)
    company = fields.Nested(UserSavesCompanySchema)
    actions = fields.List(fields.String())

    class Meta:
        ordered = True


class UserSavesPageSchema(Schema):
    """Common fields of "My saves" page response, tabs add result"""
    count = fields.Integer()
    selectable_ids = fields.List(fields.Integer())
    created_count = fields.Integer()
    limit = fields.Integer()

    class Meta:
        ordered = True
