#!/bin/bash
cd /root/moviebot
export BOT_TOKEN="8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s"
export CHANNEL_ID="@Zainsdepinfactory"
export OWNER_ID="955396728"
export ADMIN_IDS="955396728,998248732"

echo "🎬 Starting ZenCinema services..."

# Start API server if not running
if ! pgrep -f "node api-server.js" > /dev/null 2>&1; then
  nohup node api-server.js > /dev/null 2>&1 &
  echo "📡 API server started"
fi

# Start bot with auto-restart
echo "🤖 Starting bot..."
while true; do
  node bot.js
  echo "⚠️ Bot exited at $(date). Restarting in 3s..."
  sleep 3
done
