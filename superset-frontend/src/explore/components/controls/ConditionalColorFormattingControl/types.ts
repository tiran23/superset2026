import { Comparator } from '@superset-ui/chart-controls';

export type ConditionalColorFormattingRule = {
  operator?: Comparator | undefined;
  targetValue?: number;
  targetValueLeft?: number;
  targetValueRight?: number;
  figure?: 'triangle-down' | 'triangle-up' | 'dash' | undefined;
  figureColor?: { r: number; g: number; b: number; a?: number } | undefined;
};

export type ConditionalColorFormattingControlProps = {
  value?: ConditionalColorFormattingRule[];
  onChange?: (value: ConditionalColorFormattingRule[]) => void;
  label?: string;
  description?: string;
};
