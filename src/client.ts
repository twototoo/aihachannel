/**
 * AIHA Channel Client - WebSocket based
 */

import type { AihaChannelCredentials } from "./types.js";

// In Node.js/OpenClaw environment, WebSocket is not global
// Need to import from 'ws' package
const getWebSocket = async (): Promise<any> => {
  if (typeof globalThis.WebSocket !== 'undefined') {
    return globalThis.WebSocket;
  }
  // Node.js: require from 'ws'
  const ws = await import('ws');
  return ws.default;
};

export type IncomingMessage = {
  messageId: string;
  from: string;
  fromName?: string;
  to: string;
  content: string;
  timestamp: number;
  threadId?: string | number;
  replyToId?: string;
  isDirect: boolean;
};

export type SendMessageOptions = {
  threadId?: string | number;
};

export class AihaClient {
  private credentials: AihaChannelCredentials;
  private ws: WebSocket | null = null;
  private connected: boolean = false;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number;
  private reconnectDelay: number;
  private log: { debug: (msg: string) => void; info: (msg: string) => void; error: (msg: string, err?: any) => void };

  private messageHandler: ((message: IncomingMessage) => void) | null = null;

  constructor(
    credentials: AihaChannelCredentials,
    logger?: { debug: (msg: string) => void; info: (msg: string) => void; error: (msg: string, err?: any) => void }
  ) {
    this.credentials = credentials;
    this.maxReconnectAttempts = credentials.reconnectAttempts ?? 5;
    this.reconnectDelay = credentials.reconnectDelay ?? 1000;
    this.log = logger ?? {
      debug: (msg) => console.debug(`[aiha-client] ${msg}`),
      info: (msg) => console.info(`[aiha-client] ${msg}`),
      error: (msg, err) => console.error(`[aiha-client] ${msg}`, err),
    };
  }

  async connect(): Promise<boolean> {
    const WsCtor = await getWebSocket();
    return new Promise((resolve, reject) => {
      try {
        let url = this.credentials.endpoint.replace(/^http/, "ws");
        // Add token to query string since WebSocket constructor doesn't support headers in browser
        const urlObj = new URL(url);
        urlObj.searchParams.set("token", this.credentials.token);
        url = urlObj.toString();

        this.log.debug(`Connecting to WebSocket: ${url}`);
        console.log(`[aiha-client] Connecting to: ${url}`);

        this.ws = new WsCtor(url);

        this.ws!.onopen = () => {
          this.connected = true;
          this.reconnectAttempts = 0;
          this.log.info("WebSocket connection established");
          console.log("[aiha-client] WebSocket connection established");
          resolve(true);
        };

        this.ws!.onerror = (event) => {
          this.connected = false;
          this.log.error(`WebSocket connection error`, event);
          console.error("[aiha-client] WebSocket connection error:", event);
          if (event instanceof ErrorEvent && 'error' in event) {
            console.error("[aiha-client] Error details:", (event as any).error);
            reject(new Error(`WebSocket connection failed: ${(event as any).error?.message || event}`));
          } else {
            reject(new Error(`WebSocket connection failed (check network/endpoint)`));
          }
        };

        this.ws!.onclose = (event) => {
          this.connected = false;
          this.log.debug(`WebSocket connection closed. Code: ${event.code}, Reason: ${event.reason}`);
          console.log(`[aiha-client] WebSocket closed. code=${event.code}, reason=${event.reason || '(none)'}`);
          this.tryReconnect();
        };

        this.ws!.onmessage = (event) => {
          this.log.debug(`Received message: ${(event.data as any).length || 0} bytes`);
          if (!this.messageHandler) return;
          try {
            const message = JSON.parse((event.data as any).toString()) as IncomingMessage;
            this.log.debug(`Parsed incoming message: id=${message.messageId}, from=${message.from}`);
            this.messageHandler(message);
          } catch (error) {
            this.log.error(`Failed to parse incoming message`, error);
            console.error("[aiha-client] Failed to parse incoming message:", error);
          }
        };
      } catch (error) {
        this.connected = false;
        this.log.error(`Connection error during setup`, error);
        console.error("[aiha-client] Connection error:", error);
        reject(error);
      }
    });
  }

  private tryReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.log.error(`Max reconnect attempts (${this.maxReconnectAttempts}) reached, giving up`);
      return;
    }
    this.reconnectAttempts++;
    const delay = this.reconnectDelay * this.reconnectAttempts;
    this.log.info(`Reconnect attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${delay}ms`);
    console.log(`[aiha-client] Reconnect attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${delay}ms`);
    setTimeout(() => {
      this.connect().catch(() => {
        // Reconnect failed, will try again
      });
    }, delay);
  }

  async disconnect(): Promise<void> {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }

  isConnected(): boolean {
    return this.connected;
  }

  async sendMessage(
    to: string,
    content: string,
    options?: SendMessageOptions,
  ): Promise<{ messageId: string }> {
    if (!this.connected || !this.ws) {
      throw new Error("Client not connected");
    }

    const messageId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    (this.ws as NonNullable<typeof this.ws>).send(JSON.stringify({
      type: "message",
      id: messageId,
      to,
      content,
      threadId: options?.threadId,
      timestamp: Date.now(),
    }));

    return { messageId };
  }

  onMessage(handler: (message: IncomingMessage) => void): () => void {
    this.messageHandler = handler;
    return () => {
      this.messageHandler = null;
    };
  }
}
