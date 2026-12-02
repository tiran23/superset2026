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
    sdesc_ru: string | null;
  }>;
  dashboards: Array<{
    id: number;
    facts: string[];
  }>;
}

export interface UseDashboardFactsResult {
  data: DashboardFactsIndex | null;
  loading: boolean;
  error: boolean;
}

export function useDashboardFacts(
  ordersInfo?: OrdersInfo,
  enabled = true,
): UseDashboardFactsResult {
  const [data, setData] = useState<DashboardFactsIndex | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);
  const isOrdersLoaded = ordersInfo?.isOrdersLoaded;
  const selectedOrderId = ordersInfo?.selectedOrderId;

  useEffect(() => {
    setData(null);
    setError(false);

    if (!enabled || isOrdersLoaded === false || !selectedOrderId) {
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);

    const fetchData = async () => {
      try {
        const url = `/api/v1/books/dashboard_facts/?q=${rison.encode({
          order_id: selectedOrderId,
        })}`;

        const response = await SupersetClient.get({
          endpoint: url,
        });
        if (!cancelled) {
          setData(response.json?.result ?? null);
        }
      } catch {
        if (!cancelled) {
          setData(null);
          setError(true);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [enabled, isOrdersLoaded, selectedOrderId]);

  return { data, loading, error };
}
