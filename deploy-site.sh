#!/bin/bash
cd /root/moviesite
python3 /root/moviebot/deploy-site.py && \
surge . zencinema.surge.sh --token "$(surge token 2>/dev/null | tail -1)" 2>&1 | grep -E "Success|domain" && \
echo "✅ ZenCinema site deployed!"
