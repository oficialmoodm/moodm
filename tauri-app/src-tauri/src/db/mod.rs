use rusqlite::{params, Connection, Result};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;

pub struct Database {
    pub conn: Mutex<Connection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackRecord {
    pub id: String,
    pub title: String,
    pub artist_name: String,
    pub album_title: String,
    pub duration_ms: i64,
    pub source: String,
    pub confidence: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionRecord {
    pub id: String,
    pub track_id: String,
    pub track_title: String,
    pub artist_name: String,
    pub album_title: String,
    pub app_id: String,
    pub started_at: String,
    pub ended_at: String,
    pub listened_ms: i64,
    pub duration_ms: i64,
    pub qualified_play: bool,
    pub repeated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TopTrackStat {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub play_count: i64,
    pub total_listened_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenreStat {
    pub genre: String,
    pub percentage: f64,
    pub total_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DayStat {
    pub day: String,
    pub total_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArtistStats {
    pub artist_name: String,
    pub total_listened_ms: i64,
    pub play_count: i64,
    pub song_count: i64,
    pub album_count: i64,
    pub albums: Vec<String>,
    pub is_followed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FavoriteTrack {
    pub id: String,
    pub title: String,
    pub artist_name: String,
    pub album_title: String,
    pub duration_ms: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardStats {
    pub total_listened_ms: i64,
    pub song_count: i64,
    pub artist_count: i64,
    pub album_count: i64,
    pub top_tracks: Vec<TopTrackStat>,
    pub genres: Vec<GenreStat>,
    pub sessions_count: i64,
    pub weekly_days: Vec<DayStat>,
}

impl Database {
    pub fn init(db_path: PathBuf) -> Result<Self> {
        if let Some(parent) = db_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let conn = Connection::open(db_path)?;
        
        // Optimize SQLite for high reliability & local-first read speed
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;")?;

        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS tracks (
                id TEXT PRIMARY KEY,
                spotify_id TEXT,
                title TEXT NOT NULL,
                artist_name TEXT NOT NULL,
                album_title TEXT NOT NULL DEFAULT '',
                duration_ms INTEGER NOT NULL DEFAULT 0,
                source TEXT NOT NULL DEFAULT 'WINDOWS_MEDIA',
                confidence TEXT NOT NULL DEFAULT 'OBSERVED',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS listening_sessions (
                id TEXT PRIMARY KEY,
                track_id TEXT NOT NULL,
                app_id TEXT NOT NULL,
                started_at TEXT NOT NULL,
                ended_at TEXT NOT NULL,
                listened_ms INTEGER NOT NULL DEFAULT 0,
                starting_position_ms INTEGER NOT NULL DEFAULT 0,
                ending_position_ms INTEGER NOT NULL DEFAULT 0,
                completion REAL NOT NULL DEFAULT 0.0,
                qualified_play INTEGER NOT NULL DEFAULT 0,
                repeated INTEGER NOT NULL DEFAULT 0,
                source TEXT NOT NULL DEFAULT 'WINDOWS_MEDIA',
                FOREIGN KEY (track_id) REFERENCES tracks (id)
            );

            CREATE TABLE IF NOT EXISTS playback_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                position_ms INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (session_id) REFERENCES listening_sessions (id)
            );

            CREATE TABLE IF NOT EXISTS track_genres (
                track_id TEXT NOT NULL,
                genre TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'INFERRED',
                PRIMARY KEY (track_id, genre),
                FOREIGN KEY (track_id) REFERENCES tracks (id)
            );

            CREATE TABLE IF NOT EXISTS favorites (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                artist_name TEXT NOT NULL,
                album_title TEXT NOT NULL DEFAULT '',
                duration_ms INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS followed_artists (
                artist_name TEXT PRIMARY KEY,
                followed_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_sessions_track ON listening_sessions (track_id);
            CREATE INDEX IF NOT EXISTS idx_sessions_started ON listening_sessions (started_at);
            "
        )?;

        Ok(Database {
            conn: Mutex::new(conn),
        })
    }

    pub fn upsert_track(&self, track: &TrackRecord) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        let now = chrono::Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO tracks (id, title, artist_name, album_title, duration_ms, source, confidence, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                artist_name = excluded.artist_name,
                album_title = CASE WHEN excluded.album_title != '' THEN excluded.album_title ELSE tracks.album_title END,
                duration_ms = CASE WHEN excluded.duration_ms > 0 THEN excluded.duration_ms ELSE tracks.duration_ms END,
                confidence = excluded.confidence;",
            params![
                track.id,
                track.title,
                track.artist_name,
                track.album_title,
                track.duration_ms,
                track.source,
                track.confidence,
                now
            ],
        )?;
        Ok(())
    }

    pub fn save_session(&self, session: &SessionRecord) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT OR REPLACE INTO listening_sessions (
                id, track_id, app_id, started_at, ended_at, listened_ms,
                starting_position_ms, ending_position_ms, completion,
                qualified_play, repeated, source
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?8, ?9, ?10, 'WINDOWS_MEDIA');",
            params![
                session.id,
                session.track_id,
                session.app_id,
                session.started_at,
                session.ended_at,
                session.listened_ms,
                session.duration_ms,
                if session.duration_ms > 0 {
                    (session.listened_ms as f64 / session.duration_ms as f64).min(1.0)
                } else {
                    0.0
                },
                if session.qualified_play { 1 } else { 0 },
                if session.repeated { 1 } else { 0 },
            ],
        )?;
        Ok(())
    }

    pub fn get_dashboard_stats(&self) -> Result<DashboardStats> {
        let conn = self.conn.lock().unwrap();

        let mut stmt = conn.prepare(
            "SELECT 
                COALESCE(SUM(s.listened_ms), 0),
                COUNT(DISTINCT s.track_id),
                COUNT(DISTINCT t.artist_name),
                COUNT(DISTINCT CASE WHEN t.album_title != '' THEN t.album_title END),
                COUNT(s.id)
             FROM listening_sessions s
             LEFT JOIN tracks t ON s.track_id = t.id;"
        )?;

        let (total_listened_ms, song_count, artist_count, album_count, sessions_count): (i64, i64, i64, i64, i64) =
            stmt.query_row([], |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                ))
            })?;

        // Top 5 tracks by qualified plays or listening time
        let mut top_stmt = conn.prepare(
            "SELECT 
                t.id, t.title, t.artist_name, t.album_title,
                COUNT(s.id) as play_count,
                COALESCE(SUM(s.listened_ms), 0) as total_ms
             FROM listening_sessions s
             JOIN tracks t ON s.track_id = t.id
             GROUP BY t.id
             ORDER BY play_count DESC, total_ms DESC
             LIMIT 5;"
        )?;

        let top_tracks_iter = top_stmt.query_map([], |row| {
            Ok(TopTrackStat {
                id: row.get(0)?,
                title: row.get(1)?,
                artist: row.get(2)?,
                album: row.get(3)?,
                play_count: row.get(4)?,
                total_listened_ms: row.get(5)?,
            })
        })?;

        let mut top_tracks = Vec::new();
        for t in top_tracks_iter {
            if let Ok(item) = t {
                top_tracks.push(item);
            }
        }

        // Genres
        let mut genre_stmt = conn.prepare(
            "SELECT g.genre, SUM(s.listened_ms) as total_ms
             FROM listening_sessions s
             JOIN track_genres g ON s.track_id = g.track_id
             GROUP BY g.genre
             ORDER BY total_ms DESC
             LIMIT 5;"
        )?;

        let genre_iter = genre_stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
        })?;

        let mut genres = Vec::new();
        let mut genre_sum: i64 = 0;
        let mut raw_genres = Vec::new();
        for g in genre_iter {
            if let Ok((genre, ms)) = g {
                genre_sum += ms;
                raw_genres.push((genre, ms));
            }
        }

        for (name, ms) in raw_genres {
            let percentage = if genre_sum > 0 {
                (ms as f64 / genre_sum as f64) * 100.0
            } else {
                0.0
            };
            genres.push(GenreStat {
                genre: name,
                percentage,
                total_ms: ms,
            });
        }

        // Weekly days calculation L, M, X, J, V, S, D
        let mut weekly_days = vec![
            DayStat { day: "L".into(), total_ms: 0 },
            DayStat { day: "M".into(), total_ms: 0 },
            DayStat { day: "X".into(), total_ms: 0 },
            DayStat { day: "J".into(), total_ms: 0 },
            DayStat { day: "V".into(), total_ms: 0 },
            DayStat { day: "S".into(), total_ms: 0 },
            DayStat { day: "D".into(), total_ms: 0 },
        ];

        let mut week_stmt = conn.prepare(
            "SELECT CAST(strftime('%w', started_at) AS INTEGER) as dow, COALESCE(SUM(listened_ms), 0)
             FROM listening_sessions
             WHERE datetime(started_at) >= datetime('now', '-7 days')
             GROUP BY dow;"
        )?;

        let day_iter = week_stmt.query_map([], |row| {
            Ok((row.get::<_, i32>(0)?, row.get::<_, i64>(1)?))
        })?;

        for d in day_iter {
            if let Ok((dow, ms)) = d {
                // SQLite: 0 = Sun, 1 = Mon, 2 = Tue, 3 = Wed, 4 = Thu, 5 = Fri, 6 = Sat
                let idx = match dow {
                    1 => 0, // L
                    2 => 1, // M
                    3 => 2, // X
                    4 => 3, // J
                    5 => 4, // V
                    6 => 5, // S
                    0 => 6, // D
                    _ => 0,
                };
                if idx < weekly_days.len() {
                    weekly_days[idx].total_ms = ms;
                }
            }
        }

        Ok(DashboardStats {
            total_listened_ms,
            song_count,
            artist_count,
            album_count,
            top_tracks,
            genres,
            sessions_count,
            weekly_days,
        })
    }

    pub fn get_recent_sessions(&self, limit: usize) -> Result<Vec<SessionRecord>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT 
                s.id, s.track_id, t.title, t.artist_name, t.album_title,
                s.app_id, s.started_at, s.ended_at, s.listened_ms, t.duration_ms,
                s.qualified_play, s.repeated
             FROM listening_sessions s
             JOIN tracks t ON s.track_id = t.id
             ORDER BY s.started_at DESC
             LIMIT ?1;"
        )?;

        let rows = stmt.query_map(params![limit as i64], |row| {
            Ok(SessionRecord {
                id: row.get(0)?,
                track_id: row.get(1)?,
                track_title: row.get(2)?,
                artist_name: row.get(3)?,
                album_title: row.get(4)?,
                app_id: row.get(5)?,
                started_at: row.get(6)?,
                ended_at: row.get(7)?,
                listened_ms: row.get(8)?,
                duration_ms: row.get(9)?,
                qualified_play: row.get::<_, i32>(10)? == 1,
                repeated: row.get::<_, i32>(11)? == 1,
            })
        })?;

        let mut sessions = Vec::new();
        for r in rows {
            if let Ok(sess) = r {
                sessions.push(sess);
            }
        }
        Ok(sessions)
    }

    pub fn toggle_favorite(&self, title: &str, artist: &str, album: &str, duration_ms: i64) -> Result<bool> {
        let conn = self.conn.lock().unwrap();
        let id = format!("{}___{}", artist.to_lowercase().trim(), title.to_lowercase().trim());
        let mut check_stmt = conn.prepare("SELECT COUNT(*) FROM favorites WHERE id = ?1;")?;
        let count: i64 = check_stmt.query_row(params![id], |row| row.get(0))?;
        if count > 0 {
            conn.execute("DELETE FROM favorites WHERE id = ?1;", params![id])?;
            Ok(false)
        } else {
            let now = chrono::Utc::now().to_rfc3339();
            conn.execute(
                "INSERT INTO favorites (id, title, artist_name, album_title, duration_ms, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6);",
                params![id, title, artist, album, duration_ms, now],
            )?;
            Ok(true)
        }
    }

    pub fn is_favorite(&self, title: &str, artist: &str) -> bool {
        let conn = self.conn.lock().unwrap();
        let id = format!("{}___{}", artist.to_lowercase().trim(), title.to_lowercase().trim());
        let mut stmt = match conn.prepare("SELECT COUNT(*) FROM favorites WHERE id = ?1;") {
            Ok(s) => s,
            Err(_) => return false,
        };
        stmt.query_row(params![id], |row| row.get::<_, i64>(0)).map(|c| c > 0).unwrap_or(false)
    }

    pub fn get_favorites(&self) -> Result<Vec<FavoriteTrack>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, title, artist_name, album_title, duration_ms, created_at
             FROM favorites
             ORDER BY created_at DESC;"
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(FavoriteTrack {
                id: row.get(0)?,
                title: row.get(1)?,
                artist_name: row.get(2)?,
                album_title: row.get(3)?,
                duration_ms: row.get(4)?,
                created_at: row.get(5)?,
            })
        })?;
        let mut list = Vec::new();
        for r in rows {
            if let Ok(item) = r {
                list.push(item);
            }
        }
        Ok(list)
    }

    pub fn toggle_follow_artist(&self, artist: &str) -> Result<bool> {
        let conn = self.conn.lock().unwrap();
        let mut check_stmt = conn.prepare("SELECT COUNT(*) FROM followed_artists WHERE LOWER(artist_name) = LOWER(?1);")?;
        let count: i64 = check_stmt.query_row(params![artist], |row| row.get(0))?;
        if count > 0 {
            conn.execute("DELETE FROM followed_artists WHERE LOWER(artist_name) = LOWER(?1);", params![artist])?;
            Ok(false)
        } else {
            let now = chrono::Utc::now().to_rfc3339();
            conn.execute("INSERT INTO followed_artists (artist_name, followed_at) VALUES (?1, ?2);", params![artist, now])?;
            Ok(true)
        }
    }

    pub fn is_artist_followed(&self, artist: &str) -> bool {
        let conn = self.conn.lock().unwrap();
        let mut stmt = match conn.prepare("SELECT COUNT(*) FROM followed_artists WHERE LOWER(artist_name) = LOWER(?1);") {
            Ok(s) => s,
            Err(_) => return false,
        };
        stmt.query_row(params![artist], |row| row.get::<_, i64>(0)).map(|c| c > 0).unwrap_or(false)
    }

    pub fn get_artist_stats(&self, artist: &str) -> Result<ArtistStats> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT 
                COALESCE(SUM(s.listened_ms), 0),
                COUNT(s.id),
                COUNT(DISTINCT s.track_id),
                COUNT(DISTINCT CASE WHEN t.album_title != '' THEN t.album_title END)
             FROM listening_sessions s
             JOIN tracks t ON s.track_id = t.id
             WHERE LOWER(t.artist_name) = LOWER(?1);"
        )?;
        let (total_listened_ms, play_count, song_count, album_count): (i64, i64, i64, i64) =
            stmt.query_row(params![artist], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
            })?;

        let mut album_stmt = conn.prepare(
            "SELECT DISTINCT album_title FROM tracks 
             WHERE LOWER(artist_name) = LOWER(?1) AND album_title != ''
             LIMIT 10;"
        )?;
        let album_rows = album_stmt.query_map(params![artist], |row| row.get::<_, String>(0))?;
        let mut albums = Vec::new();
        for a in album_rows {
            if let Ok(name) = a {
                albums.push(name);
            }
        }

        let is_followed = {
            let mut f_stmt = conn.prepare("SELECT COUNT(*) FROM followed_artists WHERE LOWER(artist_name) = LOWER(?1);")?;
            f_stmt.query_row(params![artist], |row| row.get::<_, i64>(0)).map(|c| c > 0).unwrap_or(false)
        };

        Ok(ArtistStats {
            artist_name: artist.to_string(),
            total_listened_ms,
            play_count,
            song_count,
            album_count,
            albums,
            is_followed,
        })
    }

    pub fn delete_all_data(&self) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute_batch(
            "DELETE FROM playback_events;
             DELETE FROM track_genres;
             DELETE FROM listening_sessions;
             DELETE FROM tracks;
             DELETE FROM favorites;
             DELETE FROM followed_artists;
             VACUUM;"
        )?;
        Ok(())
    }
}
