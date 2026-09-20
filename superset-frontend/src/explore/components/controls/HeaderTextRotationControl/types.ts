import { ControlComponentProps } from '@superset-ui/chart-controls';
import { ChartDataResponseResult } from '@superset-ui/core';

export type HeaderTextRotationControl = ControlComponentProps & {
  queryResponse?: ChartDataResponseResult;
  label: string;
  description: string;
};
