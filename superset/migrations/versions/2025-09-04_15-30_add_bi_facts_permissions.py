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
"""Add bi facts permissions to admin role

Revision ID: add_bi_facts_permissions
Revises: add_new_column_bi_fact
Create Date: 2025-09-04 14:07:00.000000

"""

# revision identifiers, used by Alembic.
revision = 'add_bi_facts_permissions'
down_revision = 'add_new_column_bi_fact'
branch_labels = None
depends_on = None

from alembic import op
from sqlalchemy.orm import Session

from superset.extensions import security_manager

def upgrade():
    """Add BiFactList permissions to Admin role"""
    bind = op.get_bind()
    session = Session(bind=bind)
    
    try:
        for permission_name in ["read", "write", "get", "delete"]:
            permission = session.query(security_manager.permission_model).filter_by(name=permission_name).first()
            if not permission:
                permission = security_manager.permission_model(name=permission_name)
                session.add(permission)
                session.flush()
        
        view_menu = session.query(security_manager.viewmenu_model).filter_by(name="BiFactList").first()
        if not view_menu:
            view_menu = security_manager.viewmenu_model(name="BiFactList")
            session.add(view_menu)
            session.flush()
        
        for permission_name in ["read", "write", "get", "delete"]:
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
    """Remove BiFactList permissions from Admin role"""
    bind = op.get_bind()
    session = Session(bind=bind)
    
    try:
        admin_role = session.query(security_manager.role_model).filter(
            security_manager.role_model.name == "Admin"
        ).first()
        
        if admin_role:
            bi_facts_pvms = session.query(security_manager.permissionview_model).filter(
                security_manager.permissionview_model.view_menu.has(name="BiFactList")
            ).all()
            
            for pvm in bi_facts_pvms:
                if pvm in admin_role.permissions:
                    admin_role.permissions.remove(pvm)
            
            session.commit()
            
    except Exception as e:
        session.rollback()
        raise e
    finally:
        session.close()
