#!/usr/bin/env python3
"""Generate and deploy ZenCinema website with embedded movie catalog."""
import json, re, subprocess, sys

def main():
    # Load movies
    try:
        with open("/root/moviebot/movies.json") as f:
            movies = json.load(f).get("movies", [])
    except:
        movies = []

    # Load template
    with open("/root/moviesite/index.html") as f:
        html = f.read()

    # Build movie cards
    cards = ""
    for m in reversed(movies):
        poster = m.get("poster", "")
        q = m.get("quality", "")
        t = m.get("title", "Unknown")
        y = m.get("year", "")
        s = m.get("size", "")
        lk = m.get("download_link", "https://t.me/Zainsdepinfactory")

        ph = f'<img src="{poster}" alt="{t}" loading="lazy" />' if poster else "🎬"
        pd = f'<div class="movie-poster">{ph}</div>'
        qb = f'<div class="movie-quality">{q}</div>' if q else ""
        yh = f'<span class="movie-year">{y}</span>' if y else ""
        sh = f'<span class="movie-year">{s}</span>' if s else ""

        cards += f"""
          <div class="movie-card" onclick="window.open('{lk}','_blank')">
            {pd}
            {qb}
            <div class="movie-info">
              <div class="movie-title">{t}</div>
              <div class="movie-meta">{yh}{sh}</div>
            </div>
          </div>"""

    n = len(movies)
    empty = ""
    if n == 0:
        empty = """
          <div class="empty-state" style="grid-column:1/-1">
            <div class="icon">📦</div>
            <h3>No movies uploaded yet</h3>
            <p>Movies are being added daily. Join the channel now!</p>
            <a href="https://t.me/Zainsdepinfactory" class="channel-btn" target="_blank" style="display:inline-flex;margin-top:0.5rem">📢 Join @Zainsdepinfactory</a>
          </div>"""

    # Replace catalog section
    new_section = f"""    <div id="catalogSection">
      <div class="section-title">
        🎥 Movie Catalog <span class="count">({n})</span>
      </div>
      <div class="movie-grid" id="movieGrid">
        {cards}
        {empty}
      </div>
    </div>"""

    old_marker = '<div id="catalogSection">'
    idx = html.find(old_marker)
    if idx > 0:
        # Find the end of this section (3 nested divs)
        end1 = html.find('</div>', idx) + 6
        end2 = html.find('</div>', end1) + 6
        end3 = html.find('</div>', end2) + 6
        html = html[:idx] + new_section + html[end3:]

    # Update badge count
    html = re.sub(
        r'<strong id="movieCount">[^<]+</strong>',
        f'<strong id="movieCount">{n}</strong>',
        html
    )

    with open("/root/moviesite/index.html", "w") as f:
        f.write(html)

    print(f"✅ Site generated with {n} movies")
    sys.exit(0)

if __name__ == "__main__":
    main()
