import re

with open('/root/moviebot/bot.js', 'r') as f:
    content = f.read()

# ===== 1. Add subscription helpers after data store section =====
sub_helpers = '''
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
'''

content = content.replace("// ===== TMDB HELPERS =====", sub_helpers + "\n// ===== TMDB HELPERS =====")

# ===== 2. Update help command to mention subscribe =====
content = content.replace(
    "🎲 `/random` — Surprise me!",
    "🎲 `/random` — Surprise me!\n💳 `/subscribe` — Subscribe ($2/month)\n✅ `/check` — Check subscription"
)

# ===== 3. Add subscription commands after help command =====
sub_commands = '''
// ===== SUBSCRIPTION COMMANDS =====
bot.command("subscribe", async (ctx) => {
  const uid = ctx.from.id.toString();
  const name = ctx.from.first_name || "User";
  
  if (hasActiveSub(uid)) {
    const days = daysRemaining(uid);
    return ctx.reply(
      "✅ *You already have an active subscription!*\\n\\n📅 Expires: " + formatExpiry(db.users[uid].subscription.expires_at) + "\\n⏱ " + days + " days remaining\\n\\nEnjoy premium content in @Zainsdepinfactory 🎬",
      { parse_mode: "Markdown" }
    );
  }
  
  await ctx.reply(
    "🎬 *ZenCinema Premium*\\n\\n" +
    "Get access to the full movie catalog for just *" + CURRENCY + SUB_PRICE + "/month*!\\n\\n" +
    "📺 Watch & download unlimited movies\\n🎥 HD & 4K quality\\n⚡ Instant access\\n🚫 No ads\\n\\n" +
    "*How to Pay:*\\n\\n" +
    "1️⃣ Send *" + CURRENCY + SUB_PRICE + "* to Airtel Money:\\n" +
    "   📞 *" + AIRTEL_NUMBER + "*\\n" +
    "   👤 *" + AIRTEL_NAME + "*\\n\\n" +
    "2️⃣ In the payment reason, put your *Telegram ID*:\\n" +
    "   `" + uid + "` (tap to copy 👆)\\n\\n" +
    "3️⃣ After payment, type /paid\\n\\n" +
    "Your subscription activates within 24 hours after admin verification.",
    {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard([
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
    "✅ *Payment request submitted!*\\n\\n" +
    "📞 " + AIRTEL_NUMBER + " (" + AIRTEL_NAME + ")\\n💰 " + CURRENCY + SUB_PRICE + "\\n\\n" +
    "An admin will verify and activate your subscription soon.\\nThis usually takes a few hours.\\n\\n" +
    "⏱ *Keep your payment receipt!*",
    { parse_mode: "Markdown" }
  );
  
  const adminMsg = 
    "💳 *New Payment Request*\\n\\n" +
    "👤 *" + name + "* (@" + username + ")\\n🆔 `" + uid + "`\\n💰 " + CURRENCY + SUB_PRICE + "\\n📞 " + AIRTEL_NUMBER + "\\n\\n" +
    "Use /approve " + uid + " 30 to activate subscription.\\nUse /reject " + uid + " to reject.";
  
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
    "✅ *Payment request submitted!*\\n\\n" +
    "📞 " + AIRTEL_NUMBER + " (" + AIRTEL_NAME + ")\\n💰 " + CURRENCY + SUB_PRICE + "\\n\\n" +
    "An admin will verify and activate your subscription soon.\\n" +
    "⏱ *Keep your payment receipt!*",
    { parse_mode: "Markdown" }
  );
  
  const adminMsg = 
    "💳 *New Payment Request*\\n\\n" +
    "👤 *" + name + "* (@" + username + ")\\n🆔 `" + uid + "`\\n💰 " + CURRENCY + SUB_PRICE + "\\n📞 " + AIRTEL_NUMBER + "\\n\\n" +
    "Use /approve " + uid + " 30 to activate.\\nUse /reject " + uid + " to reject.";
  
  for (const adminId of ADMINS) {
    try {
      await ctx.telegram.sendMessage(adminId, adminMsg, { parse_mode: "Markdown" });
    } catch(e) {}
  }
});

bot.command("check", async (ctx) => {
  const uid = ctx.from.id.toString();
  if (!hasActiveSub(uid)) {
    return ctx.reply(
      "❌ *No active subscription*\\n\\nSubscribe for " + CURRENCY + SUB_PRICE + "/month to access the full movie catalog!\\n\\n👉 Type /subscribe to get started.",
      { parse_mode: "Markdown" }
    );
  }
  const days = daysRemaining(uid);
  await ctx.reply(
    "✅ *Subscription Active*\\n\\n" +
    "📅 Expires: " + formatExpiry(db.users[uid].subscription.expires_at) + "\\n" +
    "⏱ " + days + " days remaining\\n\\n" +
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
  const text = ctx.message.text.replace(/^\\/approve\\s*/i, "").trim();
  const args = text.split(/\\s+/);
  if (args.length < 2) {
    let pendingList = "";
    const pending = Object.entries(db.users).filter(([_, u]) => u.pending_payment?.status === "pending");
    if (pending.length) {
      pendingList = "\\n*Pending requests:*\\n" + pending.map(([id]) => "🆔 `" + id + "`").join("\\n");
    }
    return ctx.reply(
      "Usage: /approve [user_id] [days]\\n\\nExample: /approve 955396728 30" + pendingList,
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
    "✅ *Subscription Activated!*\\n\\n" +
    "👤 User: `" + targetId + "`\\n⏱ Duration: " + days + " days\\n📅 Expires: " + formatExpiry(expiryDate.toISOString()),
    { parse_mode: "Markdown" }
  );
  
  try {
    await ctx.telegram.sendMessage(
      targetId,
      "🎉 *Subscription Activated!*\\n\\nYour ZenCinema premium subscription is now active!\\n📅 Expires: " + formatExpiry(expiryDate.toISOString()) + "\\n\\n👉 Join @Zainsdepinfactory and start watching!",
      { parse_mode: "Markdown" }
    );
  } catch(e) {}
  
  try { require("child_process").exec("bash /root/moviebot/deploy-site.sh"); } catch(e) {}
});

bot.command("reject", async (ctx) => {
  if (!ADMINS.has(ctx.from.id.toString())) return ctx.reply("⛔ Admin only.");
  const targetId = ctx.message.text.replace(/^\\/reject\\s*/i, "").trim().replace(/[^0-9]/g, "");
  if (!targetId) return ctx.reply("Usage: /reject [user_id]");
  
  if (db.users[targetId]?.pending_payment) {
    db.users[targetId].pending_payment.status = "rejected";
    saveDB(db);
  }
  
  await ctx.reply("❌ Rejected payment for `" + targetId + "`", { parse_mode: "Markdown" });
  
  try {
    await ctx.telegram.sendMessage(
      targetId,
      "❌ *Payment Not Verified*\\n\\nWe couldn't verify your payment of " + CURRENCY + SUB_PRICE + ".\\nPlease check the Airtel number and try again.\\n📞 " + AIRTEL_NUMBER + " (" + AIRTEL_NAME + ")\\n\\nType /subscribe to try again.",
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
  
  let msg = "*📊 Subscribers (" + subs.length + ")*\\n\\n";
  subs.forEach(([id, u], i) => {
    const d = daysRemaining(u);
    msg += (i + 1) + ". `" + id + "` — " + d + "d remaining\\n";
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
  
  let msg = "*💳 Pending Payments (" + pending.length + ")*\\n\\n";
  pending.forEach(([id, u], i) => {
    msg += (i + 1) + ". 👤 `" + id + "`\\n   💰 " + CURRENCY + u.pending_payment.amount + "\\n   📅 " + new Date(u.pending_payment.requested_at).toLocaleDateString() + "\\n   Use /approve " + id + " 30\\n\\n";
  });
  
  const rows = pending.slice(0, 10).map(([id]) => [
    Markup.button.callback("✅ Approve " + id, "approve_" + id)
  ]);
  
  await ctx.reply(msg, {
    parse_mode: "Markdown",
    ...Markup.inlineKeyboard(rows),
  });
});

bot.action(/^approve_(\\d+)$/, async (ctx) => {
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
      "🎉 *Subscription Activated!*\\n\\nYour ZenCinema premium is now active!\\n📅 Expires: " + formatExpiry(expiryDate.toISOString()) + "\\n\\n👉 Join @Zainsdepinfactory and start watching!",
      { parse_mode: "Markdown" }
    );
  } catch(e) {}
  
  try { require("child_process").exec("bash /root/moviebot/deploy-site.sh"); } catch(e) {}
});
'''

# Insert subscription commands before the search command
content = content.replace(
    'bot.command("search", async (ctx) => {',
    sub_commands + '\nbot.command("search", async (ctx) => {'
)

with open('/root/moviebot/bot.js', 'w') as f:
    f.write(content)

print("✅ Subscription features added to bot.js")
