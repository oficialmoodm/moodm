use rusqlite::{Connection, Result};
use std::path::PathBuf;
use std::sync::Mutex;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn new(db_path: PathBuf) -> Result<Self> {
        let conn = Connection::open(db_path)?;
        let mut db = Self { conn: Mutex::new(conn) };
        db.run_migrations()?;
        Ok(db)
    }

    fn run_migrations(&mut self) -> Result<()> {
        let conn = self.conn.get_mut().unwrap();
        conn.execute(
            "CREATE TABLE IF NOT EXISTS listening_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                track_title TEXT NOT NULL,
                track_artist TEXT NOT NULL,
                source_app TEXT NOT NULL,
                started_at DATETIME NOT NULL,
                ended_at DATETIME,
                duration_ms INTEGER NOT NULL,
                listened_ms INTEGER NOT NULL,
                start_position_ms INTEGER NOT NULL,
                end_position_ms INTEGER NOT NULL,
                qualified_play BOOLEAN NOT NULL,
                skip_detected BOOLEAN NOT NULL
            )",
            [],
        )?;
        Ok(())
    }

    pub fn insert_session(&self, session: &crate::engine::session::ListeningSession) -> Result<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT INTO listening_sessions (
                track_title, track_artist, source_app, started_at, ended_at,
                duration_ms, listened_ms, start_position_ms, end_position_ms,
                qualified_play, skip_detected
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            (
                &session.track_title,
                &session.track_artist,
                &session.source_app,
                session.started_at.to_rfc3339(),
                session.ended_at.map(|d| d.to_rfc3339()),
                session.duration_ms,
                session.listened_ms,
                session.start_position_ms,
                session.end_position_ms,
                session.qualified_play,
                session.skip_detected,
            ),
        )?;
        Ok(())
    }
}
