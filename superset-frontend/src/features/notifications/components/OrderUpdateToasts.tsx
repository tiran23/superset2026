import React, { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { styled } from '@superset-ui/core';
import { dismissNotificationToast } from '../notificationsSlice';
import type { NotificationsState } from '../types';
import { NOTIFICATION_TOAST_DURATION_MS } from '../constants';
import { updatedOrdersText } from '../utils';

const Stack = styled.div`
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2000;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
`;

const Card = styled.div`
  min-width: 280px;
  max-width: 360px;
  padding: 14px 16px;
  background: ${({ theme }) => theme.colors.grayscale.light5};
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  box-shadow: 0 8px 24px ${({ theme }) => theme.colors.grayscale.light2};
  color: ${({ theme }) => theme.colors.grayscale.dark2};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
`;

type Root = { notifications?: NotificationsState };

export function OrderUpdateToasts() {
  const dispatch = useDispatch();
  const toasts = useSelector(
    (state: Root) => state.notifications?.toasts ?? [],
  );

  useEffect(() => {
    if (!toasts.length) return undefined;
    const timers = toasts.map(toast =>
      window.setTimeout(
        () => dispatch(dismissNotificationToast(toast.id)),
        NOTIFICATION_TOAST_DURATION_MS,
      ),
    );
    return () => timers.forEach(timer => window.clearTimeout(timer));
  }, [dispatch, toasts]);

  if (!toasts.length) return null;

  return (
    <Stack>
      {toasts.map(toast => (
        <Card key={toast.id} data-test={`order-update-toast-${toast.group}`}>
          {updatedOrdersText(toast.group, toast.count)}
        </Card>
      ))}
    </Stack>
  );
}
