module.exports = {
  apps: [
    {
      name: "zencinema-bot",
      script: "/root/moviebot/bot.js",
      env: {
        BOT_TOKEN: "8989441465:AAEldLjawgXXTFHaUZEhqwMNnVZaWPEcQ6s",
        CHANNEL_ID: "@Zainsdepinfactory",
        OWNER_ID: "955396728",
        ADMIN_IDS: "955396728,998248732",
      },
      watch: false,
      max_memory_restart: "200M",
    },
    {
      name: "zencinema-api",
      script: "/root/moviebot/api-server.js",
      env: { PORT: "3001" },
      watch: false,
    },
  ],
};
