import { useEffect, useState } from 'react';
import { SupersetClient } from '@superset-ui/core';
import rison from 'rison';
import { BooksTreeData } from './DashboardTreeView';
import { OrdersInfo } from '../../types/Orders';

interface UseBooksTreeResult {
  data: BooksTreeData | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useBooksTree(ordersInfo?: OrdersInfo): UseBooksTreeResult {
  const [data, setData] = useState<BooksTreeData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    if (ordersInfo && !ordersInfo.isOrdersLoaded) {
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const queryParams: Record<string, any> = {};
      
      if (ordersInfo?.selectedOrderId) {
        queryParams.order_id = ordersInfo.selectedOrderId;
      }
      
      const url = `/api/v1/books/tree/${
        Object.keys(queryParams).length > 0 
          ? `?q=${rison.encode(queryParams)}` 
          : ''
      }`;
      
      const response = await SupersetClient.get({
        endpoint: url,
      });
      setData(response.json.result);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch books tree');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [ordersInfo]);

  return {
    data,
    loading,
    error,
    refetch: fetchData,
  };
}

export function useDashboardsOutsideBooks(enabled: boolean = true, ordersInfo?: OrdersInfo): {
  data: any[] | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
} {
  const [data, setData] = useState<any[] | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    if (!enabled) return;
    
    if (ordersInfo && !ordersInfo.isOrdersLoaded) {
      return;
    }
    
    setLoading(true);
    setError(null);
    try {
      const queryParams: Record<string, any> = {};
      
      if (ordersInfo?.selectedOrderId) {
        queryParams.order_id = ordersInfo.selectedOrderId;
      }
      
      const url = `/api/v1/books/dashboards_outside_books/${
        Object.keys(queryParams).length > 0 
          ? `?q=${rison.encode(queryParams)}` 
          : ''
      }`;
      
      const response = await SupersetClient.get({
        endpoint: url,
      });
      setData(response.json.result);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch dashboards outside books');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (enabled) {
      fetchData();
    }
  }, [enabled, ordersInfo]);

  return {
    data,
    loading,
    error,
    refetch: fetchData,
  };
}

export interface DashboardFactsIndex {
  facts: Array<{
    ext_code: string;
    sdesc_ru: string;
  }>;
  dashboards: Array<{
    id: number;
    facts: string[];
  }>;
}

export function useDashboardFacts(
  ordersInfo?: OrdersInfo,
): DashboardFactsIndex | null {
  const [data, setData] = useState<DashboardFactsIndex | null>(null);

  useEffect(() => {
    setData(null);

    if (ordersInfo && !ordersInfo.isOrdersLoaded) {
      return undefined;
    }

    let cancelled = false;

    const fetchData = async () => {
      try {
        const queryParams: Record<string, any> = {};

        if (ordersInfo?.selectedOrderId) {
          queryParams.order_id = ordersInfo.selectedOrderId;
        }

        const url = `/api/v1/books/dashboard_facts/${
          Object.keys(queryParams).length > 0
            ? `?q=${rison.encode(queryParams)}`
            : ''
        }`;

        const response = await SupersetClient.get({
          endpoint: url,
        });
        if (!cancelled) {
          setData(response.json.result ?? null);
        }
      } catch {
        if (!cancelled) {
          setData(null);
        }
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [ordersInfo]);

  return data;
}

