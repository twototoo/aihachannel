#!/bin/bash
set -e

echo "🚀 Deploying aiha channel plugin to OpenClaw..."

# Step 1: Build the plugin
echo "📦 Building..."
pnpm build

# Step 2: Check if build succeeded
if [ ! -d "dist" ]; then
  echo "❌ Build failed: dist directory not found"
  exit 1
fi

# Step 3: Ensure target directory exists
TARGET_DIR=~/.openclaw/extensions/aiha
mkdir -p "$TARGET_DIR"

# Step 4: Copy dist directory
echo "📂 Copying dist to $TARGET_DIR..."
rm -rf "$TARGET_DIR/dist"
cp -r dist "$TARGET_DIR/"

# Copy package.json and openclaw-plugin.json too
cp package.json "$TARGET_DIR/"
cp openclaw-plugin.json "$TARGET_DIR/"

echo "✅ Files copied successfully"
echo

# Step 5: Restart gateway
echo "🔄 Restarting openclaw gateway..."
openclaw gateway restart

echo
echo "🎉 Done! Plugin aiha has been deployed and gateway restarted"
