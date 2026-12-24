using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Channels;
using Moodm.Core;
using Moodm.Data;

namespace Moodm.Agent;

internal static class Program
{
    private static readonly int[] BackoffScheduleMs = [1_000, 2_000, 5_000, 15_000, 30_000];
    private const double CheckpointIntervalMs = 15_000;
    private const double MinSignalIntervalMs = 450;

    private record Request(string Command, TaskCompletionSource<string>? Response = null);

    private static async Task Main(string[] args)
    {
        var observerOnly = Array.IndexOf(args, "--observer-only") >= 0;
        var root = GetArgument(args, "--data-dir")
            ?? System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Moodm", "WindowsMvp");
        Directory.CreateDirectory(root);

        var lockFileName = observerOnly ? "agent-observer.lock" : "agent.lock";
        FileStream instance;
        try
        {
            instance = new FileStream(System.IO.Path.Combine(root, lockFileName), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        }
        catch (IOException)
        {
            return;
        }
        using var singleton = instance;

        var logPath = System.IO.Path.Combine(root, "moodm.log");
        string? lastErrorSignature = null;
        double nextErrorLogClockMs = 0;
        int suppressedErrorCount = 0;

        void Log(string code, Exception? ex = null)
        {
            try
            {
                if (ex is not null && code == "OBSERVATION_ERROR")
                {
                    var sig = $"{ex.GetType().Name}:{ex.HResult:X8}";
                    if (sig == lastErrorSignature && MediaWatcher.ClockMs < nextErrorLogClockMs)
                    {
                        suppressedErrorCount++;
                        return;
                    }
                    lastErrorSignature = sig;
                    nextErrorLogClockMs = MediaWatcher.ClockMs + 60_000;
                }

                if (File.Exists(logPath) && new FileInfo(logPath).Length > 1_000_000)
                    File.Move(logPath, logPath + ".1", true);

                var extra = suppressedErrorCount > 0 ? $" (suppressed={suppressedErrorCount})" : "";
                if (code == "OBSERVATION_ERROR") suppressedErrorCount = 0;

                File.AppendAllText(
                    logPath,
                    $"{DateTimeOffset.UtcNow:O} {code}{extra} {ex?.GetType().Name} {ex?.Message}{Environment.NewLine}");
            }
            catch (IOException)
            {
            }
        }

        try
        {
            var repository = new ListeningRepository(System.IO.Path.Combine(root, "moodm.db"));
            if (!observerOnly)
            {
                repository.RecoverInterrupted();
                repository.MaintainDatabase();
            }

            var tracker = new PlaybackTracker();
            using var watcher = new MediaWatcher(System.IO.Path.Combine(root, "artwork"));
            var channel = Channel.CreateUnbounded<Request>(new UnboundedChannelOptions { SingleReader = true });
            using var lifetime = new CancellationTokenSource();
            if (int.TryParse(GetArgument(args, "--run-seconds"), out var seconds))
                lifetime.CancelAfter(TimeSpan.FromSeconds(seconds));

            var pipeName = GetArgument(args, "--pipe") ?? IpcNames.Pipe;
            var tracking = repository.GetSetting("tracking") != "false";
            var status = "Esperando una sesión multimedia";
            var playback = "Sin sesión";
            MediaSample? observed = null;

            var signalPending = 0;
            double lastSignalClockMs = 0;
            double backoffUntilClockMs = 0;
            int consecutiveFailures = 0;
            double lastCheckpointClockMs = 0;

            void Signal()
            {
                var now = MediaWatcher.ClockMs;
                if (now < backoffUntilClockMs) return;
                if (now - lastSignalClockMs < MinSignalIntervalMs && Volatile.Read(ref signalPending) == 1) return;
                if (Interlocked.Exchange(ref signalPending, 1) == 0)
                {
                    lastSignalClockMs = now;
                    channel.Writer.TryWrite(new("observe"));
                }
            }

            watcher.Changed += Signal;
            await watcher.InitializeAsync();
            Signal();
            Log("AGENT_STARTED");

            // Event-driven primary SMTC updates + conservative 4-second fallback heartbeat (down from 1s tight polling)
            var heartbeat = Task.Run(async () =>
            {
                using var timer = new PeriodicTimer(TimeSpan.FromSeconds(4));
                try
                {
                    while (await timer.WaitForNextTickAsync(lifetime.Token))
                    {
                        Signal();
                    }
                }
                catch (OperationCanceledException)
                {
                }
            });

            const int MaxPipeInstances = 4;
            const int PipeIoTimeoutMs = 5000;

            async Task HandlePipeClientAsync(NamedPipeServerStream pipe)
            {
                await using (pipe)
                {
                    try
                    {
                        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
                        timeout.CancelAfter(PipeIoTimeoutMs);
                        using var reader = new StreamReader(pipe, leaveOpen: true);
                        using var writer = new StreamWriter(pipe, leaveOpen: true) { AutoFlush = true };
                        var command = await reader.ReadLineAsync(timeout.Token);
                        if (command is null || command.Length > 256) return;
                        var response = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
                        await channel.Writer.WriteAsync(new(command, response), timeout.Token);
                        await writer.WriteLineAsync((await response.Task.WaitAsync(timeout.Token)).AsMemory(), timeout.Token);
                    }
                    catch (OperationCanceledException)
                    {
                    }
                    catch (IOException)
                    {
                        // Normal client pipe close/timeout; avoid flooding moodm.log.
                    }
                }
            }

            var ipcWorkers = Enumerable.Range(0, MaxPipeInstances).Select(_ => Task.Run(async () =>
            {
                while (!lifetime.IsCancellationRequested)
                {
                    NamedPipeServerStream? pipe = null;
                    try
                    {
                        pipe = new NamedPipeServerStream(
                            pipeName,
                            PipeDirection.InOut,
                            MaxPipeInstances,
                            PipeTransmissionMode.Byte,
                            PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                        await pipe.WaitForConnectionAsync(lifetime.Token);
                        var connected = pipe;
                        pipe = null;
                        await HandlePipeClientAsync(connected);
                    }
                    catch (OperationCanceledException)
                    {
                        if (pipe is not null) await pipe.DisposeAsync();
                    }
                    catch (IOException)
                    {
                        if (pipe is not null) await pipe.DisposeAsync();
                    }
                }
            })).ToArray();
            var ipc = Task.WhenAll(ipcWorkers);

            try
            {
                await foreach (var request in channel.Reader.ReadAllAsync(lifetime.Token))
                {
                    try
                    {
                        if (request.Command == "observe")
                        {
                            Interlocked.Exchange(ref signalPending, 0);
                            if (!tracking) continue;
                            if (MediaWatcher.ClockMs < backoffUntilClockMs) continue;

                            if (consecutiveFailures > 0)
                            {
                                await watcher.ResetManagerAsync().WaitAsync(TimeSpan.FromSeconds(3));
                            }

                            var sample = await watcher.ReadAsync().WaitAsync(TimeSpan.FromSeconds(3));
                            consecutiveFailures = 0;
                            backoffUntilClockMs = 0;
                            observed = sample;

                            var nowClock = MediaWatcher.ClockMs;
                            var update = tracker.Observe(sample, DateTimeOffset.UtcNow, nowClock);
                            bool mustPersistNow =
                                update.Finished.Count > 0 ||
                                update.Events.Count > 0 ||
                                (update.Current is not null && nowClock - lastCheckpointClockMs >= CheckpointIntervalMs);

                            if (!observerOnly && mustPersistNow)
                            {
                                repository.Save(update);
                                lastCheckpointClockMs = nowClock;
                            }

                            playback = sample?.State.ToString() ?? "Sin sesión";
                            status = sample is null ? "Esperando una sesión multimedia" : "Detectando · guardado local";
                        }
                        else if (request.Command is "pause-tracking" or "resume-tracking")
                        {
                            tracking = request.Command == "resume-tracking";
                            repository.SetSetting("tracking", tracking ? "true" : "false");
                            observed = null;
                            if (!tracking)
                            {
                                repository.Save(tracker.Observe(null, DateTimeOffset.UtcNow, MediaWatcher.ClockMs, "TrackingPaused"));
                            }
                            status = tracking ? "Esperando una sesión multimedia" : "Seguimiento pausado";
                            playback = "Sin sesión";
                            Signal();
                        }
                        else if (request.Command.StartsWith("exclude:", StringComparison.Ordinal))
                        {
                            repository.Exclude(request.Command[8..]);
                        }
                        else if (request.Command.StartsWith("favorite:", StringComparison.Ordinal))
                        {
                            repository.ToggleFavorite(request.Command[9..]);
                        }
                        else if (request.Command.StartsWith("media:", StringComparison.Ordinal))
                        {
                            request.Response?.TrySetResult(await watcher.ControlAsync(request.Command[6..]) ? "ok" : "unavailable");
                            Signal();
                            continue;
                        }
                        else if (request.Command == "library")
                        {
                            request.Response?.TrySetResult(JsonSerializer.Serialize(repository.Library()));
                            continue;
                        }
                        else if (request.Command == "stop")
                        {
                            lifetime.Cancel();
                        }
                        else if (request.Command == "export")
                        {
                            var path = System.IO.Path.Combine(root, "historial-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".csv");
                            request.Response?.TrySetResult(JsonSerializer.Serialize(repository.ExportCsv(path)));
                            continue;
                        }
                        else if (request.Command != "status")
                        {
                            request.Response?.TrySetResult("{\"error\":\"Unknown command\"}");
                            continue;
                        }

                        request.Response?.TrySetResult(
                            JsonSerializer.Serialize(repository.Snapshot(tracking, status, playback, tracker.Current) with { Observed = observed }));
                    }
                    catch (Exception ex)
                    {
                        if (request.Command == "observe")
                        {
                            consecutiveFailures++;
                            var delayMs = BackoffScheduleMs[Math.Min(consecutiveFailures - 1, BackoffScheduleMs.Length - 1)];
                            backoffUntilClockMs = MediaWatcher.ClockMs + delayMs;
                            Log("OBSERVATION_ERROR", ex);

                            // Only close an active session after 3 consecutive failures so a transient WinRT COM hiccup
                            // never slices a continuous song into 2-second phantom sessions.
                            if (!observerOnly && consecutiveFailures >= 3)
                            {
                                status = "Reconectando sesión multimedia de Windows…";
                                observed = null;
                                repository.Save(tracker.Observe(null, DateTimeOffset.UtcNow, MediaWatcher.ClockMs, "ReadError"));
                            }
                            else if (observerOnly && consecutiveFailures >= 3)
                            {
                                status = "Reconectando sesión multimedia de Windows…";
                                observed = null;
                                tracker.Observe(null, DateTimeOffset.UtcNow, MediaWatcher.ClockMs, "ReadError");
                            }
                        }
                        else
                        {
                            Log($"IPC_CMD_ERROR:{request.Command}", ex);
                            request.Response?.TrySetResult(JsonSerializer.Serialize(new { error = ex.Message }));
                        }
                    }
                }
            }
            catch (OperationCanceledException)
            {
            }
            finally
            {
                lifetime.Cancel();
                watcher.Changed -= Signal;
                if (!observerOnly)
                {
                    repository.Save(tracker.Observe(null, DateTimeOffset.UtcNow, MediaWatcher.ClockMs, "AgentStopped"));
                }
                await Task.WhenAll(heartbeat, ipc);
                Log("AGENT_STOPPED");
            }
        }
        catch (Exception ex)
        {
            Log("AGENT_FATAL", ex);
            Environment.ExitCode = 1;
        }
    }

    private static string? GetArgument(string[] args, string key)
    {
        var i = Array.IndexOf(args, key);
        return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
    }
}
