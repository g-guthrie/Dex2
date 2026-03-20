CREATE TABLE IF NOT EXISTS match_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  played_at TEXT NOT NULL,
  winner TEXT NOT NULL,
  player_points INTEGER NOT NULL,
  ai_points INTEGER NOT NULL,
  server TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL,
  summary TEXT NOT NULL
);
