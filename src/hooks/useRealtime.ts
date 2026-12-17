import {useEffect, useRef, useState} from 'react';
import {getAuthToken} from '../lib/api.ts';

export interface IncomingRealtimeMessage {
  event: string;
  restaurantId: string;
  data?: Record<string, unknown>;
  timestamp: string;
}

export function useRealtime(
  restaurantId: string | null,
  onEvent: (msg: IncomingRealtimeMessage) => void
): {wsConnected: boolean} {
  const [wsConnected, setWsConnected] = useState(false);
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    if (!restaurantId) {
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getAuthToken();
      const params = new URLSearchParams({restaurantId});
      if (token) params.set('token', token);

      ws = new WebSocket(`${proto}//${window.location.host}/ws?${params.toString()}`);

      ws.onopen = () => {
        if (cancelled) return;
        const wasReconnect = attempt > 0;
        attempt = 0;
        setWsConnected(true);
        if (wasReconnect) {
          callbackRef.current({
            event: 'reconnected',
            restaurantId,
            timestamp: new Date().toISOString(),
          });
        }
      };

      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as IncomingRealtimeMessage;
          if (parsed.event && parsed.event !== 'connected') {
            callbackRef.current(parsed);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        attempt += 1;
        const delay = Math.min(8000, 1000 * Math.pow(1.5, Math.min(attempt, 5)));
        retryTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [restaurantId]);

  return {wsConnected};
}
