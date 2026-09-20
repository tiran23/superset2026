/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import React, { useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { PeriodOption } from 'src/dashboard/features/selectors/types';
import MyPeriodItem from './MyPeriodItem';
import DeletePeriodConfirmModal from './DeletePeriodConfirmModal';

const Container = styled.div`
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  overflow-y: auto;
`;

const EmptyMessage = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
`;

interface Props {
  options: PeriodOption[];
  selectedValue?: string;
  isWeekMode: boolean;
  onApply: (option: PeriodOption) => void;
  onDelete: (option: PeriodOption) => void;
}

const MyPeriodsList = ({
  options,
  selectedValue,
  isWeekMode,
  onApply,
  onDelete,
}: Props) => {
  const [pendingDelete, setPendingDelete] = useState<PeriodOption | null>(null);

  const handleConfirmDelete = () => {
    if (pendingDelete) {
      onDelete(pendingDelete);
    }
    setPendingDelete(null);
  };

  if (options.length === 0) {
    return (
      <Container>
        <EmptyMessage>{t('No custom periods created yet')}</EmptyMessage>
      </Container>
    );
  }

  return (
    <Container>
      {options.map(option => (
        <MyPeriodItem
          key={String(option.value)}
          option={option}
          isSelected={selectedValue === option.value}
          isWeekMode={isWeekMode}
          onApply={onApply}
          onDelete={setPendingDelete}
        />
      ))}
      <DeletePeriodConfirmModal
        isOpen={!!pendingDelete}
        periodName={pendingDelete?.label || ''}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </Container>
  );
};

export default MyPeriodsList;
