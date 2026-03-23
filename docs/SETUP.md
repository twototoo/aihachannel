# AIHA Channel Setup Guide

## Prerequisites

- OpenClaw 2026.3.13 or later
- Node.js 20+
- Your AIHA service endpoint and API token

## Step 1: Installation

Install the plugin in your OpenClaw project:

```bash
npm install your-package-name/aihachannel
```

## Step 2: Configure OpenClaw

Add the channel configuration to your `config.json`:

```json
{
  "channels": {
    "aiha": {
      "accounts": {
        "default": {
          "token": "YOUR_API_TOKEN",
          "endpoint": "https://your-aiha-endpoint.com/api",
          "enabled": true
        }
      }
    }
  }
}
```

### Configuration Options

| Field | Required | Description |
|-------|----------|-------------|
| `token` | Yes | Your AIHA API authentication token |
| `endpoint` | Yes | Your AIHA service API endpoint URL |
| `enabled` | No | Whether this account is enabled (default: `true`) |

## Step 3: Webhook Setup

Configure your AIHA service to send webhook events to your OpenClaw gateway:

```
https://your-openclaw-gateway.com/webhook/aiha/{account-id}
```

Replace:
- `your-openclaw-gateway.com` with your OpenClaw gateway domain
- `{account-id}` with your configured account ID (e.g., `default`)

## Step 4: Testing

1. Start OpenClaw
2. Check that the channel loads without errors:
   ```
   [info] AIHA channel initialized
   ```
3. Send a test message through your AIHA service and verify it reaches OpenClaw

## Development

### Building from source

```bash
git clone <your-repo-url>
cd aiha
npm install
npm run build
```

### Linking for development

```bash
npm link
cd <path-to-openclaw>
npm link aiha
```

## Troubleshooting

### Channel not initialized

Check that:
- Your token and endpoint are correctly configured
- The account is enabled in your config
- OpenClaw can reach your endpoint

### Messages not coming through

Check that:
- Webhook URL is correctly configured in your AIHA service
- OpenClaw is accessible from the internet
- Check OpenClaw logs for errors

## License

MIT
