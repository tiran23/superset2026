import React from 'react';
import { useSelector } from 'react-redux';
import { RootState } from 'src/dashboard/types';
import { UserWithPermissionsAndRoles } from 'src/types/bootstrapTypes';
import { findPermission } from 'src/utils/findPermission';
import { PageHeaderWithActionsProps } from '.';
import { HelpModal } from './HelpModal';

export const HelpModalWrapper = ({
  editableTitleProps,
  onSaveHelpCenterOptions,
}: Pick<
  PageHeaderWithActionsProps,
  'onSaveHelpCenterOptions' | 'editableTitleProps'
>) => {
  const {
    dashboard_description_extra: dashboardDescription,
    show_tabs: showTabs,
  } = useSelector((state: RootState) => state.dashboardInfo.metadata);

  const user = useSelector<any, UserWithPermissionsAndRoles>(
    state => state.user,
  );

  const canWriteDashboard = findPermission(
    'can_write',
    'Dashboard',
    user?.roles,
  );

  if (!dashboardDescription && !canWriteDashboard) return null;

  return (
    <HelpModal
      editableTitleProps={editableTitleProps}
      onSaveHelpCenterOptions={onSaveHelpCenterOptions}
      dashboardDescriptionExtra={dashboardDescription}
      showTabs={{
        showAboutDashboards: showTabs?.show_about_dashboards,
        showBiFactsList: showTabs?.show_bi_facts_list,
      }}
    />
  );
};
