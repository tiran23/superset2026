import { inferByodLayout } from './inferLayout';
import { isByodVizSupported } from './slots';
import { ByodChartSource, ByodLayoutState } from './types';

const asChartList = (charts: unknown): Record<string, any>[] => {
  if (Array.isArray(charts)) {
    return charts;
  }
  if (charts && typeof charts === 'object') {
    return Object.values(charts as Record<string, unknown>);
  }
  return [];
};

export const collectByodChartSources = (charts: unknown): ByodChartSource[] =>
  asChartList(charts).flatMap(chart => {
    if (!chart || typeof chart !== 'object') {
      return [];
    }

    const formData = chart.form_data || chart.formData;
    if (!formData) {
      return [];
    }

    const sliceId = Number(chart.slice_id ?? chart.id ?? formData.slice_id);
    if (!Number.isFinite(sliceId)) {
      return [];
    }

    return [{ sliceId, formData }];
  });

export interface ByodChartInspection {
  firstVizType: string;
  uniqueVizTypes: string[];
  hasMixedVizTypes: boolean;
  isUnsupported: boolean;
}

export const inspectByodCharts = (
  sources: ByodChartSource[],
): ByodChartInspection => {
  const vizTypes = sources
    .map(source => source.formData?.viz_type)
    .filter((vizType): vizType is string => Boolean(vizType));
  const uniqueVizTypes = [...new Set(vizTypes)];
  const firstVizType = uniqueVizTypes[0] || '';

  return {
    firstVizType,
    uniqueVizTypes,
    hasMixedVizTypes: uniqueVizTypes.length > 1,
    isUnsupported: Boolean(firstVizType && !isByodVizSupported(firstVizType)),
  };
};

export type ByodWarningCode = 'mixed_viz' | 'unsupported_viz';

export interface ByodWarning {
  code: ByodWarningCode;
  firstVizType: string;
}

export const getByodWarnings = (
  inspection: ByodChartInspection,
): ByodWarning[] => {
  const warnings: ByodWarning[] = [];

  if (inspection.hasMixedVizTypes) {
    warnings.push({
      code: 'mixed_viz',
      firstVizType: inspection.firstVizType,
    });
  }

  if (inspection.isUnsupported) {
    warnings.push({
      code: 'unsupported_viz',
      firstVizType: inspection.firstVizType,
    });
  }

  return warnings;
};

export const buildEnabledByodLayout = (
  charts: unknown,
): { layout: ByodLayoutState; warnings: ByodWarning[] } => {
  const sources = collectByodChartSources(charts);
  const inspection = inspectByodCharts(sources);

  return {
    layout: inferByodLayout(sources, true),
    warnings: getByodWarnings(inspection),
  };
};
