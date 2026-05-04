import { styled } from '@superset-ui/core';
import Collapse from '../../../../../../../components/Collapse';

export const StyledCollapse = styled(Collapse)`
  ${({ theme }) => `
    .ant-collapse-header {
      margin-bottom: 0;
    }
    .ant-collapse-item > .ant-collapse-header {
      padding-bottom: 0;
      padding-left: 36px;
      font-weight: ${theme.typography.weights.medium};
    }
    .ant-collapse-item > .ant-collapse-header > .ant-collapse-arrow {
      padding-top: ${theme.gridUnit * 3}px;
    }
    .ant-collapse-item > .ant-collapse-content > .ant-collapse-content-box {
      padding-top: 0;
      padding-bottom: 0;
    }
  `}
`;

export const StyledHeader = styled.span`
  font-weight: ${({ theme }) => theme.typography.weights.normal};
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;
