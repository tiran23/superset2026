import React from 'react';
import { t, useTheme } from '@superset-ui/core';
import { Radio } from '../../../../../../../components/Radio';
import { ShareType } from '../../constants';
import { ShareTypeValue } from '../../types';

interface Props {
  isExternal: boolean;
  shareType: string;
  setShareType: (type: ShareTypeValue) => void;
}
const ShareConfirmTitle = ({ isExternal, shareType, setShareType }: Props) => {
  const theme = useTheme();
  const textExternal =
    'Are you sure you want to share the selected elements with everyone?';
  const textInternal = 'Choose who to share with:';

  return (
    <div>
      <div style={{ width: theme.gridUnit * 50 }}>
        {t(isExternal ? textExternal : textInternal)}
      </div>
      {!isExternal && (
        <Radio.Group
          onChange={e => setShareType(e.target.value)}
          value={shareType}
          style={{ display: 'flex', flexDirection: 'column' }}
        >
          <Radio
            value={ShareType.ALL}
            style={{ margin: `${theme.gridUnit * 2}px 0px` }}
          >
            {t('Share with everyone')}
          </Radio>
          <Radio value={ShareType.INTERNAL}>{t('Share internally only')}</Radio>
        </Radio.Group>
      )}
    </div>
  );
};

export default ShareConfirmTitle;
