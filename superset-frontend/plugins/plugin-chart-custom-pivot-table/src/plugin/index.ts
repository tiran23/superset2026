import {
  Behavior,
  ChartMetadata,
  ChartPlugin,
  ChartProps,
  QueryFormData,
  t,
} from '@superset-ui/core';
import buildQuery from './buildQuery';
import controlPanel from './controlPanel';
import transformProps from './transformProps';
import thumbnail from '../images/thumbnail.png';
import example from '../images/example.jpg';

export default class CustomPivotTableChartPlugin extends ChartPlugin<
  QueryFormData,
  ChartProps<QueryFormData>
> {
  constructor() {
    const metadata = new ChartMetadata({
      behaviors: [
        Behavior.InteractiveChart,
        Behavior.DrillToDetail,
        Behavior.DrillBy,
      ],
      category: t('Table'),
      description: t('Custom Pivot Table with pagination.'),
      exampleGallery: [{ url: example }],
      name: t('Custom Pivot Table'),
      tags: [t('Additive'), t('Report'), t('Tabular')],
      thumbnail,
    });

    super({
      buildQuery,
      controlPanel,
      loadChart: () => import('../viz/CustomPivotTableChart'),
      metadata,
      transformProps,
    });
  }
}
