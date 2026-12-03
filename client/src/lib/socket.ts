import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { PublicState } from '@shared/types';
import { apiRequest } from './api';

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io({
      autoConnect: true,
      reconnection: true,
    });
  }
  return socketInstance;
}

export function useSocketConnected(): boolean {
  const [connected, setConnected] = useState<boolean>(() => getSocket().connected);

  useEffect(() => {
    const socket = getSocket();
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setConnected(socket.connected);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  return connected;
}

export function usePublicState(): { state: PublicState | null; error: string } {
  const [state, setState] = useState<PublicState | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    apiRequest<PublicState>('/api/state')
      .then((data) => {
        if (active) {
          setState(data);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError((err as Error).message || 'Unable to load dashboard');
      });

    const socket = getSocket();
    const handleUpdate = (next: PublicState) => {
      if (active) {
        setState(next);
        setError('');
      }
    };

    socket.on('state:update', handleUpdate);
    return () => {
      active = false;
      socket.off('state:update', handleUpdate);
    };
  }, []);

  return { state, error };
}
