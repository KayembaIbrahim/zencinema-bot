const http = require("http");
const fs = require("fs");
const path = require("path");

const DB_PATH = path.join(__dirname, "movies.json");

function getCatalog() {
  try {
    const data = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
    return data.movies || [];
  } catch { return []; }
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/api/movies" || req.url === "/") {
    res.end(JSON.stringify({ success: true, movies: getCatalog() }));
  } else if (req.url === "/api/stats") {
    res.end(JSON.stringify({ success: true, total: getCatalog().length }));
  } else {
    res.end(JSON.stringify({ success: false, error: "Not found" }));
  }
});

const PORT = 3001;
server.listen(PORT, () => console.log(`📡 API: http://localhost:${PORT}`));
