#!/bin/bash
cd "$(dirname "$0")"
export $(grep -v '^#' .env | xargs)
exec node bot.js >> /tmp/moviebot.log 2>&1
