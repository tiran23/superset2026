# Licensed to the Apache Software Foundation (ASF) under one
# or more contributor license agreements.  See the NOTICE file
# distributed with this work for additional information
# regarding copyright ownership.  The ASF licenses this file
# to you under the Apache License, Version 2.0 (the
# "License"); you may not use this file except in compliance
# with the License.  You may obtain a copy of the License at
#
#   http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing,
# software distributed under the License is distributed on an
# "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
# KIND, either express or implied.  See the License for the
# specific language governing permissions and limitations
# under the License.
"""Add user selector permissions to admin role

Revision ID: add_user_selector_permissions
Revises: ffbd70f6995d
Create Date: 2025-10-07 15:00:00.000000

"""

# revision identifiers, used by Alembic.
revision = 'add_user_selector_permissions'
down_revision = 'ffbd70f6995d'
branch_labels = None
depends_on = None

from alembic import op
from sqlalchemy.orm import Session

from superset.extensions import security_manager

def upgrade():
    """Add UserSelectorList permissions to Admin role"""
    bind = op.get_bind()
    session = Session(bind=bind)
    
    try:
        for permission_name in ["can_read", "can_write", "can_patch", "can_edit_selectors_set"]:
            permission = session.query(security_manager.permission_model).filter_by(name=permission_name).first()
            if not permission:
                permission = security_manager.permission_model(name=permission_name)
                session.add(permission)
                session.flush()
        
        view_menu = session.query(security_manager.viewmenu_model).filter_by(name="UserSelectorList").first()
        if not view_menu:
            view_menu = security_manager.viewmenu_model(name="UserSelectorList")
            session.add(view_menu)
            session.flush()
        
        for permission_name in ["can_read", "can_write", "can_patch", "can_edit_selectors_set"]:
            permission = session.query(security_manager.permission_model).filter_by(name=permission_name).first()
            pvm = session.query(security_manager.permissionview_model).filter(
                security_manager.permissionview_model.permission_id == permission.id,
                security_manager.permissionview_model.view_menu_id == view_menu.id
            ).first()
            
            if not pvm:
                pvm = security_manager.permissionview_model(
                    permission_id=permission.id,
                    view_menu_id=view_menu.id
                )
                session.add(pvm)
        
        session.flush()
        
        admin_role = session.query(security_manager.role_model).filter(
            security_manager.role_model.name == "Admin"
        ).first()
        
        if admin_role:
            bi_facts_pvms = session.query(security_manager.permissionview_model).filter(
                security_manager.permissionview_model.view_menu_id == view_menu.id
            ).all()
            
            for pvm in bi_facts_pvms:
                if pvm not in admin_role.permissions:
                    admin_role.permissions.append(pvm)
            
            session.commit()
            
    except Exception as e:
        session.rollback()
        raise e
    finally:
        session.close()


def downgrade():
    """Remove UserSelectorList permissions from Admin role and delete all related records"""
    bind = op.get_bind()
    session = Session(bind=bind)
    
    try:
        admin_role = session.query(security_manager.role_model).filter(
            security_manager.role_model.name == "Admin"
        ).first()
        
        if admin_role:
            user_selector_pvms = session.query(security_manager.permissionview_model).filter(
                security_manager.permissionview_model.view_menu.has(name="UserSelectorList")
            ).all()
            
            for pvm in user_selector_pvms:
                if pvm in admin_role.permissions:
                    admin_role.permissions.remove(pvm)
            
            session.flush()

        user_selector_pvms = session.query(security_manager.permissionview_model).filter(
            security_manager.permissionview_model.view_menu.has(name="UserSelectorList")
        ).all()
        
        for pvm in user_selector_pvms:
            session.delete(pvm)
        
        session.flush()

        view_menu = session.query(security_manager.viewmenu_model).filter_by(name="UserSelectorList").first()
        if view_menu:
            session.delete(view_menu)
        
        session.flush()

        custom_permission = session.query(security_manager.permission_model).filter_by(name="can_edit_selectors_set").first()
        if custom_permission:
            session.delete(custom_permission)
        
        session.commit()
        
    except Exception as e:
        session.rollback()
        raise e
    finally:
        session.close()
