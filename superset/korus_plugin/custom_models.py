from flask_appbuilder import Model
from flask_appbuilder.security.sqla.models import User, Role
from sqlalchemy import (
    Column,
    Integer,
    BigInteger,
    String,
    Boolean,
    ForeignKey,
    Table,
    Text,
    Sequence,
    Index,
    UniqueConstraint,
    DateTime,
    func,
    JSON,
    Enum as SAEnum
)
from sqlalchemy.orm import relationship, backref

from superset.user_custom_selectors.constants import UserCustomSelectorsValueType
from superset.custom_products.constants import CustomProductsValueType

SCHEMA_NAME = "extra_meta"

# --- secondary: users <-> companies ---
assoc_user_company = Table(
    "lnk_user_company",
    Model.metadata,
    Column(
        "id_user",
        Integer,
        ForeignKey(User.id, ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "id_company",
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    schema=SCHEMA_NAME,
)

assoc_role_company = Table(
    "lnk_role_company",
    Model.metadata,
    Column(
        "id_role",
        Integer,
        ForeignKey(Role.id, ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "id_company",
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    schema=SCHEMA_NAME,
)

# --- избранные компании пользователя ---
assoc_user_f_company = Table(
    "lnk_user_f_company",
    Model.metadata,
    Column(
        "id_user",
        Integer,
        ForeignKey(User.id, ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "id_company",
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    schema=SCHEMA_NAME,
)

# --- избранные ордера пользователя ---
assoc_user_f_order = Table(
    "lnk_user_f_order",
    Model.metadata,
    Column(
        "id_user",
        Integer,
        ForeignKey(User.id, ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "id_order",
        BigInteger,
        ForeignKey(f"{SCHEMA_NAME}.orders.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    schema=SCHEMA_NAME,
)

assoc_dashboard_order = Table(
    "lnk_dashboard_orders",
    Model.metadata,
    Column(
        "id_dashboard",
        Integer,
        ForeignKey("dashboards.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "id_order",
        BigInteger,
        ForeignKey(f"{SCHEMA_NAME}.orders.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    schema=SCHEMA_NAME,
)

assoc_chapter_order = Table(
    "lnk_chapter_order",
    Model.metadata,
    Column(
        "id_chapter",
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.chapters.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "id_order",
        BigInteger,
        ForeignKey(f"{SCHEMA_NAME}.orders.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "enabled",
        Boolean,
        nullable=True,
    ),
    schema=SCHEMA_NAME,
)

assoc_role_chapter = Table(
    "lnk_role_chapter",
    Model.metadata,
    Column(
        "id_role",
        Integer,
        ForeignKey(Role.id, ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "id_chapter",
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.chapters.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    schema=SCHEMA_NAME,
)


class Company(Model):
    __tablename__ = "companies"
    __table_args__ = {"schema": SCHEMA_NAME}

    id = Column(Integer, primary_key=True, autoincrement=False)
    name = Column(String, nullable=False)

    orders = relationship(
        "Order",
        back_populates="company",
        passive_deletes=True,
    )
    users = relationship(
        User,
        secondary=assoc_user_company,
        backref="companies",
        passive_deletes=True,
    )

    def __repr__(self):
        return self.name


class Order(Model):
    __tablename__ = "orders"
    __table_args__ = {"schema": SCHEMA_NAME}

    id = Column(BigInteger, primary_key=True)
    name = Column(String, unique=False, nullable=False)
    is_actual = Column(Boolean, nullable=False)
    id_company = Column(
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="SET NULL"),
        nullable=True,
    )

    company = relationship("Company", back_populates="orders", passive_deletes=True)

    dashboards = relationship(
        "Dashboard",
        secondary=assoc_dashboard_order,
        backref="orders",
        passive_deletes=True,
    )

    chapters = relationship(
        "Chapter",
        secondary=assoc_chapter_order,
        backref="orders",
        passive_deletes=True,
    )

    def __repr__(self):
        return self.name


class ExtIntUser(Model):
    __tablename__ = "ext_int_users"
    __table_args__ = {"schema": SCHEMA_NAME}

    id = Column(Integer, ForeignKey(User.id, ondelete="CASCADE"), primary_key=True, autoincrement=False)
    is_external = Column(Boolean)
    # название компании пользователя из SSO, приезжает синхронизацией из МУП
    company_name_sso = Column(Text)

    user = relationship(User, backref="extint_flag", passive_deletes=True)

    def __repr__(self):
        return f"{self.user.username} external: {self.is_external}"


class BiFactList(Model):
    __tablename__ = "bi_fact_list"
    __table_args__ = (
        Index('idx_bi_fact_list_id', 'id'),
        {"schema": SCHEMA_NAME}
    )

    ext_code = Column(String, primary_key=True, nullable=False, unique=True)
    id = Column(
        Integer,
        Sequence('bi_fact_list_id_seq', schema=SCHEMA_NAME),
        nullable=False,
    )

    sdesc = Column(Text, nullable=True)
    ldesc = Column(Text, nullable=True)
    sdesc_ru = Column(Text, nullable=False)
    ldesc_ru = Column(Text, nullable=True)

    calc_rule = Column(Text, nullable=True)
    calc_rule_ru = Column(Text, nullable=True)
    calc_rule_ecode = Column(Text, nullable=True)
    calc_rule_sql = Column(Text, nullable=False)

    fact_type = Column(Text, nullable=False)
    definition = Column(Text, nullable=True)
    aggr_per = Column(Text, nullable=True)
    aggr_prod = Column(Text, nullable=True)
    aggr_mkt = Column(Text, nullable=True)
    calc_rule_sql_parsed = Column(Text, nullable=True)
    source_data_column = Column(Text, nullable=True)
    show_estimation_mark = Column(Text, nullable=False, server_default="false")
    name_rating = Column(Text, nullable=True)
    display_order_rating = Column(Integer, nullable=True)

    def __repr__(self):
        return f"{self.ext_code} - {self.sdesc}"

lnk_chapter_dashboard = Table(
    "lnk_chapter_dashboard",
    Model.metadata,
    Column(
        "id_chapter",
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.chapters.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "id_dashboard",
        Integer,
        ForeignKey("dashboards.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    Column(
        "display_order",
        Integer,
        nullable=False,
        default=0,
    ),
    schema=SCHEMA_NAME,
)


class Book(Model):
    """PMM Книги - главный уровень иерархии"""

    __tablename__ = "books"
    __table_args__ = {"schema": SCHEMA_NAME}

    id = Column(Integer, primary_key=True)
    name = Column(String(255), nullable=False)
    display_order = Column(Integer, nullable=False, default=0)

    chapters = relationship(
        "Chapter",
        back_populates="book",
        cascade="all, delete-orphan",
        order_by="Chapter.display_order"
    )

    def __repr__(self):
        return f"Book: {self.name}"


class Chapter(Model):
    """PMM Главы - Средний уровень иерархии"""

    __tablename__ = "chapters"
    __table_args__ = {"schema": SCHEMA_NAME}

    id = Column(Integer, primary_key=True)
    name = Column(String(255), nullable=False)
    display_order = Column(Integer, nullable=False, default=0)
    id_book = Column(
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.books.id", ondelete="CASCADE"),
        nullable=False,
    )

    book = relationship("Book", back_populates="chapters", passive_deletes=True)
    dashboards = relationship(
        "Dashboard",
        secondary=lnk_chapter_dashboard,
        backref="chapters",
        passive_deletes=True,
    )
    roles = relationship(
        Role,
        secondary=assoc_role_chapter,
        backref="chapters",
        passive_deletes=True,
    )

    def __repr__(self):
        return f"Chapter: {self.name} (Book: {self.book.name if self.book else 'N/A'})"


class DashboardDescription(Model):
    __tablename__ = "dashboard_description"
    __table_args__ = (
        UniqueConstraint(
            "id_dashboard",
            name="uq_dashboard_description_dashboard",
        ),
        {"schema": SCHEMA_NAME},
    )

    id = Column(Integer, primary_key=True)
    id_dashboard = Column(
        Integer,
        ForeignKey("dashboards.id", ondelete="CASCADE"),
        nullable=False,
    )
    description = Column(Text, nullable=True)
    image = Column(Text, nullable=True)

    dashboard = relationship("Dashboard", passive_deletes=True)

    def __repr__(self) -> str:
        return f"DashboardDescription<{self.id_dashboard}>"

class UserSelectors(Model):
    """Model for storing user selectors"""
    
    __tablename__ = "user_selectors"
    __table_args__ = (
        UniqueConstraint(
            "owner_id", "company_id", "dashboard_id", "order_id", "name",
            name="uq_user_selectors_owner_company_dashboard_order_name"
        ),
        {"schema": SCHEMA_NAME}
    )

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    updated_at = Column(
        DateTime,
        nullable=False,
        default=func.now(),
        server_default=func.now(),
        onupdate=func.now(),
        server_onupdate=func.now(),
    )
    company_id = Column(Integer, ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="CASCADE"), nullable=False)
    owner_id = Column(Integer, ForeignKey("ab_user.id", ondelete="CASCADE"), nullable=False)
    dashboard_id = Column(Integer, ForeignKey("dashboards.id", ondelete="CASCADE"), nullable=False)
    order_id = Column(BigInteger, ForeignKey(f"{SCHEMA_NAME}.orders.id", ondelete="CASCADE"), nullable=False)
    is_shared = Column(Boolean, nullable=False, default=False, server_default="false")
    is_shared_internal = Column(Boolean, nullable=False, default=False, server_default="false")
    selectors_value = Column(JSON, nullable=False)

    company = relationship("Company", passive_deletes=True)
    owner = relationship("User", passive_deletes=True)
    dashboard = relationship("Dashboard", passive_deletes=True)
    order = relationship("Order", passive_deletes=True)

    def __repr__(self):
        return f"UserSelectors<{self.id}>"

class AddRoleSettings(Model):
    __tablename__ = "add_role_settings"
    __table_args__ = {"schema": SCHEMA_NAME}

    id = Column(
        Integer,
        ForeignKey("ab_role.id", ondelete="CASCADE"),
        primary_key=True,
        autoincrement=False,
    )
    limit_user_selectors_owned = Column(Integer, nullable=False)
    limit_user_custom_selectors_owned = Column(Integer, nullable=False, server_default="0")
    limit_custom_products_owned = Column(Integer, nullable=False, server_default="0")

    role = relationship("Role", passive_deletes=True)

    def __repr__(self):
        return f"AddRoleSettings<{self.id}>"

class UserCustomSelectors(Model):
    """Model for storing user selectors"""
    
    __tablename__ = "user_custom_selectors"
    __table_args__ = (
        UniqueConstraint(
            "owner_id", "company_id", "order_id", "name", "value_type",
            name="uq_user_custom_selectors_owner_company_order_name_value_type"
        ),
        {"schema": SCHEMA_NAME}
    )

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    updated_at = Column(
        DateTime,
        nullable=False,
        default=func.now(),
        server_default=func.now(),
        onupdate=func.now(),
        server_onupdate=func.now(),
    )
    company_id = Column(Integer, ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="CASCADE"), nullable=False)
    owner_id = Column(Integer, ForeignKey("ab_user.id", ondelete="CASCADE"), nullable=False)
    order_id = Column(BigInteger, ForeignKey(f"{SCHEMA_NAME}.orders.id", ondelete="CASCADE"), nullable=False)
    is_shared = Column(Boolean, nullable=False, default=False, server_default="false")
    is_shared_internal = Column(Boolean, nullable=False, default=False, server_default="false")
    selectors_value = Column(JSON, nullable=False)
    value_type = Column(SAEnum(UserCustomSelectorsValueType), nullable=False)

    company = relationship("Company", passive_deletes=True)
    owner = relationship("User", passive_deletes=True)
    order = relationship("Order", passive_deletes=True)

    def __repr__(self):
        return f"UserCustomSelectors<{self.id}>"


class ReleaseNotes(Model):

    __tablename__ = "release_notes"
    __table_args__ = (
        UniqueConstraint(
            "v_major", "v_minor", "v_patch", "v_suffix",
            name="uq_v_major_v_minor_v_patch_v_suffix"
        ),
        {"schema": SCHEMA_NAME}
    )

    id = Column(Integer, primary_key=True)
    release_date = Column(DateTime, nullable=False)
    content = Column(Text, nullable=True)
    v_major = Column(Integer, nullable=False)
    v_minor = Column(Integer, nullable=False)
    v_patch = Column(Integer, nullable=False)
    v_suffix = Column(String, nullable=False)


class PeriodMap(Model):
    """Модель таблицы для хранения маппинга внутреннего названия периодов 
    к отображаемому в отчетах"""
    
    __tablename__ = "period_map"
    __table_args__ = (
        UniqueConstraint(
            "alias", "period_variant", "period_value", "comparison_period_value", 
            "use_alias", "use_last_period_date", "use_label",
            name="uq_period_map_all_columns"
        ),
        {"schema": SCHEMA_NAME}
    )

    # При изменении списка колонок необходимо также обновить константу PERIOD_MAP_COLUMNS_FOR_JSON

    id = Column(Integer, primary_key=True, autoincrement=True)
    alias = Column(String(255), nullable=True)
    period_variant = Column(String(1000), nullable=False)
    period_value = Column(String(1000), nullable=False)
    comparison_period_value = Column(String(1000), nullable=False)
    use_alias = Column(Boolean, nullable=False, default=False, server_default="false")
    use_last_period_date = Column(Boolean, nullable=False, default=False, server_default="false")
    use_label = Column(Boolean, nullable=False, default=False, server_default="false")

class CustomProducts(Model):
    """Model for storing custom products"""
    
    __tablename__ = "custom_products"
    __table_args__ = (
        UniqueConstraint(
            "owner_id", "company_id", "order_id", "name", "product_base_type",
            name="uq_custom_products_owner_company_order_name_product_base_type"
        ),
        {"schema": SCHEMA_NAME}
    )

    id = Column(Integer, primary_key=True)
    name = Column(String, nullable=False)
    updated_at = Column(
        DateTime,
        nullable=False,
        default=func.now(),
        server_default=func.now(),
        onupdate=func.now(),
        server_onupdate=func.now(),
    )
    company_id = Column(Integer, ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="CASCADE"), nullable=False)
    owner_id = Column(Integer, ForeignKey("ab_user.id", ondelete="CASCADE"), nullable=False)
    order_id = Column(BigInteger, ForeignKey(f"{SCHEMA_NAME}.orders.id", ondelete="CASCADE"), nullable=False)
    product_base_type = Column(SAEnum(CustomProductsValueType, values_callable=lambda x: [e.value for e in x]), nullable=False) # basic | advanced
    is_shared = Column(Boolean, nullable=False, default=False, server_default="false")
    is_shared_internal = Column(Boolean, nullable=False, default=False, server_default="false")
    dynamic_value = Column(JSON, nullable=True)
    static_value = Column(JSON, nullable=True)

    owner = relationship("User", passive_deletes=True)

class FactFolder(Model):
    """Model for storing fact folders for fact constructor"""
    
    __tablename__ = "fact_folders"
    __table_args__ = {"schema": SCHEMA_NAME}

    id = Column(Integer, primary_key=True)
    # колонка ссылается на id, так как иерархично связаны
    # нельзя удалить строку, если parent_id на нее ссылается
    parent_id = Column(
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.fact_folders.id", ondelete="RESTRICT"),
        nullable=True,
    )
    name = Column(String, nullable=False)
    display_order = Column(Integer, nullable=True)
    # python объект. не живет в бд. строит связи дети-родители и наборот
    children = relationship(
        "FactFolder",
        backref=backref("parent", remote_side=[id]),
        passive_deletes=True,
    )
    updated_at = Column(
        DateTime,
        nullable=False,
        default=func.now(),
        server_default=func.now(),
    )

    fact_links = relationship("FactFolderLink", passive_deletes=True)

class FactFolderLink(Model):
    """Model for storing links between facts and fact folders"""

    __tablename__ = "lnk_fact_fact_folder"
    __table_args__ = {"schema": SCHEMA_NAME}

    ext_code = Column(
        String,
        ForeignKey(f"{SCHEMA_NAME}.bi_fact_list.ext_code", ondelete="CASCADE"),
        primary_key=True,
    )

    id_folder = Column(
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.fact_folders.id", ondelete="CASCADE"),
        nullable=False,
    )

    display_order = Column(Integer, nullable=True)


class CompanyColorPalette(Model):
    """Saved color palette per user and company."""

    __tablename__ = "company_color_palettes"
    __table_args__ = (
        UniqueConstraint(
            "company_id",
            "owner_id",
            name="uq_company_color_palettes_company_owner",
        ),
        Index(
            "ix_company_color_palettes_company_shared",
            "company_id",
            "is_shared",
        ),
        {"schema": SCHEMA_NAME},
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    company_id = Column(
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="CASCADE"),
        nullable=False,
    )
    owner_id = Column(
        Integer,
        ForeignKey("ab_user.id", ondelete="CASCADE"),
        nullable=False,
    )
    name = Column(String(120), nullable=True)
    colors = Column(JSON, nullable=False)
    is_shared = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(
        DateTime,
        nullable=False,
        default=func.now(),
        server_default=func.now(),
    )
    updated_at = Column(
        DateTime,
        nullable=False,
        default=func.now(),
        server_default=func.now(),
        onupdate=func.now(),
        server_onupdate=func.now(),
    )

    owner = relationship(User, passive_deletes=True)

    def __repr__(self) -> str:
        return f"CompanyColorPalette<{self.id}>"


class UserCompanyActivePalette(Model):
    """Active color palette selected by a user for a company."""

    __tablename__ = "user_company_active_palette"
    __table_args__ = (
        Index("ix_user_company_active_palette_palette_id", "palette_id"),
        {"schema": SCHEMA_NAME},
    )

    user_id = Column(
        Integer,
        ForeignKey("ab_user.id", ondelete="CASCADE"),
        primary_key=True,
    )
    company_id = Column(
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.companies.id", ondelete="CASCADE"),
        primary_key=True,
    )
    palette_id = Column(
        Integer,
        ForeignKey(f"{SCHEMA_NAME}.company_color_palettes.id", ondelete="SET NULL"),
        nullable=True,
    )
    updated_at = Column(
        DateTime,
        nullable=False,
        default=func.now(),
        server_default=func.now(),
        onupdate=func.now(),
        server_onupdate=func.now(),
    )

    def __repr__(self) -> str:
        return f"UserCompanyActivePalette<{self.user_id}, {self.company_id}>"
