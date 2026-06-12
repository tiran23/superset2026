import React from 'react';
import { PROTOCOL } from './utils';

interface SafeAnchorProps extends React.ComponentPropsWithoutRef<'a'> {
  children: React.ReactNode[];
}

export const SafeAnchor = ({ href, children, ...props }: SafeAnchorProps) => {
  const isString = typeof href === 'string';
  const isDangerous =
    isString && href?.trim().toLowerCase().startsWith(PROTOCOL);
  if (!href || !isString || isDangerous)
    return <span {...props}>{children}</span>;
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
};
