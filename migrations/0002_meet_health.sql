CREATE TABLE IF NOT EXISTS meet_health (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    turn_ok INTEGER NOT NULL,
    changed_at INTEGER NOT NULL
);
