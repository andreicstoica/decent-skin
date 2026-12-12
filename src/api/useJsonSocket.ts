import { useCallback, useEffect, useRef, useState } from "react";
import { wsUrl } from "./gateway";

type SocketState = "connecting" | "open" | "closed";

/** Reconnect only after closure; gaps in telemetry are normal during sleep. */
export function useJsonChannel<T>(path: string, onFrame: (frame: T) => void, onConnection?: (open: boolean) => void) {
  const [state, setState] = useState<SocketState>("connecting");
  const handler = useRef(onFrame);
  const connection = useRef(onConnection);
  const active = useRef<WebSocket | null>(null);
  useEffect(() => { handler.current = onFrame; connection.current = onConnection; });

  useEffect(() => {
    let retryTimer: number | undefined;
    let attempt = 0;
    let disposed = false;
    const connect = () => {
      if (disposed) return;
      setState("connecting");
      const socket = new WebSocket(wsUrl(path));
      active.current = socket;
      socket.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setState("open");
        connection.current?.(true);
      };
      socket.onmessage = (event) => {
        if (disposed) return;
        try { handler.current(JSON.parse(event.data) as T); } catch { /* Ignore malformed frames. */ }
      };
      socket.onclose = () => {
        if (disposed) return;
        active.current = null;
        setState("closed");
        connection.current?.(false);
        retryTimer = window.setTimeout(connect, Math.min(1000 * 2 ** attempt++, 15000));
      };
      socket.onerror = () => socket.close();
    };
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(retryTimer);
      active.current?.close();
      active.current = null;
    };
  }, [path]);

  const send = useCallback((frame: unknown) => {
    const socket = active.current;
    if (!socket || socket.readyState !== 1) return false;
    try { socket.send(JSON.stringify(frame)); return true; } catch { return false; }
  }, []);
  return { state, send };
}

export function useJsonSocket<T>(path: string, onFrame: (frame: T) => void) {
  return useJsonChannel(path, onFrame).state;
}
