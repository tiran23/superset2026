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

import { t } from '@superset-ui/core';
import React, { useCallback } from 'react';
import { InputNumber } from 'src/components/Input';
import ControlHeader from '../../ControlHeader';
import { HeaderTextRotationControl } from './types';

export default function HeaderTextRotationControl(
  props: HeaderTextRotationControl,
) {
  const { value, onChange, disabled, formData } = props;

  const handleChange = useCallback(
    (val: number | null) => {
      if (val === null || val === undefined) {
        onChange?.(null);
      } else {
        onChange?.(val);
      }
    },
    [onChange],
  );

  return (
    <div>
      <ControlHeader {...props} />
      <InputNumber
        min={0}
        step={1}
        value={value ?? null}
        onChange={handleChange}
        disabled={disabled}
        placeholder={t('Threshold number (e.g. 10)')}
        style={{ width: '100%' }}
      />
    </div>
  );
}
