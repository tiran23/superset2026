import React from 'react';
import { useSelector } from 'react-redux';
import { RootState } from 'src/dashboard/types';
import { UserWithPermissionsAndRoles } from 'src/types/bootstrapTypes';
import { findPermission } from 'src/utils/findPermission';
import { PageHeaderWithActionsProps } from '.';
import { HelpModal } from './HelpModal';

export const HelpModalWrapper = ({
  editableTitleProps,
  onSaveDescriptionExtraText,
}: Pick<
  PageHeaderWithActionsProps,
  'onSaveDescriptionExtraText' | 'editableTitleProps'
>) => {
  const { dashboard_description_extra: dashboardDescription } = useSelector(
    (state: RootState) => state.dashboardInfo.metadata,
  );

  const user = useSelector<any, UserWithPermissionsAndRoles>(
    state => state.user,
  );

  const canWriteDashboard = findPermission(
    'can_write',
    'Dashboard',
    user?.roles,
  );

  const isPublicUser = Object.hasOwn(user?.roles, 'Public');

  if (!dashboardDescription && !canWriteDashboard) return null;

  return (
    <HelpModal
      editableTitleProps={editableTitleProps}
      onSaveDescriptionExtraText={onSaveDescriptionExtraText}
      dashboardDescriptionExtra={dashboardDescription}
      isPublicUser={isPublicUser}
    />
  );
};
