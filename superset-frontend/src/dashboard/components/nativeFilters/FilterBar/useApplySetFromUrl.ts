import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { useHistory } from 'react-router-dom';
import { message } from 'antd';
import { t } from '@superset-ui/core';
import { URL_PARAMS } from 'src/constants';
import { RootState } from 'src/dashboard/types';
import { SliceKey } from 'src/dashboard/reducers/ordersSlice';
import {
  fetchUserCompanyOptions,
  fetchUserOrderOptions,
} from 'src/features/user/api';
import { OptionType } from 'src/features/user/types';
import {
  OrdersDispatch,
  persistOrdersEntity,
  selectOrdersEntity,
} from 'src/features/home/utils/hooks';
import { getUrlParam } from 'src/utils/urlUtils';
import { isUserAdmin } from 'src/dashboard/util/permissionUtils';
import { getSet } from '../SelectorsBar/SelectorsSet/api/selectorsSetApi';
import { StorageSelectorData } from './types';
import { writeSelectorsSnapshot } from './utils';

// Наборы, сохранённые до переключателя Others, поля не содержат — как и при
// применении набора на дашборде, это значит «включено». Иначе
// writeSelectorsSnapshot оставит значение из прежнего снимка дашборда
const withOthersEnabled = (
  value: StorageSelectorData,
): StorageSelectorData => ({
  ...value,
  customizeOptions: {
    ...value.customizeOptions,
    othersEnabled: value.customizeOptions?.othersEnabled !== false,
  },
});

/**
 * Применяет набор из ссылки `?apply_set=<id>` («Мои сохранения»): выбирает
 * ордер и компанию набора и сохраняет его значения снимком селекторов
 * дашборда — как выбор в шапке и «Применить». Дальше загрузчик селекторов
 * поднимает снимок штатно, со своими проверками доступности значений.
 *
 * isPending держит загрузку селекторов, пока набор не применён: иначе они
 * успеют загрузиться со старым ордером
 */
export function useApplySetFromUrl() {
  const dispatch = useDispatch<OrdersDispatch>();
  const history = useHistory();
  const store = useStore<RootState>();
  const dashboardId = useSelector<RootState, number | undefined>(
    ({ dashboardInfo }) => dashboardInfo?.id,
  );
  const userId = useSelector<RootState, number | undefined>(
    ({ user }) => user?.userId,
  );
  const isAdmin = useSelector<RootState, boolean>(({ user }) =>
    isUserAdmin(user),
  );

  // Параметр читаем один раз — после применения он из адреса убирается
  const [setId] = useState(() => getUrlParam(URL_PARAMS.applySet));
  const [isPending, setIsPending] = useState(Boolean(setId));
  const isSetLoadRef = useRef(false);

  const removeParamFromUrl = () => {
    const params = new URLSearchParams(history.location.search);
    params.delete(URL_PARAMS.applySet.name);
    const search = params.toString();
    history.replace({
      ...history.location,
      search: search && `?${search}`,
    });
  };

  useEffect(() => {
    if (!setId) return undefined;
    // Пользователь приходит с bootstrap-данными и потом не появится: без него
    // снимок не записать, а селекторы иначе ждали бы набор вечно
    if (!userId) {
      removeParamFromUrl();
      setIsPending(false);
      return undefined;
    }
    if (!dashboardId) return undefined;
    let isActual = true;

    const applyEntity = (
      key: SliceKey,
      option: OptionType,
      current: OptionType | null,
    ) => {
      if (current?.id === option.id) {
        // Уже выбран — только запоминаем, выборки шапки не сбрасываем
        persistOrdersEntity(key, option);
      } else {
        selectOrdersEntity(dispatch, key, option);
      }
    };

    const apply = async () => {
      const set = await getSet(setId);
      if (set.dashboard_id !== dashboardId) {
        message.warning(t('The set belongs to another dashboard'), 5);
        return;
      }
      // Админ открывает дашборд в любом ордере, даже вне книг и глав (NIQ-1182)
      const [companies, orders] = await Promise.all([
        fetchUserCompanyOptions(),
        fetchUserOrderOptions({
          companyId: set.company_id,
          dashboardId: isAdmin ? undefined : dashboardId,
        }),
      ]);
      const company = companies.find(option => option.id === set.company_id);
      if (!company) {
        message.warning(t('You have no access to the company of this set'), 5);
        return;
      }
      const order = orders.find(option => option.id === set.order_id);
      if (!order) {
        message.warning(t('You have no access to the order of this set'), 5);
        return;
      }
      await writeSelectorsSnapshot(
        withOthersEnabled(set.selectors_value),
        userId,
        dashboardId,
        order.id,
        company.id,
      );
      if (!isActual) return;
      const { orders: current } = store.getState();
      // Компанию раньше ордера: ордера грузятся по выбранной компании
      applyEntity('companies', company, current.companies.selectedValue);
      applyEntity('orders', order, current.orders.selectedValue);
      isSetLoadRef.current = true;
    };

    apply()
      .catch(err => {
        // getSet пробрасывает текст бэка (нет доступа, набор удалён)
        const reason = err instanceof Error ? err.message : '';
        message.warning(
          reason
            ? `${t('Failed to apply set')}: ${t(reason)}`
            : t('Failed to apply set'),
          5,
        );
      })
      .finally(() => {
        removeParamFromUrl();
        if (isActual) setIsPending(false);
      });

    return () => {
      isActual = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setId, dashboardId, userId]);

  // Первая загрузка после применения — та, что поднимает набор
  const consumeSetLoad = useCallback(() => {
    const isSetLoad = isSetLoadRef.current;
    isSetLoadRef.current = false;
    return isSetLoad;
  }, []);

  return { isPending, consumeSetLoad };
}
