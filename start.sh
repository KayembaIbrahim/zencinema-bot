#!/bin/bash
cd /root/moviebot
export BOT_TOKEN="8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s"
export CHANNEL_ID="@Zainsdepinfactory"
export OWNER_ID="955396728"
export ADMIN_IDS="955396728,998248732"

echo "🎬 ZenCinema starting..."

# Start API server in background (handles health checks)
node api-server.js &
API_PID=$!
echo "📡 API server started (PID $API_PID)"

# Wait for API to be ready
sleep 2

# Start bot (handles Telegram updates)
node bot.js &
BOT_PID=$!
echo "🤖 Bot started (PID $BOT_PID)"

# Wait for either process to exit
wait -n
EXIT_CODE=$?

echo "⚠️  Process exited with code $EXIT_CODE"
# Exit so Fly.io restarts the container
exit $EXIT_CODE
