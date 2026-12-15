import React, { useRef, useState } from 'react';
import { css, styled, t, useTheme } from '@superset-ui/core';
import { ProductOption } from 'src/dashboard/features/selectors/types';
import { Checkbox } from 'antd';
import { CheckboxChangeEvent } from 'antd/lib/checkbox';
import { Input as Search } from 'src/components/Input';
import { SelectionInfoType } from '../../../types';
import { ShareType } from '../../../../SelectorsSet/constants';
import { ShareTypeValue } from '../../../../SelectorsSet/types';
import {
  CustomProductActionLink,
  CustomProductActionType,
} from './CustomProductActionLink';
import {
  StyledSearchIcon,
  StyledSearchIconDisabled,
  StyledTrashIcon,
  StyledTrashIconDisabled,
} from '../components';
import Collapse from '../../../../../../../../components/Collapse';
import { Dropdown } from '../../../../../../../../components/Dropdown';
import Button from '../../../../../../../../components/Button';
import Icons from '../../../../../../../../components/Icons';
import { Tooltip } from '../../../../../../../../components/Tooltip';

const SharedStatusIcon = ({ product }: { product: ProductOption }) => {
  const theme = useTheme();
  const style = {
    marginLeft: theme.gridUnit,
    color: theme.colors.grayscale.light1,
  };
  if (product.customData?.isShared) {
    return <Icons.ShareAltOutlined iconSize="m" style={style} />;
  }
  if (product.customData?.isSharedInternal) {
    return <Icons.TeamOutlined iconSize="m" style={style} />;
  }
  return null;
};

const { Panel } = Collapse;

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface CustomProductsListProps {
  canEditCustom: boolean;
  myCustomProducts: ProductOption[];
  commonCustomProducts: ProductOption[];
  checkedData: ProductOption[];
  setCheckedData: React.Dispatch<React.SetStateAction<ProductOption[]>>;
  selectionInfo: SelectionInfoType;
  formatTitle: (value: any, options?: any) => any;
  loading?: boolean;
  onEnsureLoaded: (product: ProductOption) => Promise<ProductOption>;
  onEdit: (product: ProductOption) => void;
  onCopy: (product: ProductOption) => void;
  onDelete: (product: ProductOption) => void;
  onShare: (product: ProductOption, type: ShareTypeValue) => void;
  onUnshare: (product: ProductOption) => void;
  onSharedSave: (product: ProductOption) => void;
  isExternalUser?: boolean;
}

const Container = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
`;

const SearchBar = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  width: 100%;
  z-index: 1;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  box-shadow: 0 ${({ theme }) => theme.gridUnit * 2}px
    ${({ theme }) => theme.gridUnit * 2}px
    ${({ theme }) => theme.colors.grayscale.light5};
  border-bottom: solid ${({ theme }) => theme.gridUnit}px
    ${({ theme }) => theme.colors.grayscale.light5};
`;

const SearchCount = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
`;

const EmptyMessage = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
`;

const SectionCollapse = styled(Collapse)`
  flex: 1;
  min-height: 0;
  overflow: auto;
  &.ant-collapse {
    border: none;
    background: transparent;
  }
  .ant-collapse-item {
    border-bottom: none;
  }
  .ant-collapse-header {
    text-transform: uppercase;
    font-weight: ${({ theme }) => theme.typography.weights.bold};
    font-size: ${({ theme }) => theme.typography.sizes.s}px;
    color: ${({ theme }) => theme.colors.grayscale.dark1} !important;
    padding-left: ${({ theme }) => theme.gridUnit * 6}px !important;
    padding-bottom: ${({ theme }) => theme.gridUnit * 2}px !important;
    .ant-collapse-arrow {
      margin-left: ${({ theme }) => theme.gridUnit * -3.5}px !important;
    }
  }
  .ant-collapse-content-box {
    padding: ${({ theme }) =>
      `0 ${theme.gridUnit}px 0 ${theme.gridUnit * 5.5}px`} !important;
  }
`;

const ProductItemWrapper = styled.div`
  display: flex;
  align-items: flex-start;
  transition: background 0.2s;
  padding-left: ${({ theme }) => theme.gridUnit}px !important;
  &:hover {
    background: ${({ theme }) => theme.colors.grayscale.light4};
  }
`;

const ProductCollapse = styled(Collapse)`
  flex: 1;
  min-width: 0;
  &.ant-collapse {
    border: none;
    background: transparent;
  }
  .ant-collapse-item {
    border-bottom: none;
  }
  .ant-collapse-header {
    font-weight: ${({ theme }) => theme.typography.weights.bold};
    text-transform: uppercase;
    padding: ${({ theme }) =>
      `${theme.gridUnit * 0.5}px ${theme.gridUnit * 6}px`} !important;
    .ant-collapse-arrow {
      margin-left: ${({ theme }) => theme.gridUnit * -2}px !important;
      margin-top: ${({ theme }) => theme.gridUnit * -2.5}px !important;
    }
  }
  .ant-collapse-content-box {
    padding: ${({ theme }) =>
      `0 0 ${theme.gridUnit}px ${theme.gridUnit * 6}px`} !important;
  }
`;

const NestedItem = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.dark1};
`;

const AuthorSuffix = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  margin-left: ${({ theme }) => theme.gridUnit}px;
`;

const StyledMenuButton = styled(Button)`
  display: flex;
  padding: 0;
  margin: 0;
  color: ${({ theme }) => theme.colors.grayscale.base};
  &.superset-button {
    margin: 0;
  }
  && span {
    margin: 0;
    display: flex;
  }
`;

const StyledSharedSaveButton = styled.div`
  display: flex;
  align-items: center;
  cursor: pointer;
  padding-right: ${({ theme }) => theme.gridUnit}px;
  color: ${({ theme }) => theme.colors.grayscale.base};
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const StyledDropdownMenu = styled.div`
  display: flex;
  flex-direction: column;
  align-items: start;
  background-color: ${({ theme }) => theme.colors.grayscale.light5};
  padding: ${({ theme }) => `${theme.gridUnit}px ${theme.gridUnit * 2}px`};
  gap: ${({ theme }) => theme.gridUnit * 0.5}px;
  box-shadow:
    0 3px 6px -4px rgba(0, 0, 0, 0.12),
    0 6px 16px 0 rgba(0, 0, 0, 0.08),
    0 9px 28px 8px rgba(0, 0, 0, 0.05);
  border-radius: ${({ theme }) => theme.gridUnit}px;
`;

const CustomProductDropdownMenu = ({
  product,
  onClose,
  onEdit,
  onCopy,
  onDelete,
  onShare,
  onUnshare,
  isExternalUser,
}: {
  product: ProductOption;
  onClose: () => void;
  onEdit?: (product: ProductOption) => void;
  onCopy?: (product: ProductOption) => void;
  onDelete?: (product: ProductOption) => void;
  onShare?: (product: ProductOption, type: ShareTypeValue) => void;
  onUnshare?: (product: ProductOption) => void;
  isExternalUser?: boolean;
}) => {
  const isShared =
    !!product.customData?.isShared || !!product.customData?.isSharedInternal;

  return (
    <StyledDropdownMenu>
      <StyledMenuButton
        buttonStyle="link"
        onClick={() => {
          onEdit?.(product);
          onClose();
        }}
      >
        {t('Edit')}
      </StyledMenuButton>
      <StyledMenuButton
        buttonStyle="link"
        onClick={() => {
          onCopy?.(product);
          onClose();
        }}
      >
        {t('Copy')}
      </StyledMenuButton>
      <CustomProductActionLink
        modalType={CustomProductActionType.SHARE}
        onConfirm={(type?: ShareTypeValue) =>
          onShare?.(product, type ?? ShareType.ALL)
        }
        onClick={onClose}
        isExternalUser={isExternalUser}
      >
        {t('Share')}
      </CustomProductActionLink>
      {isShared && (
        <CustomProductActionLink
          modalType={CustomProductActionType.UNSHARE}
          onConfirm={() => onUnshare?.(product)}
          onClick={onClose}
        >
          {t('Unshare')}
        </CustomProductActionLink>
      )}
      <CustomProductActionLink
        modalType={CustomProductActionType.DELETE}
        onConfirm={() => onDelete?.(product)}
        onClick={onClose}
      >
        {t('Delete')}
      </CustomProductActionLink>
    </StyledDropdownMenu>
  );
};

export const CustomProductItem = ({
  product,
  isChecked,
  onToggle,
  formatTitle,
  showMenu,
  author,
  showAuthor,
  searchQuery,
  onEnsureLoaded,
  onEdit,
  onCopy,
  onDelete,
  onShare,
  onUnshare,
  onSharedSave,
  isExternalUser,
}: {
  product: ProductOption;
  isChecked: boolean;
  onToggle: (checked: boolean, product: ProductOption) => void;
  formatTitle: (value: any, options?: any) => any;
  showMenu: boolean;
  author?: string;
  showAuthor?: boolean;
  searchQuery: string;
  onEnsureLoaded: (product: ProductOption) => Promise<ProductOption>;
  onEdit?: (product: ProductOption) => void;
  onCopy?: (product: ProductOption) => void;
  onDelete?: (product: ProductOption) => void;
  onShare?: (product: ProductOption, type: ShareTypeValue) => void;
  onUnshare?: (product: ProductOption) => void;
  onSharedSave?: (product: ProductOption) => void;
  isExternalUser?: boolean;
}) => {
  const theme = useTheme();
  const [menuVisible, setMenuVisible] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const items = product.customData?.items || [];

  const highlightText = (text: string, highlight: string) => {
    if (!highlight) return text;
    const regex = new RegExp(`(${escapeRegExp(highlight)})`, 'gi');
    const lowerHighlight = highlight.toLowerCase();
    return text.split(regex).map((part, index) =>
      part.toLowerCase() === lowerHighlight ? (
        <span key={index} style={{ color: theme.colors.primary.base }}>
          {part}
        </span>
      ) : (
        part
      ),
    );
  };

  const handlePanelChange = async (key: string | string[]) => {
    const expanded = Array.isArray(key) ? key.length > 0 : !!key;
    if (expanded && items.length === 0) {
      setLoadingItems(true);
      try {
        await onEnsureLoaded(product);
      } finally {
        setLoadingItems(false);
      }
    }
  };

  return (
    <ProductItemWrapper>
      <Checkbox
        checked={isChecked}
        onChange={e => onToggle(e.target.checked, product)}
        css={css`
          margin-top: ${theme.gridUnit * 0.5}px;
        `}
      />
      <ProductCollapse ghost onChange={handlePanelChange}>
        <Panel
          key={product.key || product.value}
          header={
            <span style={{ display: 'inline-flex', alignItems: 'center' }}>
              {highlightText(product.title, searchQuery)}
              {showAuthor && author && (
                <AuthorSuffix>{`(${t('BY')} ${author})`}</AuthorSuffix>
              )}
              <SharedStatusIcon product={product} />
            </span>
          }
        >
          {loadingItems ? (
            <NestedItem>{t('Loading...')}</NestedItem>
          ) : items.length > 0 ? (
            items.map((item, index) => (
              <NestedItem key={index}>{formatTitle(item.title)}</NestedItem>
            ))
          ) : (
            <NestedItem>{t('No items')}</NestedItem>
          )}
        </Panel>
      </ProductCollapse>
      {showMenu ? (
        <div
          css={css`
            margin-top: ${theme.gridUnit}px;
            flex-shrink: 0;
          `}
        >
          <Dropdown
            overlay={
              <CustomProductDropdownMenu
                product={product}
                onClose={() => setMenuVisible(false)}
                onEdit={onEdit}
                onCopy={onCopy}
                onDelete={onDelete}
                onShare={onShare}
                onUnshare={onUnshare}
                isExternalUser={isExternalUser}
              />
            }
            trigger={['click']}
            arrow
            visible={menuVisible}
            onVisibleChange={flag => setMenuVisible(flag)}
          />
        </div>
      ) : (
        onSharedSave && (
          <div
            css={css`
              margin-top: ${theme.gridUnit}px;
              flex-shrink: 0;
            `}
          >
            <Tooltip title={t('Save to my custom products')}>
              <StyledSharedSaveButton onClick={() => onSharedSave(product)}>
                <Icons.Save iconSize="l" />
              </StyledSharedSaveButton>
            </Tooltip>
          </div>
        )
      )}
    </ProductItemWrapper>
  );
};

const CustomProductsList = ({
  canEditCustom,
  myCustomProducts,
  commonCustomProducts,
  checkedData,
  setCheckedData,
  selectionInfo,
  formatTitle,
  loading,
  onEnsureLoaded,
  onEdit,
  onCopy,
  onDelete,
  onShare,
  onUnshare,
  onSharedSave,
  isExternalUser,
}: CustomProductsListProps) => {
  const { maxQuantity, selectedDataCount } = selectionInfo;

  const [query, setQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const iconMouseDownRef = useRef(false);

  const matchesSearch = (product: ProductOption) =>
    product.title.toLowerCase().includes(searchQuery.toLowerCase());

  const filteredMyProducts = myCustomProducts.filter(matchesSearch);
  const filteredCommonProducts = commonCustomProducts.filter(matchesSearch);
  const allFilteredProducts = [
    ...filteredMyProducts,
    ...filteredCommonProducts,
  ];

  const myNames = myCustomProducts.map(product => product.title);

  const isCheckedKey = (product: ProductOption) =>
    checkedData.some(item => item.key === product.key);

  const checkedFilteredCount = allFilteredProducts.filter(isCheckedKey).length;
  const allChecked =
    allFilteredProducts.length > 0 &&
    checkedFilteredCount === allFilteredProducts.length;
  const someChecked = checkedFilteredCount > 0 && !allChecked;

  const onSearch = () => setSearchQuery(query);

  const handleKeyDown = () => {
    if (query || searchQuery) onSearch();
  };

  const clearSearch = () => {
    setQuery('');
    setSearchQuery('');
  };

  const handleSearchInputBlur = () => {
    if (iconMouseDownRef.current) return;
    if (searchQuery !== query) setQuery(searchQuery);
  };

  const handleToggle = async (checked: boolean, product: ProductOption) => {
    if (!checked) {
      setCheckedData(prev => prev.filter(item => item.key !== product.key));
      return;
    }
    if (selectedDataCount >= maxQuantity) return;
    const loaded = await onEnsureLoaded(product);
    setCheckedData(prev =>
      prev.some(item => item.key === loaded.key) ? prev : [...prev, loaded],
    );
  };

  const handleSelectAllChange = async (e: CheckboxChangeEvent) => {
    if (!e.target.checked) {
      const filteredKeys = new Set(allFilteredProducts.map(p => p.key));
      setCheckedData(prev => prev.filter(item => !filteredKeys.has(item.key)));
      return;
    }
    const remainingSlots = maxQuantity - selectedDataCount;
    const notChecked = allFilteredProducts.filter(p => !isCheckedKey(p));
    if (remainingSlots <= 0 || notChecked.length === 0) return;
    const loaded = await Promise.all(
      notChecked.slice(0, remainingSlots).map(onEnsureLoaded),
    );
    setCheckedData(prev => {
      const existing = new Set(prev.map(item => item.key));
      return [...prev, ...loaded.filter(item => !existing.has(item.key))];
    });
  };

  if (
    !loading &&
    myCustomProducts.length === 0 &&
    commonCustomProducts.length === 0
  ) {
    return (
      <Container>
        <EmptyMessage>{t('No custom products created yet')}</EmptyMessage>
      </Container>
    );
  }

  return (
    <Container>
      <SearchBar>
        <Checkbox
          onChange={handleSelectAllChange}
          disabled={allFilteredProducts.length === 0}
          checked={allChecked}
          indeterminate={someChecked}
        />
        <SearchCount>
          {checkedFilteredCount}/{allFilteredProducts.length}
        </SearchCount>
        <Search
          allowClear
          value={query}
          onChange={e => setQuery(e.target.value)}
          onPressEnter={() => handleKeyDown()}
          onBlur={() => handleSearchInputBlur()}
          placeholder={t('Search')}
        />
        {query || searchQuery ? (
          <StyledSearchIcon
            iconSize="xl"
            onClick={() => onSearch()}
            onMouseDown={() => {
              iconMouseDownRef.current = true;
            }}
            onMouseUp={() =>
              setTimeout(() => {
                iconMouseDownRef.current = false;
              }, 0)
            }
          />
        ) : (
          <StyledSearchIconDisabled iconSize="xl" />
        )}
        {searchQuery ? (
          <StyledTrashIcon
            iconSize="xl"
            alt="ClearSearch"
            onClick={() => clearSearch()}
            onMouseDown={() => {
              iconMouseDownRef.current = true;
            }}
            onMouseUp={() =>
              setTimeout(() => {
                iconMouseDownRef.current = false;
              }, 0)
            }
          />
        ) : (
          <StyledTrashIconDisabled iconSize="xl" />
        )}
      </SearchBar>
      {allFilteredProducts.length === 0 && searchQuery ? (
        <EmptyMessage>{t('No results found')}</EmptyMessage>
      ) : (
        <SectionCollapse ghost defaultActiveKey={['my', 'common']}>
          <Panel key="my" header={t('My custom products')}>
            {filteredMyProducts.length === 0 ? (
              <EmptyMessage>{t('No custom products')}</EmptyMessage>
            ) : (
              filteredMyProducts.map(product => (
                <CustomProductItem
                  key={product.key || product.value}
                  product={product}
                  isChecked={isCheckedKey(product)}
                  onToggle={handleToggle}
                  formatTitle={formatTitle}
                  showMenu={canEditCustom}
                  searchQuery={searchQuery}
                  onEnsureLoaded={onEnsureLoaded}
                  onEdit={onEdit}
                  onCopy={onCopy}
                  onDelete={onDelete}
                  onShare={onShare}
                  onUnshare={onUnshare}
                  isExternalUser={isExternalUser}
                />
              ))
            )}
          </Panel>
          <Panel key="common" header={t('Common custom products')}>
            {filteredCommonProducts.length === 0 ? (
              <EmptyMessage>{t('No custom products')}</EmptyMessage>
            ) : (
              filteredCommonProducts.map(product => (
                <CustomProductItem
                  key={product.key || product.value}
                  product={product}
                  isChecked={isCheckedKey(product)}
                  onToggle={handleToggle}
                  formatTitle={formatTitle}
                  showMenu={false}
                  author={product.customData?.ownerUsername}
                  showAuthor={myNames.includes(product.title)}
                  searchQuery={searchQuery}
                  onEnsureLoaded={onEnsureLoaded}
                  onSharedSave={canEditCustom ? onSharedSave : undefined}
                />
              ))
            )}
          </Panel>
        </SectionCollapse>
      )}
    </Container>
  );
};

export default CustomProductsList;
