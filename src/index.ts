/**
 * Aihachannel - Custom message channel plugin for OpenClaw
 * WebSocket-based for both send and receive
 */

import {
  buildChannelConfigSchema,
  emptyPluginConfigSchema,
  getChatChannelMeta,
  type ChannelPlugin,
  type ChannelOutboundAdapter,
  type ChannelMessagingAdapter,
  type ChannelStatusAdapter,
  type OpenClawConfig,
  type ChannelConfigSchema,
} from "openclaw/plugin-sdk";

import { AihaClient, type IncomingMessage } from "./client.js";
import type { AihachannelConfig } from "./types.js";

// Channel ID
const CHANNEL_ID = "aiha" as const;

// Helper: strip channel target prefix
function stripChannelTargetPrefix(raw: string, ...providers: string[]): string {
  const trimmed = raw.trim();
  for (const provider of providers) {
    const prefix = `${provider.toLowerCase()}:`;
    if (trimmed.toLowerCase().startsWith(prefix)) {
      return trimmed.slice(prefix.length).trim();
    }
  }
  return trimmed;
}

// Define plugin entry
function defineChannelPluginEntry<T extends ChannelPlugin>({
  id,
  name,
  description,
  plugin,
  configSchema,
}: {
  id: string;
  name: string;
  description: string;
  plugin: T;
  configSchema?: ChannelConfigSchema;
}) {
  const finalConfigSchema = configSchema || { schema: {} };
  return {
    id,
    name,
    description,
    configSchema: finalConfigSchema,
    register(api: any) {
      api.registerChannel({ plugin });
    },
  };
}

// Create base plugin structure
function createChannelPluginBase<T>({
  id,
  meta,
  capabilities,
  gatewayMethods,
  setup,
  reload,
}: any) {
  return {
    id,
    meta: {
      ...getChatChannelMeta(id),
      ...meta,
    },
    capabilities,
    gatewayMethods,
    setup,
    reload,
  };
}

/**
 * Complete channel plugin
 */
export const plugin: ChannelPlugin<AihachannelConfig> = {
  ...createChannelPluginBase({
    id: CHANNEL_ID,
    meta: {
      label: "AIHA Channel",
      selectionLabel: "AIHA",
      blurb: "Custom AIHA message channel integration (WebSocket)",
      docsPath: "docs/SETUP.md",
      docsLabel: "Setup Guide",
    },
    capabilities: {
      chatTypes: ["direct", "group", "channel"],
      threads: true,
      media: true,
      reply: true,
      reactions: false,
      edit: false,
      polls: false,
    },
    gatewayMethods: [], // No HTTP gateway needed - all WebSocket
    setup: async (ctx: any) => {
      const { log } = ctx;
      log.info("[aiha] Initializing channel plugin...");
      // Initialize clients map
      (plugin as any)._clients = new Map();

      log.info("[aiha] ✅ Channel plugin initialized");

      // Return cleanup function
      return async () => {
        log.info("[aiha] Cleaning up channel plugin...");
        const clients = (plugin as any)._clients as Map<string, AihaClient>;
        for (const [_, client] of clients) {
          await client.disconnect();
        }
        clients.clear();
        log.info("[aiha] ✅ Channel plugin cleaned up");
      };
    },
    reload: {
      configPrefixes: [`channels.${CHANNEL_ID}`],
    },
  }),

  // Configuration
  config: {
    resolveAccount: (cfg: OpenClawConfig, accountId?: string | null | undefined): any => {
      if (!accountId) return null;
      const channels = (cfg as any).channels;
      const channelCfg = channels?.[CHANNEL_ID];
      if (!channelCfg) return null;
      const account = channelCfg.accounts?.[accountId];
      if (!account) return null;
      return {
        ...account,
        enabled: account.enabled ?? true,
      } as AihachannelConfig;
    },
    listAccountIds: (cfg: OpenClawConfig): string[] => {
      const channels = (cfg as any).channels;
      const channelCfg = channels?.[CHANNEL_ID];
      if (!channelCfg || !channelCfg.accounts) return [];
      return Object.keys(channelCfg.accounts);
    },
  } as any,

  configSchema: {
    schema: {
      token: { type: "string", required: true },
      endpoint: { type: "string", required: true },
      enabled: { type: "boolean", default: true },
      reconnectAttempts: { type: "number", default: 5 },
      reconnectDelay: { type: "number", default: 1000 },
    },
    uiHints: {
      token: {
        label: "Authentication Token",
        help: "Your AIHA WebSocket authentication token",
        sensitive: true,
      },
      endpoint: {
        label: "WebSocket Endpoint",
        help: "ws:// or wss:// endpoint for your AIHA service",
        placeholder: "wss://your-aiha-service.com/stream",
      },
      reconnectAttempts: {
        label: "Reconnect Attempts",
        help: "Maximum number of reconnection attempts on disconnect",
        advanced: true,
      },
    },
  } as ChannelConfigSchema,

  gateway: {
    startAccount: async (ctx: any) => {
      const { accountId, account, log, cfg, channelRuntime } = ctx;
      log.info(`[aiha] Starting account ${accountId}...`);

      if (!account.token || !account.endpoint) {
        log.error(`[aiha] account ${accountId}: missing token or endpoint`);
        throw new Error("Token and endpoint are required");
      }

      log.debug(`[aiha] Creating client for ${accountId} with endpoint: ${account.endpoint}`);

      const client = new AihaClient({
        token: account.token,
        endpoint: account.endpoint,
        reconnectAttempts: account.reconnectAttempts,
        reconnectDelay: account.reconnectDelay,
      }, {
        debug: (msg) => log.debug(`[aiha-client] ${msg}`),
        info: (msg) => log.info(`[aiha-client] ${msg}`),
        error: (msg, err) => log.error(`[aiha-client] ${msg}`, err),
      });

      // Register incoming message handler
      client.onMessage(async (message: IncomingMessage) => {
        log.info(`[aiha] Received message from ${message.from} (id: ${message.messageId}) via WebSocket: ${message.content.length} chars`);
        log.debug(`[aiha] Message content: ${message.content.slice(0, 200)}${message.content.length > 200 ? '...' : ''}`);

        const chatType = message.isDirect ? "direct" : "group";
        const kind = chatType === "direct" ? "direct" : "group";
        const peerId = message.from;

        log.debug(`[aiha] Resolve agent route for peer=${peerId} kind=${kind}`);

        // Resolve agent route
        const route = channelRuntime.routing.resolveAgentRoute({
          cfg,
          channel: CHANNEL_ID,
          accountId,
          peer: { kind, id: peerId },
        });

        log.debug(`[aiha] Resolved route: sessionKey=${route.sessionKey}, agentId=${route.agentId ?? '(none)'}`);

        // Build inbound context payload following OpenClaw convention (from DingTalk example)
        const sessionKey = route.sessionKey;
        const baseContext: Record<string, unknown> = {
          Body: message.content,
          RawBody: message.content,
          CommandBody: message.content,
          From: `aiha:${message.from}`,
          To: `aiha:${peerId}`,
          SessionKey: sessionKey,
          AccountId: accountId,
          ChatType: chatType,
          ConversationLabel: message.fromName || message.from,
          SenderId: message.from,
          SenderName: message.fromName,
          Provider: CHANNEL_ID,
          Surface: CHANNEL_ID,
          MessageSid: message.messageId,
          Timestamp: message.timestamp,
          OriginatingChannel: CHANNEL_ID,
          OriginatingTo: `aiha:${peerId}`,
          CommandAuthorized: true,
        };

        // Finalize inbound context
        const ctxPayload = channelRuntime.reply.finalizeInboundContext(baseContext);
        log.debug(`[aiha] Inbound context finalized, starting dispatch`);

        // Create dispatcher options matching OpenClaw expected structure
        // deliver is required, and we also provide typingCallbacks for streaming
        const fullReply = { text: '' };
        const dispatcherOptions = {
          deliver: async (payload: { text?: string }) => {
            // For non-streaming delivery, just send as full message
            const replyText = payload.text ?? '';
            if (!replyText) {
              log.debug(`[aiha] Empty reply, nothing to send`);
              return;
            }
            log.info(`[aiha] Sending full reply to ${message.from} via WebSocket: ${replyText.length} chars`);
            // Send full reply in one message
            try {
              await client.sendMessage(message.from, replyText, {
                threadId: message.threadId,
              });
              log.info(`[aiha] Full reply sent successfully to ${message.from}`);
            } catch (err) {
              log.error(`[aiha] Failed to send full reply to ${message.from}: ${String(err)}`);
              console.error('[aiha] Reply send error:', err);
            }
          },
          typingCallbacks: {
            // Start of stream - send stream_start
            onStart: () => {
              log.debug(`[aiha] Starting streaming reply to ${message.from}`);
              try {
                (client as any).ws?.send(JSON.stringify({
                  type: "stream_start",
                  to: message.from,
                  threadId: message.threadId,
                  timestamp: Date.now(),
                }));
              } catch (err) {
                log.error(`[aiha] Failed to send stream_start: ${String(err)}`);
              }
            },
            // Each chunk - send stream_chunk
            onChunk: (chunk: { text: string }) => {
              if (!chunk.text) return;
              log.debug(`[aiha] Sending stream chunk to ${message.from}: ${chunk.text.length} chars`);
              try {
                (client as any).ws?.send(JSON.stringify({
                  type: "stream_chunk",
                  to: message.from,
                  content: chunk.text,
                  threadId: message.threadId,
                  timestamp: Date.now(),
                }));
              } catch (err) {
                log.error(`[aiha] Failed to send stream_chunk: ${String(err)}`);
              }
            },
            // End of stream - send stream_end
            onFinish: (final: { fullText: string }) => {
              log.info(`[aiha] Finished streaming reply to ${message.from}: ${final.fullText.length} chars total`);
              try {
                (client as any).ws?.send(JSON.stringify({
                  type: "stream_end",
                  to: message.from,
                  threadId: message.threadId,
                  timestamp: Date.now(),
                }));
              } catch (err) {
                log.error(`[aiha] Failed to send stream_end: ${String(err)}`);
              }
            },
          },
          onError: (err: unknown) => {
            log.error(`[aiha] Reply processing failed: ${String(err)}`);
            console.error('[aiha] Reply processing error:', err);
            try {
              (client as any).ws?.send(JSON.stringify({
                type: "error",
                to: message.from,
                error: String(err),
                threadId: message.threadId,
                timestamp: Date.now(),
              }));
            } catch (_) {}
          },
        };

        log.debug(`[aiha] Dispatching message to OpenClaw...`);

        // Dispatch through buffered block dispatcher with correct parameter structure
        try {
          await channelRuntime.reply.dispatchReplyWithBufferedBlockDispatcher({
            ctx: ctxPayload,
            cfg: cfg,
            dispatcherOptions,
            replyOptions: {},
          });
          log.info(`[aiha] Message ${message.messageId} dispatched to OpenClaw successfully`);
        } catch (dispatchErr) {
          log.error(`[aiha] Dispatch failed for message ${message.messageId}: ${String(dispatchErr)}`);
          console.error('[aiha] Dispatch error:', dispatchErr);
        }
      });

      log.debug(`[aiha] Connecting to ${account.endpoint}...`);
      await client.connect();

      // Store client for outbound access
      const clients = (plugin as any)._clients || new Map();
      clients.set(accountId, client);
      (plugin as any)._clients = clients;

      log.info(`[aiha] ✅ WebSocket client connected for account ${accountId}`);

      // Return a promise that stays pending until abortSignal aborts
      // OpenClaw treats resolution of startAccount as "channel exited" and triggers auto-restart
      return new Promise<void>((resolve) => {
        const stopHandler = () => {
          log.info(`[aiha][${accountId}] Stopping account...`);
          client.disconnect();
          clients.delete(accountId);
          resolve();
        };

        if (ctx.abortSignal) {
          ctx.abortSignal.addEventListener('abort', stopHandler);
        }
      });
    },

    stopAccount: async (ctx: any) => {
      const { accountId, log } = ctx;
      log.info(`[aiha] Stopping account ${accountId}...`);
      const clients = (plugin as any)._clients as Map<string, AihaClient> | undefined;
      if (clients) {
        const client = clients.get(accountId);
        if (client) {
          await client.disconnect();
          clients.delete(accountId);
          log.info(`[aiha] ✅ Client disconnected for account ${accountId}`);
        } else {
          log.debug(`[aiha] No client found for account ${accountId} (already stopped)`);
        }
      }
    },
  },

  // Outbound messaging - send text messages via WebSocket
  outbound: {
    deliveryMode: "direct",
    sendText: async (ctx: any): Promise<any> => {
      const accountId = ctx.accountId;
      if (!accountId) {
        throw new Error("[aiha] No account ID provided for outbound send");
      }

      const clients = (plugin as any)._clients as Map<string, AihaClient>;
      const client = clients.get(accountId);

      if (!client || !client.isConnected()) {
        throw new Error(`[aiha] Client not connected for account ${accountId}`);
      }

      ctx.log?.info?.(`[aiha] Outbound send: target=${ctx.target}, length=${ctx.text.length} chars`);

      // Send the message through WebSocket
      const result = await client.sendMessage(ctx.target, ctx.text, {
        threadId: ctx.threadId ?? undefined,
      });

      ctx.log?.info?.(`[aiha] Outbound send success: messageId=${result.messageId}`);

      return {
        channel: CHANNEL_ID,
        messageId: result.messageId,
      };
    },
  } as ChannelOutboundAdapter,

  // Messaging/target resolution
  messaging: {
    targetResolver: {
      resolveTarget: undefined,
    },
    resolveOutboundSessionRoute: (params: any): any => {
      const { cfg, agentId, accountId, target, resolvedTarget, replyToId, threadId } = params;
      const to = resolvedTarget?.to ?? target;
      const kind = resolvedTarget?.kind ?? "channel";

      // Simple session route builder - matches OpenClaw expectations
      const sessionKey = [CHANNEL_ID, accountId, kind, to].filter(Boolean).join("/");

      return {
        sessionKey,
        baseSessionKey: sessionKey,
        peer: { kind, id: to },
        chatType: kind === "direct" ? "direct" : kind === "group" ? "group" : "channel",
        from: "aiha",
        to,
        threadId: threadId ?? (replyToId !== null && replyToId !== undefined ? replyToId : undefined),
      };
    },
    parseExplicitTarget: (params: { raw: string }) => {
      const cleaned = stripChannelTargetPrefix(params.raw, "aiha");
      const parts = cleaned.split("#");
      const to = parts[0].trim();
      const threadId = parts.length > 1 ? parts[1].trim() : undefined;
      return {
        to,
        threadId,
        chatType: (to.startsWith("C") ? "channel" : "direct") as any,
      };
    },
  } as ChannelMessagingAdapter,

  // Status reporting
  status: {
    probeAccount: async () => ({ ok: true }),
    captureAccountSnapshot: (params: {
      cfg: OpenClawConfig;
      accountId: string;
      account: AihachannelConfig;
    }): any => ({
      accountId: params.accountId,
      enabled: params.account.enabled ?? true,
      configured: !!params.account.token && !!params.account.endpoint,
      connected: (plugin as any)._clients?.has(params.accountId) ?? false,
      endpoint: params.account.endpoint ?? "",
    }),
  } as ChannelStatusAdapter<AihachannelConfig, unknown, unknown>,
};

// Export the plugin entry point
export default defineChannelPluginEntry({
  id: CHANNEL_ID,
  name: "AIHA Channel",
  description: "Custom WebSocket message channel integration for OpenClaw",
  plugin,
  configSchema: plugin.configSchema,
});
