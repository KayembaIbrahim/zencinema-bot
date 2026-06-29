#!/bin/bash
# Start ZenCinema with PM2

cd /root/moviebot

export BOT_TOKEN="8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s"
export CHANNEL_ID="@Zainsdepinfactory"
export OWNER_ID="955396728"
export ADMIN_IDS="955396728,998248732"

# Kill existing PM2 processes for this project
pm2 delete zencinema-bot 2>/dev/null
pm2 delete zencinema-api 2>/dev/null

# Start with PM2 ecosystem config
pm2 start /root/moviebot/ecosystem.config.js

# Save PM2 process list for auto-restart
pm2 save

echo "✅ ZenCinema started via PM2"
echo "   Run 'pm2 status' to check"
echo "   Run 'pm2 logs' to see output"
