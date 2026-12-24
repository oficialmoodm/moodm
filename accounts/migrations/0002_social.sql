CREATE TABLE social_profiles (
  user_id TEXT PRIMARY KEY REFERENCES "user"("id") ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  country TEXT,
  avatar_key TEXT,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','followers','private')),
  public_snapshot TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE social_follows (
  follower_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  following_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);
CREATE INDEX social_follows_following_idx ON social_follows(following_id);
CREATE TABLE social_blocks (
  blocker_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE TABLE social_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  reported_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('impersonation','offensive','spam','other')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE social_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('favorite','achievement','discovery','monthly_summary')),
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX social_events_user_idx ON social_events(user_id, created_at DESC);
CREATE TABLE social_reactions (
  event_id TEXT NOT NULL REFERENCES social_events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(event_id,user_id)
);
CREATE TABLE app_releases (
  version TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  changes_json TEXT NOT NULL,
  published_at TEXT NOT NULL,
  download_url TEXT,
  minimum_version TEXT,
  mandatory INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE official_posts (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('announcement','release','feature','maintenance','security','tip')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  release_version TEXT REFERENCES app_releases(version),
  published_at TEXT NOT NULL
);
