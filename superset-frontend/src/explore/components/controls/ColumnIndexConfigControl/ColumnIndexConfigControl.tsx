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
import React, { useEffect, useState } from 'react';
import { styled, css, t, useTheme } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import ControlHeader from 'src/explore/components/ControlHeader';
import { AddControlLabel } from '../OptionControls';
import { ColumnIndexConfig, ColumnIndexConfigControlProps } from './types';
import ColumnIndexConfigItem from './ColumnIndexConfigItem';

const ConfigsContainer = styled.div`
  ${({ theme }) => css`
    padding: ${theme.gridUnit}px;
    border: solid 1px ${theme.colors.grayscale.light2};
    border-radius: ${theme.gridUnit}px;
  `}
`;

const ConfigItemContainer = styled.div`
  ${({ theme }) => css`
    margin-bottom: ${theme.gridUnit}px;
    :last-child {
      margin-bottom: 0;
    }
  `}
`;

const ColumnIndexConfigControl = ({
  value,
  onChange,
  ...props
}: ColumnIndexConfigControlProps) => {
  const theme = useTheme();
  const [configs, setConfigs] = useState<ColumnIndexConfig[]>(value ?? []);
  const [indexOpened, setIndexOpened] = useState<number | null>(null);

  useEffect(() => {
    if (onChange) {
      onChange(configs);
    }
  }, [configs, onChange]);

  const onAdd = () => {
    const nextIndex =
      configs.length > 0 ? Math.max(...configs.map(c => c.columnIndex)) + 1 : 0;
    const newConfig: ColumnIndexConfig = {
      columnIndex: nextIndex,
      horizontalAlign: 'left',
      fontWeight: 'normal',
    };
    setConfigs(prevConfigs => [...prevConfigs, newConfig]);
  };

  const onDelete = (index: number) => {
    setConfigs(prevConfigs => prevConfigs.filter((_, i) => i !== index));
  };

  const onEdit = (newConfig: ColumnIndexConfig, index: number) => {
    setConfigs(configs => {
      const newConfigs = configs.map((config, configIndex) =>
        configIndex === index
          ? newConfig
          : newConfig.defaultSort
            ? { ...config, defaultSort: undefined }
            : config,
      );
      return newConfigs;
    });
  };

  return (
    <div>
      <ControlHeader {...props} />
      <ConfigsContainer>
        {configs.map((config, index) => (
          <ConfigItemContainer key={index}>
            <ColumnIndexConfigItem
              config={config}
              isText={props.isText ?? false}
              listIndex={index}
              allIndexes={configs.map(c => c.columnIndex).filter(i => i != config.columnIndex)}
              onChange={newConfig => onEdit(newConfig, index)}
              onDelete={() => onDelete(index)}
              openedIndex={indexOpened}
              onOpenChange={index => setIndexOpened(index)}
              configIndex={index}
            />
          </ConfigItemContainer>
        ))}
        <AddControlLabel onClick={onAdd}>
          <Icons.PlusSmall iconColor={theme.colors.grayscale.light1} />
          {t('Add column configuration')}
        </AddControlLabel>
      </ConfigsContainer>
    </div>
  );
};

export default ColumnIndexConfigControl;
