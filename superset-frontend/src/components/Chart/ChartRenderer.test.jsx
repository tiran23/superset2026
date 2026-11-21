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
import { shallow } from 'enzyme';
import { SuperChart } from '@superset-ui/core';

import ChartRenderer from 'src/components/Chart/ChartRenderer';

const requiredProps = {
  chartId: 1,
  datasource: {},
  formData: { testControl: 'foo' },
  latestQueryFormData: {
    testControl: 'bar',
  },
  vizType: 'table',
};

describe('ChartRenderer', () => {
  it('should render SuperChart', () => {
    const wrapper = shallow(
      <ChartRenderer {...requiredProps} chartIsStale={false} />,
    );
    expect(wrapper.find(SuperChart)).toExist();
  });

  it('should use latestQueryFormData instead of formData when chartIsStale is true', () => {
    const wrapper = shallow(<ChartRenderer {...requiredProps} chartIsStale />);
    expect(wrapper.find(SuperChart).prop('formData')).toEqual({
      testControl: 'bar',
    });
  });

  it('should re-render when chartStatus becomes loading so SuperChart can unmount', () => {
    const wrapper = shallow(
      <ChartRenderer
        {...requiredProps}
        chartStatus="success"
        queriesResponse={[{ data: [] }]}
      />,
    );
    expect(wrapper.find(SuperChart)).toExist();

    wrapper.setProps({ chartStatus: 'loading' });
    expect(wrapper.find(SuperChart)).not.toExist();
  });

  it('should remount SuperChart with a fresh queriesData clone after loading', () => {
    const queriesResponse = [{ data: [{ a: 1 }] }];
    const wrapper = shallow(
      <ChartRenderer
        {...requiredProps}
        chartStatus="success"
        queriesResponse={queriesResponse}
      />,
    );
    const firstQueriesData = wrapper.find(SuperChart).prop('queriesData');
    // Simulate plugin mutation of the clone ChartRenderer hands to SuperChart
    firstQueriesData[0].data.push({ a: 2 });

    wrapper.setProps({ chartStatus: 'loading' });
    wrapper.setProps({ chartStatus: 'success', queriesResponse });

    const nextQueriesData = wrapper.find(SuperChart).prop('queriesData');
    expect(nextQueriesData[0].data).toHaveLength(1);
    expect(nextQueriesData).not.toBe(firstQueriesData);
  });
});
