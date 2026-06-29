#!/usr/bin/env python3
"""Generate and deploy ZenCinema website with embedded movie data + stream URLs."""
import json, re, subprocess, sys, urllib.request, urllib.parse
from datetime import datetime

BOT_TOKEN = "8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s"
TMDB_API_KEY = "15d2ea6d0dc1d476efbca3eba2b9bbfb"

def get_stream_url(file_id):
    """Resolve Telegram file_id to a direct download URL."""
    if not file_id:
        return None
    try:
        url = f"https://api.telegram.org/bot{BOT_TOKEN}/getFile?file_id={file_id}"
        req = urllib.request.Request(url)
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read())
        if data.get("ok") and data["result"].get("file_path"):
            return f"https://api.telegram.org/file/bot{BOT_TOKEN}/{data['result']['file_path']}"
    except Exception as e:
        print(f"  ⚠️  file_id resolve failed: {e}")
    return None

def search_tmdb(title):
    """Search TMDB for a poster."""
    try:
        q = urllib.parse.quote(title)
        url = f"https://api.themoviedb.org/3/search/multi?api_key={TMDB_API_KEY}&query={q}&page=1"
        req = urllib.request.Request(url)
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read())
        if data.get("results"):
            for r in data["results"]:
                if r.get("poster_path"):
                    return f"https://image.tmdb.org/t/p/w500{r['poster_path']}"
    except:
        pass
    return None

def main():
    # Read movie data
    try:
        with open("/root/moviebot/movies.json") as f:
            data = json.load(f)
    except:
        data = {"movies": [], "users": {}}
    
    movies = data.get("movies", [])
    users = data.get("users", {})
    
    n = len(movies)
    now = datetime.now()
    subs = sum(1 for u in users.values() if u.get("subscription") and 
               datetime.fromisoformat(u["subscription"]["expires_at"]) > now)
    
    print(f"📦 Processing {n} movies...")
    
    # Resolve stream URLs for movies with file_id
    resolved = 0
    for m in movies:
        if not m.get("stream_url") and m.get("file_id"):
            url = get_stream_url(m["file_id"])
            if url:
                m["stream_url"] = url
                resolved += 1
        
        # Try to get poster if missing
        if not m.get("poster") and m.get("title"):
            clean = re.sub(r'VJ\s*JR|VJ|S\d+\.?\s*E\d+|S\d+|E\d+', '', m["title"], flags=re.I)
            clean = re.sub(r'[._]', ' ', clean).strip()
            if len(clean) > 3:
                poster = search_tmdb(clean)
                if poster:
                    m["poster"] = poster
    
    print(f"  ✅ Resolved {resolved} stream URLs")
    
    # Read template
    with open("/root/moviesite/index.html") as f:
        html = f.read()
    
    # Update movie count badge
    html = re.sub(r'<strong id="mc">[^<]+</strong>', f'<strong id="mc">{n}</strong>', html)
    
    # Update series count
    total_series = len(set(
        re.sub(r'VJ\s*JR|VJ|S\d+\.?\s*E\d+|S\d+|E\d+', '', m.get("title",""), flags=re.I).strip()
        for m in movies
    ))
    html = re.sub(
        r'<span id="cc"[^>]*>[^<]+</span>',
        f'<span id="cc" style="font-weight:400;color:#666;font-size:.9rem">({total_series} series, {n} eps)</span>',
        html
    )
    
    # Embed movie data as JSON (replace existing)
    movies_json = json.dumps(movies)
    embed = f'<script id="md" type="application/json">{movies_json}</script>'
    html = re.sub(r'<script id="md"[^>]*>.*?</script>', embed, html, flags=re.DOTALL)
    
    # Write
    with open("/root/moviesite/index.html", "w") as f:
        f.write(html)
    
    print(f"✅ Site generated: {n} movies, {total_series} series, {subs} subscribers")
    sys.exit(0)

if __name__ == "__main__":
    main()
