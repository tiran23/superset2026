import { styled } from '@superset-ui/core';

export const ColorDot = styled.span<{ color: string }>`
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background-color: ${({ color }) => color};
  flex-shrink: 0;
`;

export const LogoThumb = styled.img`
  height: 16px;
  width: auto;
  object-fit: contain;
  flex-shrink: 0;
`;