using Microsoft.Data.Sqlite;
using Moodm.Core;
using System.Text.Json;

namespace Moodm.Data;

public sealed class ListeningRepository
{
    public const double MinPersistDurationMs = 10_000;
    public const int MaxSyncQueueRetentionDays = 7;
    public const int MaxSyncQueuePendingRows = 500;

    public string Path { get; }
    private readonly string connectionString;

    public ListeningRepository(string path)
    {
        Path = path;
        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(path)!);
        connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = path,
            DefaultTimeout = 5,
            Pooling = false,
        }.ToString();

        try
        {
            InitializeSchema();
        }
        catch (SqliteException ex) when (ex.SqliteErrorCode == 10 || ex.SqliteErrorCode == 11)
        {
            // Self-heal stale/corrupt WAL -shm sidecar left by Windows sleep/reboot or cross-engine readOnly locks.
            // Keeping -wal intact allows SQLite to replay committed frames before switching to TRUNCATE mode.
            SqliteConnection.ClearAllPools();
            var shmPath = path + "-shm";
            try
            {
                if (File.Exists(shmPath)) File.Delete(shmPath);
            }
            catch (IOException)
            {
            }
            InitializeSchema();
        }
    }

    private void InitializeSchema()
    {
        using var db = Open();
        using var command = db.CreateCommand();
        command.CommandText = """
            PRAGMA busy_timeout=5000;
            PRAGMA wal_checkpoint(TRUNCATE);
            PRAGMA journal_mode=TRUNCATE;
            PRAGMA synchronous=NORMAL;
            CREATE TABLE IF NOT EXISTS listening_sessions (
              id TEXT PRIMARY KEY, started_at TEXT NOT NULL, ended_at TEXT,
              track_id TEXT NOT NULL, listened_ms INTEGER NOT NULL, qualified INTEGER NOT NULL,
              excluded INTEGER NOT NULL DEFAULT 0, payload TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS sessions_started ON listening_sessions(started_at);
            CREATE INDEX IF NOT EXISTS idx_sessions_track_id ON listening_sessions(track_id);
            CREATE INDEX IF NOT EXISTS idx_sessions_qualified ON listening_sessions(qualified, started_at);
            CREATE TABLE IF NOT EXISTS listening_events (
              id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES listening_sessions(id),
              type TEXT NOT NULL, at TEXT NOT NULL, payload TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS idx_events_session_id ON listening_events(session_id);
            CREATE TABLE IF NOT EXISTS sync_queue (
              id TEXT PRIMARY KEY, payload TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
              created_at TEXT NOT NULL, synced_at TEXT);
            CREATE INDEX IF NOT EXISTS idx_sync_queue_pending ON sync_queue(synced_at, created_at);
            CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
            PRAGMA user_version=2;
            """;
        command.ExecuteNonQuery();
    }

    private SqliteConnection Open()
    {
        var db = new SqliteConnection(connectionString);
        db.Open();
        using var cmd = db.CreateCommand();
        cmd.CommandText = "PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;";
        cmd.ExecuteNonQuery();
        return db;
    }

    private static bool ShouldPersistSession(ListeningSession session) =>
        session.Qualified || session.ListenedMs >= MinPersistDurationMs;

    public void MaintainDatabase()
    {
        using var db = Open();
        int phantomCount;
        int staleQueueCount;
        using (var check = db.CreateCommand())
        {
            check.CommandText = """
                SELECT
                  (SELECT COUNT(*) FROM listening_sessions WHERE qualified = 0 AND ended_at IS NOT NULL AND listened_ms < 10000),
                  (SELECT COUNT(*) FROM sync_queue WHERE synced_at IS NULL AND (attempts = 0 AND created_at < $cutoff));
                """;
            check.Parameters.AddWithValue("$cutoff", DateTimeOffset.UtcNow.AddDays(-MaxSyncQueueRetentionDays).ToString("O"));
            using var r = check.ExecuteReader();
            r.Read();
            phantomCount = r.GetInt32(0);
            staleQueueCount = r.GetInt32(1);
        }

        if (phantomCount == 0 && staleQueueCount == 0) return;

        using (var tx = db.BeginTransaction())
        {
            using var clean = db.CreateCommand();
            clean.Transaction = tx;
            clean.CommandText = """
                DELETE FROM listening_events
                WHERE session_id IN (
                  SELECT id FROM listening_sessions
                  WHERE qualified = 0 AND ended_at IS NOT NULL AND listened_ms < 10000
                );
                DELETE FROM listening_sessions
                WHERE qualified = 0 AND ended_at IS NOT NULL AND listened_ms < 10000;
                DELETE FROM sync_queue
                WHERE synced_at IS NULL AND created_at < $cutoff;
                """;
            clean.Parameters.AddWithValue("$cutoff", DateTimeOffset.UtcNow.AddDays(-MaxSyncQueueRetentionDays).ToString("O"));
            clean.ExecuteNonQuery();
            tx.Commit();
        }

        if (phantomCount + staleQueueCount >= 500)
        {
            using var vacuum = db.CreateCommand();
            vacuum.CommandText = "VACUUM;";
            vacuum.ExecuteNonQuery();
        }
    }

    public void Save(TrackerUpdate update)
    {
        var candidateSessions = update.Finished
            .Concat(update.Current is null ? [] : new[] { update.Current })
            .ToArray();
        var persistableSessions = candidateSessions.Where(ShouldPersistSession).ToArray();
        var droppedFinishedIds = update.Finished
            .Where(s => !ShouldPersistSession(s))
            .Select(s => s.Id)
            .ToArray();

        if (persistableSessions.Length == 0 && droppedFinishedIds.Length == 0 && update.Events.Count == 0)
            return;

        var persistedIds = persistableSessions.Select(s => s.Id).ToHashSet(StringComparer.Ordinal);

        using var db = Open();
        using var tx = db.BeginTransaction();

        foreach (var droppedId in droppedFinishedIds)
        {
            using var del = db.CreateCommand();
            del.Transaction = tx;
            del.CommandText = """
                DELETE FROM listening_events WHERE session_id = $id;
                DELETE FROM sync_queue WHERE id = $id;
                DELETE FROM listening_sessions WHERE id = $id AND qualified = 0;
                """;
            del.Parameters.AddWithValue("$id", droppedId);
            del.ExecuteNonQuery();
        }

        foreach (var session in persistableSessions)
        {
            var json = JsonSerializer.Serialize(session);
            using var cmd = db.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = """
                INSERT INTO listening_sessions VALUES ($id,$start,$end,$track,$time,$qualified,$excluded,$json)
                ON CONFLICT(id) DO UPDATE SET ended_at=$end,listened_ms=$time,qualified=$qualified,payload=$json;
                """;
            cmd.Parameters.AddWithValue("$id", session.Id);
            cmd.Parameters.AddWithValue("$start", session.StartedAt.ToString("O"));
            cmd.Parameters.AddWithValue("$end", (object?)session.EndedAt?.ToString("O") ?? DBNull.Value);
            cmd.Parameters.AddWithValue("$track", session.TrackId);
            cmd.Parameters.AddWithValue("$time", (long)session.ListenedMs);
            cmd.Parameters.AddWithValue("$qualified", session.Qualified);
            cmd.Parameters.AddWithValue("$excluded", session.Excluded);
            cmd.Parameters.AddWithValue("$json", json);
            cmd.ExecuteNonQuery();

            if (session.EndedAt is not null && session.Qualified && !session.Excluded)
            {
                using var queue = db.CreateCommand();
                queue.Transaction = tx;
                queue.CommandText = """
                    INSERT OR IGNORE INTO sync_queue(id,payload,created_at) VALUES($id,$json,$at);
                    DELETE FROM sync_queue
                    WHERE synced_at IS NULL AND (
                      created_at < $cutoff OR id NOT IN (
                        SELECT id FROM sync_queue WHERE synced_at IS NULL ORDER BY created_at DESC LIMIT $maxRows
                      )
                    );
                    """;
                queue.Parameters.AddWithValue("$id", session.Id);
                queue.Parameters.AddWithValue("$json", json);
                queue.Parameters.AddWithValue("$at", session.EndedAt.Value.ToString("O"));
                queue.Parameters.AddWithValue("$cutoff", session.EndedAt.Value.AddDays(-MaxSyncQueueRetentionDays).ToString("O"));
                queue.Parameters.AddWithValue("$maxRows", MaxSyncQueuePendingRows);
                queue.ExecuteNonQuery();
            }
        }

        foreach (var item in update.Events)
        {
            if (!persistedIds.Contains(item.SessionId))
            {
                using var existsCmd = db.CreateCommand();
                existsCmd.Transaction = tx;
                existsCmd.CommandText = "SELECT 1 FROM listening_sessions WHERE id = $sid LIMIT 1";
                existsCmd.Parameters.AddWithValue("$sid", item.SessionId);
                if (existsCmd.ExecuteScalar() is null) continue;
                persistedIds.Add(item.SessionId);
            }

            using var cmd = db.CreateCommand();
            cmd.Transaction = tx;
            cmd.CommandText = "INSERT OR IGNORE INTO listening_events VALUES($id,$session,$type,$at,$json)";
            cmd.Parameters.AddWithValue("$id", item.Id);
            cmd.Parameters.AddWithValue("$session", item.SessionId);
            cmd.Parameters.AddWithValue("$type", item.Type);
            cmd.Parameters.AddWithValue("$at", item.At.ToString("O"));
            cmd.Parameters.AddWithValue("$json", JsonSerializer.Serialize(item));
            cmd.ExecuteNonQuery();
        }

        tx.Commit();
    }

    public void RecoverInterrupted()
    {
        using var db = Open();
        using var cmd = db.CreateCommand();
        cmd.CommandText = "SELECT payload FROM listening_sessions WHERE ended_at IS NULL";
        using var reader = cmd.ExecuteReader();
        var sessions = new List<ListeningSession>();
        while (reader.Read())
        {
            var s = JsonSerializer.Deserialize<ListeningSession>(reader.GetString(0))!;
            s.EndedAt = s.LastObservedAt;
            s.EndReason = "Interrupted";
            sessions.Add(s);
        }
        reader.Close();
        if (sessions.Count > 0)
        {
            Save(new(
                null,
                sessions,
                sessions.Select(s => new ListeningEvent(Guid.NewGuid().ToString("N"), s.Id, "RECOVERED", s.LastObservedAt, s.PositionEndMs)).ToArray()));
        }
    }

    public DashboardSnapshot Snapshot(bool tracking, string status, string playback, ListeningSession? current)
    {
        using var db = Open();
        using var cmd = db.CreateCommand();
        cmd.CommandText = "SELECT payload,excluded FROM listening_sessions WHERE ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 100";
        using var reader = cmd.ExecuteReader();
        var rows = new List<ListeningSession>();
        while (reader.Read())
        {
            var s = JsonSerializer.Deserialize<ListeningSession>(reader.GetString(0))!;
            s.Excluded = reader.GetBoolean(1);
            rows.Add(s);
        }
        reader.Close();
        cmd.CommandText = "SELECT COALESCE(SUM(listened_ms),0),COALESCE(SUM(qualified),0) FROM listening_sessions WHERE excluded=0 AND ended_at IS NOT NULL";
        using var totals = cmd.ExecuteReader();
        totals.Read();
        var time = totals.GetInt64(0);
        var count = totals.GetInt32(1);
        totals.Close();
        cmd.CommandText = "SELECT COUNT(*) FROM sync_queue WHERE synced_at IS NULL";
        var pending = Convert.ToInt32(cmd.ExecuteScalar());
        return new(tracking, status, playback, current, rows, time + (long)(current?.ListenedMs ?? 0), count + (current?.Qualified == true ? 1 : 0), pending, Path);
    }

    public string? GetSetting(string key)
    {
        using var db = Open();
        using var cmd = db.CreateCommand();
        cmd.CommandText = "SELECT value FROM settings WHERE key=$key";
        cmd.Parameters.AddWithValue("$key", key);
        return cmd.ExecuteScalar() as string;
    }

    public LibrarySnapshot Library()
    {
        using var db = Open();
        using var cmd = db.CreateCommand();
        cmd.CommandText = "SELECT payload,excluded FROM listening_sessions WHERE ended_at IS NOT NULL ORDER BY started_at DESC";
        using var reader = cmd.ExecuteReader();
        var rows = new List<ListeningSession>();
        while (reader.Read())
        {
            var s = JsonSerializer.Deserialize<ListeningSession>(reader.GetString(0))!;
            s.Excluded = reader.GetBoolean(1);
            rows.Add(s);
        }
        var favorites = JsonSerializer.Deserialize<string[]>(GetSetting("favorites") ?? "[]") ?? [];
        return new(rows, favorites);
    }

    public void ToggleFavorite(string trackId)
    {
        var favorites = (JsonSerializer.Deserialize<string[]>(GetSetting("favorites") ?? "[]") ?? []).ToHashSet(StringComparer.Ordinal);
        if (!favorites.Remove(trackId)) favorites.Add(trackId);
        SetSetting("favorites", JsonSerializer.Serialize(favorites));
    }

    public void SetSetting(string key, string value)
    {
        using var db = Open();
        using var cmd = db.CreateCommand();
        cmd.CommandText = "INSERT OR REPLACE INTO settings VALUES($key,$value)";
        cmd.Parameters.AddWithValue("$key", key);
        cmd.Parameters.AddWithValue("$value", value);
        cmd.ExecuteNonQuery();
    }

    public void Exclude(string id)
    {
        using var db = Open();
        using var tx = db.BeginTransaction();
        using var cmd = db.CreateCommand();
        cmd.Transaction = tx;
        cmd.CommandText = "UPDATE listening_sessions SET excluded=1 WHERE id=$id; DELETE FROM sync_queue WHERE id=$id AND synced_at IS NULL;";
        cmd.Parameters.AddWithValue("$id", id);
        cmd.ExecuteNonQuery();
        tx.Commit();
    }

    public string ExportCsv(string target)
    {
        using var db = Open();
        using var cmd = db.CreateCommand();
        cmd.CommandText = "SELECT payload,excluded FROM listening_sessions ORDER BY started_at";
        using var reader = cmd.ExecuteReader();
        using var writer = new StreamWriter(target, false, new System.Text.UTF8Encoding(true));
        writer.WriteLine("id,titulo,artista,album,aplicacion,inicio,fin,escuchado_ms,valida,completa,omitida,posible_repeticion,excluida");
        static string Cell(string? value)
        {
            value ??= "";
            if (value.Length > 0 && "=+-@\t\r".Contains(value[0])) value = "'" + value;
            return "\"" + value.Replace("\"", "\"\"") + "\"";
        }
        while (reader.Read())
        {
            var s = JsonSerializer.Deserialize<ListeningSession>(reader.GetString(0))!;
            writer.WriteLine(string.Join(',', new[]
            {
                s.Id, s.Title, s.Artist, s.Album, s.Source, s.StartedAt.ToString("O"),
                s.EndedAt?.ToString("O"), ((long)s.ListenedMs).ToString(), s.Qualified.ToString(),
                s.Completed.ToString(), s.Skipped.ToString(), s.RepeatCandidate.ToString(),
                reader.GetBoolean(1).ToString()
            }.Select(Cell)));
        }
        return target;
    }
}
