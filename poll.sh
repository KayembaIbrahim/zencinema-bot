#!/bin/bash
# Short-poll Telegram for updates (avoids 409 conflict with Fly.io's long-poll)
cd /root/moviebot
export BOT_TOKEN="8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s"
export CHANNEL_ID="@Zainsdepinfactory"
export OWNER_ID="955396728"
export ADMIN_IDS="955396728,998248732"

# Use a simple node script to poll once
node -e "
const { Telegraf } = require('telegraf');
const fs = require('fs');
const path = require('path');
const bot = new Telegraf(process.env.BOT_TOKEN);
const DB_PATH = path.join(__dirname, 'movies.json');

function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); } catch { return { movies: [], users: {} }; }
}
function saveDB(db) { fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2)); }

async function getPoster(title) {
  try {
    const axios = require('axios');
    const res = await axios.get('https://api.themoviedb.org/3/search/multi', {
      params: { api_key: '15d2ea6d0dc1d476efbca3eba2b9bbfb', query: title }
    });
    for (const r of res.data.results || []) {
      if (r.poster_path) return 'https://image.tmdb.org/t/p/w500' + r.poster_path;
    }
  } catch(e) {}
  return '';
}

async function poll() {
  try {
    // Clear webhook first
    await bot.telegram.deleteWebhook({drop_pending_updates:true});
    
    // Get updates with short timeout
    const updates = await bot.telegram.callApi('getUpdates', {
      timeout: 3,
      offset: -1,
      allowed_updates: ['channel_post', 'message']
    });
    
    if (!updates || updates.length === 0) {
      console.log('No updates');
      return;
    }
    
    const db = loadDB();
    let changed = false;
    
    for (const update of updates) {
      const msg = update.channel_post || update.message;
      if (!msg) continue;
      
      // Check if this is our channel
      const chatName = msg.chat && msg.chat.username ? '@' + msg.chat.username : '';
      const target = process.env.CHANNEL_ID || '@Zainsdepinfactory';
      if (chatName && chatName.toLowerCase() !== target.toLowerCase() && 
          String(msg.chat.id) !== target.replace('@','')) continue;
      
      const file = msg.video || msg.document || msg.animation;
      if (!file) continue;
      
      // Build download link
      let link = '';
      if (msg.chat && msg.chat.username) {
        link = 'https://t.me/' + msg.chat.username + '/' + msg.message_id;
      }
      
      // Check if already in catalog
      let title = file.file_name || 'Untitled';
      title = title.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
      
      const exists = db.movies.some(m => 
        m.title.toLowerCase() === title.toLowerCase() || (link && m.download_link === link)
      );
      if (exists) continue;
      
      // Get poster from TMDB
      let poster = '';
      try { poster = await getPoster(title); } catch(e) {}
      
      const entry = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2,6),
        title, quality: 'HD', size: file.file_size ? Math.round(file.file_size/1024/1024) + ' MB' : '',
        download_link: link, poster, year: '', genres: ['Upload'],
        added_at: new Date().toISOString(), auto_detected: true,
        file_id: file.file_id || ''
      };
      
      db.movies.push(entry);
      changed = true;
      console.log('Added:', title);
    }
    
    if (changed) {
      saveDB(db);
      console.log('Saved', db.movies.length, 'movies');
      // Trigger deploy
      require('child_process').exec('bash /root/moviebot/deploy-site.sh');
    }
  } catch(e) {
    if (e.message && e.message.includes('409')) {
      console.log('409 conflict (Fly.io is polling)');
    } else {
      console.error('Poll error:', e.message);
    }
  }
  process.exit(0);
}

poll();
" 2>&1 | grep -v "^$"
