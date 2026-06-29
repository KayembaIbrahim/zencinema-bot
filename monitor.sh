#!/bin/bash
if ! pgrep -f "node bot.js" > /dev/null 2>&1; then
  bash /root/moviebot/start-bot.sh
  echo "Bot restarted at $(date)" >> /tmp/bot-monitor.log
fi
