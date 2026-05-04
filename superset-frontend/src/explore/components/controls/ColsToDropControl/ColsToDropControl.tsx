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
import { t } from '@superset-ui/core';
import ControlHeader from 'src/explore/components/ControlHeader';
import { AntdButton, AntdInput, Space, Tag } from 'src/components';

export interface ColsToDropControlProps {
  value?: number[];
  onChange: (value: number[]) => void;
  label?: string;
  description?: string;
}

const sortUnique = (values: number[]) =>
  Array.from(new Set(values)).sort((a, b) => a - b);

const ColsToDropControl = ({
  value = [],
  onChange,
  ...headerProps
}: ColsToDropControlProps) => {
  const [inputValue, setInputValue] = useState<string>('');

  const handleAdd = () => {
    const trimmed = inputValue.trim();
    if (!trimmed) {
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      // ignore invalid values quietly
      return;
    }
    const next = sortUnique([...(value || []), parsed]);
    onChange(next);
    setInputValue('');
  };

  const handleRemove = (indexToRemove: number) => {
    const next = (value || []).filter(v => v !== indexToRemove);
    onChange(next);
  };

  return (
    <div>
      <ControlHeader {...headerProps} />
      <Space style={{ width: '100%', marginBottom: 8 }}>
        <AntdInput
          type="number"
          min={0}
          style={{ width: '100%' }}
          placeholder={t('Column index, e.g. 1')}
          value={inputValue}
          onChange={e => setInputValue(e.target.value)}
          onPressEnter={handleAdd}
        />
        <AntdButton onClick={handleAdd} type="primary">
          {t('Add')}
        </AntdButton>
      </Space>
      <div>
        {(value || []).map(colIndex => (
          <Tag
            key={colIndex}
            closable
            onClose={e => {
              e.preventDefault();
              handleRemove(colIndex);
            }}
            style={{ marginBottom: 4 }}
          >
            {colIndex}
          </Tag>
        ))}
      </div>
    </div>
  );
};

export default ColsToDropControl;
