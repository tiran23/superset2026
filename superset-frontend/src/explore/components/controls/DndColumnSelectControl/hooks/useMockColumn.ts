import { t } from '@superset-ui/core';
import { useDispatch, useSelector } from 'react-redux';
import { setControlValue } from 'src/explore/actions/exploreActions';

export const useMockColumn = (info?: {
  type: 'metric' | 'column';
  column_name: string;
  formDataName: string;
}): {
  deleteColumns: (opts: {
    type: 'metric' | 'column';
    column_name: string;
    formDataName: string;
  }) => void;
  addColumns: (newMockCol: {
    type: 'metric' | 'column';
    column_name: string;
    isMultiple: boolean;
    formDataName?: string;
  }) => void;
  mockColumnInfo:
    | {
        type: 'metric' | 'column';
        column_name: string;
        isMultiple: boolean;
        label: string;
      }
    | undefined;
} => {
  const formData = useSelector(state => state.explore.form_data);
  const mockCols = formData.mockCols || [];

  const dispatch = useDispatch();

  const foundCol = info
    ? mockCols.find(
        el =>
          el.type === info.type &&
          el.column_name === info.column_name &&
          el.formDataName === info.formDataName,
      )
    : undefined;
  const mockColumnInfo = foundCol
    ? {
        ...foundCol,
        label: `${t('placeholder')} ${mockCols.indexOf(foundCol) + 1}`,
      }
    : undefined;

  const deleteColumns = (opts: {
    type: 'metric' | 'column';
    column_name: string;
    formDataName: string;
  }) => {
    const { column_name, type, formDataName } = opts;

    const newMockCols = mockCols.filter(
      col =>
        !(
          col.type === type &&
          col.column_name === column_name &&
          col.formDataName === formDataName
        ),
    );

    dispatch(setControlValue('mockCols', newMockCols));
  };
  const addColumns = (newMockCol: {
    type: 'metric' | 'column';
    column_name: string;
    isMultiple: boolean;
    formDataName?: string;
  }) => {
    const { column_name, type, formDataName } = newMockCol;

    if (!column_name || !type) return;

    const foundCol = mockCols.find(
      el =>
        el.type === type &&
        el.column_name === column_name &&
        el.formDataName === formDataName,
    );

    const newMockCols = foundCol
      ? mockCols.map((el, i) =>
          mockCols.indexOf(foundCol) === i ? newMockCol : el,
        )
      : [...mockCols, newMockCol];

    dispatch(setControlValue('mockCols', newMockCols));
  };

  return { deleteColumns, addColumns, mockColumnInfo };
};
