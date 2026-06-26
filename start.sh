#!/bin/sh
node api-server.js &
sleep 1
node bot.js
