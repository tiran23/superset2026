export const ShareType = {
  ALL: 'all',
  INTERNAL: 'internal',
} as const;

export const CopyType = {
  REGULAR: 'regular',
  DEEP: 'deep',
} as const;

export const SetActionModalType = {
  DELETE: 'delete',
  SHARE: 'share',
  UNSHARE: 'unshare',
  OVERWRITE: 'overwrite',
  COPY: 'copy',
} as const;
