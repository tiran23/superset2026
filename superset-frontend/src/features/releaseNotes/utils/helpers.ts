export type BaseVersion = {
  major: number;
  minor: number;
  patch: number;
};

export const parseBaseVersion = (
  value: string | null | undefined,
): BaseVersion | null => {
  if (!value) {
    return null;
  }
  // Accept optional suffix (including malformed trailing dash like `1.2.3-`)
  // and compare only by numeric base version.
  const match = value.trim().match(/^(\d+)\.(\d+)\.(\d+)(?:-.*)?$/);
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
};

export const compareVersion = (
  current: BaseVersion,
  reference: BaseVersion,
) => {
  if (current.major !== reference.major) {
    return current.major - reference.major;
  }
  if (current.minor !== reference.minor) {
    return current.minor - reference.minor;
  }
  return current.patch - reference.patch;
};
