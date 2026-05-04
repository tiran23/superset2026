import React from 'react';
import { Skeleton } from 'antd';
import { styled } from '@superset-ui/core';

const Wrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  .ant-skeleton-input {
    border-radius: ${({ theme }) => theme.gridUnit}px;
    height: ${({ theme }) => theme.gridUnit * 8}px;
  }
`;

const AllSetLoading = () => (
  <Wrapper>
    <Skeleton.Input active size="small" />
    <Skeleton.Input active size="small" />
    <Skeleton.Input active size="small" />
  </Wrapper>
);
export default AllSetLoading;
