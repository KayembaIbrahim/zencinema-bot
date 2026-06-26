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

// ===== TMDB HELPERS =====
const tmdb = axios.create({
  baseURL: "https://api.themoviedb.org/3",
  params: { api_key: TMDB_KEY, language: "en-US" },
});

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
    `🔍 \`/search [name]\` — Search movies\n` +
    `🔥 \`/trending\` — Trending this week\n` +
    `🎥 \`/browse [genre]\` — Browse by genre (Action, Horror, Comedy...)\n` +
    `📌 \`/recent\` — Most recent added movies\n` +
    `⭐ \`/top\` — Top rated movies\n` +
    `🎲 \`/random\` — Surprise me!\n\n` +
    `*Your catalog* — use /save while viewing to bookmark movies\n` +
    `Use /watchlist to see your saved movies.`,
    { parse_mode: "Markdown" }
  );
});

// Search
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
  const args = ctx.message.text.replace(/^\/addmovie\s*/i, "").trim();
  if (!args) return ctx.reply("Usage: /addmovie title|quality|size|link\nExample: /addmovie Inception|1080p|1.4GB|https://t.me/...");

  const parts = args.split("|").map(s => s.trim());
  const [title, quality = "HD", size = "", download_link = ""] = parts;

  try {
    const results = await searchMovie(title);
    if (!results.length) return ctx.reply("❌ Could not find that movie on TMDB.");

    const movie = results[0];
    const details = await getMovieDetails(movie.id);
    const entry = {
      id: Date.now().toString(36),
      tmdb_id: movie.id,
      title: movie.title,
      year: movie.release_date?.split("-")[0] || "N/A",
      quality,
      size,
      download_link,
      poster: movie.poster_path ? `${TMDB_IMG}${movie.poster_path}` : "",
      genres: details.genres?.map(g => g.name) || [],
      rating: movie.vote_average,
      added_at: new Date().toISOString(),
    };

    db.movies.push(entry);
    saveDB(db);
    // Auto-deploy site
    try { require("child_process").exec("bash /root/moviebot/deploy-site.sh"); } catch(e) { console.error("Deploy failed:", e.message); }
    await ctx.reply(`✅ *"${movie.title}"* added to catalog!\nQuality: ${quality} | Size: ${size}`, { parse_mode: "Markdown" });

    // Also post to channel if configured
    if (CHANNEL_ID) {
      const genres = details.genres?.map(g => g.name).join(", ") || "N/A";
      const caption =
        `🎬 *${movie.title}* (${entry.year})\n\n` +
        `⭐ ${movie.vote_average?.toFixed(1)} | ${genres}\n` +
        `📦 *Quality:* ${quality}\n` +
        `📏 *Size:* ${size || "N/A"}\n\n` +
        `${details.overview?.slice(0, 300) || ""}\n\n` +
        `🔽 *Download:* 👇`;

      const buttons = [];
      if (download_link) buttons.push([Markup.button.url("📥 Download Now", download_link)]);
      buttons.push([Markup.button.url("🎬 Watch Trailer", `https://www.youtube.com/results?search_query=${encodeURIComponent(movie.title + " trailer")}`)]);

      await ctx.telegram.sendPhoto(
        CHANNEL_ID,
        { url: entry.poster || `${TMDB_IMG}${movie.poster_path}` },
        {
          caption,
          parse_mode: "Markdown",
          ...Markup.inlineKeyboard(buttons),
        }
      );
    }
  } catch (e) {
    ctx.reply("⚠️ Failed to add movie.");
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

// ===== ERROR HANDLER =====
bot.catch((err, ctx) => {
  console.error(`Error for ${ctx.updateType}:`, err.message);
});

// ===== LAUNCH =====
console.log("🎬 MovieBot starting...");
console.log(`   TMDB: connected`);
console.log(`   Channel: ${CHANNEL_ID || "not configured"}`);
console.log(`   Owner: ${OWNER_ID || "not configured"}`);
console.log(`   Users: ${Object.keys(db.users).length}`);
console.log(`   Catalog: ${db.movies.length} movies`);

bot.launch().then(() => {
  console.log("✅ MovieBot is running!");
}).catch(e => {
  console.error("❌ Failed to start:", e.message);
});

// Graceful stop
process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
