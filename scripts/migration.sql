CREATE TABLE IF NOT EXISTS systole_migrations (
  email TEXT NOT NULL, installation TEXT NOT NULL, edition TEXT NOT NULL,
  reported INTEGER NOT NULL, PRIMARY KEY(email,installation)
);
CREATE TABLE IF NOT EXISTS systole_learners (
  email TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);
