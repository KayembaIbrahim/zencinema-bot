const { Telegraf, Markup, Scenes, session } = require("telegraf");
const axios = require("axios");
const fs = require("fs");
const path = require("path");

// ===== CONFIG =====
const TMDB_KEY = "15d2ea6d0dc1d476efbca3eba2b9bbfb"; // free TMDB key
const TMDB_IMG = "https://image.tmdb.org/t/p/w500";
const TMDB_BG = "https://image.tmdb.org/t/p/w1280";
const BOT_TOKEN = process.env.BOT_TOKEN || ""; // Set your token
const CHANNEL_ID = process.env.CHANNEL_ID || ""; // Your channel @username or ID
const OWNER_ID = process.env.OWNER_ID || 0;
const ADMINS = new Set(
  (process.env.ADMIN_IDS || String(OWNER_ID)).split(",").filter(Boolean)
); // Your Telegram user ID

// ===== DATA STORE =====
const DB_PATH = path.join(__dirname, "movies.json");
function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_PATH, "utf8")); } catch { return { genres: {}, movies: [], users: {} }; }
}
function saveDB(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}


// ===== SUBSCRIPTION HELPERS =====
const SUB_PRICE = 2;
const SUB_DURATION_DAYS = 30;
const AIRTEL_NUMBER = "+256707808304";
const AIRTEL_NAME = "Bwambale Williams";
const CURRENCY = "$";

function hasActiveSub(userId) {
  const uid = String(userId);
  const user = db.users[uid];
  if (!user || !user.subscription) return false;
  const expiry = new Date(user.subscription.expires_at);
  return expiry > new Date();
}

function daysRemaining(userId) {
  const uid = String(userId);
  const user = db.users[uid];
  if (!user || !user.subscription) return 0;
  const expiry = new Date(user.subscription.expires_at);
  const now = new Date();
  if (expiry <= now) return 0;
  return Math.ceil((expiry - now) / (1000 * 60 * 60 * 24));
}

function formatExpiry(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-UG", { year: "numeric", month: "long", day: "numeric" });
}

const TRIAL_DAYS = 7;

function hasUsedTrial(userId) {
  const uid = String(userId);
  const user = db.users[uid];
  return user && user.trial_used === true;
}

function activateTrial(userId) {
  const uid = String(userId);
  if (!db.users[uid]) db.users[uid] = { watchlist: [], saved_at: [] };
  const now = new Date();
  const expiry = new Date(now.getTime() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
  db.users[uid].subscription = {
    activated_at: now.toISOString(),
    expires_at: expiry.toISOString(),
    plan: "trial",
    amount: 0,
    is_trial: true,
  };
  db.users[uid].trial_used = true;
  saveDB(db);
  return expiry;
}

function isOnTrial(userId) {
  const uid = String(userId);
  const user = db.users[uid];
  if (!user || !user.subscription || !user.subscription.is_trial) return false;
  return new Date(user.subscription.expires_at) > new Date();
}

// ===== TMDB HELPERS =====
const tmdb = axios.create({
  baseURL: "https://api.themoviedb.org/3",
  params: { api_key: TMDB_KEY, language: "en-US" },
});


async function getPosterForTitle(title) {
  // Clean title: remove uploader tags, episode info, etc.
  let clean = title
    .replace(/\bVJ\s*JR\b/gi, '')
    .replace(/\bVJ\b/gi, '')
    .replace(/\bS\d{2}\.?\s*E\d{2}\b/gi, '')
    .replace(/\bS\d{2}\b/gi, '')
    .replace(/\bE\d{2}\b/gi, '')
    .replace(/\b(480p|720p|1080p|4K|HD|WEB\-?DL|BluRay|BRRip|HDRip)\b/gi, '')
    .replace(/\b(AMZN|NF|HMAX|iTunes)\b/gi, '')
    .replace(/[._]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  
  // Try full cleaned title
  try {
    const results = await searchMovie(clean);
    if (results.length > 0 && results[0].poster_path) {
      return `${TMDB_IMG}${results[0].poster_path}`;
    }
  } catch(e) {}
  
  // Try first 3 words only
  const words = clean.split(/[\s&]+/).filter(w => w.length > 1);
  if (words.length > 3) {
    try {
      const results = await searchMovie(words.slice(0, 3).join(' '));
      if (results.length > 0 && results[0].poster_path) {
        return `${TMDB_IMG}${results[0].poster_path}`;
      }
    } catch(e) {}
  }
  
  // Try first 2 words
  if (words.length > 2) {
    try {
      const results = await searchMovie(words.slice(0, 2).join(' '));
      if (results.length > 0 && results[0].poster_path) {
        return `${TMDB_IMG}${results[0].poster_path}`;
      }
    } catch(e) {}
  }
  
  // Try first word only (handles "Slow Horses S01E02")
  if (words.length > 0) {
    try {
      const results = await searchMovie(words[0]);
      if (results.length > 0 && results[0].poster_path) {
        return `${TMDB_IMG}${results[0].poster_path}`;
      }
    } catch(e) {}
  }
  
  return "";
}

async function searchMovie(query) {
  const { data } = await tmdb.get("/search/movie", { params: { query } });
  return data.results.slice(0, 8);
}

async function getMovieDetails(id) {
  const { data } = await tmdb.get(`/movie/${id}`, { params: { append_to_response: "videos,credits" } });
  return data;
}

async function getTrending() {
  const { data } = await tmdb.get("/trending/movie/week");
  return data.results.slice(0, 10);
}

async function getByGenre(genreId, page = 1) {
  const { data } = await tmdb.get("/discover/movie", { params: { with_genres: genreId, sort_by: "popularity.desc", page } });
  return data.results.slice(0, 10);
}

const GENRE_MAP = {
  "Action": 28, "Adventure": 12, "Animation": 16, "Comedy": 35,
  "Crime": 80, "Documentary": 99, "Drama": 18, "Family": 10751,
  "Fantasy": 14, "History": 36, "Horror": 27, "Music": 10402,
  "Mystery": 9648, "Romance": 10749, "Sci-Fi": 878, "Thriller": 53,
  "War": 10752, "Western": 37,
};

function getTrailerUrl(videos) {
  const trailer = videos?.results?.find(v => v.type === "Trailer" && v.site === "YouTube");
  return trailer ? `https://youtu.be/${trailer.key}` : null;
}

function formatSize(bytes) {
  if (!bytes) return "";
  const gb = bytes / (1024 * 1024 * 1024);
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

function stars(vote) {
  const s = Math.round(vote / 2);
  return "⭐".repeat(s) + "☆".repeat(Math.max(0, 5 - s));
}

// ===== BOT INIT =====
if (!BOT_TOKEN) {
  console.log("❌ No BOT_TOKEN set. Create one at @BotFather then run:");
  console.log("   BOT_TOKEN=your_token node bot.js");
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);
const db = loadDB();

// ===== COMMANDS =====

// Welcome
bot.start(async (ctx) => {
  const name = ctx.from.first_name || "there";
  await ctx.reply(
    `🎬 *Welcome ${name}!*\n\nYour premium movie hub on Telegram.\n\n📽️ Browse • Search • Download • Track\n\nJoin the channel to watch:\n👉 https://t.me/Zainsdepinfactory\n\nUse the buttons below or type /help for all commands.`,
    {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard([
        [Markup.button.callback("🔥 Trending", "trending")],
        [Markup.button.callback("🔍 Search", "search")],
        [Markup.button.url("📢 Channel", "https://t.me/Zainsdepinfactory")],
      ]),
    }
  );
});

// Help
bot.help(async (ctx) => {
  await ctx.reply(
    `🎬 *MovieBot Commands*\n\n` +
    `🔍 `/search [name]` — Search movies\n` +
    `🔥 `/trending` — Trending this week\n` +
    `🎥 `/browse [genre]` — Browse by genre (Action, Horror, Comedy...)\n` +
    `📌 `/recent` — Most recent added movies\n` +
    `⭐ `/top` — Top rated movies\n` +
    `🎲 `/random` — Surprise me!
🎁 `/trial` — Start free 7-day trial
💳 `/subscribe` — Subscribe ($2/month)
✅ `/check` — Check subscription/trial\n\n` +
    `*Your catalog* — use /save while viewing to bookmark movies\n` +
    `Use /watchlist to see your saved movies.`,
    { parse_mode: "Markdown" }
  );
});

// Search

// ===== SUBSCRIPTION COMMANDS =====
bot.command("subscribe", async (ctx) => {
  const uid = ctx.from.id.toString();
  const name = ctx.from.first_name || "User";
  
  // If on free trial, show remaining days
  if (isOnTrial(uid)) {
    const days = daysRemaining(uid);
    return ctx.reply(
      "🎁 *You're on a FREE TRIAL!*\n\n📅 " + days + " days remaining\nExpires: " + formatExpiry(db.users[uid].subscription.expires_at) + "\n\nAfter trial ends, subscribe for " + CURRENCY + SUB_PRICE + "/month to keep access.\n\n👉 /subscribe again when trial ends.",
      { parse_mode: "Markdown" }
    );
  }
  
  if (hasActiveSub(uid)) {
    const days = daysRemaining(uid);
    return ctx.reply(
      "✅ *You already have an active subscription!*\n\n📅 Expires: " + formatExpiry(db.users[uid].subscription.expires_at) + "\n⏱ " + days + " days remaining\n\nEnjoy premium content in @Zainsdepinfactory 🎬",
      { parse_mode: "Markdown" }
    );
  }
  
  let trialOption = "";
  if (!hasUsedTrial(uid)) {
    trialOption = "🎁 *Start your FREE 7-day trial:* /trial\n\n";
  }
  
  await ctx.reply(
    "🎬 *ZenCinema Premium*\n\n" +
    trialOption +
    "Get access to the full movie catalog for just *" + CURRENCY + SUB_PRICE + "/month*!\n\n" +
    "📺 Watch & download unlimited movies\n🎥 HD & 4K quality\n⚡ Instant access\n🚫 No ads\n\n" +
    "*How to Pay:*\n\n" +
    "1️⃣ Send *" + CURRENCY + SUB_PRICE + "* to Airtel Money:\n" +
    "   📞 *" + AIRTEL_NUMBER + "*\n" +
    "   👤 *" + AIRTEL_NAME + "*\n\n" +
    "2️⃣ In the payment reason, put your *Telegram ID*:\n" +
    "   `" + uid + "` (tap to copy 👆)\n\n" +
    "3️⃣ After payment, type /paid\n\n" +
    "Your subscription activates within 24 hours after admin verification.",
    {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard([
        [Markup.button.callback("🎁 Start Free Trial", "activate_trial")],
        [Markup.button.callback("✅ I've Paid", "mark_paid")],
        [Markup.button.url("📢 Join Channel", "https://t.me/Zainsdepinfactory")],
      ]),
    }
  );
});

bot.action("mark_paid", async (ctx) => {
  const uid = ctx.from.id.toString();
  const name = ctx.from.first_name || "User";
  const username = ctx.from.username || "N/A";
  
  if (hasActiveSub(uid)) {
    return ctx.answerCbQuery("✅ You already have an active subscription!", { show_alert: true });
  }
  
  if (!db.users[uid]) db.users[uid] = { watchlist: [], saved_at: [] };
  db.users[uid].pending_payment = {
    amount: SUB_PRICE,
    currency: CURRENCY,
    method: "Airtel Money",
    number: AIRTEL_NUMBER,
    name: AIRTEL_NAME,
    requested_at: new Date().toISOString(),
    status: "pending",
  };
  saveDB(db);
  
  await ctx.answerCbQuery("📩 Payment request sent to admins!", { show_alert: true });
  await ctx.reply(
    "✅ *Payment request submitted!*\n\n" +
    "📞 " + AIRTEL_NUMBER + " (" + AIRTEL_NAME + ")\n💰 " + CURRENCY + SUB_PRICE + "\n\n" +
    "An admin will verify and activate your subscription soon.\nThis usually takes a few hours.\n\n" +
    "⏱ *Keep your payment receipt!*",
    { parse_mode: "Markdown" }
  );
  
  const adminMsg = 
    "💳 *New Payment Request*\n\n" +
    "👤 *" + name + "* (@" + username + ")\n🆔 `" + uid + "`\n💰 " + CURRENCY + SUB_PRICE + "\n📞 " + AIRTEL_NUMBER + "\n\n" +
    "Use /approve " + uid + " 30 to activate subscription.\nUse /reject " + uid + " to reject.";
  
  for (const adminId of ADMINS) {
    try {
      await ctx.telegram.sendMessage(adminId, adminMsg, { parse_mode: "Markdown" });
    } catch(e) {}
  }
});

bot.command("paid", async (ctx) => {
  const uid = ctx.from.id.toString();
  const name = ctx.from.first_name || "User";
  const username = ctx.from.username || "N/A";
  
  if (hasActiveSub(uid)) {
    return ctx.reply("✅ You already have an active subscription!");
  }
  
  if (!db.users[uid]) db.users[uid] = { watchlist: [], saved_at: [] };
  db.users[uid].pending_payment = {
    amount: SUB_PRICE,
    currency: CURRENCY,
    method: "Airtel Money",
    number: AIRTEL_NUMBER,
    name: AIRTEL_NAME,
    requested_at: new Date().toISOString(),
    status: "pending",
  };
  saveDB(db);
  
  await ctx.reply(
    "✅ *Payment request submitted!*\n\n" +
    "📞 " + AIRTEL_NUMBER + " (" + AIRTEL_NAME + ")\n💰 " + CURRENCY + SUB_PRICE + "\n\n" +
    "An admin will verify and activate your subscription soon.\n" +
    "⏱ *Keep your payment receipt!*",
    { parse_mode: "Markdown" }
  );
  
  const adminMsg = 
    "💳 *New Payment Request*\n\n" +
    "👤 *" + name + "* (@" + username + ")\n🆔 `" + uid + "`\n💰 " + CURRENCY + SUB_PRICE + "\n📞 " + AIRTEL_NUMBER + "\n\n" +
    "Use /approve " + uid + " 30 to activate.\nUse /reject " + uid + " to reject.";
  
  for (const adminId of ADMINS) {
    try {
      await ctx.telegram.sendMessage(adminId, adminMsg, { parse_mode: "Markdown" });
    } catch(e) {}
  }
});

bot.command("check", async (ctx) => {
  const uid = ctx.from.id.toString();
  
  // Check trial first
  if (isOnTrial(uid)) {
    const days = daysRemaining(uid);
    return ctx.reply(
      "🎁 *Free Trial Active*\n\n" +
      "📅 Expires: " + formatExpiry(db.users[uid].subscription.expires_at) + "\n" +
      "⏱ " + days + " days remaining\n\n" +
      "Enjoy the movies in @Zainsdepinfactory 🎬\n\n" +
      "Subscribe for " + CURRENCY + SUB_PRICE + "/month when trial ends: /subscribe",
      {
        parse_mode: "Markdown",
        ...Markup.inlineKeyboard([
          [Markup.button.url("📢 Channel", "https://t.me/Zainsdepinfactory")],
        ]),
      }
    );
  }
  
  if (!hasActiveSub(uid)) {
    let trialOption = "";
    if (!hasUsedTrial(uid)) {
      trialOption = "\n\n🎁 Start your FREE 7-day trial: /trial";
    }
    return ctx.reply(
      "❌ *No active subscription*" + trialOption + "\n\nSubscribe for " + CURRENCY + SUB_PRICE + "/month to access the full movie catalog!\n\n👉 Type /subscribe to get started.",
      { parse_mode: "Markdown" }
    );
  }
  const days = daysRemaining(uid);
  await ctx.reply(
    "✅ *Subscription Active*\n\n" +
    "📅 Expires: " + formatExpiry(db.users[uid].subscription.expires_at) + "\n" +
    "⏱ " + days + " days remaining\n\n" +
    "Enjoy the movies in @Zainsdepinfactory 🎬",
    {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard([
        [Markup.button.url("📢 Channel", "https://t.me/Zainsdepinfactory")],
      ]),
    }
  );
});

// ===== ADMIN SUBSCRIPTION COMMANDS =====
bot.command("approve", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  const text = ctx.message.text.replace(/^\/approve\s*/i, "").trim();
  const args = text.split(/\s+/);
  if (args.length < 2) {
    let pendingList = "";
    const pending = Object.entries(db.users).filter(([_, u]) => u.pending_payment?.status === "pending");
    if (pending.length) {
      pendingList = "\n*Pending requests:*\n" + pending.map(([id]) => "🆔 `" + id + "`").join("\n");
    }
    return ctx.reply(
      "Usage: /approve [user_id] [days]\n\nExample: /approve 955396728 30" + pendingList,
      { parse_mode: "Markdown" }
    );
  }
  
  const targetId = args[0].replace(/[^0-9]/g, "");
  const days = parseInt(args[1]) || 30;
  
  if (!targetId) return ctx.reply("Invalid user ID.");
  if (!db.users[targetId]) db.users[targetId] = { watchlist: [], saved_at: [] };
  
  const now = new Date();
  const existingExpiry = db.users[targetId].subscription?.expires_at;
  let startDate = existingExpiry && new Date(existingExpiry) > now ? new Date(existingExpiry) : now;
  const expiryDate = new Date(startDate.getTime() + days * 24 * 60 * 60 * 1000);
  
  db.users[targetId].subscription = {
    activated_at: now.toISOString(),
    expires_at: expiryDate.toISOString(),
    plan: "monthly",
    amount: SUB_PRICE,
    approved_by: ctx.from.id.toString(),
    payment_method: "Airtel Money",
  };
  
  if (db.users[targetId].pending_payment) {
    db.users[targetId].pending_payment.status = "approved";
    db.users[targetId].pending_payment.approved_at = now.toISOString();
  }
  
  saveDB(db);
  
  await ctx.reply(
    "✅ *Subscription Activated!*\n\n" +
    "👤 User: `" + targetId + "`\n⏱ Duration: " + days + " days\n📅 Expires: " + formatExpiry(expiryDate.toISOString()),
    { parse_mode: "Markdown" }
  );
  
  try {
    await ctx.telegram.sendMessage(
      targetId,
      "🎉 *Subscription Activated!*\n\nYour ZenCinema premium subscription is now active!\n📅 Expires: " + formatExpiry(expiryDate.toISOString()) + "\n\n👉 Join @Zainsdepinfactory and start watching!",
      { parse_mode: "Markdown" }
    );
  } catch(e) {}
  
  try { require("child_process").exec("bash /root/moviebot/deploy-site.sh", {cwd:"/root/moviesite"}); } catch(e) {}
});

bot.command("reject", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  const targetId = ctx.message.text.replace(/^\/reject\s*/i, "").trim().replace(/[^0-9]/g, "");
  if (!targetId) return ctx.reply("Usage: /reject [user_id]");
  
  if (db.users[targetId]?.pending_payment) {
    db.users[targetId].pending_payment.status = "rejected";
    saveDB(db);
  }
  
  await ctx.reply("❌ Rejected payment for `" + targetId + "`", { parse_mode: "Markdown" });
  
  try {
    await ctx.telegram.sendMessage(
      targetId,
      "❌ *Payment Not Verified*\n\nWe couldn't verify your payment of " + CURRENCY + SUB_PRICE + ".\nPlease check the Airtel number and try again.\n📞 " + AIRTEL_NUMBER + " (" + AIRTEL_NAME + ")\n\nType /subscribe to try again.",
      { parse_mode: "Markdown" }
    );
  } catch(e) {}
});

bot.command("subscribers", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  
  const subs = Object.entries(db.users).filter(([_, u]) => u.subscription && new Date(u.subscription.expires_at) > new Date());
  if (!subs.length) {
    return ctx.reply("📂 No active subscribers yet.");
  }
  
  let msg = "*📊 Subscribers (" + subs.length + ")*\n\n";
  subs.forEach(([id, u], i) => {
    const d = daysRemaining(u);
    msg += (i + 1) + ". `" + id + "` — " + d + "d remaining\n";
  });
  
  await ctx.reply(msg, { parse_mode: "Markdown" });
});

bot.command("pending", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  
  const pending = Object.entries(db.users).filter(
    ([_, u]) => u.pending_payment?.status === "pending"
  );
  
  if (!pending.length) {
    return ctx.reply("✅ No pending payment requests.");
  }
  
  let msg = "*💳 Pending Payments (" + pending.length + ")*\n\n";
  pending.forEach(([id, u], i) => {
    msg += (i + 1) + ". 👤 `" + id + "`\n   💰 " + CURRENCY + u.pending_payment.amount + "\n   📅 " + new Date(u.pending_payment.requested_at).toLocaleDateString() + "\n   Use /approve " + id + " 30\n\n";
  });
  
  const rows = pending.slice(0, 10).map(([id]) => [
    Markup.button.callback("✅ Approve " + id, "approve_" + id)
  ]);
  
  await ctx.reply(msg, {
    parse_mode: "Markdown",
    ...Markup.inlineKeyboard(rows),
  });
});

bot.action(/^approve_(\d+)$/, async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) {
    return ctx.answerCbQuery("⛔ Admin only.", { show_alert: true });
  }
  const targetId = ctx.match[1];
  const days = 30;
  
  if (!db.users[targetId]) db.users[targetId] = { watchlist: [], saved_at: [] };
  
  const now = new Date();
  const existingExpiry = db.users[targetId].subscription?.expires_at;
  let startDate = existingExpiry && new Date(existingExpiry) > now ? new Date(existingExpiry) : now;
  const expiryDate = new Date(startDate.getTime() + days * 24 * 60 * 60 * 1000);
  
  db.users[targetId].subscription = {
    activated_at: now.toISOString(),
    expires_at: expiryDate.toISOString(),
    plan: "monthly",
    amount: SUB_PRICE,
    approved_by: ctx.from.id.toString(),
    payment_method: "Airtel Money",
  };
  
  if (db.users[targetId].pending_payment) {
    db.users[targetId].pending_payment.status = "approved";
  }
  
  saveDB(db);
  
  await ctx.answerCbQuery("✅ Approved " + targetId + "!", { show_alert: true });
  try { await ctx.editMessageReplyMarkup({ inline_keyboard: [] }); } catch(e) {}
  
  try {
    await ctx.telegram.sendMessage(
      targetId,
      "🎉 *Subscription Activated!*\n\nYour ZenCinema premium is now active!\n📅 Expires: " + formatExpiry(expiryDate.toISOString()) + "\n\n👉 Join @Zainsdepinfactory and start watching!",
      { parse_mode: "Markdown" }
    );
  } catch(e) {}
  
  try { require("child_process").exec("bash /root/moviebot/deploy-site.sh", {cwd:"/root/moviesite"}); } catch(e) {}
});

bot.command("search", async (ctx) => {
  const query = ctx.message.text.replace(/^\/search\s*/i, "").trim();
  if (!query) return ctx.reply("Usage: /search [movie name]\nExample: /search Inception");

  await ctx.replyWithChatAction("typing");
  try {
    const results = await searchMovie(query);
    if (!results.length) return ctx.reply("❌ No movies found. Try a different search.");

    for (const movie of results.slice(0, 5)) {
      const year = movie.release_date?.split("-")[0] || "N/A";
      const rating = movie.vote_average?.toFixed(1) || "?";
      const title = movie.title;
      const desc = movie.overview?.slice(0, 200) + (movie.overview?.length > 200 ? "..." : "") || "No description available.";
      const poster = movie.poster_path ? `${TMDB_IMG}${movie.poster_path}` : null;

      const caption = `🎬 *${title}* (${year})  ⭐ ${rating}\n\n${desc}\n\nUse /save ${movie.id} to bookmark.`;

      try {
        if (poster) {
          await ctx.replyWithPhoto(
            { url: poster },
            {
              caption,
              parse_mode: "Markdown",
              ...Markup.inlineKeyboard([
                [
                  Markup.button.callback("❤️ Save", `save_${movie.id}`),
                  Markup.button.callback("🔗 Download", `download_${movie.id}`),
                ],
              ]),
            }
          );
        } else {
          throw new Error("no poster");
        }
      } catch (e) {
        await ctx.reply(caption, { parse_mode: "Markdown" });
      }
    }
  } catch (e) {
    ctx.reply("⚠️ Search failed. Please try again.");
  }
});

// Trending
bot.command("trending", async (ctx) => {
  await ctx.replyWithChatAction("typing");
  try {
    const trending = await getTrending();
    let msg = "*🔥 Trending This Week*\n\n";
    trending.forEach((m, i) => {
      const year = m.release_date?.split("-")[0] || "N/A";
      msg += `${i + 1}. *${m.title}* (${year}) ⭐ ${m.vote_average?.toFixed(1)}\n`;
    });
    msg += "\nTap a movie below to see details 👇";

    const buttons = trending.slice(0, 5).map(m => [
      Markup.button.callback(`${m.title}`, `details_${m.id}`)
    ]);

    await ctx.reply(msg, {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard(buttons),
    });
  } catch (e) {
    ctx.reply("⚠️ Could not fetch trending.");
  }
});

// Browse by genre
bot.command("browse", async (ctx) => {
  const genre = ctx.message.text.replace(/^\/browse\s*/i, "").trim();
  if (!genre) {
    const genreList = Object.keys(GENRE_MAP).join(", ");
    return ctx.reply(`Usage: /browse [genre]\n\nAvailable: ${genreList}\n\nExample: /browse Action`, { parse_mode: "Markdown" });
  }

  const genreId = GENRE_MAP[genre];
  if (!genreId) return ctx.reply(`❌ Genre "${genre}" not found. Try: Action, Comedy, Horror, Drama, Sci-Fi...`);

  await ctx.replyWithChatAction("typing");
  try {
    const movies = await getByGenre(genreId);
    if (!movies.length) return ctx.reply("No movies found in that genre.");

    let msg = `🎥 *${genre} Movies*\n\n`;
    movies.slice(0, 8).forEach((m, i) => {
      const year = m.release_date?.split("-")[0] || "N/A";
      msg += `${i + 1}. *${m.title}* (${year}) ⭐ ${m.vote_average?.toFixed(1)}\n`;
    });

    const buttons = movies.slice(0, 5).map(m => [
      Markup.button.callback(m.title, `details_${m.id}`)
    ]);

    await ctx.reply(msg, {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard(buttons),
    });
  } catch (e) {
    ctx.reply("⚠️ Search failed.");
  }
});

// Recent
bot.command("recent", async (ctx) => {
  const localMovies = db.movies || [];
  if (!localMovies.length) {
    return ctx.reply("📂 No movies in the catalog yet. Use /trending to see what's popular!");
  }
  const recent = localMovies.slice(-10).reverse();
  let msg = "*📌 Recently Added*\n\n";
  recent.forEach((m, i) => {
    msg += `${i + 1}. *${m.title}* (${m.year || "N/A"}) — ${m.quality || "HD"}\n`;
  });
  await ctx.reply(msg, { parse_mode: "Markdown" });
});

// Top rated
bot.command("top", async (ctx) => {
  await ctx.replyWithChatAction("typing");
  try {
    const { data } = await tmdb.get("/movie/top_rated");
    const top = data.results.slice(0, 10);
    let msg = "*⭐ Top Rated Movies*\n\n";
    top.forEach((m, i) => {
      const year = m.release_date?.split("-")[0] || "N/A";
      msg += `${i + 1}. *${m.title}* (${year}) ⭐ ${m.vote_average?.toFixed(1)}\n`;
    });
    const buttons = top.slice(0, 5).map(m => [
      Markup.button.callback(m.title, `details_${m.id}`)
    ]);
    await ctx.reply(msg, { parse_mode: "Markdown", ...Markup.inlineKeyboard(buttons) });
  } catch (e) { ctx.reply("⚠️ Could not fetch top rated."); }
});

// Random
bot.command("random", async (ctx) => {
  await ctx.replyWithChatAction("typing");
  try {
    const { data } = await tmdb.get("/movie/popular", { params: { page: Math.floor(Math.random() * 20) + 1 } });
    const movie = data.results[Math.floor(Math.random() * data.results.length)];
    const details = await getMovieDetails(movie.id);
    const year = details.release_date?.split("-")[0] || "N/A";
    const trailer = getTrailerUrl(details.videos);
    const poster = details.poster_path ? `${TMDB_IMG}${details.poster_path}` : null;
    const genres = details.genres?.map(g => g.name).join(", ") || "N/A";

    let caption = `🎲 *${details.title}* (${year})\n\n⭐ ${details.vote_average?.toFixed(1)} | ${genres}\n\n${details.overview?.slice(0, 300) || "No description."}`;
    if (trailer) caption += `\n\n🎬 [Watch Trailer](${trailer})`;

    try {
      if (poster) {
        await ctx.replyWithPhoto(
          { url: poster },
          {
            caption,
            parse_mode: "Markdown",
            ...Markup.inlineKeyboard([
              [Markup.button.callback("📄 Details", `details_${details.id}`)],
              [Markup.button.callback("🔗 Get Movie", `download_${details.id}`)],
            ]),
          }
        );
      } else { throw new Error("no poster"); }
    } catch (e) {
      await ctx.reply(caption, { parse_mode: "Markdown" });
    }
  } catch (e) { ctx.reply("⚠️ Random pick failed."); }
});

// ===== CALLBACK HANDLERS =====

// Genre selection
bot.action("genres", async (ctx) => {
  await ctx.answerCbQuery();
  const rows = [];
  const genres = Object.keys(GENRE_MAP);
  for (let i = 0; i < genres.length; i += 3) {
    rows.push(genres.slice(i, i + 3).map(g => Markup.button.callback(g, `genre_${g}`)));
  }
  await ctx.editMessageCaption("🎥 *Browse by Genre*\n\nPick a genre:", {
    parse_mode: "Markdown",
    ...Markup.inlineKeyboard(rows),
  });
});

bot.action(/genre_(.+)/, async (ctx) => {
  const genre = ctx.match[1];
  await ctx.answerCbQuery(`Loading ${genre}...`);
  const genreId = GENRE_MAP[genre];
  if (!genreId) return ctx.reply("Genre not found.");

  try {
    const movies = await getByGenre(genreId);
    let msg = `🎥 *${genre} Movies*\n\n`;
    movies.slice(0, 8).forEach((m, i) => {
      const year = m.release_date?.split("-")[0] || "N/A";
      msg += `${i + 1}. *${m.title}* (${year}) ⭐ ${m.vote_average?.toFixed(1)}\n`;
    });
    const buttons = movies.slice(0, 5).map(m => [
      Markup.button.callback(m.title.slice(0, 30), `details_${m.id}`)
    ]);
    buttons.push([Markup.button.callback("◀️ Back to Genres", "genres")]);

    await ctx.editMessageCaption(msg, {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard(buttons),
    });
  } catch (e) { ctx.reply("⚠️ Failed."); }
});

// Trending button
bot.action("trending", async (ctx) => {
  await ctx.answerCbQuery();
  try {
    const trending = await getTrending();
    let msg = "*🔥 Trending This Week*\n\n";
    trending.slice(0, 5).forEach((m, i) => {
      const year = m.release_date?.split("-")[0] || "N/A";
      msg += `${i + 1}. *${m.title}* (${year}) ⭐ ${m.vote_average?.toFixed(1)}\n`;
    });
    const buttons = trending.slice(0, 5).map(m => [
      Markup.button.callback(m.title.slice(0, 30), `details_${m.id}`)
    ]);
    await ctx.editMessageCaption(msg, {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard(buttons),
    });
  } catch (e) { ctx.reply("⚠️ Failed."); }
});


// ===== FREE TRIAL =====
bot.command("trial", async (ctx) => {
  const uid = ctx.from.id.toString();
  
  if (hasUsedTrial(uid)) {
    if (isOnTrial(uid)) {
      const days = daysRemaining(uid);
      return ctx.reply(
        "🎁 *You already have an active free trial!*\n\n📅 " + days + " days remaining\nExpires: " + formatExpiry(db.users[uid].subscription.expires_at) + "\n\nEnjoy! 🎬",
        { parse_mode: "Markdown" }
      );
    }
    return ctx.reply(
      "❌ You've already used your free trial.\n\nSubscribe for " + CURRENCY + SUB_PRICE + "/month to continue: /subscribe",
      { parse_mode: "Markdown" }
    );
  }
  
  const expiry = activateTrial(uid);
  await ctx.reply(
    "🎁 *FREE 7-DAY TRIAL ACTIVATED!*\n\n" +
    "📅 Expires: " + formatExpiry(expiry.toISOString()) + "\n" +
    "You now have full access to the movie catalog!\n\n" +
    "👉 Join @Zainsdepinfactory to start watching!\n\n" +
    "After your trial, it's just " + CURRENCY + SUB_PRICE + "/month to continue.",
    {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard([
        [Markup.button.url("📢 Join Channel", "https://t.me/Zainsdepinfactory")],
      ]),
    }
  );
  
  // Notify admins
  const adminMsg = "🎁 *Free Trial Activated*\n\n👤 " + ctx.from.first_name + " (@" + (ctx.from.username || "N/A") + ")\n🆔 `" + uid + "`\n📅 Expires: " + formatExpiry(expiry.toISOString());
  for (const adminId of ADMINS) {
    try { await ctx.telegram.sendMessage(adminId, adminMsg, { parse_mode: "Markdown" }); } catch(e) {}
  }
  try { require("child_process").exec("bash /root/moviebot/deploy-site.sh", {cwd:"/root/moviesite"}); } catch(e) {}
});

bot.action("activate_trial", async (ctx) => {
  const uid = ctx.from.id.toString();
  
  if (hasUsedTrial(uid)) {
    if (isOnTrial(uid)) {
      return ctx.answerCbQuery("✅ You already have an active trial!", { show_alert: true });
    }
    return ctx.answerCbQuery("❌ Trial already used. Use /subscribe", { show_alert: true });
  }
  
  const expiry = activateTrial(uid);
  await ctx.answerCbQuery("🎁 7-day trial activated!", { show_alert: true });
  await ctx.reply(
    "🎁 *FREE 7-DAY TRIAL ACTIVATED!*\n\n" +
    "📅 Expires: " + formatExpiry(expiry.toISOString()) + "\n" +
    "👉 Join @Zainsdepinfactory and start watching!",
    { parse_mode: "Markdown" }
  );
  
  const adminMsg = "🎁 *Free Trial Activated*\n\n👤 " + ctx.from.first_name + "\n🆔 `" + uid + "`\n📅 Expires: " + formatExpiry(expiry.toISOString());
  for (const adminId of ADMINS) {
    try { await ctx.telegram.sendMessage(adminId, adminMsg, { parse_mode: "Markdown" }); } catch(e) {}
  }
  try { require("child_process").exec("bash /root/moviebot/deploy-site.sh", {cwd:"/root/moviesite"}); } catch(e) {}
});

// Search button
bot.action("search", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("🔍 Send me a movie name to search!\n\nExample: `/search Inception`", { parse_mode: "Markdown" });
});

// Movie details
bot.action(/details_(\d+)/, async (ctx) => {
  const id = ctx.match[1];
  await ctx.answerCbQuery("Loading details...");

  try {
    const movie = await getMovieDetails(id);
    const year = movie.release_date?.split("-")[0] || "N/A";
    const runtime = movie.runtime ? `${movie.runtime} min` : "N/A";
    const genres = movie.genres?.map(g => g.name).join(", ") || "N/A";
    const trailer = getTrailerUrl(movie.videos);
    const poster = movie.poster_path ? `${TMDB_IMG}${movie.poster_path}` : null;
    const rating = movie.vote_average?.toFixed(1) || "?";
    const tagline = movie.tagline ? `*${movie.tagline}*\n\n` : "";

    let caption = `🎬 *${movie.title}* (${year})\n` +
      `${stars(movie.vote_average)} ${rating}/10\n\n` +
      `📅 *Release:* ${movie.release_date || "N/A"}\n` +
      `⏱ *Runtime:* ${runtime}\n` +
      `🎭 *Genres:* ${genres}\n` +
      `🌍 *Language:* ${movie.original_language?.toUpperCase() || "N/A"}\n\n` +
      `${tagline}${movie.overview?.slice(0, 400) || "No description."}`;

    if (trailer) caption += `\n\n🎬 [Watch Trailer](${trailer})`;

    const buttons = [];
    if (trailer) buttons.push([Markup.button.url("🎬 Watch Trailer", trailer)]);
    buttons.push([Markup.button.callback("🔗 Get Download", `download_${id}`)]);
    buttons.push([Markup.button.callback("❤️ Save to Watchlist", `save_${id}`)]);

    try {
      if (poster) {
        await ctx.replyWithPhoto(
          { url: poster },
          {
            caption,
            parse_mode: "Markdown",
            ...Markup.inlineKeyboard(buttons),
          }
        );
      } else { throw new Error("no poster"); }
    } catch (e) {
      await ctx.reply(caption, { parse_mode: "Markdown", ...Markup.inlineKeyboard(buttons) });
    }
  } catch (e) { ctx.reply("⚠️ Failed to load details."); }
});

// Save to watchlist
bot.action(/save_(\d+)/, async (ctx) => {
  const id = ctx.match[1];
  const userId = ctx.from.id.toString();
  if (!db.users[userId]) db.users[userId] = { watchlist: [], saved_at: [] };
  if (db.users[userId].watchlist.includes(id)) {
    return ctx.answerCbQuery("✅ Already in your watchlist!", { show_alert: false });
  }
  db.users[userId].watchlist.push(id);
  db.users[userId].saved_at.push(Date.now());
  saveDB(db);
  await ctx.answerCbQuery("❤️ Saved to your watchlist!", { show_alert: true });
});

// Watchlist command
bot.command("watchlist", async (ctx) => {
  const userId = ctx.from.id.toString();
  const user = db.users[userId];
  if (!user || !user.watchlist.length) {
    return ctx.reply("📂 Your watchlist is empty. Save movies with /save while viewing them!");
  }

  let msg = "*📂 Your Watchlist*\n\n";
  for (const id of user.watchlist.slice(-10).reverse()) {
    try {
      const movie = await getMovieDetails(id);
      const year = movie.release_date?.split("-")[0] || "N/A";
      msg += `• *${movie.title}* (${year}) ⭐ ${movie.vote_average?.toFixed(1)}\n`;
    } catch { msg += `• Movie #${id}\n`; }
  }
  msg += "\nUse /movie [title] to find where to download.";

  await ctx.reply(msg, { parse_mode: "Markdown" });
});

// Download button (placeholder for actual file links)
bot.action(/download_(\d+)/, async (ctx) => {
  const id = ctx.match[1];
  await ctx.answerCbQuery("Checking availability...");

  try {
    const movie = await getMovieDetails(id);
    const year = movie.release_date?.split("-")[0] || "N/A";

    // Check if movie exists in local catalog
    const local = db.movies.find(m => m.tmdb_id == id || m.title.toLowerCase() === movie.title.toLowerCase());

    const caption = `🎬 *${movie.title}* (${year})\n\n` +
      (local
        ? `✅ *Available in our catalog!*\n\n📦 Quality: ${local.quality || "HD"}\n📏 Size: ${local.size || "N/A"}\n📂 File: ${local.file_name || "Ready"}\n\n🔽 Click below to download:`
        : `🔍 *Not in our catalog yet*\n\nThis movie hasn't been uploaded yet. Request it in the channel!\n\n📢 Join our channel to get notified when it's added.\n\nOr watch the trailer in the meantime 👇`);

    const buttons = [];
    if (local?.download_link) {
      buttons.push([Markup.button.url("📥 Download Now", local.download_link)]);
    }
    if (CHANNEL_ID) {
      buttons.push([Markup.button.url("📢 Join Channel", `https://t.me/${CHANNEL_ID.replace("@", "")}`)]);
    }

    try {
      if (local?.poster || movie.poster_path) {
        await ctx.replyWithPhoto(
          { url: local?.poster || `${TMDB_IMG}${movie.poster_path}` },
          { caption, parse_mode: "Markdown", ...Markup.inlineKeyboard(buttons) }
        );
      } else { throw new Error("no poster"); }
    } catch (e) {
      await ctx.reply(caption, { parse_mode: "Markdown", ...Markup.inlineKeyboard(buttons) });
    }
  } catch (e) { ctx.reply("⚠️ Could not find movie info."); }
});

// ===== ADMIN COMMANDS =====

// Admin: Add a movie to the catalog
bot.command("addmovie", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  const args = ctx.message.text.replace(`/addmovie`, "").trim();
  if (!args) return ctx.reply("Usage: /addmovie Title|Quality|Size|Link\n\nExample:\n/addmovie TikTok Video|HD|30MB|https://t.me/Zainsdepinfactory/10");

  const parts = args.split("|").map(s => s.trim());
  const [title, quality = "HD", size = "", download_link = ""] = parts;

  try {
    let poster = "";
    try {
      const results = await searchMovie(title);
      if (results.length > 0) {
        const movie = results[0];
        const details = await getMovieDetails(movie.id);
        poster = movie.poster_path ? `${TMDB_IMG}${movie.poster_path}` : "";
      }
    } catch (e) { /* TMDB optional */ }

    const entry = {
      id: Date.now().toString(36),
      title: title,
      quality, size, download_link,
      poster, year: "",
      genres: ["User Upload"],
      added_at: new Date().toISOString(),
    };

    db.movies.push(entry);
    saveDB(db);
    try { require("child_process").exec("bash /root/moviebot/deploy-site.sh", {cwd:"/root/moviesite"}); } catch(e) {}

    await ctx.reply(`✅ *"${title}"* added to catalog!\nQuality: ${quality} | Size: ${size || "N/A"}`, { parse_mode: "Markdown" });

    if (CHANNEL_ID) {
      const caption = `🎬 *${title}*\n📦 ${quality}${size ? " | " + size : ""}\n\n🔽 Download👇`;
      const buttons = download_link ? [[Markup.button.url("📥 Download", download_link)]] : [];
      try { await ctx.telegram.sendMessage(CHANNEL_ID, caption, { parse_mode: "Markdown", ...Markup.inlineKeyboard(buttons) }); } catch(e) {}
    }
  } catch (e) {
    ctx.reply("❌ Failed: " + e.message);
  }
});

// Admin: List catalog
bot.command("catalog", async (ctx) => {
  if (!db.movies.length) return ctx.reply("📂 No movies in catalog. Use /addmovie to add some.");

  let msg = `*📂 Movie Catalog (${db.movies.length} movies)*\n\n`;
  db.movies.slice(-15).reverse().forEach((m, i) => {
    msg += `${i + 1}. *${m.title}* (${m.year}) — ${m.quality}\n`;
  });
  await ctx.reply(msg, { parse_mode: "Markdown" });
});

// Admin: Stats
bot.command("stats", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  const userCount = Object.keys(db.users).length;
  const totalSaved = Object.values(db.users).reduce((sum, u) => sum + (u.watchlist?.length || 0), 0);
  const msg =
    `📊 *Bot Statistics*\n\n` +
    `🎬 Movies in catalog: ${db.movies.length}\n` +
    `👥 Users: ${userCount}\n` +
    `❤️ Total saves: ${totalSaved}\n` +
    `📁 DB size: ${(fs.statSync(DB_PATH).size / 1024).toFixed(1)} KB`;

  await ctx.reply(msg, { parse_mode: "Markdown" });
});

// ===== POST TO CHANNEL (helper for manual use) =====
bot.command("post", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  if (!CHANNEL_ID) return ctx.reply("❌ No CHANNEL_ID configured.");

  const movieId = ctx.message.text.replace(/^\/post\s*/i, "").trim();
  if (!movieId) {
    // Post a random trending movie to channel
    try {
      const trending = await getTrending();
      const movie = trending[0];
      const details = await getMovieDetails(movie.id);
      const poster = movie.poster_path ? `${TMDB_IMG}${movie.poster_path}` : null;
      const year = movie.release_date?.split("-")[0] || "N/A";
      const genres = details.genres?.map(g => g.name).join(", ") || "N/A";

      const caption =
        `🔥 *Trending Now*\n\n` +
        `🎬 *${movie.title}* (${year})\n` +
        `⭐ ${movie.vote_average?.toFixed(1)} | ${genres}\n\n` +
        `${movie.overview?.slice(0, 200) || ""}\n\n` +
        `📥 Available in our catalog! Reply or use /search to find it.`;

      if (poster) {
        await ctx.telegram.sendPhoto(CHANNEL_ID, { url: poster }, {
          caption,
          parse_mode: "Markdown",
          ...Markup.inlineKeyboard([
            [Markup.button.url("🎬 Watch Trailer", `https://www.youtube.com/results?search_query=${encodeURIComponent(movie.title + " trailer")}`)],
          ]),
        });
      }
      await ctx.reply("✅ Posted trending movie to channel!");
    } catch (e) { ctx.reply("⚠️ Failed to post."); }
  }
});

// ===== INLINE MODE (search from any chat) =====
bot.on("inline_query", async (ctx) => {
  const query = ctx.inlineQuery.query.trim();
  if (!query) return;

  try {
    const results = await searchMovie(query);
    const articles = results.slice(0, 5).map(m => ({
      type: "article",
      id: String(m.id),
      title: m.title,
      description: `${m.release_date?.split("-")[0] || "N/A"} ⭐ ${m.vote_average?.toFixed(1)}`,
      thumb_url: m.poster_path ? `${TMDB_IMG}${m.poster_path}` : undefined,
      input_message_content: {
        message_text:
          `🎬 *${m.title}*\n⭐ ${m.vote_average?.toFixed(1)} | ${m.release_date?.split("-")[0] || "N/A"}\n\n` +
          `${m.overview?.slice(0, 200) || ""}\n\n🔍 Use @bot to search more!`,
        parse_mode: "Markdown",
      },
      reply_markup: Markup.inlineKeyboard([
        [Markup.button.callback("📄 Details", `details_${m.id}`)],
      ]).reply_markup,
    }));

    await ctx.answerInlineQuery(articles, { cache_time: 300 });
  } catch (e) { /* silent */ }
});

bot.command("addadmin", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  const args = ctx.message.text.replace(/^\/addadmin\s*/i, "").trim();
  if (!args) return ctx.reply("Usage: /addadmin user_id\n\nAsk them to message @userinfobot to get their ID.");
  const id = args.replace(/[^0-9]/g, "");
  if (!id) return ctx.reply("Invalid ID.");
  ADMINS.add(id);
  await ctx.reply(`✅ Added user ${id} as admin! They can now use /addmovie, /upload, /catalog.`);
});

// ===== UPLOAD WORKFLOW =====
bot.command("upload", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  await ctx.reply(
    "📤 *Upload a Movie - Step by Step*\n\n" +
    "1️⃣ Upload the movie file to @Zainsdepinfactory channel\n" +
    "2️⃣ Tap the file → Copy Message Link\n" +
    "3️⃣ Use: /addmovie Title|Quality|Size|DownloadLink\n\n" +
    "Example: /addmovie Avengers Endgame|1080p|1.4GB|https:\/\/t.me\/Zainsdepinfactory\/123\n\n" +
    "Or just add the movie info first, edit the link later.",
    { parse_mode: "Markdown" }
  );
});


// ===== POSTER MANAGEMENT =====
bot.command("setposter", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  const args = ctx.message.text.replace(/^\/setposter\s*/i, "").trim();
  if (!args) {
    let list = "";
    db.movies.slice(-20).reverse().forEach((m, i) => {
      list += `${i + 1}. *${m.title}* (id: ${m.id})\n`;
    });
    return ctx.reply(
      "Usage: /setposter [movie_id] [TMDB title to search]\n\n" +
      "Or: /setposter [movie_id] [direct poster URL]\n\n" +
      "Recent movies:\n" + (list || "No movies in catalog"),
      { parse_mode: "Markdown" }
    );
  }
  
  const parts = args.split(/\s+/);
  const movieId = parts[0];
  const searchQuery = parts.slice(1).join(" ");
  
  const movie = db.movies.find(m => m.id === movieId);
  if (!movie) return ctx.reply("❌ Movie not found. Use /catalog to see movie IDs.");
  
  if (!searchQuery) {
    return ctx.reply("❌ Specify a title to search on TMDB, or a direct poster URL.");
  }
  
  // Check if it's a direct URL
  if (searchQuery.startsWith("http://") || searchQuery.startsWith("https://")) {
    movie.poster = searchQuery;
    saveDB(db);
    await ctx.reply("✅ Poster URL updated!\n🎬 *" + movie.title + "*", { parse_mode: "Markdown" });
    try { require("child_process").exec("bash /root/moviebot/deploy-site.sh", {cwd:"/root/moviesite"}); } catch(e) {}
    return;
  }
  
  // Search TMDB
  try {
    const results = await searchMovie(searchQuery);
    if (!results.length) return ctx.reply('\u274c No TMDB results for \u201c' + searchQuery + '\u201d');
    
    // Show choices
    const buttons = results.slice(0, 5).map(m => [
      Markup.button.callback(
        m.title.slice(0, 35) + " (" + (m.release_date?.split("-")[0] || "?") + ")",
        "posterpick_" + movieId + "_" + m.id
      )
    ]);
    
    await ctx.reply("🎬 Select poster for *" + movie.title + "*:", {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard(buttons),
    });
  } catch (e) {
    ctx.reply("❌ TMDB search failed: " + e.message);
  }
});

// Handle poster selection
bot.action(/posterpick_(\S+)_(\d+)/, async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) {
    return ctx.answerCbQuery("⛔ Admin only.", { show_alert: true });
  }
  const movieId = ctx.match[1];
  const tmdbId = ctx.match[2];
  
  const movie = db.movies.find(m => m.id === movieId);
  if (!movie) return ctx.answerCbQuery("❌ Movie not found", { show_alert: true });
  
  try {
    const details = await getMovieDetails(tmdbId);
    if (details.poster_path) {
      movie.poster = `${TMDB_IMG}${details.poster_path}`;
      if (!movie.year) movie.year = details.release_date?.split("-")[0] || "";
      saveDB(db);
      await ctx.answerCbQuery("✅ Poster set!", { show_alert: true });
      try { await ctx.editMessageReplyMarkup({ inline_keyboard: [] }); } catch(e) {}
      try { require("child_process").exec("bash /root/moviebot/deploy-site.sh", {cwd:"/root/moviesite"}); } catch(e) {}
    } else {
      await ctx.answerCbQuery("❌ No poster for this TMDB entry", { show_alert: true });
    }
  } catch(e) {
    await ctx.answerCbQuery("❌ Failed", { show_alert: true });
  }
});

// ===== ERROR HANDLER =====
bot.catch((err, ctx) => {
  console.error(`Error for ${ctx.updateType}:`, err.message);
});


// ===== AUTO-DETECT CHANNEL POSTS =====
bot.on("channel_post", async (ctx) => {
  try {
    const msg = ctx.channelPost;
    if (!msg) return;
    
    // Only process messages from our channel
    const chatId = String(msg.chat.id);
    const channelUsername = msg.chat.username ? "@" + msg.chat.username : "";
    
    // Check if this is our target channel
    const ourChannel = String(CHANNEL_ID || "").replace("@", "").toLowerCase();
    const thisChannel = (channelUsername || chatId).replace("@", "").toLowerCase();
    if (ourChannel && thisChannel !== ourChannel && chatId !== ourChannel) return;
    
    // Detect file/video uploads
    const file = msg.video || msg.document || msg.animation || msg.photo?.[0];
    if (!file) return;
    
    // Build download link
    let downloadLink = "";
    try {
      // Try to get message link
      if (msg.chat.username) {
        downloadLink = `https://t.me/${msg.chat.username}/${msg.message_id}`;
      }
    } catch(e) { /* ignore */ }
    
    // Get file name as title
    let title = file.file_name || "Untitled";
    // Remove extension
    title = title.replace(/\.[^.]+$/, "").replace(/[_]/g, " ").trim();
    if (!title) title = "Video " + msg.message_id;
    
    // Determine quality
    let quality = "HD";
    if (file.mime_type) {
      if (file.mime_type.includes("4k") || file.mime_type.includes("2160")) quality = "4K";
      else if (file.mime_type.includes("1080")) quality = "1080p";
      else if (file.mime_type.includes("720")) quality = "720p";
    }
    
    // Calculate size
    let size = "";
    if (file.file_size) {
      const mb = file.file_size / (1024 * 1024);
      size = mb >= 1000 ? `${(mb/1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
    }
    
    // Check if already in catalog
    const exists = db.movies.some(m => 
      m.title.toLowerCase() === title.toLowerCase() || 
      (downloadLink && m.download_link === downloadLink)
    );
    if (exists) return; // Skip duplicates
    
    // Auto-detect poster from message
    let poster = "";
    
    // Try TMDB search for poster
    try { poster = await getPosterForTitle(title); } catch(e) {}
    
    // If no TMDB poster and this is a video with thumbnail, get Telegram thumbnail
    if (!poster && msg.video && msg.video.thumbnail) {
      try {
        const thumbFileId = msg.video.thumbnail.file_id;
        if (thumbFileId) {
          const fileLink = await ctx.telegram.getFileLink(thumbFileId);
          poster = fileLink.href;
        }
      } catch(e) { /* thumbnail optional */ }
    }
    
    const entry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: title,
      quality, size,
      download_link: downloadLink,
      poster, year: "",
      genres: ["Upload"],
      added_at: new Date().toISOString(),
      auto_detected: true,
      file_id: file.file_id || "",
    };
    
    db.movies.push(entry);
    saveDB(db);
    
    console.log(`📦 Auto-added: ${title} (${quality}, ${size || "?"})`);
    
    // Trigger site deploy
    try { require("child_process").exec("bash /root/moviebot/deploy-site.sh", {cwd:"/root/moviesite"}); } catch(e) {}
    
    // Notify admins
    const adminMsg = `📦 *Auto-Added!*
🎬 ${title}\n📦 ${quality}${size ? " | " + size : ""}\n📎 ${downloadLink || "No link"}`;
    for (const adminId of ADMINS) {
      try {
        await ctx.telegram.sendMessage(adminId, adminMsg, { parse_mode: "Markdown" });
      } catch(e) {}
    }
  } catch (e) {
    console.error("Channel post error:", e.message);
  }
});

// ===== LAUNCH =====
console.log("🎬 MovieBot starting...");
console.log(`   TMDB: connected`);
console.log(`   Channel: ${CHANNEL_ID || "not configured"}`);
console.log(`   Owner: ${OWNER_ID || "not configured"}`);
console.log(`   Users: ${Object.keys(db.users).length}`);
console.log(`   Catalog: ${db.movies.length} movies`);

// Launch with retry - exit on failure so PM2 can restart cleanly
async function startBot() {
  for (let i = 0; i < 3; i++) {
    try {
      await bot.telegram.deleteWebhook({drop_pending_updates:true});
      await bot.launch({ dropPendingUpdates: true });
      console.log("✅ MovieBot is running!");
      return;
    } catch (e) {
      console.error("❌ Attempt " + (i+1) + " failed:", e.message);
      if (i < 2) await new Promise(r => setTimeout(r, 5000));
    }
  }
  console.error("❌ Bot failed after 3 attempts, exiting");
  process.exit(1);
}
startBot();

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
