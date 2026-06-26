#!/bin/sh
echo "Starting ZenCinema..."
node api-server.js &
sleep 2
echo "API server started, launching bot..."
node bot.js
