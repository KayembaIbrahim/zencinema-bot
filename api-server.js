const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const url = require("url");
const axios = require("axios");

const DB_PATH = path.join(__dirname, "movies.json");
const BOT_TOKEN = process.env.BOT_TOKEN || "8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s";

function getDB() {
  try { return JSON.parse(fs.readFileSync(DB_PATH, "utf8")); } catch { return { movies: [], users: {} }; }
}

// Verify Telegram login hash
function verifyTelegramAuth(data) {
  if (!data || !data.hash) return null;
  const { hash, ...checkData } = data;
  if (Date.now() / 1000 - parseInt(checkData.auth_date || 0) > 86400) return null;
  const keys = Object.keys(checkData).sort();
  const checkStr = keys.map(k => `${k}=${checkData[k]}`).join("\n");
  const secretKey = crypto.createHash("sha256").update(BOT_TOKEN).digest();
  const computedHash = crypto.createHmac("sha256", secretKey).update(checkStr).digest("hex");
  if (computedHash !== hash) return null;
  return { id: String(checkData.id), first_name: checkData.first_name || "", username: checkData.username || "" };
}

// Get Telegram file download link
async function getTelegramFileLink(fileId) {
  try {
    const res = await axios.get(`https://api.telegram.org/bot${BOT_TOKEN}/getFile?file_id=${fileId}`);
    if (res.data.ok && res.data.result.file_path) {
      return `https://api.telegram.org/file/bot${BOT_TOKEN}/${res.data.result.file_path}`;
    }
  } catch(e) {}
  return null;
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;
  const json = (data) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(data)); };

  // Get all movies
  if (pathname === "/api/movies" || pathname === "/") {
    const db = getDB();
    return json({ success: true, movies: db.movies });

  // Stats
  } else if (pathname === "/api/stats") {
    const db = getDB();
    return json({ success: true, total: db.movies.length });

  // Telegram Login
  } else if (pathname === "/api/auth/telegram" && req.method === "POST") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", async () => {
      try {
        const authData = JSON.parse(body);
        const user = verifyTelegramAuth(authData);
        if (!user) return json({ success: false, error: "Invalid auth" });

        // Generate session
        if (!global.sessions) global.sessions = {};
        const token = crypto.randomBytes(32).toString("hex");
        global.sessions[token] = { ...user, login_at: Date.now() };

        // Check subscription
        const db = getDB();
        const uid = user.id;
        const u = db.users[uid];
        let sub = { active: false, trial: false, expires: null };
        if (u && u.subscription) {
          const e = new Date(u.subscription.expires_at);
          if (e > new Date()) {
            sub = { active: true, trial: !!u.subscription.is_trial, expires: u.subscription.expires_at };
          }
        }

        // Check channel membership
        let inChannel = false;
        try {
          const chat = await axios.get(`https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=@Zainsdepinfactory&user_id=${uid}`);
          inChannel = ["member", "administrator", "creator"].includes(chat.data.result.status);
        } catch(e) {}

        return json({ success: true, token, user, subscription: sub, in_channel: inChannel });
      } catch(e) { return json({ success: false, error: e.message }); }
    });

  // Get current user
  } else if (pathname === "/api/me") {
    const token = parsed.query.token || req.headers.authorization?.replace("Bearer ", "");
    if (!token || !global.sessions || !global.sessions[token]) {
      return json({ success: false, error: "Not logged in" });
    }
    const session = global.sessions[token];
    const db = getDB();
    const uid = String(session.id);
    const u = db.users[uid];
    let sub = { active: false, trial: false, expires: null };
    if (u && u.subscription) {
      const e = new Date(u.subscription.expires_at);
      if (e > new Date()) sub = { active: true, trial: !!u.subscription.is_trial, expires: u.subscription.expires_at };
    }
    let inChannel = false;
    try {
      const chat = await axios.get(`https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=@Zainsdepinfactory&user_id=${uid}`);
      inChannel = ["member", "administrator", "creator"].includes(chat.data.result.status);
    } catch(e) {}
    return json({ success: true, user: session, subscription: sub, in_channel: inChannel });

  // Get streaming link - resolve from file_id or extract from channel message
  } else if (pathname === "/api/stream") {
    const movieId = parsed.query.id;
    if (!movieId) return json({ success: false, error: "Missing movie id" });
    const db = getDB();
    const movie = db.movies.find(m => m.id === movieId || m.title === movieId);
    if (!movie) return json({ success: false, error: "Movie not found" });

    let streamUrl = null;

    // If we have file_id already, resolve it directly
    if (movie.file_id) {
      streamUrl = await getTelegramFileLink(movie.file_id);
    } else {
      // Try to get video via copyMessage (works with protected content, unlike forward)
      const link = movie.download_link;
      if (link) {
        const match = link.match(/t\.me\/([^/]+)\/(\d+)/);
        if (match) {
          const chatName = match[1];
          const msgId = parseInt(match[2]);
          try {
            // Copy message to the channel itself (bot gets channel_post with file_id)
            const copyRes = await axios.post(
              `https://api.telegram.org/bot\${BOT_TOKEN}/copyMessage`,
              { chat_id: '@' + chatName, from_chat_id: '@' + chatName, message_id: msgId }
            );
            if (copyRes.data.ok) {
              // The bot will receive a channel_post update. Wait briefly, then get updates
              await new Promise(r => setTimeout(r, 2000));
              const upRes = await axios.get(
                `https://api.telegram.org/bot\${BOT_TOKEN}/getUpdates`,
                { params: { timeout: 5, limit: 10, allowed_updates: JSON.stringify(["channel_post"]) } }
              );
              if (upRes.data.ok && upRes.data.result) {
                for (const update of upRes.data.result) {
                  const post = update.channel_post;
                  if (!post || post.message_id !== copyRes.data.result.message_id) continue;
                  const file = post.video || post.document || post.animation;
                  if (file && file.file_id) {
                    streamUrl = await getTelegramFileLink(file.file_id);
                    if (streamUrl) {
                      movie.file_id = file.file_id;
                      movie.stream_url = streamUrl;
                      saveDB(db);
                    }
                    break;
                  }
                }
              }
            }
          } catch (e) {
            // Can't resolve - show fallback
          }
        }
      }
    }

    return json({
      success: true,
      movie: {
        id: movie.id,
        title: movie.title,
        quality: movie.quality,
        size: movie.size,
        poster: movie.poster,
        download_link: movie.download_link,
        stream_url: streamUrl,
      }
    });

  } else {
    return json({ success: false, error: "Not found" });
  }
});

const PORT = 3001;
server.listen(PORT, () => console.log(`📡 ZenCinema API: http://localhost:${PORT}`));
