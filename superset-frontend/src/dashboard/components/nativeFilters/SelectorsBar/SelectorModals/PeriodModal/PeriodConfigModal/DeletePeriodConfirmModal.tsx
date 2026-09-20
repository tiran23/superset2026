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
import React from 'react';
import { styled, t } from '@superset-ui/core';
import Button from 'src/components/Button';
import { StyledModal } from 'src/components/Modal';

const StyledModalWrapper = styled(StyledModal)`
  min-width: ${({ theme }) => theme.gridUnit * 80}px !important;
  .ant-modal-body {
    padding: 0;
  }
`;

const StyledModalBody = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  padding: ${({ theme }) => theme.gridUnit * 4}px;
`;

const PeriodName = styled.div`
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  overflow-wrap: anywhere;
`;

interface Props {
  isOpen: boolean;
  periodName: string;
  onConfirm: () => void;
  onCancel: () => void;
}

const DeletePeriodConfirmModal = ({
  isOpen,
  periodName,
  onConfirm,
  onCancel,
}: Props) => (
  <StyledModalWrapper
    closable={false}
    visible={isOpen}
    title={t('Delete')}
    destroyOnClose
    centered
    onCancel={onCancel}
    footer={[
      <Button key="cancel" onClick={onCancel}>
        {t('Cancel')}
      </Button>,
      <Button key="delete" buttonStyle="danger" onClick={onConfirm}>
        {t('Delete')}
      </Button>,
    ]}
  >
    <StyledModalBody>
      {t('Are you sure you want to delete this custom period?')}
      <PeriodName>{periodName}</PeriodName>
    </StyledModalBody>
  </StyledModalWrapper>
);

export default DeletePeriodConfirmModal;
