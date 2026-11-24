import React from 'react';
import { styled, css, t, useTheme } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import ControlHeader from 'src/explore/components/ControlHeader';
import { AddControlLabel } from '../OptionControls';

type LabelStep = 'all' | 'skip_1' | 'skip_2' | 'skip_3' | 'edges';
interface CharRule {
  maxChars: number;
  step: LabelStep;
}
interface CharRulesControlProps {
  value?: CharRule[];
  onChange?: (value: CharRule[]) => void;
  [key: string]: any;
}

const STEP_OPTIONS: [LabelStep, string][] = [
  ['all', t('Show all')],
  ['skip_1', t('Every 2nd (skip 1)')],
  ['skip_2', t('Every 3rd (skip 2)')],
  ['skip_3', t('Every 4th (skip 3)')],
  ['edges', t('First and last only')],
];

const Container = styled.div`
  ${({ theme }) => css`
    padding: ${theme.gridUnit}px;
    border: solid 1px ${theme.colors.grayscale.light2};
    border-radius: ${theme.gridUnit}px;
  `}
`;

const Row = styled.div`
  ${({ theme }) => css`
    display: flex;
    align-items: center;
    gap: ${theme.gridUnit * 2}px;
    margin-bottom: ${theme.gridUnit}px;
    font-size: ${theme.typography.sizes.s}px;
  `}
`;

const NumberInput = styled.input`
  ${({ theme }) => css`
    width: 56px;
    padding: ${theme.gridUnit}px;
    border: solid 1px ${theme.colors.grayscale.light2};
    border-radius: ${theme.gridUnit}px;
  `}
`;

const StepSelect = styled.select`
  ${({ theme }) => css`
    flex: 1;
    padding: ${theme.gridUnit}px;
    border: solid 1px ${theme.colors.grayscale.light2};
    border-radius: ${theme.gridUnit}px;
    background: ${theme.colors.grayscale.light5};
  `}
`;

const DeleteButton = styled.span`
  cursor: pointer;
  display: inline-flex;
`;

const CharRulesControl = ({
  value,
  onChange,
  ...props
}: CharRulesControlProps) => {
  const theme = useTheme();
  const rules: CharRule[] = Array.isArray(value) ? value : [];

  // todo:
  // пока без локального стейта (потом после ревью и тестов добавлю)
  const emit = (next: CharRule[]) => onChange?.(next);

  const onAdd = () => {
    const last = rules[rules.length - 1];
    emit([
      ...rules,
      { maxChars: last ? last.maxChars + 1 : 4, step: 'skip_1' },
    ]);
  };

  const onEdit = (index: number, patch: Partial<CharRule>) =>
    emit(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const onDelete = (index: number) => emit(rules.filter((_, i) => i !== index));

  return (
    <div>
      <ControlHeader {...props} />
      <Container>
        {rules.map((rule, index) => (
          <Row key={index}>
            <span>{t('Up to')}</span>
            <NumberInput
              type="number"
              min={1}
              value={rule.maxChars}
              onChange={e => {
                const n = Math.floor(Number(e.target.value));
                if (n >= 1) onEdit(index, { maxChars: n });
              }}
            />
            <span>{t('Chars')}</span>
            <StepSelect
              value={rule.step}
              onChange={e =>
                onEdit(index, { step: e.target.value as LabelStep })
              }
            >
              {STEP_OPTIONS.map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </StepSelect>
            <DeleteButton onClick={() => onDelete(index)}>
              <Icons.Trash
                iconColor={theme.colors.grayscale.light1}
                iconSize="m"
              />
            </DeleteButton>
          </Row>
        ))}
        <AddControlLabel onClick={onAdd}>
          <Icons.PlusSmall iconColor={theme.colors.grayscale.light1} />
          {t('Add rule')}
        </AddControlLabel>
      </Container>
    </div>
  );
};

export default CharRulesControl;
