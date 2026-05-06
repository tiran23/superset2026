import React, { useEffect, useRef, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { SketchPicker } from 'react-color';
import { useDispatch } from 'react-redux';
import Popover from '../../../components/Popover';
import Button from '../../../components/Button';
import Icons from '../../../components/Icons';
import {
  OptionType,
  OrderStyle,
  setOrderColorPalette,
  setOrderStyle,
} from '../../../dashboard/reducers/ordersSlice';
import { FONT_OPTIONS, MAX_LOGO_SIZE_BYTES } from '../constants';

export const DEFAULT_PALETTE = [
  '#1FA8C9', '#454E7C', '#5AC189', '#FF7F44',
  '#666666', '#E04355', '#FCC700', '#A868B7',
];

const Trigger = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  opacity: 0.6;
  &:hover { opacity: 1; }
`;

const PopoverContent = styled.div`
  width: 260px;
`;

const Title = styled.div`
  font-weight: 600;
  margin-bottom: 12px;
  font-size: 13px;
`;

const Tabs = styled.div`
  display: flex;
  gap: 4px;
  margin-bottom: 14px;
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
`;

const Tab = styled.button<{ active: boolean }>`
  background: none;
  border: none;
  border-bottom: 2px solid ${({ active, theme }) =>
    active ? theme.colors.primary.base : 'transparent'};
  padding: 4px 8px 6px;
  cursor: pointer;
  font-size: 12px;
  font-weight: ${({ active }) => (active ? 600 : 400)};
  color: ${({ active, theme }) =>
    active ? theme.colors.primary.base : theme.colors.grayscale.base};
  margin-bottom: -1px;
`;

const SwatchGrid = styled.div`
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 12px;
`;

const Swatch = styled.div<{ color: string; active: boolean }>`
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: ${({ color }) => color};
  cursor: pointer;
  border: 3px solid ${({ active, theme }) =>
    active ? theme.colors.primary.base : 'transparent'};
  box-shadow: 0 0 0 1px rgba(0,0,0,0.15);
  flex-shrink: 0;
`;

const FieldRow = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
`;

const FieldLabel = styled.label`
  font-size: 11px;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

const StyledSelect = styled.select`
  width: 100%;
  padding: 4px 8px;
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  border-radius: 4px;
  font-size: 13px;
  background: #fff;
  cursor: pointer;
`;

const StyledInput = styled.input`
  width: 100%;
  padding: 4px 8px;
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  border-radius: 4px;
  font-size: 13px;
  box-sizing: border-box;
`;

const ColorRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
`;

const ColorPreview = styled.div<{ color: string }>`
  width: 28px;
  height: 28px;
  border-radius: 4px;
  background: ${({ color }) => color};
  border: 1px solid rgba(0,0,0,0.15);
  cursor: pointer;
  flex-shrink: 0;
`;

const LogoPreview = styled.div`
  width: 100%;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px dashed ${({ theme }) => theme.colors.grayscale.light2};
  border-radius: 4px;
  margin-bottom: 8px;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.grayscale.light5};
`;

const LogoImg = styled.img`
  max-height: 56px;
  max-width: 100%;
  object-fit: contain;
`;

const Actions = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 12px;
`;

type TabKey = 'palette' | 'font' | 'logo';

type Props = { order: OptionType };

const fromOrder = (o: OptionType) =>
  o.colorPalette?.length ? [...o.colorPalette] : [...DEFAULT_PALETTE];

export const PaletteEditor = ({ order }: Props) => {
  const dispatch = useDispatch();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('palette');
  const [open, setOpen] = useState(false);

  // palette state
  const [palette, setPalette] = useState<string[]>(() => fromOrder(order));
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  // font / text color state
  const [fontFamily, setFontFamily] = useState(order.fontFamily ?? '');
  const [fontSize, setFontSize] = useState<number>(order.fontSize ?? 14);
  const [textColor, setTextColor] = useState(order.textColor ?? '#262626');
  const [showTextColorPicker, setShowTextColorPicker] = useState(false);

  // logo state
  const [logoBase64, setLogoBase64] = useState(order.logoBase64 ?? '');

  useEffect(() => {
    setPalette(fromOrder(order));
    setFontFamily(order.fontFamily ?? '');
    setFontSize(order.fontSize ?? 14);
    setTextColor(order.textColor ?? '#262626');
    setLogoBase64(order.logoBase64 ?? '');
    setActiveIdx(null);
    setOpen(false);
  }, [order.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = () => {
    setOpen(false);
    setActiveIdx(null);
    setShowTextColorPicker(false);

    localStorage.setItem(`order_palette_${order.id}`, JSON.stringify(palette));
    dispatch(setOrderColorPalette({ orderId: order.id, palette }));

    const style: OrderStyle = { fontFamily, fontSize, textColor, logoBase64 };
    localStorage.setItem(`order_style_${order.id}`, JSON.stringify(style));
    dispatch(setOrderStyle({ orderId: order.id, ...style }));
  };

  const handleCancel = () => {
    setPalette(fromOrder(order));
    setFontFamily(order.fontFamily ?? '');
    setFontSize(order.fontSize ?? 14);
    setTextColor(order.textColor ?? '#262626');
    setLogoBase64(order.logoBase64 ?? '');
    setActiveIdx(null);
    setShowTextColorPicker(false);
    setOpen(false);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_LOGO_SIZE_BYTES) {
      // eslint-disable-next-line no-alert
      alert(t('Image must be smaller than 500 KB'));
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => setLogoBase64(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const content = (
    <PopoverContent>
      <Title>{t('Order settings')} — {order.label}</Title>

      <Tabs>
        <Tab active={activeTab === 'palette'} onClick={() => setActiveTab('palette')}>
          {t('Palette')}
        </Tab>
        <Tab active={activeTab === 'font'} onClick={() => setActiveTab('font')}>
          {t('Font')}
        </Tab>
        <Tab active={activeTab === 'logo'} onClick={() => setActiveTab('logo')}>
          {t('Logo')}
        </Tab>
      </Tabs>

      {activeTab === 'palette' && (
        <>
          <SwatchGrid>
            {palette.map((color, idx) => (
              <Swatch
                key={`${color}-${idx}`}
                color={color}
                active={activeIdx === idx}
                onClick={() => setActiveIdx(prev => (prev === idx ? null : idx))}
              />
            ))}
          </SwatchGrid>
          {activeIdx !== null && (
            <SketchPicker
              color={palette[activeIdx]}
              onChange={c => {
                const next = [...palette];
                next[activeIdx] = c.hex;
                setPalette(next);
              }}
              disableAlpha
              styles={{ default: { picker: { boxShadow: 'none', padding: 0, width: '100%' } } }}
            />
          )}
        </>
      )}

      {activeTab === 'font' && (
        <>
          <FieldRow>
            <FieldLabel>{t('Font family')}</FieldLabel>
            <StyledSelect
              value={fontFamily}
              onChange={e => setFontFamily(e.target.value)}
            >
              <option value="">{t('Default')}</option>
              {FONT_OPTIONS.map(f => (
                <option key={f} value={f}>{f}</option>
              ))}
            </StyledSelect>
          </FieldRow>

          <FieldRow>
            <FieldLabel>{t('Font size (px)')}</FieldLabel>
            <StyledInput
              type="number"
              min={8}
              max={72}
              value={fontSize}
              onChange={e => setFontSize(Number(e.target.value))}
            />
          </FieldRow>

          <FieldLabel>{t('Text color (labels & axes)')}</FieldLabel>
          <ColorRow>
            <ColorPreview
              color={textColor}
              onClick={() => setShowTextColorPicker(v => !v)}
            />
            <span style={{ fontSize: 12 }}>{textColor}</span>
          </ColorRow>
          {showTextColorPicker && (
            <SketchPicker
              color={textColor}
              onChange={c => setTextColor(c.hex)}
              disableAlpha
              styles={{ default: { picker: { boxShadow: 'none', padding: 0, width: '100%' } } }}
            />
          )}
        </>
      )}

      {activeTab === 'logo' && (
        <>
          <LogoPreview>
            {logoBase64
              ? <LogoImg src={logoBase64} alt="logo" />
              : <span style={{ fontSize: 11, color: '#999' }}>{t('No logo')}</span>
            }
          </LogoPreview>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleLogoUpload}
          />
          <Button
            buttonSize="small"
            buttonStyle="secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            {t('Upload image')}
          </Button>
          {logoBase64 && (
            <Button
              buttonSize="small"
              buttonStyle="tertiary"
              onClick={() => setLogoBase64('')}
              style={{ marginLeft: 8 }}
            >
              {t('Remove')}
            </Button>
          )}
        </>
      )}

      <Actions>
        <Button buttonSize="small" buttonStyle="primary" onClick={handleSave}>
          {t('Apply')}
        </Button>
        <Button buttonSize="small" buttonStyle="tertiary" onClick={handleCancel}>
          {t('Cancel')}
        </Button>
      </Actions>
    </PopoverContent>
  );

  return (
    <Popover
      content={content}
      trigger="click"
      visible={open}
      onVisibleChange={v => { setOpen(v); if (!v) { setActiveIdx(null); setShowTextColorPicker(false); } }}
      placement="bottomRight"
    >
      <Trigger title={t('Order settings')}>
        <Icons.ColorPalette iconSize="m" />
      </Trigger>
    </Popover>
  );
};
