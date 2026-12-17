import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';

interface ConnectionContextValue {
  isConnected: boolean;
  setIsConnected: (value: boolean) => void;
  lastUpdated: Date | null;
  markUpdated: () => void;
  refreshTick: number;
  triggerRefresh: () => void;
  checkConnection: () => Promise<boolean>;
}

const ConnectionContext = createContext<ConnectionContextValue | null>(null);

export function formatTimestamp(date: Date | null): string {
  if (!date) return '—';
  const day = String(date.getDate()).padStart(2, '0');
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${mins}`;
}

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [isConnected, setIsConnected] = useState<boolean>(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(new Date());
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const markUpdated = useCallback(() => {
    setLastUpdated(new Date());
  }, []);

  const checkConnection = useCallback(async (): Promise<boolean> => {
    try {
      await api.getHealth();
      setIsConnected(true);
      setLastUpdated(new Date());
      return true;
    } catch {
      setIsConnected(false);
      return false;
    }
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    checkConnection();
  }, [checkConnection]);

  return (
    <ConnectionContext.Provider
      value={{
        isConnected,
        setIsConnected,
        lastUpdated,
        markUpdated,
        refreshTick,
        triggerRefresh,
        checkConnection,
      }}
    >
      {children}
    </ConnectionContext.Provider>
  );
}

export function useConnection() {
  const ctx = useContext(ConnectionContext);
  if (!ctx) {
    throw new Error('useConnection must be used within ConnectionProvider');
  }
  return ctx;
}
