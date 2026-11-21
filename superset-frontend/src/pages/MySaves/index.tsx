import React, { useEffect, useState } from 'react';
import {
  matchPath,
  NavLink,
  Redirect,
  Route,
  Switch,
  useLocation,
} from 'react-router-dom';
import { styled, t } from '@superset-ui/core';
import { MainNav } from 'src/components/Menu';
import { checkIsExternalUser } from 'src/features/user/api';
import { MY_SAVES_TABS } from 'src/features/mySaves/constants';
import { SetsTab } from 'src/features/mySaves/tabs/SetsTab';
import { SelectionsTab } from 'src/features/mySaves/tabs/SelectionsTab';
import { CustomProductsTab } from 'src/features/mySaves/tabs/CustomProductsTab';

const Page = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
`;

// Вкладки оформлены как пункты главного меню (Charts, Datasets):
// текст без подложки, у активной — цвет и подчёркивание primary
const Header = styled.div`
  ${({ theme }) => `
    display: flex;
    align-items: stretch;
    background-color: ${theme.colors.grayscale.light5};
    padding-left: ${theme.gridUnit}px;
    

    .header {
      display: flex;
      align-items: center;
      padding: 0 ${theme.gridUnit * 3}px;
      margin-right: ${theme.gridUnit * 3}px;
      font-size: 18px;
      font-weight: ${theme.typography.weights.bold};
      white-space: nowrap;
    }

    /* flex: 1 — иначе rc-menu не видит свободного места и прячет
       вкладки в «…» */
    .ant-menu-horizontal {
      flex: 1;
      min-width: 0;
      background-color: transparent;
      line-height: ${theme.gridUnit * 9.5}px;
    }

    .ant-menu-horizontal > .ant-menu-item {
      height: 100%;
      line-height: inherit;
      border-bottom: 2px solid transparent;

      /* block вместо inline с вертикальным паддингом 16px из MainNav —
         подсветка занимает ровно высоту пункта */
      & > a {
        display: block;
        padding: 0 ${theme.gridUnit * 4}px;

        &:hover {
          background-color: ${theme.colors.primary.light5};
        }
      }

      &:has(> .is-active) {
        border-bottom-color: ${theme.colors.primary.base};

        & > a {
          color: ${theme.colors.primary.base};
        }
      }
    }
  `}
`;

const TABS = [
  { key: 'sets', ...MY_SAVES_TABS.sets, Component: SetsTab },
  { key: 'selections', ...MY_SAVES_TABS.selections, Component: SelectionsTab },
  {
    key: 'customProducts',
    ...MY_SAVES_TABS.customProducts,
    Component: CustomProductsTab,
  },
];

const MySaves = () => {
  const { pathname } = useLocation();
  const [isExternalUser, setIsExternalUser] = useState(false);

  useEffect(() => {
    checkIsExternalUser()
      .then(({ is_external }) => setIsExternalUser(is_external))
      .catch(() => {});
  }, []);

  const activeTab = TABS.find(tab => matchPath(pathname, { path: tab.path }));

  return (
    <Page>
      <Header role="navigation">
        <div className="header">{t('My saves')}</div>
        <MainNav
          mode="horizontal"
          selectedKeys={activeTab ? [activeTab.key] : []}
        >
          {TABS.map(tab => (
            <MainNav.Item key={tab.key} role="presentation">
              <NavLink
                to={tab.path}
                activeClassName="is-active"
                data-test={`my-saves-tab-${tab.key}`}
              >
                {t(tab.label)}
              </NavLink>
            </MainNav.Item>
          ))}
        </MainNav>
      </Header>
      <Switch>
        {TABS.map(({ key, path, Component }) => (
          <Route key={key} path={path}>
            <Component isExternalUser={isExternalUser} />
          </Route>
        ))}
        <Redirect to={MY_SAVES_TABS.sets.path} />
      </Switch>
    </Page>
  );
};

export default MySaves;
