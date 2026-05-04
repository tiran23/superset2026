import React from 'react';
import { useTheme } from '@superset-ui/core';

interface Props {
  title: string;
  searchTerm: string;
  maxLength?: number;
}

const SetName = ({ title, searchTerm, maxLength }: Props) => {
  const theme = useTheme();

  const getHighlighted = (title: string, term: string) => {
    const regex = new RegExp(`(${term})`, 'ig');
    const parts = title.split(regex);
    return parts.map((part, index) =>
      part.toLowerCase() === term.toLowerCase() ? (
        <span
          key={index}
          style={{ color: theme.colors.primary.base, fontWeight: 500 }}
        >
          {part}
        </span>
      ) : (
        part
      ),
    );
  };

  const truncateTitle = (title: string, maxLength = 80) => {
    if (title.length <= maxLength) {
      return title;
    }
    return `${title.substring(0, maxLength)}...`;
  };

  const highlightedTitle = getHighlighted(title, searchTerm);
  const truncatedTitle = truncateTitle(title, maxLength);

  return (
    <span style={{ overflowWrap: 'anywhere' }}>
      {searchTerm ? highlightedTitle : truncatedTitle}
    </span>
  );
};
export default SetName;
