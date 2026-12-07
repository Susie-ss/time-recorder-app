#!/bin/bash
# 时光留声机 - 启动脚本
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NODE="$(command -v node)"

echo "🕰️  启动时光留声机..."

# Kill old processes if running
pkill -f "time-recorder-app/api/server.js" 2>/dev/null || true
pkill -f "time-recorder-app.*vite" 2>/dev/null || true
sleep 1

# Unified API (Redis when REDIS_URL is set, otherwise local JSON storage)
echo "  ➜ 启动后端 API (port 3002)..."
cd "$SCRIPT_DIR"
$NODE api/server.js > /tmp/tr-api.log 2>&1 &
API_PID=$!

# Start Web
echo "  ➜ 启动前端 Vite (port 5173)..."
cd "$SCRIPT_DIR/apps/web"
$NODE "$SCRIPT_DIR/apps/web/node_modules/.bin/vite" --port 5173 > /tmp/tr-web.log 2>&1 &
WEB_PID=$!

echo ""
sleep 2
echo "✅ 启动完成！"
echo "   前端: http://localhost:5173"
echo "   后端: http://localhost:3002/api/health"
echo ""
echo "   API PID: $API_PID  |  Web PID: $WEB_PID"
echo "   日志: /tmp/tr-api.log  /tmp/tr-web.log"
echo ""
echo "按 Ctrl+C 停止服务"

# Wait
wait $API_PID $WEB_PID
