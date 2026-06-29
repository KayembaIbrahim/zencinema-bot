#!/bin/bash
# Fetch movies from Fly.io API and deploy site
PATH="/usr/local/bin:/usr/bin:/bin:$PATH"
export SURGE_TOKEN="4abd453f9a03427eb76d270ea12de5b8"
export BOT_TOKEN="8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s"

# Fetch movies from Fly.io
FLY_DATA=$(curl -s --max-time 10 "https://zencinema-bot.fly.dev/api/movies")
FLY_COUNT=$(echo "$FLY_DATA" | python3 -c "import json,sys; d=json.load(sys.stdin); print(len(d.get('movies',[])))" 2>/dev/null || echo "fail")

echo "$(date) Fly.io has $FLY_COUNT movies" >> /tmp/sync-deploy.log

if [ "$FLY_COUNT" != "fail" ] && [ "$FLY_COUNT" -gt 0 ]; then
  # Save Fly.io movies to local
  echo "$FLY_DATA" > /root/moviebot/movies.json
  echo "$(date) Synced $FLY_COUNT movies from Fly.io" >> /tmp/sync-deploy.log
  
  # Generate and deploy
  cd /root/moviesite
  python3 /root/moviebot/deploy-site.py 2>/dev/null
  surge . zencinemax.surge.sh --token "$SURGE_TOKEN" > /tmp/surge-out.log 2>&1
  if [ $? -eq 0 ]; then
    echo "$(date) ✅ Deployed from Fly.io sync" >> /tmp/sync-deploy.log
  else
    echo "$(date) ❌ Deploy failed" >> /tmp/sync-deploy.log
  fi
else
  echo "$(date) ⚠️  No movies from Fly.io yet, using local data" >> /tmp/sync-deploy.log
fi
