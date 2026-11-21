import { UserRoles } from 'src/types/bootstrapTypes';
import { findPermission } from 'src/utils/findPermission';
import { ByodLayoutState } from './types';

export const BYOD_PERMISSION = 'can_build_your_own_dashboard';
export const BYOD_PERMISSION_VIEW = 'Dashboard';

export const canBuildYourOwnDashboard = (
  roles?: UserRoles | null,
): boolean => findPermission(BYOD_PERMISSION, BYOD_PERMISSION_VIEW, roles);

/**
 * Runtime BYOD is active only when the dashboard feature is enabled and the
 * user may build their own dashboard. Without the permission, saved layouts
 * must not rewrite charts or clamp selectors.
 */
export const isByodLayoutActive = (
  layout: ByodLayoutState | null | undefined,
  roles?: UserRoles | null,
): boolean => Boolean(layout?.enabled) && canBuildYourOwnDashboard(roles);
