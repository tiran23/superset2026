import { styled } from '@superset-ui/core';
import { DatePicker } from '../../components/DatePicker';
import { Input } from '../../components/Input';

export const Container = styled.div`
  display: flex;
  height: calc(100vh - ${({ theme }) => theme.gridUnit * 14}px);
  min-height: 0;
  overflow: hidden;
`;

export const Sidebar = styled.aside`
  width: ${({ theme }) => theme.gridUnit * 80}px;
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

export const SidebarHeader = styled.div`
  min-height: ${({ theme }) => theme.gridUnit * 14.5}px;
`;

export const SidebarActions = styled.div`
  margin-top: ${({ theme }) => theme.gridUnit * 4}px;
  display: flex;
  && button span {
    margin: 0;
  }
`;

export const CreateHeaderHints = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 0.5}px;
`;

export const CreateHeaderRow = styled.div`
  display: flex;
  align-items: flex-start;
`;

export const VersionInputsWithHints = styled.div`
  display: flex;
  flex-direction: column;
`;

export const FieldInput = styled(Input)`
  padding: ${({ theme }) => theme.gridUnit * 0.5}px
    ${({ theme }) => theme.gridUnit * 2}px;
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
`;

export const FieldHint = styled.span`
  font-size: ${({ theme }) => theme.typography.sizes.xs}px;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

export const SidebarTitle = styled.h2`
  margin: 0;
  font-size: ${({ theme }) => theme.typography.sizes.xl}px;
  font-weight: ${({ theme }) => theme.typography.weights.bold};
`;

export const VersionCount = styled.p`
  margin: ${({ theme }) => theme.gridUnit * 2}px 0 0;
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

export const VersionList = styled.div`
  flex: 1;
  overflow-y: auto;
  margin-top: ${({ theme }) => theme.gridUnit * 2}px;

  &::-webkit-scrollbar {
    width: ${({ theme }) => theme.gridUnit}px;
  }

  &::-webkit-scrollbar-track {
    background: transparent;
  }

  &::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.grayscale.light2};
    border-radius: ${({ theme }) => theme.gridUnit * 0.5}px;
  }

  &::-webkit-scrollbar-thumb:hover {
    background: ${({ theme }) => theme.colors.grayscale.light1};
  }
`;

export const VersionItem = styled.div<{ $active?: boolean }>`
  cursor: pointer;
  transition: background-color 0.2s;

  ${({ theme }) => `
  padding: ${theme.gridUnit * 3}px ${theme.gridUnit * 4}px;
  margin-bottom: ${theme.gridUnit * 2}px;
  border-radius: ${theme.borderRadius}px;
  border: solid ${theme.gridUnit * 0.25}px ${theme.colors.grayscale.light3};
  `}

  background-color: ${({ theme, $active }) =>
    $active ? theme.colors.primary.light3 : theme.colors.grayscale.light5};

  &:hover {
    background-color: ${({ theme, $active }) =>
      $active ? theme.colors.primary.light2 : theme.colors.grayscale.light5};
  }
`;

export const VersionRow = styled.div`
  display: flex;
  justify-content: space-between;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

export const VersionMeta = styled.div`
  flex: 1;
  min-width: 0;
`;

export const VersionActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 1.5}px;
  color: ${({ theme }) => theme.colors.grayscale.light1};
`;

export const ActionButton = styled.button`
  background: none;
  border: none;
  padding: 0;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  color: inherit;

  &:hover {
    color: ${({ theme }) => theme.colors.grayscale.base};
  }
`;

export const VersionName = styled.div<{ $unread?: boolean }>`
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  font-weight: ${({ theme, $unread }) =>
    $unread ? theme.typography.weights.bold : theme.typography.weights.normal};
  margin-bottom: ${({ theme }) => theme.gridUnit}px;
`;

export const VersionDate = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  color: ${({ theme }) => theme.colors.grayscale.light1};
`;

export const Content = styled.main`
  flex: 1;
  display: flex;
  height: 100%;
  flex-direction: column;
  ${({ theme }) => `
  border-left: solid ${theme.gridUnit * 0.25}px
    ${theme.colors.grayscale.light2}
  `};
  overflow: hidden;
  min-height: 0;
`;

export const ContentHeader = styled.header<{ $compact?: boolean }>`
  ${({ theme, $compact }) => `
  padding: ${theme.gridUnit * 4}px;
  ${
    $compact
      ? `padding-bottom: ${theme.gridUnit * 2}px;`
      : `padding-bottom: ${theme.gridUnit * 3.5}px;`
  }
  border-bottom: solid ${theme.gridUnit * 0.25}px
    ${theme.colors.grayscale.light2}
  `};
  display: flex;
  justify-content: space-between;
  flex: 0 0 auto;
`;

export const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

export const ContentInfo = styled.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
`;

export const ContentTitle = styled.h1`
  margin: 0 0 ${({ theme }) => theme.gridUnit * 2}px 0;
  font-size: ${({ theme }) => theme.typography.sizes.xl}px;
  font-weight: ${({ theme }) => theme.typography.weights.bold};
`;

export const VersionInputsInline = styled.div`
  margin-bottom: ${({ theme }) => theme.gridUnit * 2}px;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 1.5}px;
`;

export const VersionSeparator = styled.span`
  font-size: ${({ theme }) => theme.typography.sizes.xl}px;
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  color: ${({ theme }) => theme.colors.grayscale.dark1};
`;

export const VersionInput = styled(FieldInput)`
  width: ${({ theme }) => theme.gridUnit * 16}px;
  font-weight: ${({ theme }) => theme.typography.weights.bold};
`;

export const SuffixInput = styled(FieldInput)`
  width: ${({ theme }) => theme.gridUnit * 26}px;
  font-weight: ${({ theme }) => theme.typography.weights.bold};
`;

export const DateInputWithHint = styled.div`
  margin-left: ${({ theme }) => theme.gridUnit * 2}px;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

export const DateInput = styled(DatePicker)`
  ${({ theme }) => `
  margin-top: ${theme.gridUnit * 0.25}px;
  border: solid ${theme.gridUnit * 0.25}px
    ${theme.colors.grayscale.light2};
  padding: ${theme.gridUnit * 0.5}px ${theme.gridUnit * 2}px;
  `};
`;

export const ContentDate = styled.p<{ $compact?: boolean }>`
  margin: 0;
  font-size: ${({ theme, $compact }) =>
    $compact ? theme.typography.sizes.m : theme.typography.sizes.l}px;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

export const EditorWrapper = styled.div`
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: hidden;

  /* Hide "URL" tab in the image dialog */
  .sun-editor .se-dialog-image .se-dialog-tabs {
    display: none;
  }

  .sun-editor {
    border: none;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .sun-editor .se-container {
    display: flex;
    flex-direction: column;
    flex: 1;
    height: 100%;
    min-height: 0;
  }

  .sun-editor .se-toolbar {
    flex: 0 0 auto;
  }

  .sun-editor .se-wrapper {
    flex: 1;
    height: 100%;
    min-height: 0;
  }

  .sun-editor .se-wrapper .se-wrapper-inner {
    height: 100% !important;
    max-height: 100%;
    min-height: 0;
    overflow-y: scroll;
    overflow-x: hidden;
  }
`;

export const PreviewWrapper = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  background: ${({ theme }) => theme.colors.grayscale.light5};

  table {
    width: 100%;
    border-collapse: collapse;
  }

  .se-table-layout-fixed {
    table-layout: fixed !important;
  }

  thead {
    border-bottom: 2px solid ${({ theme }) => theme.colors.grayscale.dark1};
    background-color: ${({ theme }) => theme.colors.grayscale.light3};
  }

  table,
  th,
  td {
    border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  }

  th,
  td {
    padding: ${({ theme }) => theme.gridUnit}px;
    vertical-align: top;
  }
`;

export const EmptyState = styled.div`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
`;
