import { t } from '@superset-ui/core';
import { ByodWarning } from './chartSources';

export const formatByodWarning = (warning: ByodWarning): string => {
  if (warning.code === 'mixed_viz') {
    return t(
      'Dashboard contains more than one chart type. Layout settings will use the first chart type (%s).',
      warning.firstVizType,
    );
  }

  return t(
    'Chart type %s is not yet supported for dashboard layout customization.',
    warning.firstVizType,
  );
};
