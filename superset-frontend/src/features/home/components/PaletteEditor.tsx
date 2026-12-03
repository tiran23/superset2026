import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SketchPicker } from 'react-color';
import { useDispatch, useSelector } from 'react-redux';
import Popover from 'src/components/Popover';
import Button from 'src/components/Button';
import Icons from 'src/components/Icons';
import { Switch } from 'src/components/Switch';
import { Tooltip } from 'src/components/Tooltip';
import { useToasts } from 'src/components/MessageToasts/withToasts';
import { RootState } from 'src/dashboard/types';
import {
  deleteMyCompanyPalette,
  getCompanyPalettes,
  saveMyCompanyPalette,
  selectActiveCompanyPalette,
} from 'src/dashboard/reducers/ordersSlice';
import { CompanyPalette, OptionType } from 'src/features/user/types';
import { OrdersDispatch } from '../utils/hooks';
import {
  ActiveDot,
  AddSwatchBtn,
  CloneWarningBanner,
  ColleagueScroll,
  ColorsMetaRight,
  ConfirmText,
  CounterText,
  CreatePaletteBtn,
  Divider,
  EditorFooter,
  EditorScrollBody,
  EmptySearchText,
  FooterGroup,
  HexCode,
  HexHint,
  HexInspectBar,
  HexInspectLeft,
  HexSample,
  InlineHeaderInput,
  ListHeader,
  LoadErrorBanner,
  MiniChip,
  MiniOverflow,
  MiniStrip,
  MutedPill,
  OptionBody,
  OptionSubtitle,
  OptionTitleRow,
  OptionTitleText,
  PaletteRow,
  PaletteSelectButton,
  PickerWrapper,
  PopoverContent,
  RadioCircle,
  RadioList,
  RowIconBtn,
  SearchInput,
  SectionEyebrow,
  SectionHeaderRow,
  ShareHint,
  ShareIndicator,
  ShareLabel,
  ShareRow,
  ShareTextBlock,
  SubtleLinkBtn,
  SubViewHeader,
  SubViewTitle,
  SubViewTitleBlock,
  Swatch,
  SwatchCell,
  SwatchGrid,
  SwatchRemoveBtn,
  Trigger,
} from './PaletteEditor.styles';

const DEFAULT_PALETTE = [
  '#1FA8C9',
  '#454E7C',
  '#5AC189',
  '#FF7F44',
  '#666666',
  '#E04355',
  '#FCC700',
  '#A868B7',
];

const EXTENDED_COLOR_POOL = [
  ...DEFAULT_PALETTE,
  '#3CCCCB',
  '#A38F79',
  '#8FD3E4',
  '#A1A6BD',
  '#ACE1C4',
  '#FEC0A1',
  '#B2B2B2',
  '#EFA1AA',
  '#FDE380',
  '#D3B3DA',
  '#9EE5E5',
  '#D1C6BC',
];

const MAX_PALETTE_COLORS = 20;
const PREVIEW_SWATCH_LIMIT = 6;
const COLLEAGUE_SEARCH_THRESHOLD = 6;
const EMPTY_PALETTES: CompanyPalette[] = [];

type Props = {
  company: OptionType;
};

type ViewMode = 'list' | 'edit' | 'view';

export const PaletteEditor = ({ company }: Props) => {
  const dispatch = useDispatch<OrdersDispatch>();
  const { addDangerToast } = useToasts();

  const companyPalettes = useSelector(
    (state: RootState) => state.orders?.companyPalettes,
  );
  const myPalette = companyPalettes?.myPalette ?? null;
  const sharedPalettes = companyPalettes?.sharedPalettes ?? EMPTY_PALETTES;
  const activePaletteId = companyPalettes?.activePaletteId ?? null;
  const loading = companyPalettes?.loading ?? false;
  const saving = companyPalettes?.saving ?? false;
  const isSameCompany = companyPalettes?.companyId === company.id;
  const isLoaded = Boolean(isSameCompany && companyPalettes?.loaded);
  const isLoadError = Boolean(isSameCompany && companyPalettes?.error);
  const isInitialLoading = !isLoaded && loading;
  const isBusy = saving || isInitialLoading;
  const canMutate = isLoaded && !isLoadError && !saving;

  const colleaguePalettes = useMemo(
    () => sharedPalettes.filter(palette => palette.id !== myPalette?.id),
    [sharedPalettes, myPalette?.id],
  );

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ViewMode>('list');
  const [draftColors, setDraftColors] = useState<string[]>(() =>
    myPalette?.colors?.length ? [...myPalette.colors] : [...DEFAULT_PALETTE],
  );
  const [draftName, setDraftName] = useState(myPalette?.name ?? '');
  const [draftShared, setDraftShared] = useState(myPalette?.is_shared ?? false);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isClonedDraft, setIsClonedDraft] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [viewedPaletteId, setViewedPaletteId] = useState<number | null>(null);
  const [viewedColorIdx, setViewedColorIdx] = useState<number | null>(null);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const companyIdRef = useRef(company.id);
  companyIdRef.current = company.id;

  const clearCopiedFeedback = () => {
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
    setCopiedHex(null);
  };

  useEffect(() => () => clearCopiedFeedback(), []);

  const syncDraftFromPalette = (palette: CompanyPalette | null) => {
    setDraftColors(
      palette?.colors?.length ? [...palette.colors] : [...DEFAULT_PALETTE],
    );
    setDraftName(palette?.name ?? '');
    setDraftShared(palette?.is_shared ?? false);
    setActiveIdx(null);
    setConfirmDelete(false);
    setIsClonedDraft(false);
  };

  useEffect(() => {
    setMode('list');
    setSearchQuery('');
    setActiveIdx(null);
    setConfirmDelete(false);
    setIsClonedDraft(false);
    setViewedPaletteId(null);
    setViewedColorIdx(null);
    clearCopiedFeedback();
  }, [company.id]);

  useEffect(() => {
    if (mode === 'list') {
      syncDraftFromPalette(myPalette);
    }
  }, [myPalette, mode]);

  const viewedPalette = useMemo(
    () =>
      viewedPaletteId != null
        ? colleaguePalettes.find(p => p.id === viewedPaletteId) ?? null
        : null,
    [colleaguePalettes, viewedPaletteId],
  );

  // If a colleague unshares/deletes the palette being previewed during background refresh, exit cleanly.
  useEffect(() => {
    if (mode === 'view' && viewedPaletteId != null && !viewedPalette) {
      setMode('list');
      setViewedPaletteId(null);
      setViewedColorIdx(null);
      clearCopiedFeedback();
    }
  }, [mode, viewedPaletteId, viewedPalette]);

  const activePalette = useMemo(() => {
    if (activePaletteId == null) {
      return null;
    }
    if (myPalette?.id === activePaletteId) {
      return myPalette;
    }
    return (
      colleaguePalettes.find(palette => palette.id === activePaletteId) ?? null
    );
  }, [activePaletteId, myPalette, colleaguePalettes]);

  const hasActiveOverride = Boolean(activePalette);
  const tooltipTitle = useMemo(() => {
    if (!activePalette) {
      return 'Палитра компании: По умолчанию';
    }
    const label =
      activePalette.id === myPalette?.id
        ? activePalette.name || 'Моя палитра'
        : activePalette.name || activePalette.owner_name;
    return `Палитра компании: ${label}`;
  }, [activePalette, myPalette?.id]);

  const filteredColleagues = useMemo(() => {
    if (colleaguePalettes.length < COLLEAGUE_SEARCH_THRESHOLD) {
      return colleaguePalettes;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return colleaguePalettes;
    }
    return colleaguePalettes.filter(palette => {
      const name = (palette.name || '').toLowerCase();
      const owner = (palette.owner_name || '').toLowerCase();
      return name.includes(q) || owner.includes(q);
    });
  }, [colleaguePalettes, searchQuery]);

  const isDefaultColors = useMemo(
    () =>
      draftColors.length === DEFAULT_PALETTE.length &&
      draftColors.every(
        (color, idx) => color.toUpperCase() === DEFAULT_PALETTE[idx],
      ),
    [draftColors],
  );

  const isDirty = useMemo(() => {
    if (!myPalette) {
      return true;
    }
    const cleanName = draftName.trim() || null;
    const savedName = myPalette.name ?? null;
    if (cleanName !== savedName) {
      return true;
    }
    if (draftShared !== Boolean(myPalette.is_shared)) {
      return true;
    }
    if (draftColors.length !== myPalette.colors.length) {
      return true;
    }
    return draftColors.some(
      (color, idx) =>
        color.toUpperCase() !== (myPalette.colors[idx] || '').toUpperCase(),
    );
  }, [myPalette, draftName, draftShared, draftColors]);

  const isUnsharing = Boolean(myPalette?.is_shared && !draftShared);

  const handleSelectActive = async (
    paletteId: number | null,
    returnToList = false,
  ) => {
    if (isBusy || activePaletteId === paletteId) {
      return;
    }
    const reqCompanyId = company.id;
    try {
      await dispatch(
        selectActiveCompanyPalette({ companyId: reqCompanyId, paletteId }),
      ).unwrap();
      if (returnToList && companyIdRef.current === reqCompanyId) {
        setMode('list');
        setViewedPaletteId(null);
        setViewedColorIdx(null);
        clearCopiedFeedback();
      }
    } catch {
      if (companyIdRef.current === reqCompanyId) {
        addDangerToast('Не удалось переключить палитру');
        dispatch(getCompanyPalettes(reqCompanyId));
      }
    }
  };

  const openEditor = (cloneSource?: CompanyPalette) => {
    if (!canMutate) {
      return;
    }
    setConfirmDelete(false);
    setActiveIdx(null);
    setViewedPaletteId(null);
    setViewedColorIdx(null);
    clearCopiedFeedback();
    if (cloneSource?.colors?.length) {
      setDraftColors([...cloneSource.colors.slice(0, MAX_PALETTE_COLORS)]);
      setDraftName(myPalette?.name ?? '');
      setDraftShared(myPalette?.is_shared ?? false);
      setIsClonedDraft(true);
    } else {
      syncDraftFromPalette(myPalette);
    }
    setMode('edit');
  };

  const openReadOnlyView = (palette: CompanyPalette) => {
    setViewedPaletteId(palette.id);
    setViewedColorIdx(null);
    clearCopiedFeedback();
    setMode('view');
  };

  const closeSubView = () => {
    setMode('list');
    setViewedPaletteId(null);
    setViewedColorIdx(null);
    clearCopiedFeedback();
    syncDraftFromPalette(myPalette);
  };

  const handleCopyHex = async (hex: string) => {
    const upperHex = hex.toUpperCase();
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(upperHex);
        copied = true;
      } else if (typeof document.execCommand === 'function') {
        const ta = document.createElement('textarea');
        ta.value = upperHex;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      return;
    }
    clearCopiedFeedback();
    setCopiedHex(upperHex);
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedHex(null);
      copiedTimerRef.current = null;
    }, 1500);
  };

  const handleSave = async () => {
    if (
      !canMutate ||
      draftColors.length === 0 ||
      (Boolean(myPalette) && !isDirty && activePaletteId === myPalette?.id)
    ) {
      return;
    }
    const reqCompanyId = company.id;
    try {
      await dispatch(
        saveMyCompanyPalette({
          companyId: reqCompanyId,
          colors: draftColors,
          is_shared: draftShared,
          name: draftName.trim() || null,
          activate: true,
        }),
      ).unwrap();
      if (companyIdRef.current === reqCompanyId) {
        setActiveIdx(null);
        setConfirmDelete(false);
        setIsClonedDraft(false);
        setMode('list');
      }
    } catch {
      if (companyIdRef.current === reqCompanyId) {
        addDangerToast('Не удалось сохранить палитру');
      }
    }
  };

  const handleResetColors = () => {
    setDraftColors([...DEFAULT_PALETTE]);
    setActiveIdx(null);
  };

  const handleConfirmDelete = async () => {
    if (!canMutate || !myPalette) {
      return;
    }
    const reqCompanyId = company.id;
    try {
      await dispatch(deleteMyCompanyPalette(reqCompanyId)).unwrap();
      if (companyIdRef.current === reqCompanyId) {
        setActiveIdx(null);
        setConfirmDelete(false);
        setIsClonedDraft(false);
        setMode('list');
      }
    } catch {
      if (companyIdRef.current === reqCompanyId) {
        addDangerToast('Не удалось удалить палитру');
      }
    }
  };

  const handleAddColor = () => {
    if (draftColors.length >= MAX_PALETTE_COLORS) {
      return;
    }
    const used = new Set(draftColors.map(color => color.toUpperCase()));
    const nextColor =
      EXTENDED_COLOR_POOL.find(color => !used.has(color)) ??
      EXTENDED_COLOR_POOL[draftColors.length % EXTENDED_COLOR_POOL.length];
    setDraftColors(prev => [...prev, nextColor]);
    setActiveIdx(draftColors.length);
  };

  const handleRemoveColorAt = (idx: number) => {
    if (draftColors.length <= 1) {
      return;
    }
    setDraftColors(prev => prev.filter((_, i) => i !== idx));
    setActiveIdx(prev => {
      if (prev === null || prev === idx) {
        return null;
      }
      return prev > idx ? prev - 1 : prev;
    });
  };

  useEffect(() => {
    if (!open || mode === 'list' || saving) {
      return undefined;
    }
    const exitToList = () => {
      setMode('list');
      setViewedPaletteId(null);
      setViewedColorIdx(null);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      setCopiedHex(null);
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') {
        return;
      }
      e.stopPropagation();
      if (mode === 'view') {
        exitToList();
        return;
      }
      if (confirmDelete) {
        setConfirmDelete(false);
      } else if (activeIdx !== null) {
        setActiveIdx(null);
      } else {
        exitToList();
      }
    };
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open, mode, saving, confirmDelete, activeIdx]);

  const renderMiniStrip = (colors: string[]) => {
    const shown = colors.slice(0, PREVIEW_SWATCH_LIMIT);
    const overflow = colors.length - shown.length;
    return (
      <MiniStrip>
        {shown.map((color, idx) => (
          <MiniChip key={`${color}-${idx}`} swatchColor={color} />
        ))}
        {overflow > 0 && <MiniOverflow>+{overflow}</MiniOverflow>}
      </MiniStrip>
    );
  };

  const renderListView = () => (
    <>
      <ListHeader title={`Палитра · ${company.label}`}>
        Палитра · {company.label}
      </ListHeader>

      {isLoadError && (
        <LoadErrorBanner role="alert">
          <span>Не удалось загрузить палитры</span>
          <SubtleLinkBtn
            type="button"
            disabled={loading}
            onClick={() => dispatch(getCompanyPalettes(company.id))}
          >
            Повторить
          </SubtleLinkBtn>
        </LoadErrorBanner>
      )}

      <RadioList role="radiogroup" aria-label="Активная палитра">
        <PaletteRow isSelected={activePaletteId === null}>
          <PaletteSelectButton
            type="button"
            role="radio"
            aria-checked={activePaletteId === null}
            disabled={isBusy}
            onClick={() => handleSelectActive(null)}
          >
            <RadioCircle isChecked={activePaletteId === null} />
            <OptionBody>
              <OptionTitleRow>
                <OptionTitleText>По умолчанию</OptionTitleText>
              </OptionTitleRow>
              <OptionSubtitle>Цвета дашборда</OptionSubtitle>
            </OptionBody>
          </PaletteSelectButton>
        </PaletteRow>

        {myPalette && (
          <PaletteRow isSelected={activePaletteId === myPalette.id}>
            <PaletteSelectButton
              type="button"
              role="radio"
              aria-checked={activePaletteId === myPalette.id}
              disabled={isBusy}
              onClick={() => handleSelectActive(myPalette.id)}
            >
              <RadioCircle isChecked={activePaletteId === myPalette.id} />
              <OptionBody>
                <OptionTitleRow>
                  <OptionTitleText title={myPalette.name || 'Моя палитра'}>
                    {myPalette.name || 'Моя палитра'}
                  </OptionTitleText>
                  {myPalette.name && <MutedPill>Ваша</MutedPill>}
                  {myPalette.is_shared && (
                    <Tooltip title="Доступна коллегам для выбора">
                      <ShareIndicator>
                        <Icons.ShareAltOutlined iconSize="s" />
                      </ShareIndicator>
                    </Tooltip>
                  )}
                </OptionTitleRow>
              </OptionBody>
              {renderMiniStrip(myPalette.colors)}
            </PaletteSelectButton>
            <Tooltip title="Настроить палитру">
              <RowIconBtn
                type="button"
                aria-label="Редактировать палитру"
                disabled={!canMutate}
                onClick={e => {
                  e.stopPropagation();
                  openEditor();
                }}
              >
                <Icons.EditOutlined iconSize="s" />
              </RowIconBtn>
            </Tooltip>
          </PaletteRow>
        )}

        {colleaguePalettes.length > 0 && (
          <>
            <Divider />
            <SectionHeaderRow>
              <SectionEyebrow>
                Коллеги · {colleaguePalettes.length}
              </SectionEyebrow>
            </SectionHeaderRow>

            {colleaguePalettes.length >= COLLEAGUE_SEARCH_THRESHOLD && (
              <SearchInput
                type="text"
                aria-label="Поиск по палитрам коллег"
                placeholder="Поиск по названию или автору..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            )}

            <ColleagueScroll>
              {filteredColleagues.length === 0 ? (
                <EmptySearchText>Ничего не найдено</EmptySearchText>
              ) : (
                filteredColleagues.map(palette => (
                  <PaletteRow
                    key={palette.id}
                    isSelected={activePaletteId === palette.id}
                  >
                    <PaletteSelectButton
                      type="button"
                      role="radio"
                      aria-checked={activePaletteId === palette.id}
                      disabled={isBusy}
                      onClick={() => handleSelectActive(palette.id)}
                    >
                      <RadioCircle isChecked={activePaletteId === palette.id} />
                      <OptionBody>
                        <OptionTitleRow>
                          <OptionTitleText
                            title={palette.name || palette.owner_name}
                          >
                            {palette.name || palette.owner_name}
                          </OptionTitleText>
                        </OptionTitleRow>
                        {palette.name && (
                          <OptionSubtitle>{palette.owner_name}</OptionSubtitle>
                        )}
                      </OptionBody>
                      {renderMiniStrip(palette.colors)}
                    </PaletteSelectButton>
                    <Tooltip title="Посмотреть цвета">
                      <RowIconBtn
                        type="button"
                        aria-label={`Посмотреть цвета: ${
                          palette.name || palette.owner_name
                        }`}
                        onClick={e => {
                          e.stopPropagation();
                          openReadOnlyView(palette);
                        }}
                      >
                        <Icons.EyeOutlined iconSize="s" />
                      </RowIconBtn>
                    </Tooltip>
                  </PaletteRow>
                ))
              )}
            </ColleagueScroll>
          </>
        )}
      </RadioList>

      {!myPalette && (
        <>
          <Divider />
          <CreatePaletteBtn
            type="button"
            disabled={!canMutate}
            onClick={() => openEditor()}
          >
            <Icons.PlusOutlined iconSize="s" />
            Создать свою палитру
          </CreatePaletteBtn>
        </>
      )}
    </>
  );

  const renderReadOnlyView = () => {
    if (!viewedPalette) {
      return renderListView();
    }
    const isAlreadyActive = activePaletteId === viewedPalette.id;
    const inspectedHex =
      viewedColorIdx !== null ? viewedPalette.colors[viewedColorIdx] : null;
    const displayHex = inspectedHex ? inspectedHex.toUpperCase() : null;

    return (
      <>
        <SubViewHeader>
          <Tooltip title="Назад к списку">
            <RowIconBtn
              type="button"
              aria-label="Назад к списку"
              disabled={saving}
              onClick={closeSubView}
            >
              <Icons.ArrowLeftOutlined iconSize="s" />
            </RowIconBtn>
          </Tooltip>
          <SubViewTitleBlock>
            <SubViewTitle
              title={viewedPalette.name || viewedPalette.owner_name}
            >
              {viewedPalette.name || viewedPalette.owner_name}
            </SubViewTitle>
            {viewedPalette.name && (
              <OptionSubtitle>Автор: {viewedPalette.owner_name}</OptionSubtitle>
            )}
          </SubViewTitleBlock>
          <MutedPill>Просмотр</MutedPill>
        </SubViewHeader>

        <EditorScrollBody>
          <SectionHeaderRow>
            <SectionEyebrow>Цвета</SectionEyebrow>
            <CounterText>{viewedPalette.colors.length}</CounterText>
          </SectionHeaderRow>

          <SwatchGrid>
            {viewedPalette.colors.map((color, idx) => (
              <SwatchCell key={idx} isActive={viewedColorIdx === idx}>
                <Swatch
                  type="button"
                  swatchColor={color}
                  isActive={viewedColorIdx === idx}
                  title={color.toUpperCase()}
                  aria-label={`Цвет ${idx + 1}: ${color.toUpperCase()}`}
                  onClick={() => {
                    setViewedColorIdx(idx);
                    handleCopyHex(color);
                  }}
                />
              </SwatchCell>
            ))}
          </SwatchGrid>

          {displayHex ? (
            <HexInspectBar>
              <HexInspectLeft>
                <HexSample swatchColor={displayHex} />
                <span>Цвет {(viewedColorIdx ?? 0) + 1}</span>
                <HexCode>{displayHex}</HexCode>
              </HexInspectLeft>
              <SubtleLinkBtn
                type="button"
                onClick={() => handleCopyHex(displayHex)}
              >
                {copiedHex === displayHex ? 'Скопировано' : 'Копировать'}
              </SubtleLinkBtn>
            </HexInspectBar>
          ) : (
            <HexHint>Нажмите на цвет, чтобы увидеть и скопировать HEX</HexHint>
          )}
        </EditorScrollBody>

        <EditorFooter>
          <FooterGroup>
            <Button
              buttonSize="small"
              buttonStyle="tertiary"
              disabled={!canMutate}
              onClick={() => openEditor(viewedPalette)}
            >
              Взять за основу
            </Button>
          </FooterGroup>
          <FooterGroup>
            <Button
              buttonSize="small"
              buttonStyle="primary"
              disabled={isBusy || isAlreadyActive}
              onClick={() => handleSelectActive(viewedPalette.id, true)}
            >
              {isAlreadyActive ? 'Активна' : 'Применить'}
            </Button>
          </FooterGroup>
        </EditorFooter>
      </>
    );
  };

  const canSaveEditor =
    canMutate &&
    draftColors.length > 0 &&
    (!myPalette || isDirty || activePaletteId !== myPalette.id);

  const renderEditorView = () => (
    <>
      <SubViewHeader>
        <Tooltip title="Назад к списку">
          <RowIconBtn
            type="button"
            aria-label="Назад к списку"
            disabled={saving}
            onClick={closeSubView}
          >
            <Icons.ArrowLeftOutlined iconSize="s" />
          </RowIconBtn>
        </Tooltip>
        <InlineHeaderInput
          type="text"
          aria-label="Название палитры"
          placeholder="Моя палитра"
          maxLength={120}
          disabled={saving}
          value={draftName}
          onChange={e => setDraftName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
        />
        <Icons.EditOutlined
          iconSize="s"
          style={{ opacity: 0.45, flexShrink: 0 }}
        />
      </SubViewHeader>

      <EditorScrollBody>
        {isClonedDraft && myPalette && (
          <CloneWarningBanner>
            Сохранение заменит цвета вашей палитры
            {myPalette.name ? ` «${myPalette.name}»` : ''}
          </CloneWarningBanner>
        )}

        <SectionHeaderRow>
          <SectionEyebrow>Цвета</SectionEyebrow>
          <ColorsMetaRight>
            <CounterText>
              {draftColors.length} / {MAX_PALETTE_COLORS}
            </CounterText>
            <SubtleLinkBtn
              type="button"
              disabled={saving || isDefaultColors}
              onClick={handleResetColors}
            >
              Стандартные цвета
            </SubtleLinkBtn>
          </ColorsMetaRight>
        </SectionHeaderRow>

        <SwatchGrid>
          {draftColors.map((color, idx) => (
            <SwatchCell key={idx} isActive={activeIdx === idx}>
              <Swatch
                type="button"
                swatchColor={color}
                isActive={activeIdx === idx}
                title={color}
                aria-label={`Цвет ${idx + 1}: ${color}`}
                disabled={saving}
                onClick={() =>
                  setActiveIdx(prev => (prev === idx ? null : idx))
                }
              />
              {draftColors.length > 1 && (
                <SwatchRemoveBtn
                  type="button"
                  className="swatch-remove-btn"
                  title={`Удалить цвет ${idx + 1}`}
                  aria-label={`Удалить цвет ${idx + 1}`}
                  disabled={saving}
                  onClick={e => {
                    e.stopPropagation();
                    handleRemoveColorAt(idx);
                  }}
                >
                  ×
                </SwatchRemoveBtn>
              )}
            </SwatchCell>
          ))}
          {draftColors.length < MAX_PALETTE_COLORS && (
            <SwatchCell isActive={false}>
              <AddSwatchBtn
                type="button"
                title="Добавить цвет"
                aria-label="Добавить цвет"
                disabled={saving}
                onClick={handleAddColor}
              >
                +
              </AddSwatchBtn>
            </SwatchCell>
          )}
        </SwatchGrid>

        {activeIdx !== null && draftColors[activeIdx] && (
          <PickerWrapper>
            <SketchPicker
              color={draftColors[activeIdx]}
              onChange={color => {
                setDraftColors(prev => {
                  const next = [...prev];
                  next[activeIdx] = color.hex;
                  return next;
                });
              }}
              disableAlpha
            />
          </PickerWrapper>
        )}

        <ShareRow>
          <ShareTextBlock>
            <ShareLabel>Поделиться с коллегами</ShareLabel>
            <ShareHint isWarning={isUnsharing}>
              {isUnsharing
                ? 'Палитра пропадёт у коллег и сбросится на стандартную'
                : 'Коллеги смогут выбрать её у себя, их выбор не изменится'}
            </ShareHint>
          </ShareTextBlock>
          <Switch
            size="small"
            checked={draftShared}
            disabled={saving}
            aria-label="Поделиться с коллегами"
            onChange={checked => setDraftShared(checked)}
          />
        </ShareRow>
      </EditorScrollBody>

      {confirmDelete ? (
        <EditorFooter>
          <ConfirmText>
            {myPalette?.is_shared
              ? 'Удалить? Пропадёт у коллег'
              : 'Удалить палитру?'}
          </ConfirmText>
          <FooterGroup>
            <Button
              buttonSize="small"
              buttonStyle="tertiary"
              disabled={saving}
              onClick={() => setConfirmDelete(false)}
            >
              Отмена
            </Button>
            <Button
              buttonSize="small"
              buttonStyle="danger"
              disabled={saving}
              onClick={handleConfirmDelete}
            >
              Удалить
            </Button>
          </FooterGroup>
        </EditorFooter>
      ) : (
        <EditorFooter>
          <FooterGroup>
            {myPalette && (
              <Tooltip title="Удалить палитру">
                <RowIconBtn
                  type="button"
                  isDanger
                  aria-label="Удалить палитру"
                  disabled={saving}
                  onClick={() => setConfirmDelete(true)}
                >
                  <Icons.Trash iconSize="m" />
                </RowIconBtn>
              </Tooltip>
            )}
          </FooterGroup>
          <FooterGroup>
            <Button
              buttonSize="small"
              buttonStyle="tertiary"
              disabled={saving}
              onClick={closeSubView}
            >
              Отмена
            </Button>
            <Button
              buttonSize="small"
              buttonStyle="primary"
              disabled={!canSaveEditor}
              onClick={handleSave}
            >
              {myPalette ? 'Сохранить' : 'Создать'}
            </Button>
          </FooterGroup>
        </EditorFooter>
      )}
    </>
  );

  const renderContent = () => {
    if (mode === 'edit') {
      return renderEditorView();
    }
    if (mode === 'view') {
      return renderReadOnlyView();
    }
    return renderListView();
  };

  const content = <PopoverContent>{renderContent()}</PopoverContent>;

  return (
    <Popover
      content={content}
      trigger="click"
      visible={open}
      onVisibleChange={visible => {
        setOpen(visible);
        if (visible) {
          dispatch(getCompanyPalettes(company.id));
        } else {
          setMode('list');
          setConfirmDelete(false);
          setActiveIdx(null);
          setIsClonedDraft(false);
          setViewedPaletteId(null);
          setViewedColorIdx(null);
          clearCopiedFeedback();
          setSearchQuery('');
          syncDraftFromPalette(myPalette);
        }
      }}
      placement="bottomRight"
    >
      <Trigger
        type="button"
        isActive={hasActiveOverride}
        aria-label={tooltipTitle}
      >
        <Tooltip title={open ? '' : tooltipTitle}>
          <span>
            <Icons.ColorPalette iconSize="m" />
          </span>
        </Tooltip>
        {hasActiveOverride && (
          <ActiveDot data-test="company-palette-active-dot" />
        )}
      </Trigger>
    </Popover>
  );
};
