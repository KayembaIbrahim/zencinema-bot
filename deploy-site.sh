#!/bin/bash
# Debounce: wait 2s for rapid sequential uploads to settle
sleep 2

PATH="/usr/local/bin:/usr/bin:/bin:$PATH"
export SURGE_TOKEN="4abd453f9a03427eb76d270ea12de5b8"
export BOT_TOKEN="8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s"

cd /root/moviesite

# Run the generator
python3 /root/moviebot/deploy-site.py 2>&1 | tee /tmp/surge-gen.log

# Deploy to Surge
surge . zencinemax.surge.sh --token "$SURGE_TOKEN" > /tmp/surge-out.log 2>&1
if [ $? -eq 0 ]; then
  echo "$(date) ✅ Deployed (PID $$)" >> /tmp/surge-deploy.log
else
  echo "$(date) ❌ Failed: $(cat /tmp/surge-out.log | tail -1)" >> /tmp/surge-deploy.log
fi
