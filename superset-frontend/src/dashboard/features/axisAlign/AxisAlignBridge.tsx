import React from 'react';
import { useAxisAlignCoordination } from './useAxisAlignCoordination';

type AxisAlignBridgeProps = {
  chartId: number;
  formData: any;
  chartStatus?: string | null;
  chartWidth?: number;
  chartHeight?: number;
  queriesResponse?: any[] | null;
  postTransformProps?: (props: any) => any;
  children: (args: {
    formData: any;
    isAxisAlignBlocking: boolean;
    postTransformProps?: (props: any) => any;
  }) => React.ReactElement | null;
};

/**
 * Functional bridge so class-based dashboard Chart can consume axis-align hooks.
 */
export default function AxisAlignBridge({
  chartId,
  formData,
  chartStatus,
  chartWidth,
  chartHeight,
  queriesResponse,
  postTransformProps,
  children,
}: AxisAlignBridgeProps) {
  const {
    formData: alignedFormData,
    isAxisAlignBlocking,
    postTransformProps: alignedPostTransform,
  } = useAxisAlignCoordination({
    chartId,
    formData,
    chartStatus,
    chartWidth,
    chartHeight,
    queriesResponse,
    postTransformProps,
  });

  return children({
    formData: alignedFormData,
    isAxisAlignBlocking,
    postTransformProps: alignedPostTransform,
  });
}
