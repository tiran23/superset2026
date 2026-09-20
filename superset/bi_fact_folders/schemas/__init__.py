from marshmallow import Schema, fields, validate

# создаем папку
class FactFolderCreateSchema(Schema):
    name = fields.String(required=True)
    parent_id = fields.Integer(required=False, allow_none=True, load_default=None)
    display_order = fields.Integer(required=False, allow_none=True, load_default=None)

# изменяем папку
class FactFolderPatchUpdateSchema(Schema):
    name = fields.String(required=False)
    parent_id = fields.Integer(required=False, allow_none=True)
    display_order = fields.Integer(required=False)

# получаем папку
class FactFolderResponseSchema(Schema):
    id = fields.Integer()
    parent_id = fields.Integer(allow_none=True)
    name = fields.String()
    display_order = fields.Integer()

# изменяем папку для факта
class FactFolderLinkUpsertSchema(Schema):
    id_folder = fields.Integer(required=True)
    display_order = fields.Integer(required=False, load_default=None, allow_none=True)

# получаем факты и их папки
class FactFolderLinkResponseSchema(Schema):
    ext_code = fields.String()
    id_folder = fields.Integer()
    display_order = fields.Integer()

# получаем вместе факты, папки и подпапки
class FactFoldersTreeResponseSchema(Schema):
    folders = fields.List(fields.Nested(FactFolderResponseSchema))
    links = fields.List(fields.Nested(FactFolderLinkResponseSchema))

# массовая привязка фактов к папке
class FactFolderLinkItemSchema(Schema):
    ext_code = fields.String(required=True)
    id_folder = fields.Integer(required=True)
    display_order = fields.Integer(required=False, allow_none=True, load_default=None)
    
class FactFolderLinkBulkSchema(Schema):
    links = fields.List(fields.Nested(FactFolderLinkItemSchema), required=True)


# результат массовой привязки
class FactFolderLinkBulkResponseSchema(Schema):
    linked = fields.List(fields.Nested(FactFolderLinkResponseSchema))
    errors = fields.List(fields.Dict())

# результат импорта структуры каталогов
class FactFoldersImportResponseSchema(Schema):
    folders_imported = fields.Integer()
    links_imported = fields.Integer()
    links_skipped = fields.Integer()
    skipped_facts = fields.List(fields.String())

# папка в запросе на полную замену структуры
class FactFolderReplaceItemSchema(Schema):
    id = fields.Integer(required=True)
    parent_id = fields.Integer(required=False, allow_none=True, load_default=None)
    name = fields.String(required=True)
    display_order = fields.Integer(required=False, allow_none=True, load_default=None)


# связь факта с папкой в запросе на полную замену структуры
class FactFolderReplaceLinkSchema(Schema):
    ext_code = fields.String(required=True)
    id_folder = fields.Integer(required=True)
    display_order = fields.Integer(required=False, allow_none=True, load_default=None)


# полная замена структуры каталогов
class FactFoldersReplaceSchema(Schema):
    folders = fields.List(
        fields.Nested(FactFolderReplaceItemSchema),
        required=True,
        validate=validate.Length(max=10000),
    )
    links = fields.List(
        fields.Nested(FactFolderReplaceLinkSchema),
        required=True,
        validate=validate.Length(max=100000),
    )


# результат полной замены структуры каталогов
class FactFoldersReplaceResponseSchema(Schema):
    folders_added = fields.Integer()
    links_added = fields.Integer()
    links_skipped = fields.Integer()
    skipped_facts = fields.List(fields.String())