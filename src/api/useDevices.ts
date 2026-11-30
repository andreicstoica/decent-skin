import { useState } from "react";
import { useJsonSocket } from "./useJsonSocket";

/**
 * The /ws/v1/devices stream is the only surface that carries Decaid's
 * structured connection errors. It pushes a snapshot of the device list plus a
 * `connectionStatus` whose `error` is non-null while a BLE operation (connect,
 * scan, profile upload) has failed.
 */

export interface DeviceConnectionError {
  kind?: string;
  severity?: string;
  timestamp?: string;
  deviceId?: string;
  deviceName?: string;
  message?: string;
  suggestion?: string;
  details?: Record<string, unknown>;
}

interface ConnectionStatus {
  error?: DeviceConnectionError | null;
}

export interface DevicesFrame {
  devices?: unknown;
  connectionStatus?: ConnectionStatus | null;
}

export function connectionErrorFromFrame(frame: unknown): DeviceConnectionError | null {
  if (frame === null || typeof frame !== "object") return null;
  const status = (frame as DevicesFrame).connectionStatus;
  if (status === null || typeof status !== "object") return null;
  const error = status.error;
  if (error === null || typeof error !== "object") return null;
  return error as DeviceConnectionError;
}

export function formatDeviceError(error: DeviceConnectionError | null | undefined): string | null {
  if (error === null || error === undefined) return null;
  const parts = [error.message, error.suggestion]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .map((part) => part.trim());
  return parts.length ? parts.join(" ") : null;
}

export function useDeviceConnectionError(): DeviceConnectionError | null {
  const [error, setError] = useState<DeviceConnectionError | null>(null);
  useJsonSocket<DevicesFrame>("/devices", (frame) => {
    setError(connectionErrorFromFrame(frame));
  });
  return error;
}
