use std::time::Instant;

use mesh_core::{Priority, Value};
use mesh_fabric::{EnvelopeBuilder, EventFabric, SubscriptionConfig};

use crate::CliError;

const DEFAULT_BENCH_EVENTS: usize = 10_000;
const SLA_P95_MS: f64 = 2.0;

/// Runs a genuine multi-subscriber [`EventFabric`] dispatch latency benchmark over `events`
/// events, reporting `p50`, `p95`, `p99`, and `max` in milliseconds (and failing if `p95 >= 2.0 ms`).
pub fn run_bench(events: Option<usize>) -> Result<String, CliError> {
    let count = events.unwrap_or(DEFAULT_BENCH_EVENTS);
    if count == 0 {
        return Err(CliError::new("`--events` must be greater than 0"));
    }

    let fabric = EventFabric::new();
    let (_snap1, sub_control) = fabric.subscribe(
        SubscriptionConfig::new("bench-control")
            .with_topics(["music.controlConfirmed", "music.playbackChanged"]),
    );
    let (_snap2, sub_visual) =
        fabric.subscribe(SubscriptionConfig::new("bench-widget").with_topics([
            "music.playbackChanged",
            "music.positionTick",
            "ui.widgetSnapshot",
        ]));
    let (_snap3, sub_background) =
        fabric.subscribe(SubscriptionConfig::new("bench-intel").with_topics(["music.*"]));

    // Warmup
    for i in 0..64usize {
        let env = EnvelopeBuilder::new("music.positionTick")
            .source_id("Spotify")
            .session_id("warmup")
            .session_epoch(1)
            .sequence((i + 1) as u64)
            .priority(Priority::Visual)
            .payload(Value::Int(i as i64))
            .build();
        let _ = fabric.publish(env);
        let _ = sub_control.drain_all();
        let _ = sub_visual.drain_all();
        let _ = sub_background.drain_all();
    }

    let mut latencies_ns = Vec::with_capacity(count);
    let total_start = Instant::now();

    for i in 0..count {
        let (topic, prio) = match i % 5 {
            0 => ("music.controlConfirmed", Priority::Control),
            1 | 2 => ("music.playbackChanged", Priority::Visual),
            _ => ("music.positionTick", Priority::Background),
        };
        let env = EnvelopeBuilder::new(topic)
            .source_id("Spotify")
            .session_id("bench-session")
            .session_epoch(2)
            .sequence((i + 1) as u64)
            .occurred_at_unix_ms(1_700_000_000_000 + i as u64)
            .observed_at_mono_ns((i as u64) * 1_000_000)
            .priority(prio)
            .payload(Value::Int(i as i64))
            .build();

        let t0 = Instant::now();
        let _ = fabric.publish(env);
        let _ = sub_control.drain_all();
        let _ = sub_visual.drain_all();
        let _ = sub_background.drain_all();
        latencies_ns.push(t0.elapsed().as_nanos() as u64);
    }

    let total_elapsed = total_start.elapsed();
    latencies_ns.sort_unstable();

    let p50_ns = percentile(&latencies_ns, 0.50);
    let p95_ns = percentile(&latencies_ns, 0.95);
    let p99_ns = percentile(&latencies_ns, 0.99);
    let max_ns = *latencies_ns.last().unwrap_or(&0);
    let sum_ns: u128 = latencies_ns.iter().map(|&x| x as u128).sum();
    let mean_ns = (sum_ns as f64) / (count as f64);

    let p50_ms = (p50_ns as f64) / 1_000_000.0;
    let p95_ms = (p95_ns as f64) / 1_000_000.0;
    let p99_ms = (p99_ns as f64) / 1_000_000.0;
    let max_ms = (max_ns as f64) / 1_000_000.0;
    let mean_us = mean_ns / 1_000.0;

    let report = format!(
        "EventFabric dispatch benchmark ({count} events, 3 subscribers, total={:.2}ms):\n  \
         mean={mean_us:.2}us  p50={p50_ms:.4}ms ({:.2}us)  p95={p95_ms:.4}ms ({:.2}us)  \
         p99={p99_ms:.4}ms ({:.2}us)  max={max_ms:.4}ms",
        total_elapsed.as_secs_f64() * 1_000.0,
        (p50_ns as f64) / 1_000.0,
        (p95_ns as f64) / 1_000.0,
        (p99_ns as f64) / 1_000.0,
    );

    if p95_ms >= SLA_P95_MS {
        return Err(CliError::new(format!(
            "{report}\nSLA violation: p95 {p95_ms:.4}ms >= {SLA_P95_MS:.1}ms"
        )));
    }

    Ok(report)
}

fn percentile(sorted: &[u64], q: f64) -> u64 {
    if sorted.is_empty() {
        return 0;
    }
    let idx = ((sorted.len() as f64) * q).ceil() as usize;
    let clamped = idx.saturating_sub(1).min(sorted.len() - 1);
    sorted[clamped]
}
