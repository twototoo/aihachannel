/**
 * Type definitions for AIHA Channel
 */

import type { ChannelAccountSnapshot } from "openclaw/plugin-sdk";

export type AihaChannelCredentials = {
  token: string;
  endpoint: string;
  reconnectAttempts?: number;
  reconnectDelay?: number;
};

export type AihaAccountState = {
  connected: boolean;
  lastConnectedAt?: number;
  lastError?: string;
};

export type AihachannelConfig = {
  token?: string;
  endpoint?: string;
  enabled?: boolean;
  reconnectAttempts?: number;
  reconnectDelay?: number;
};

export type AihaAccountSnapshot = ChannelAccountSnapshot & {
  connected: boolean;
  endpoint: string;
};
