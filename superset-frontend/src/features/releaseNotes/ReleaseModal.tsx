import React, { useEffect, useState } from 'react';
import { Modal } from 'antd';
import { t, useTheme } from '@superset-ui/core';
import { useHistory } from 'react-router-dom';
import getBootstrapData from 'src/utils/getBootstrapData';
import {
  compareVersion,
  parseBaseVersion,
} from 'src/features/releaseNotes/utils/helpers';
import { fetchReleaseVersion } from 'src/features/releaseNotes/api';
import {
  getUserReleaseNotesState,
  upsertUserReleaseNotesState,
} from 'src/features/releaseNotes/utils/storage';
import Button from '../../components/Button';

interface ReleaseModalFooterProps {
  onDontShowAgain: () => void;
  onShowLater: () => void;
  onSeeNow: () => void;
}

const normalizeFetchedVersion = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const match = trimmed.match(/^(\d+)\.(\d+)\.(\d+)(?:-(.*))?$/);
  if (!match) {
    return trimmed;
  }
  const baseVersion = `${match[1]}.${match[2]}.${match[3]}`;
  const rawSuffix = match[4];
  if (rawSuffix === undefined) {
    return baseVersion;
  }
  const suffix = rawSuffix.trim();
  const isValidSuffix = /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(suffix);
  return isValidSuffix ? `${baseVersion}-${suffix}` : baseVersion;
};

const persistLastSeenReleaseVersion = (userId: number, version: string) => {
  const parsedCurrentVersion = parseBaseVersion(version);
  upsertUserReleaseNotesState(userId, currentUserData => {
    const existingLastSeenRelease =
      typeof currentUserData?.lastSeenRelease === 'string'
        ? currentUserData.lastSeenRelease
        : '';
    const parsedLastSeenVersion = parseBaseVersion(existingLastSeenRelease);

    let nextLastSeenRelease = existingLastSeenRelease;
    if (!existingLastSeenRelease) {
      nextLastSeenRelease = version;
    } else if (parsedCurrentVersion && parsedLastSeenVersion) {
      if (compareVersion(parsedCurrentVersion, parsedLastSeenVersion) >= 0) {
        nextLastSeenRelease = version;
      }
    } else if (!parsedLastSeenVersion) {
      nextLastSeenRelease = version;
    }

    // Keep existing seen nodes untouched when user only dismisses the modal.
    return {
      user_id: userId,
      lastSeenRelease: nextLastSeenRelease,
      showLater: currentUserData?.showLater,
      seenNodes: currentUserData?.seenNodes ?? [],
    };
  });
};

const persistShowLaterForVersion = (userId: number, version: string) => {
  upsertUserReleaseNotesState(userId, currentUserData => ({
    user_id: userId,
    lastSeenRelease: currentUserData?.lastSeenRelease,
    showLater: {
      version,
      timeStamp: Date.now(),
    },
    seenNodes: currentUserData?.seenNodes ?? [],
  }));
};

const getUserLastSeenReleaseVersion = (userId: number) => {
  const currentUserData = getUserReleaseNotesState(userId);
  if (!currentUserData) {
    return null;
  }

  return parseBaseVersion(currentUserData.lastSeenRelease);
};

const parseLoggedDate = (value: string | null | undefined) => {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const now = new Date();
    if (
      now.getFullYear() === year &&
      now.getMonth() === month &&
      now.getDate() === day
    ) {
      // Date-only "today" has no time component; treat it as "just now" so
      // the 8-hour suppression window behaves as intended after login.
      return now;
    }
    return new Date(year, month, day);
  }
  const dateTimeMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(?:Z)?$/,
  );
  if (dateTimeMatch) {
    const year = Number(dateTimeMatch[1]);
    const month = Number(dateTimeMatch[2]) - 1;
    const day = Number(dateTimeMatch[3]);
    const hours = Number(dateTimeMatch[4]);
    const minutes = Number(dateTimeMatch[5]);
    const seconds = Number(dateTimeMatch[6]);
    const milliseconds = Number(
      (dateTimeMatch[7] ?? '').padEnd(3, '0').slice(0, 3),
    );
    // Backend provides UTC; parse datetime values as UTC consistently.
    return new Date(
      Date.UTC(year, month, day, hours, minutes, seconds, milliseconds),
    );
  }
  return null;
};

const shouldSuppressByShowLater = (
  userId: number,
  version: string,
  loggedDate: string | undefined,
) => {
  const loginDate = parseLoggedDate(loggedDate);
  if (!loginDate) {
    return false;
  }
  const currentUserData = getUserReleaseNotesState(userId);
  const showLater = currentUserData?.showLater;
  if (!showLater) {
    return false;
  }
  // Suppress only for the same version and only within the current login session.
  return (
    version === showLater.version && loginDate.getTime() < showLater.timeStamp
  );
};

const shouldShowReleaseModal = (
  userId: number | undefined,
  version: string,
  loggedDate: string | undefined,
) => {
  if (!userId) {
    return false;
  }
  if (shouldSuppressByShowLater(userId, version, loggedDate)) {
    return false;
  }
  const parsedCurrentVersion = parseBaseVersion(version);
  if (!parsedCurrentVersion) {
    return true;
  }
  const lastSeenReleaseVersion = getUserLastSeenReleaseVersion(userId);
  if (!lastSeenReleaseVersion) {
    return true;
  }
  return compareVersion(parsedCurrentVersion, lastSeenReleaseVersion) > 0;
};

const ReleaseModalFooter = ({
  onDontShowAgain,
  onShowLater,
  onSeeNow,
}: ReleaseModalFooterProps) => (
  <div style={{ display: 'flex', justifyContent: 'space-around' }}>
    <Button buttonStyle="primary" onClick={onSeeNow} cta>
      {t('Yes')}
    </Button>
    <Button buttonStyle="tertiary" onClick={onShowLater} cta>
      {t('Remind later')}
    </Button>
    <Button buttonStyle="tertiary" onClick={onDontShowAgain} cta>
      {t("Don't show again")}
    </Button>
  </div>
);

function ReleaseModal() {
  const { userId: currentUserId, lastLogin } = getBootstrapData().user || {};
  const history = useHistory();
  const [latestVersion, setLatestVersion] = useState<string | null>(null);
  const [showReleaseModal, setShowReleaseModal] = useState<boolean>(false);

  const theme = useTheme();

  useEffect(() => {
    let isActive = true;

    const loadLatestVersion = async () => {
      try {
        const { json } = await fetchReleaseVersion();
        const fetchedVersion = json.result.version;
        const normalizedVersion = normalizeFetchedVersion(fetchedVersion);
        if (!isActive || !normalizedVersion) {
          return;
        }
        setLatestVersion(normalizedVersion);
        setShowReleaseModal(
          shouldShowReleaseModal(currentUserId, normalizedVersion, lastLogin),
        );
      } catch {
        if (isActive) {
          setShowReleaseModal(false);
        }
      }
    };

    loadLatestVersion();

    return () => {
      isActive = false;
    };
  }, [currentUserId, lastLogin]);

  const handleDontShowAgainRelease = () => {
    if (typeof currentUserId === 'number' && latestVersion) {
      persistLastSeenReleaseVersion(currentUserId, latestVersion);
    }
    setShowReleaseModal(false);
  };

  const handleShowLaterRelease = () => {
    if (typeof currentUserId === 'number' && latestVersion) {
      persistShowLaterForVersion(currentUserId, latestVersion);
    }
    setShowReleaseModal(false);
  };

  const handleSeeNowRelease = () => {
    if (!latestVersion) {
      return;
    }
    history.push(`/release-notes?version=${encodeURIComponent(latestVersion)}`);
    setShowReleaseModal(false);
  };

  if (!latestVersion) {
    return null;
  }

  return (
    <Modal
      visible={showReleaseModal}
      destroyOnClose
      onCancel={handleShowLaterRelease}
      maskClosable={false}
      closable
      style={{
        top: theme.gridUnit * 17,
        margin: `0 ${theme.gridUnit * 3.5}px 0 auto`,
        paddingBottom: 0,
      }}
      footer={
        <ReleaseModalFooter
          onDontShowAgain={handleDontShowAgainRelease}
          onShowLater={handleShowLaterRelease}
          onSeeNow={handleSeeNowRelease}
        />
      }
    >
      <div>
        {t('New version released')}: <b>{latestVersion}</b>.{' '}
        {t('Would you like to see the description?')}
      </div>
    </Modal>
  );
}

export default ReleaseModal;
