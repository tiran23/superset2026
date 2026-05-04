import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { t, tn } from '@superset-ui/core';
import moment from 'moment';
import ruLocale from 'antd/lib/date-picker/locale/ru_RU';
import enLocale from 'antd/lib/date-picker/locale/en_US';
import SunEditor from 'suneditor-react';
import 'suneditor/dist/css/suneditor.min.css';
import getBootstrapData from 'src/utils/getBootstrapData';

import { useSelector } from 'react-redux';
import {
  fetchReleaseNote,
  fetchReleaseNotes,
  createReleaseNote,
  deleteReleaseNote,
  updateReleaseNote,
  ReleaseNote,
  ReleaseNoteCard,
} from '../../features/releaseNotes/api';
import {
  compareVersion,
  parseBaseVersion,
} from '../../features/releaseNotes/utils/helpers';
import {
  getUserReleaseNotesState,
  type SeenReleaseNode,
  upsertUserReleaseNotesState,
} from '../../features/releaseNotes/utils/storage';
import withToasts from '../../components/MessageToasts/withToasts';
import { theme } from '../../preamble';
import Button from '../../components/Button';
import Icons from '../../components/Icons';
import Modal from '../../components/Modal';
import { getClientErrorObject } from '../../utils/getClientErrorObject';
import { UserWithPermissionsAndRoles } from '../../types/bootstrapTypes';
import { findPermission } from '../../utils/findPermission';
import {
  ActionButton,
  Container,
  Content,
  ContentDate,
  ContentHeader,
  ContentInfo,
  ContentTitle,
  CreateHeaderHints,
  CreateHeaderRow,
  DateInput,
  DateInputWithHint,
  EditorWrapper,
  EmptyState,
  FieldHint,
  HeaderActions,
  PreviewWrapper,
  Sidebar,
  SidebarActions,
  SidebarHeader,
  SidebarTitle,
  SuffixInput,
  VersionActions,
  VersionCount,
  VersionDate,
  VersionInput,
  VersionInputsInline,
  VersionInputsWithHints,
  VersionItem,
  VersionList,
  VersionMeta,
  VersionName,
  VersionRow,
  VersionSeparator,
} from './styles';

const extractResult = (json: unknown) => {
  if (json && typeof json === 'object' && 'result' in json) {
    return (json as { result: unknown }).result;
  }
  return json;
};

const extractReleaseNotes = (json: unknown): ReleaseNoteCard[] => {
  const result = extractResult(json);
  return Array.isArray(result) ? (result as ReleaseNoteCard[]) : [];
};

const extractReleaseNote = (json: unknown): ReleaseNote | null => {
  const result = extractResult(json);
  if (result && typeof result === 'object') {
    return result as ReleaseNote;
  }
  return null;
};

const formatBaseVersionLabel = (note: Partial<ReleaseNote>) => {
  const hasVersionNumbers =
    typeof note.v_major === 'number' &&
    typeof note.v_minor === 'number' &&
    typeof note.v_patch === 'number';
  return hasVersionNumbers
    ? `${note.v_major}.${note.v_minor}.${note.v_patch}`
    : note.id
      ? `${t('Version')} ${note.id}`
      : '';
};

const formatVersionLabel = (note: Partial<ReleaseNote>) => {
  const base = formatBaseVersionLabel(note);
  const rawSuffix =
    typeof note.v_suffix === 'string' ? note.v_suffix.trim() : '';
  if (!rawSuffix) {
    return base;
  }
  const suffix = rawSuffix.startsWith('-') ? rawSuffix : `-${rawSuffix}`;
  return `${base}${suffix}`;
};

const parseReleaseDateValue = (value: string | null | undefined) => {
  if (!value) {
    return null;
  }
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
    );
  }
  const dmyMatch = value.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmyMatch) {
    return new Date(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]) - 1,
      Number(dmyMatch[1]),
    );
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatReleaseDate = (releaseDate: string | null | undefined) => {
  if (!releaseDate) {
    return '';
  }
  const date = parseReleaseDateValue(releaseDate);
  if (!date || Number.isNaN(date.getTime())) {
    return releaseDate;
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}.${month}.${year}`;
};

const toDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toDateOnly = (value: string | null | undefined) =>
  parseReleaseDateValue(value);

const toApiDateValue = (value: string) => {
  const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!isoMatch) {
    return value;
  }
  return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
};

const getNoteContent = (
  note: ReleaseNote | ReleaseNoteCard | null | undefined,
) => {
  if (!note || !('content' in note)) {
    return '';
  }
  return note.content;
};

const normalizeSuffix = (value: string | null | undefined) =>
  (value ?? '').trim().replace(/^-/, '').toLowerCase();

const getSeenNodesForUser = (userId: number): SeenReleaseNode[] => {
  const userData = getUserReleaseNotesState(userId);
  return userData?.seenNodes ?? [];
};

const toSeenNodeKey = (version: string, id: string) => `${version}::${id}`;

const findNoteByVersionParam = (
  notes: ReleaseNoteCard[],
  versionParam: string | null,
) => {
  if (!versionParam) {
    return null;
  }
  const trimmed = versionParam.trim();
  if (!trimmed) {
    return null;
  }
  // Support both `?version=<id>` and `?version=<major.minor.patch[-suffix]>`.
  if (/^\d+$/.test(trimmed)) {
    const numericId = Number(trimmed);
    return notes.find(note => note.id === numericId) ?? null;
  }
  const [versionPart, ...suffixParts] = trimmed.split('-');
  const suffix = normalizeSuffix(suffixParts.join('-'));
  const versionParts = versionPart.split('.');
  if (
    versionParts.length >= 3 &&
    versionParts.slice(0, 3).every(part => /^\d+$/.test(part))
  ) {
    const [major, minor, patch] = versionParts
      .slice(0, 3)
      .map(part => Number(part));
    return (
      notes.find(note => {
        const matchesVersion =
          note.v_major === major &&
          note.v_minor === minor &&
          note.v_patch === patch;
        if (!matchesVersion) {
          return false;
        }
        if (!suffix) {
          return true;
        }
        return normalizeSuffix(note.v_suffix) === suffix;
      }) ?? null
    );
  }
  return null;
};

const persistSeenReleaseNode = (
  userId: number,
  note: ReleaseNoteCard,
): SeenReleaseNode[] => {
  const version = formatBaseVersionLabel(note);
  if (!version) {
    return getSeenNodesForUser(userId);
  }

  const nextSeenNode: SeenReleaseNode = {
    version,
    id: String(note.id),
  };
  // Mark the selected note as seen and keep `lastSeenRelease` monotonic.
  const nextUserState = upsertUserReleaseNotesState(
    userId,
    existingUserData => {
      const existingSeenNodes = existingUserData?.seenNodes ?? [];
      const alreadyExists = existingSeenNodes.some(
        item =>
          item.version === nextSeenNode.version && item.id === nextSeenNode.id,
      );
      const nextSeenNodes = alreadyExists
        ? existingSeenNodes
        : [...existingSeenNodes, nextSeenNode];
      const existingLastSeenRelease =
        typeof existingUserData?.lastSeenRelease === 'string'
          ? existingUserData.lastSeenRelease
          : '';
      const parsedCurrentVersion = parseBaseVersion(version);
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

      return {
        user_id: userId,
        lastSeenRelease: nextLastSeenRelease,
        showLater: existingUserData?.showLater,
        seenNodes: nextSeenNodes,
      };
    },
  );

  return nextUserState.seenNodes;
};

interface ReleaseNotesProps {
  addDangerToast: (message: string) => void;
  addSuccessToast: (message: string) => void;
}

function ReleaseNotes({ addDangerToast, addSuccessToast }: ReleaseNotesProps) {
  const userId = useMemo(() => {
    const bootstrapData = getBootstrapData();
    return bootstrapData.user?.userId ?? null;
  }, []);
  const location = useLocation();
  const { versionParam, hasVersionParam } = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return {
      versionParam: params.get('version'),
      hasVersionParam: params.has('version'),
    };
  }, [location.search]);
  const [versions, setVersions] = useState<ReleaseNoteCard[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(
    null,
  );
  const [selectedVersion, setSelectedVersion] = useState<ReleaseNote | null>(
    null,
  );
  const [seenNodes, setSeenNodes] = useState<SeenReleaseNode[]>([]);
  const [editorValue, setEditorValue] = useState('');
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingNote, setIsLoadingNote] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editSuffix, setEditSuffix] = useState('');
  const [draftMajor, setDraftMajor] = useState('0');
  const [draftMinor, setDraftMinor] = useState('0');
  const [draftPatch, setDraftPatch] = useState('0');
  const [draftSuffix, setDraftSuffix] = useState('');
  const [draftDate, setDraftDate] = useState(toDateInputValue(new Date()));

  const { roles } = useSelector<any, UserWithPermissionsAndRoles>(
    state => state.user,
  );

  const canEdit = findPermission('can_write', 'ReleaseNotes', roles);

  // Max image size set to 1.5MB
  const maxImageSizeBytes = 1.5 * 1024 * 1024;
  // Max image size set to 10MB
  const maxAllImagesSizeBytes = 10 * 1024 * 1024;

  const isRuLangActive = t('ru') === 'Русский';
  const locale = isRuLangActive ? 'ru' : 'en';
  const datePickerLocale = isRuLangActive ? ruLocale : enLocale;

  const seenNodeKeys = useMemo(
    () => new Set(seenNodes.map(node => toSeenNodeKey(node.version, node.id))),
    [seenNodes],
  );
  const selectedVersionCard = useMemo(
    () => versions.find(version => version.id === selectedVersionId) || null,
    [versions, selectedVersionId],
  );
  const displayedVersion = selectedVersion ?? selectedVersionCard;

  const lastCreatedNote = useMemo(() => {
    if (versions.length === 0) {
      return null;
    }
    return versions.reduce((latest, note) => {
      if (!latest) {
        return note;
      }
      const latestDate = toDateOnly(latest.release_date);
      const noteDate = toDateOnly(note.release_date);
      if (latestDate && noteDate) {
        return noteDate.getTime() > latestDate.getTime() ? note : latest;
      }
      if (noteDate && !latestDate) {
        return note;
      }
      if (!noteDate && latestDate) {
        return latest;
      }
      return note.id > latest.id ? note : latest;
    }, versions[0] ?? null);
  }, [versions]);

  const lastCreatedVersion = useMemo(() => {
    if (!lastCreatedNote) {
      return null;
    }
    return {
      major: lastCreatedNote.v_major,
      minor: lastCreatedNote.v_minor,
      patch: lastCreatedNote.v_patch,
    };
  }, [lastCreatedNote]);

  const lastCreatedDate = useMemo(
    () => toDateOnly(lastCreatedNote?.release_date),
    [lastCreatedNote],
  );

  const todayDate = useMemo(() => new Date(), []);
  const todayInput = useMemo(() => toDateInputValue(todayDate), [todayDate]);
  const defaultDraftMajor = useMemo(
    () => String(lastCreatedVersion?.major ?? 0),
    [lastCreatedVersion],
  );
  const defaultDraftMinor = useMemo(
    () => String(lastCreatedVersion?.minor ?? 0),
    [lastCreatedVersion],
  );
  const defaultDraftPatch = useMemo(
    () => String(lastCreatedVersion?.patch ?? 0),
    [lastCreatedVersion],
  );

  const earliestAllowedDateInput = '1900-01-01';

  const minDateInput = useMemo(() => {
    if (!lastCreatedDate) {
      return earliestAllowedDateInput;
    }
    const minDate =
      lastCreatedDate.getTime() < todayDate.getTime()
        ? lastCreatedDate
        : todayDate;
    return toDateInputValue(minDate);
  }, [earliestAllowedDateInput, lastCreatedDate, todayDate]);

  const maxDateInput = useMemo(() => {
    if (!lastCreatedDate) {
      return todayInput;
    }
    const maxDate =
      lastCreatedDate.getTime() > todayDate.getTime()
        ? lastCreatedDate
        : todayDate;
    return toDateInputValue(maxDate);
  }, [lastCreatedDate, todayDate, todayInput]);

  const baselineContent = isCreating ? '' : getNoteContent(selectedVersion);
  const createIsDirty =
    editorValue !== '' ||
    draftMajor !== defaultDraftMajor ||
    draftMinor !== defaultDraftMinor ||
    draftPatch !== defaultDraftPatch ||
    draftSuffix !== '' ||
    draftDate !== todayInput;
  const editIsDirty =
    !!selectedVersion &&
    (editorValue !== baselineContent ||
      editSuffix !== (selectedVersion.v_suffix ?? ''));
  const isDirty = isCreating ? createIsDirty : editIsDirty;

  const parsedMajor =
    draftMajor.trim() === '' ? Number.NaN : Number(draftMajor);
  const parsedMinor =
    draftMinor.trim() === '' ? Number.NaN : Number(draftMinor);
  const parsedPatch =
    draftPatch.trim() === '' ? Number.NaN : Number(draftPatch);
  const versionInputsValid =
    Number.isInteger(parsedMajor) &&
    Number.isInteger(parsedMinor) &&
    Number.isInteger(parsedPatch) &&
    parsedMajor >= 0 &&
    parsedMinor >= 0 &&
    parsedPatch >= 0;

  const versionIsGreaterThanLast = !lastCreatedVersion
    ? true
    : compareVersion(
        { major: parsedMajor, minor: parsedMinor, patch: parsedPatch },
        lastCreatedVersion,
      ) > 0;

  const dateIsValid = useMemo(() => {
    if (!draftDate) {
      return false;
    }
    if (!lastCreatedDate) {
      return draftDate <= todayInput;
    }
    return draftDate >= minDateInput && draftDate <= maxDateInput;
  }, [draftDate, lastCreatedDate, maxDateInput, minDateInput, todayInput]);

  const createInputsValid =
    versionInputsValid && versionIsGreaterThanLast && dateIsValid;

  const disableDate = (current?: moment.Moment) => {
    if (!current) {
      return false;
    }
    const value = current.format('YYYY-MM-DD');
    if (!lastCreatedDate) {
      return value > todayInput;
    }
    return value < minDateInput || value > maxDateInput;
  };

  useEffect(() => {
    let isActive = true;

    const loadReleaseNotes = async () => {
      setIsLoadingList(true);
      try {
        const response = await fetchReleaseNotes();
        const notes = extractReleaseNotes(response.json);
        if (!isActive) {
          return;
        }
        setVersions(notes);
        if (notes.length > 0) {
          const requestedVersion =
            typeof versionParam === 'string' ? versionParam.trim() : '';
          const preferredNote = findNoteByVersionParam(notes, versionParam);
          if (preferredNote) {
            setSelectedVersionId(preferredNote.id);
            setSelectedVersion(null);
            setEditorValue('');
            setEditSuffix(preferredNote.v_suffix ?? '');
            setIsCreating(false);
            setIsEditing(false);
            return;
          }
          setSelectedVersionId(null);
          setSelectedVersion(null);
          setEditorValue('');
          setEditSuffix('');
          setIsCreating(false);
          setIsEditing(false);
          if (hasVersionParam) {
            if (requestedVersion) {
              addDangerToast(
                t(
                  'Release note for version "%s" was not found',
                  requestedVersion,
                ),
              );
            } else {
              addDangerToast(
                t('Release note for requested version was not found'),
              );
            }
          }
        } else {
          setSelectedVersionId(null);
          setSelectedVersion(null);
          setEditorValue('');
          setEditSuffix('');
        }
      } catch (error) {
        if (!isActive) {
          return;
        }
        const { error: errorMessage } = await getClientErrorObject(error);
        addDangerToast(errorMessage || t('Failed to load release notes'));
      } finally {
        if (isActive) {
          setIsLoadingList(false);
        }
      }
    };

    loadReleaseNotes();

    return () => {
      isActive = false;
    };
  }, [addDangerToast, hasVersionParam, versionParam]);

  useEffect(() => {
    if (userId === null || userId === undefined) {
      setSeenNodes([]);
      return;
    }
    setSeenNodes(getSeenNodesForUser(userId));
  }, [userId]);

  useEffect(() => {
    if (selectedVersionId === null) {
      return undefined;
    }
    let isActive = true;

    const loadReleaseNote = async () => {
      setIsLoadingNote(true);
      try {
        const response = await fetchReleaseNote(selectedVersionId);
        const note = extractReleaseNote(response.json);
        if (!isActive || !note) {
          return;
        }
        setSelectedVersion(note);
        setEditorValue(note.content ?? '');
        setEditSuffix(note.v_suffix ?? '');
      } catch (error) {
        if (!isActive) {
          return;
        }
        const { error: errorMessage } = await getClientErrorObject(error);
        addDangerToast(errorMessage || t('Failed to load release note'));
      } finally {
        if (isActive) {
          setIsLoadingNote(false);
        }
      }
    };

    loadReleaseNote();

    return () => {
      isActive = false;
    };
  }, [addDangerToast, selectedVersionId]);

  useEffect(() => {
    if (!selectedVersion || userId === null || userId === undefined) {
      return;
    }
    const updatedSeenNodes = persistSeenReleaseNode(userId, selectedVersion);
    setSeenNodes(updatedSeenNodes);
  }, [selectedVersion, userId]);

  const handleSave = async () => {
    if (!selectedVersion && !isCreating) {
      return;
    }
    if (isCreating && !createInputsValid) {
      return;
    }
    setIsSaving(true);
    try {
      if (isCreating) {
        const response = await createReleaseNote({
          release_date: toApiDateValue(draftDate),
          content: editorValue,
          v_major: parsedMajor,
          v_minor: parsedMinor,
          v_patch: parsedPatch,
          v_suffix: draftSuffix,
        });
        const createdNote = extractReleaseNote(response.json);
        if (createdNote) {
          const listResponse = await fetchReleaseNotes();
          const notes = extractReleaseNotes(listResponse.json);
          setVersions(notes);
          setSelectedVersionId(createdNote.id);
          setSelectedVersion(null);
          setEditorValue('');
          setEditSuffix(createdNote.v_suffix ?? '');
          setIsCreating(false);
          setIsEditing(false);
          addSuccessToast(t('Release note saved'));
        } else {
          addDangerToast(t('Failed to save release note'));
        }
      } else if (selectedVersion) {
        const selectedId = selectedVersion.id;
        const noteResponse = await updateReleaseNote(selectedId, {
          content: editorValue,
          v_suffix: editSuffix,
        });
        const updatedNote = extractReleaseNote(noteResponse.json);
        if (updatedNote) {
          setSelectedVersion(updatedNote);
          setEditorValue(updatedNote.content ?? '');
          setEditSuffix(updatedNote.v_suffix ?? '');
        }
        const listResponse = await fetchReleaseNotes();
        const notes = extractReleaseNotes(listResponse.json);
        setVersions(notes);
        setIsEditing(false);
        addSuccessToast(t('Release note saved'));
      }
    } catch (error) {
      const { error: errorMessage } = await getClientErrorObject(error);
      addDangerToast(errorMessage || t('Failed to save release note'));
    } finally {
      setIsSaving(false);
    }
  };

  const resetDraftFields = () => {
    setDraftMajor(defaultDraftMajor);
    setDraftMinor(defaultDraftMinor);
    setDraftPatch(defaultDraftPatch);
    setDraftSuffix('');
    setDraftDate(todayInput);
  };

  const clearSelection = () => {
    setIsCreating(false);
    setIsEditing(false);
    setSelectedVersionId(null);
    setSelectedVersion(null);
    setEditorValue('');
    setEditSuffix('');
  };

  const handleCancel = () => {
    const applyCancel = () => {
      if (isCreating) {
        resetDraftFields();
      }
      clearSelection();
    };

    if (!isDirty) {
      applyCancel();
      return;
    }

    Modal.confirm({
      title: t('Discard changes?'),
      content: t('You have unsaved changes. Do you want to discard them?'),
      okText: t('Discard'),
      autoFocusButton: null,
      cancelText: t('Back'),
      onOk: applyCancel,
    });
  };

  const handleAdd = () => {
    if (!canEdit) {
      return;
    }
    resetDraftFields();
    setIsCreating(true);
    setIsEditing(false);
    setSelectedVersionId(null);
    setSelectedVersion(null);
    setEditorValue('');
    setEditSuffix('');
  };

  const handleEdit = (version: ReleaseNoteCard) => {
    if (!canEdit) {
      return;
    }
    setIsCreating(false);
    const isSameSelection = selectedVersionId === version.id;
    // Do not clear currently loaded note when editing the same selected row,
    // because same-id selections intentionally do not trigger a refetch.
    if (!isSameSelection) {
      setSelectedVersion(null);
      setSelectedVersionId(version.id);
      setEditorValue('');
      setEditSuffix(version.v_suffix ?? '');
    } else if (selectedVersion) {
      setEditorValue(getNoteContent(selectedVersion));
      setEditSuffix(selectedVersion.v_suffix ?? '');
    }
    setIsEditing(true);
  };

  const handleDelete = (versionId: number) => {
    if (!canEdit) {
      return;
    }
    Modal.confirm({
      title: t('Delete release note?'),
      content: t('This action cannot be undone.'),
      okText: t('Delete'),
      cancelText: t('Cancel'),
      autoFocusButton: null,
      okType: 'danger',
      onOk: async () => {
        try {
          await deleteReleaseNote(versionId);
          if (selectedVersionId === versionId) {
            clearSelection();
          }
          const response = await fetchReleaseNotes();
          const notes = extractReleaseNotes(response.json);
          setVersions(notes);
          addSuccessToast(t('Release note deleted'));
        } catch (error) {
          const { error: errorMessage } = await getClientErrorObject(error);
          addDangerToast(errorMessage || t('Failed to delete release note'));
        }
      },
    });
  };

  return (
    <Container>
      <Sidebar>
        <SidebarHeader>
          <SidebarTitle>{t('View version history')}</SidebarTitle>
          <VersionCount>
            {isLoadingList
              ? t('Loading...')
              : tn(
                  '%s version released',
                  '%s versions released',
                  versions.length,
                  versions.length,
                )}
          </VersionCount>
          {canEdit ? (
            <SidebarActions>
              <Button
                buttonStyle="primary"
                onClick={handleAdd}
                style={{ width: '100%' }}
              >
                <Icons.PlusSmall style={{ marginTop: theme.gridUnit * 0.25 }} />
                {t('Create')}
              </Button>
            </SidebarActions>
          ) : null}
        </SidebarHeader>

        <VersionList>
          {versions.map(version => (
            <VersionItem
              key={version.id}
              $active={selectedVersionId === version.id}
              onClick={() => {
                setIsCreating(false);
                setIsEditing(false);
                const isSameSelection = selectedVersionId === version.id;
                if (!isSameSelection) {
                  setSelectedVersion(null);
                  setSelectedVersionId(version.id);
                  setEditorValue('');
                  setEditSuffix(version.v_suffix ?? '');
                }
              }}
              onDoubleClick={() => {
                if (selectedVersionId === version.id) {
                  clearSelection();
                }
              }}
            >
              <VersionRow>
                <VersionMeta>
                  <VersionName
                    $unread={
                      !seenNodeKeys.has(
                        toSeenNodeKey(
                          formatBaseVersionLabel(version),
                          String(version.id),
                        ),
                      )
                    }
                  >
                    {formatVersionLabel(version)}
                  </VersionName>
                  <VersionDate>
                    {formatReleaseDate(version.release_date)}
                  </VersionDate>
                </VersionMeta>
                {canEdit ? (
                  <VersionActions>
                    <ActionButton
                      type="button"
                      onClick={event => {
                        event.stopPropagation();
                        handleEdit(version);
                      }}
                      aria-label={t('Edit')}
                    >
                      <Icons.EditAlt iconSize="xl" />
                    </ActionButton>
                    <ActionButton
                      type="button"
                      onClick={event => {
                        event.stopPropagation();
                        handleDelete(version.id);
                      }}
                      aria-label={t('Delete')}
                    >
                      <Icons.Trash iconSize="xl" />
                    </ActionButton>
                  </VersionActions>
                ) : null}
              </VersionRow>
            </VersionItem>
          ))}
        </VersionList>
      </Sidebar>

      <Content>
        {isLoadingList ? (
          <EmptyState>
            <p>{t('Loading...')}</p>
          </EmptyState>
        ) : selectedVersionId !== null || isCreating ? (
          <>
            <ContentHeader $compact={isEditing}>
              <ContentInfo>
                {isCreating ? (
                  <CreateHeaderRow>
                    <VersionInputsWithHints>
                      <VersionInputsInline>
                        <VersionInput
                          type="number"
                          min="0"
                          aria-label={t('Major')}
                          value={draftMajor}
                          onChange={event => setDraftMajor(event.target.value)}
                        />
                        <VersionSeparator>.</VersionSeparator>
                        <VersionInput
                          type="number"
                          min="0"
                          aria-label={t('Minor')}
                          value={draftMinor}
                          onChange={event => setDraftMinor(event.target.value)}
                        />
                        <VersionSeparator>.</VersionSeparator>
                        <VersionInput
                          type="number"
                          min="0"
                          aria-label={t('Patch')}
                          value={draftPatch}
                          onChange={event => setDraftPatch(event.target.value)}
                        />
                        <VersionSeparator>-</VersionSeparator>
                        <SuffixInput
                          type="text"
                          aria-label={t('Suffix')}
                          placeholder={t('Suffix')}
                          value={draftSuffix}
                          onChange={event => setDraftSuffix(event.target.value)}
                        />
                      </VersionInputsInline>
                      <CreateHeaderHints>
                        {!versionInputsValid ? (
                          <FieldHint>
                            {t('Version fields must be non-negative integers')}
                          </FieldHint>
                        ) : null}
                        {versionInputsValid && !versionIsGreaterThanLast ? (
                          <FieldHint>
                            {t(
                              'Version cannot be equal to or less than the last created note',
                            )}
                          </FieldHint>
                        ) : null}
                      </CreateHeaderHints>
                    </VersionInputsWithHints>
                    <DateInputWithHint>
                      <DateInput
                        allowClear={false}
                        format="DD.MM.YYYY"
                        disabledDate={disableDate}
                        locale={datePickerLocale}
                        value={
                          draftDate ? moment(draftDate, 'YYYY-MM-DD') : null
                        }
                        onChange={(date, dateString) => {
                          if (date) {
                            setDraftDate(date.format('YYYY-MM-DD'));
                            return;
                          }
                          const parsed = moment(
                            typeof dateString === 'string' ? dateString : '',
                            'DD.MM.YYYY',
                            true,
                          );
                          setDraftDate(
                            parsed.isValid() ? parsed.format('YYYY-MM-DD') : '',
                          );
                        }}
                      />
                      <FieldHint>
                        {t(
                          'Allowed range: %s - %s',
                          formatReleaseDate(minDateInput),
                          formatReleaseDate(maxDateInput),
                        )}
                      </FieldHint>
                    </DateInputWithHint>
                  </CreateHeaderRow>
                ) : isEditing && displayedVersion ? (
                  <VersionInputsInline>
                    <VersionInput
                      type="number"
                      min="0"
                      aria-label={t('Major')}
                      value={String(displayedVersion.v_major)}
                      disabled
                    />
                    <VersionSeparator>.</VersionSeparator>
                    <VersionInput
                      type="number"
                      min="0"
                      aria-label={t('Minor')}
                      value={String(displayedVersion.v_minor)}
                      disabled
                    />
                    <VersionSeparator>.</VersionSeparator>
                    <VersionInput
                      type="number"
                      min="0"
                      aria-label={t('Patch')}
                      value={String(displayedVersion.v_patch)}
                      disabled
                    />
                    <VersionSeparator>-</VersionSeparator>
                    <SuffixInput
                      type="text"
                      aria-label={t('Suffix')}
                      placeholder={t('Suffix')}
                      value={editSuffix}
                      onChange={event => setEditSuffix(event.target.value)}
                    />
                  </VersionInputsInline>
                ) : (
                  <ContentTitle>
                    {formatVersionLabel(displayedVersion ?? {})}
                  </ContentTitle>
                )}
                {!isCreating ? (
                  <ContentDate $compact={isEditing}>
                    {formatReleaseDate(displayedVersion?.release_date)}
                  </ContentDate>
                ) : null}
              </ContentInfo>
              {canEdit && (isCreating || isEditing) ? (
                <HeaderActions>
                  <Button
                    buttonStyle="primary"
                    disabled={
                      isSaving ||
                      isLoadingNote ||
                      !isDirty ||
                      (isCreating && !createInputsValid)
                    }
                    onClick={handleSave}
                  >
                    {t('Save')}
                  </Button>
                  <Button buttonStyle="secondary" onClick={handleCancel}>
                    {t('Cancel')}
                  </Button>
                </HeaderActions>
              ) : !isCreating && !isEditing && selectedVersionId !== null ? (
                <HeaderActions>
                  <ActionButton
                    type="button"
                    onClick={clearSelection}
                    aria-label={t('Close')}
                  >
                    <Icons.Close
                      style={{ color: theme.colors.grayscale.light1 }}
                      iconSize="xl"
                    />
                  </ActionButton>
                </HeaderActions>
              ) : null}
            </ContentHeader>
            {canEdit && (isCreating || isEditing) ? (
              <EditorWrapper>
                <SunEditor
                  lang={locale}
                  width="100%"
                  height="100%"
                  setContents={editorValue}
                  onChange={value => setEditorValue(value)}
                  onImageUploadBefore={(files, info, uploadHandler) => {
                    const hasOversize = Array.from(files || []).some(
                      file => file.size > maxImageSizeBytes,
                    );
                    if (hasOversize) {
                      uploadHandler(t('File is too big'));
                      return false;
                    }
                    return true;
                  }}
                  onImageUploadError={(errorMessage, result) => {
                    let errorText;
                    if (
                      errorMessage.includes('Size of uploadable total images')
                    ) {
                      errorText = t('Unknown error');
                    } else {
                      errorText =
                        errorMessage || result?.message || t('Unknown error');
                    }
                    addDangerToast(t('Image upload failed: %s', errorText));
                  }}
                  setOptions={{
                    resizingBar: false,
                    showPathLabel: false,
                    imageUploadSizeLimit: maxAllImagesSizeBytes,
                    buttonList: [
                      ['undo', 'redo'],
                      ['bold', 'italic', 'underline', 'strike'],
                      ['font', 'fontSize', 'formatBlock'],
                      ['align', 'indent', 'outdent'],
                      ['fontColor', 'hiliteColor', 'removeFormat'],
                      ['list', 'table', 'horizontalRule'],
                      ['image', 'video'],
                      ['fullScreen'],
                    ],
                  }}
                />
              </EditorWrapper>
            ) : (
              <PreviewWrapper
                dangerouslySetInnerHTML={{ __html: editorValue }}
              />
            )}
          </>
        ) : (
          <EmptyState>
            <p>
              {versions.length === 0
                ? t('No available notes')
                : t('Choose note from the list')}
            </p>
          </EmptyState>
        )}
      </Content>
    </Container>
  );
}

export default withToasts(ReleaseNotes);
