import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { BellOutlined, CloseOutlined } from '@ant-design/icons';
import { styled, t } from '@superset-ui/core';
import { Link } from 'react-router-dom';
import Popover from 'src/components/Popover';
import { MY_ORDERS_PATH, NOTIFICATIONS_POLL_INTERVAL_MS } from '../constants';
import { fetchNotificationStatus } from '../notificationsSlice';
import { NON_PRIORITY } from '../types';
import type { NotificationGroup, NotificationsState } from '../types';
import { isGroupVisible, unreadTotal, updatedOrdersText } from '../utils';

const BellButton = styled.button`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  // height: 32px;
  margin-left: 4px;
  margin-right: 10px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  font-size: 16px;
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const Badge = styled.span<{ group: NotificationGroup }>`
  position: absolute;
  top: 10px;
  right: 4px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ theme, group }) =>
    group === 'priority'
      ? theme.colors.alert.base
      : theme.colors.grayscale.light1};
`;

const Panel = styled.div`
  width: 280px;
  margin-right: 20px;
`;

const GroupLink = styled(Link)`
  display: block;
  color: inherit;
  text-decoration: none;

  & + & {
    border-top: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
  }

  &:hover,
  &:focus,
  &:active {
    color: inherit;
    text-decoration: none;
  }
`;

const Row = styled.div`
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 4px;
`;

const Dot = styled.span<{ group: NotificationGroup }>`
  width: 8px;
  height: 8px;
  margin-top: 6px;
  border-radius: 50%;
  flex: none;
  background: ${({ theme, group }) =>
    group === 'priority'
      ? theme.colors.alert.base
      : theme.colors.grayscale.light1};
`;

const RowButton = styled.span`
  flex: 1;
  padding: 0;
  border: none;
  background: transparent;
  text-align: left;
  color: ${({ theme }) => theme.colors.grayscale.dark2};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const CloseButton = styled.button`
  border: none;
  background: transparent;
  padding: 0;
  color: ${({ theme }) => theme.colors.grayscale.base};
  cursor: pointer;
  position: absolute;
  top: 15px;
  right: 10px;
`;

const EmptyText = styled.div`
  padding: 8px 4px;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
`;

type Root = { notifications?: NotificationsState };

const GROUPS: NotificationGroup[] = ['priority', NON_PRIORITY];

export function NotificationsBell() {
  const dispatch = useDispatch();
  const notifications = useSelector((state: Root) => state.notifications);
  const [open, setOpen] = useState(false);
  const ready = Boolean(notifications?.orders);

  useEffect(() => {
    if (!ready) return undefined;
    const poll = () => {
      dispatch(fetchNotificationStatus({ notify: false }));
    };
    poll();
    const timer = window.setInterval(poll, NOTIFICATIONS_POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [dispatch, ready]);

  if (!notifications?.orders) {
    return null;
  }

  const { unread } = notifications.orders.current_status;
  const visibleGroups = GROUPS.filter(group =>
    isGroupVisible(group, unread, notifications.dismissedUnread),
  );

  const openOrders = () => {
    setOpen(false);
    // Полный переход и из SPA, и из standalone-шапки: во втором случае
    // клиентский роутер страницу не откроет.
    // window.location.assign(MY_ORDERS_PATH);
  };

  return (
    <>
      <Popover
        trigger="click"
        placement="bottomRight"
        visible={open}
        onVisibleChange={setOpen}
        content={
          <Panel data-test="notifications-popover">
            {visibleGroups.length === 0 && (
              <EmptyText>{t('No new notifications')}</EmptyText>
            )}
            {visibleGroups.map(group => (
              <GroupLink key={group} to={MY_ORDERS_PATH} onClick={openOrders}>
                <Row>
                  <Dot group={group} />
                  <RowButton>
                    {updatedOrdersText(group, unread[group])}
                  </RowButton>
                </Row>
              </GroupLink>
            ))}
            <CloseButton
              type="button"
              aria-label={t('Close')}
              onClick={() => setOpen(false)}
            >
              <CloseOutlined />
            </CloseButton>
          </Panel>
        }
      >
        <BellButton
          type="button"
          data-test="notifications-bell"
          aria-label={t('My orders')}
        >
          <BellOutlined />
          {unreadTotal(unread) > 0 && (
            <Badge group={unread.priority ? 'priority' : NON_PRIORITY} />
          )}
        </BellButton>
      </Popover>
    </>
  );
}
