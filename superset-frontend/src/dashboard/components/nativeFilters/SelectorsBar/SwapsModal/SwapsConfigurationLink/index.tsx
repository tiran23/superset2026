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
import React, { useCallback } from 'react';
import Button from 'src/components/Button';
import { styled } from '@superset-ui/core';
import { useModalState } from '../../hooks/useModalState';
import { SwapsConstructorModal } from '../SwapsConstructorModal';

interface Props {
  onClick?: () => void;
  children?: React.ReactNode;
}

const HeaderButton = styled(Button)`
  padding: 0;
  height: min-content;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  text-transform: capitalize;
  font-size: 14px;
  &:hover,
  :focus {
    color: ${({ theme }) => theme.colors.grayscale.dark1};
    border: none;
    box-shadow: none;
    outline: none;
  }
`;

const SwapsConfigurationLink = ({ onClick, children }: Props) => {
  const { isOpen, open, close } = useModalState(onClick);

  const handleSubmit = useCallback(() => {
    // TODO SUBMIT ACTIONS
    close();
  }, [close]);

  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <HeaderButton buttonStyle="link" buttonSize="small" onClick={open}>
        {children}
      </HeaderButton>
      <SwapsConstructorModal
        isOpen={isOpen}
        onSave={handleSubmit}
        onCancel={close}
      />
    </>
  );
};

export default React.memo(SwapsConfigurationLink);
