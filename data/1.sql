-- One row a person: their records, and what they set.
CREATE TABLE players (
  person TEXT PRIMARY KEY,
  screen TEXT NOT NULL DEFAULT '',        -- the one opened last
  best INTEGER NOT NULL DEFAULT 0,
  runs INTEGER NOT NULL DEFAULT 0,
  largest INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,
  best_boat INTEGER NOT NULL DEFAULT 0,
  nameless INTEGER NOT NULL DEFAULT 0,
  lesson INTEGER NOT NULL DEFAULT 1,      -- the one to play next; 0 once done
  sound INTEGER NOT NULL DEFAULT 0,
  night TEXT NOT NULL DEFAULT ''
);
CREATE TABLE seen (
  id INTEGER PRIMARY KEY,
  person TEXT NOT NULL,
  word TEXT NOT NULL,
  UNIQUE (person, word)
);
-- Seeds given to a person and not played to a result yet.
CREATE TABLE tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket TEXT NOT NULL UNIQUE,
  person TEXT NOT NULL,
  seed INTEGER NOT NULL
);
CREATE INDEX tickets_person ON tickets (person, id);
-- Runs in the middle: one ordinary run a person, and beside it one of a day's sea.
CREATE TABLE going (
  person TEXT NOT NULL,
  sea INTEGER NOT NULL,
  ticket TEXT NOT NULL,
  seed INTEGER NOT NULL,
  lesson INTEGER NOT NULL,
  moves TEXT NOT NULL,
  day TEXT NOT NULL,                      -- a sea's; '' for an ordinary run
  score INTEGER NOT NULL,
  largest INTEGER NOT NULL,
  PRIMARY KEY (person, sea)
);
-- One row a ticket. ended: nothing goes on from it.
CREATE TABLE results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket TEXT NOT NULL UNIQUE,
  person TEXT NOT NULL,
  seed INTEGER NOT NULL,
  lesson INTEGER NOT NULL,
  day TEXT NOT NULL,
  ended INTEGER NOT NULL,
  score INTEGER NOT NULL,
  largest INTEGER NOT NULL,
  sent INTEGER NOT NULL,
  boats INTEGER NOT NULL,
  best_boat INTEGER NOT NULL
);
CREATE INDEX results_person ON results (person, id);
-- Each person's best of a week, named by its Monday.
CREATE TABLE weeks (
  week TEXT NOT NULL,
  person TEXT NOT NULL,
  score INTEGER NOT NULL,
  PRIMARY KEY (week, person)
);
CREATE INDEX weeks_score ON weeks (week, score);
CREATE TABLE days (
  day TEXT PRIMARY KEY,
  seed INTEGER NOT NULL
);
-- Who took a day's sea; its score comes once it is done.
CREATE TABLE seas (
  day TEXT NOT NULL,
  person TEXT NOT NULL,
  ticket TEXT NOT NULL UNIQUE,
  done INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  largest INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, person)
);
CREATE INDEX seas_score ON seas (day, score);
