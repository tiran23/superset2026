export interface FactColumn {
  id: string;
  columnName: string;
  columnType: 'metric' | 'column';
  disable?: boolean;
}

export interface FactGroup {
  id: string;
  groupName: string;
  swapCols: FactColumn[];
  disable?: boolean;
}

export interface SwapData {
  group: boolean;
  canGroup?: boolean;
  formDataName?: string;
  parentCol: FactColumn;
  defaultValue: FactColumn | FactGroup;
  name: string;
  swapValues: FactColumn[] | FactGroup[];
  selectedSwapId?: string;
}

export interface ChartSwap {
  sliceId: number | string;
  datasouceId: number;
  initFormData?: any;
  swaps: SwapData[];
}

export interface GroupSwap {
  name: string;
  groupId: number;
  options: GroupOption[];
  defaultOptionId: number | null;
  selectedOptionId: number | null;
}

export interface GroupOption {
  optionId: number;
  name: string;
  groupSwaps: {
    swapSliceId: number | string;
    swapDatasouceId: number;
    swapValueId: string;
    parentColId: string;
  }[];
}

export interface FactsState {
  chartSwaps: ChartSwap[];
  tempChartSwaps: ChartSwap[];
  showSliceTitle: boolean;
  hasChanges: boolean;
  useGroupSwaps: boolean;
  hasMissingBaseFacts: boolean;
  groupSwaps: GroupSwap[];
  tempGroupSwaps: GroupSwap[];
}
