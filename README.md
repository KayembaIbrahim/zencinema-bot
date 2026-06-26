# ZenCinema Bot — Telegram Movie Bot

## Deploy to Fly.io

### 1. Create GitHub Repo
- Go to https://github.com/new
- Name: `zencinema-bot`
- Public or Private (doesn't matter)
- Don't add README/LICENSE (repo must be empty)

### 2. Push code to GitHub
```bash
cd /root/moviebot
git remote add origin https://github.com/YOUR_USERNAME/zencinema-bot.git
git branch -M main
git push -u origin main
```

### 3. Deploy on Fly.io
- Go to https://fly.io/apps
- Click "Create app" → "From GitHub"
- Select your `zencinema-bot` repo
- Click "Deploy"

### 4. Done!
Bot runs 24/7. Updates automagically when you push to GitHub.

## Commands
- `/start` — Welcome + menu
- `/search [name]` — Search movies
- `/addmovie Title|Quality|Size|Link` — Add movie (admin only)
- `/addadmin [user_id]` — Add admin (owner only)
- `/upload` — Upload guide
- `/catalog` — Show all movies
