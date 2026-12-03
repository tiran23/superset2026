import { styled } from '@superset-ui/core';

export const Trigger = styled.button<{ isActive: boolean }>`
  position: relative;
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  opacity: ${({ isActive }) => (isActive ? 1 : 0.65)};
  color: ${({ isActive, theme }) =>
    isActive ? theme.colors.primary.base : 'inherit'};

  &:hover {
    opacity: 1;
  }
`;

export const ActiveDot = styled.span`
  position: absolute;
  top: 2px;
  right: 2px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.primary.base};
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light5};
`;

export const PopoverContent = styled.div`
  width: 320px;
  box-sizing: border-box;
`;

export const ListHeader = styled.div`
  font-weight: 600;
  font-size: 13px;
  color: ${({ theme }) => theme.colors.grayscale.dark2};
  margin-bottom: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const LoadErrorBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  margin-bottom: 8px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.colors.error.light1};
  background: ${({ theme }) => theme.colors.error.light2};
  color: ${({ theme }) => theme.colors.error.dark1};
  font-size: 11px;
`;

export const CloneWarningBanner = styled.div`
  padding: 6px 8px;
  margin-bottom: 10px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.colors.warning.light1};
  background: ${({ theme }) => theme.colors.warning.light2};
  color: ${({ theme }) => theme.colors.grayscale.dark2};
  font-size: 11px;
  line-height: 1.35;
`;

export const RadioList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

export const PaletteRow = styled.div<{ isSelected: boolean }>`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px 2px 0;
  border-radius: 4px;
  border: 1px solid
    ${({ isSelected, theme }) =>
      isSelected ? theme.colors.primary.base : theme.colors.grayscale.light3};
  background: ${({ isSelected, theme }) =>
    isSelected ? theme.colors.primary.light5 : theme.colors.grayscale.light5};
  transition:
    border-color 0.15s ease,
    background 0.15s ease;

  &:hover {
    border-color: ${({ isSelected, theme }) =>
      isSelected ? theme.colors.primary.base : theme.colors.primary.light1};
  }
`;

export const PaletteSelectButton = styled.button`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 4px 5px 8px;
  border: none;
  background: transparent;
  cursor: pointer;
  text-align: left;

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
`;

export const RadioCircle = styled.span<{ isChecked: boolean }>`
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1.5px solid
    ${({ isChecked, theme }) =>
      isChecked ? theme.colors.primary.base : theme.colors.grayscale.light1};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  &::after {
    content: '';
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: ${({ isChecked, theme }) =>
      isChecked ? theme.colors.primary.base : 'transparent'};
  }
`;

export const OptionBody = styled.div`
  flex: 1;
  min-width: 0;
`;

export const OptionTitleRow = styled.div`
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
`;

export const OptionTitleText = styled.span`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.grayscale.dark2};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const OptionSubtitle = styled.div`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.grayscale.base};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const MutedPill = styled.span`
  font-size: 10px;
  line-height: 15px;
  padding: 0 5px;
  border-radius: 3px;
  background: ${({ theme }) => theme.colors.grayscale.light4};
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  color: ${({ theme }) => theme.colors.grayscale.base};
  flex-shrink: 0;
`;

export const ShareIndicator = styled.span`
  display: inline-flex;
  align-items: center;
  color: ${({ theme }) => theme.colors.grayscale.base};
  flex-shrink: 0;
`;

export const MiniStrip = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
`;

export const MiniChip = styled.span<{ swatchColor: string }>`
  width: 9px;
  height: 9px;
  border-radius: 2px;
  background: ${({ swatchColor }) => swatchColor};
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
`;

export const MiniOverflow = styled.span`
  font-size: 10px;
  color: ${({ theme }) => theme.colors.grayscale.base};
  margin-left: 1px;
`;

export const RowIconBtn = styled.button<{ isDanger?: boolean }>`
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: ${({ theme }) => theme.colors.grayscale.base};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    color 0.15s ease,
    background 0.15s ease;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.grayscale.light4};
    color: ${({ isDanger, theme }) =>
      isDanger ? theme.colors.error.base : theme.colors.primary.base};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

export const Divider = styled.div`
  height: 1px;
  background: ${({ theme }) => theme.colors.grayscale.light3};
  margin: 10px 0;
`;

export const SectionHeaderRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
`;

export const SectionEyebrow = styled.span`
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

export const SearchInput = styled.input`
  width: 100%;
  box-sizing: border-box;
  padding: 4px 8px;
  margin-bottom: 6px;
  font-size: 12px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  background: ${({ theme }) => theme.colors.grayscale.light5};
  color: ${({ theme }) => theme.colors.grayscale.dark2};

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.base};
  }
`;

export const ColleagueScroll = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 204px;
  overflow-y: auto;
  padding-right: 2px;
`;

export const EmptySearchText = styled.div`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.grayscale.base};
  text-align: center;
  padding: 8px 0;
`;

export const CreatePaletteBtn = styled.button`
  width: 100%;
  padding: 7px 10px;
  border-radius: 4px;
  border: 1px dashed ${({ theme }) => theme.colors.grayscale.light1};
  background: ${({ theme }) => theme.colors.grayscale.light5};
  color: ${({ theme }) => theme.colors.primary.base};
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.primary.base};
    background: ${({ theme }) => theme.colors.primary.light5};
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
`;

export const SubViewHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding-bottom: 8px;
  margin-bottom: 10px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
`;

export const SubViewTitleBlock = styled.div`
  flex: 1;
  min-width: 0;
`;

export const SubViewTitle = styled.div`
  font-size: 13px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.grayscale.dark2};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const InlineHeaderInput = styled.input`
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  font-size: 13px;
  font-weight: 600;
  border-radius: 4px;
  border: 1px solid transparent;
  background: transparent;
  color: ${({ theme }) => theme.colors.grayscale.dark2};
  transition:
    border-color 0.15s ease,
    background 0.15s ease;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.grayscale.light2};
    background: ${({ theme }) => theme.colors.grayscale.light4};
  }

  &:focus {
    outline: none;
    border-color: ${({ theme }) => theme.colors.primary.base};
    background: ${({ theme }) => theme.colors.grayscale.light5};
  }

  &::placeholder {
    color: ${({ theme }) => theme.colors.grayscale.light1};
    font-weight: 500;
  }
`;

export const EditorScrollBody = styled.div`
  max-height: calc(100vh - 200px);
  overflow-y: auto;
  padding-right: 2px;
`;

export const ColorsMetaRight = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;

export const CounterText = styled.span`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.grayscale.base};
  font-variant-numeric: tabular-nums;
`;

export const SubtleLinkBtn = styled.button`
  padding: 0;
  border: none;
  background: transparent;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.primary.base};
  cursor: pointer;

  &:hover:not(:disabled) {
    text-decoration: underline;
  }

  &:disabled {
    color: ${({ theme }) => theme.colors.grayscale.light1};
    cursor: not-allowed;
  }
`;

export const SwatchGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 8px;
  margin-bottom: 10px;
`;

export const SwatchCell = styled.div<{ isActive: boolean }>`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;

  .swatch-remove-btn {
    opacity: ${({ isActive }) => (isActive ? 1 : 0)};
    transition: opacity 0.15s ease;
  }

  &:hover .swatch-remove-btn,
  &:focus-within .swatch-remove-btn {
    opacity: 1;
  }
`;

export const Swatch = styled.button<{ swatchColor: string; isActive: boolean }>`
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 50%;
  background: ${({ swatchColor }) => swatchColor};
  cursor: pointer;
  border: 2px solid
    ${({ isActive, theme }) =>
      isActive ? theme.colors.primary.base : theme.colors.grayscale.light2};
  box-shadow: ${({ isActive, theme }) =>
    isActive ? `0 0 0 2px ${theme.colors.primary.light3}` : 'none'};

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

export const SwatchRemoveBtn = styled.button`
  position: absolute;
  top: -4px;
  right: 2px;
  width: 15px;
  height: 15px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light5};
  background: ${({ theme }) => theme.colors.grayscale.dark1};
  color: ${({ theme }) => theme.colors.grayscale.light5};
  font-size: 10px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.error.base};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.4;
  }
`;

export const AddSwatchBtn = styled.button`
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 50%;
  border: 1px dashed ${({ theme }) => theme.colors.grayscale.light1};
  background: ${({ theme }) => theme.colors.grayscale.light5};
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => theme.colors.primary.base};
    color: ${({ theme }) => theme.colors.primary.base};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

export const HexInspectBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  margin-bottom: 10px;
  border-radius: 4px;
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
  background: ${({ theme }) => theme.colors.grayscale.light4};
  font-size: 12px;
`;

export const HexInspectLeft = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
`;

export const HexSample = styled.span<{ swatchColor: string }>`
  width: 14px;
  height: 14px;
  border-radius: 3px;
  background: ${({ swatchColor }) => swatchColor};
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  flex-shrink: 0;
`;

export const HexCode = styled.code`
  font-size: 12px;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.grayscale.dark2};
`;

export const HexHint = styled.div`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.grayscale.base};
  margin-bottom: 10px;
`;

export const PickerWrapper = styled.div`
  margin-bottom: 10px;

  .sketch-picker {
    width: 100% !important;
    box-sizing: border-box !important;
    box-shadow: none !important;
    padding: 0 !important;
  }

  .sketch-picker > div:first-of-type {
    padding-bottom: 48% !important;
  }
`;

export const ShareRow = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 0;
  border-top: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
`;

export const ShareTextBlock = styled.div`
  flex: 1;
  min-width: 0;
`;

export const ShareLabel = styled.div`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.grayscale.dark2};
`;

export const ShareHint = styled.div<{ isWarning?: boolean }>`
  font-size: 11px;
  line-height: 1.3;
  color: ${({ isWarning, theme }) =>
    isWarning ? theme.colors.error.base : theme.colors.grayscale.base};
  margin-top: 2px;
`;

export const EditorFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: nowrap;
  padding-top: 8px;
  border-top: 1px solid ${({ theme }) => theme.colors.grayscale.light3};

  .superset-button {
    margin-left: 0;
  }
`;

export const FooterGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`;

export const ConfirmText = styled.span`
  font-size: 12px;
  font-weight: 500;
  color: ${({ theme }) => theme.colors.error.base};
  min-width: 0;
`;
