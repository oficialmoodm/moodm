use std::fmt;
use std::time::{Duration, Instant};

/// Per-subscriber circuit breaker state.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum CircuitState {
    Closed,
    Open,
    HalfOpen,
}

impl fmt::Display for CircuitState {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CircuitState::Closed => f.write_str("Closed"),
            CircuitState::Open => f.write_str("Open"),
            CircuitState::HalfOpen => f.write_str("HalfOpen"),
        }
    }
}

/// Configuration for a subscriber's circuit breaker.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CircuitBreakerConfig {
    /// Number of consecutive failures (or overflows if `trip_on_overflow` is true) before tripping `Open`.
    /// A value of `0` disables automatic tripping.
    pub failure_threshold: u32,
    /// Minimum time the breaker stays `Open` before transitioning to `HalfOpen`.
    pub cooldown: Duration,
    /// Whether queue overflow drops count as failures toward tripping the breaker.
    pub trip_on_overflow: bool,
}

impl Default for CircuitBreakerConfig {
    fn default() -> Self {
        Self {
            failure_threshold: 5,
            cooldown: Duration::from_millis(250),
            trip_on_overflow: false,
        }
    }
}

impl CircuitBreakerConfig {
    pub fn new(failure_threshold: u32, cooldown: Duration) -> Self {
        Self {
            failure_threshold,
            cooldown,
            trip_on_overflow: false,
        }
    }

    pub fn with_trip_on_overflow(mut self, trip_on_overflow: bool) -> Self {
        self.trip_on_overflow = trip_on_overflow;
        self
    }
}

#[derive(Debug, Clone)]
pub struct CircuitBreaker {
    config: CircuitBreakerConfig,
    state: CircuitState,
    consecutive_failures: u32,
    opened_at: Option<Instant>,
    probe_dispatched: bool,
    trips: u64,
}

impl CircuitBreaker {
    pub fn new(config: CircuitBreakerConfig) -> Self {
        Self {
            config,
            state: CircuitState::Closed,
            consecutive_failures: 0,
            opened_at: None,
            probe_dispatched: false,
            trips: 0,
        }
    }

    pub fn config(&self) -> CircuitBreakerConfig {
        self.config
    }

    pub fn consecutive_failures(&self) -> u32 {
        self.consecutive_failures
    }

    pub fn trips(&self) -> u64 {
        self.trips
    }

    /// Evaluates and updates state transitions based on the current instant (`Open` -> `HalfOpen` after cooldown).
    pub fn effective_state(&mut self, now: Instant) -> CircuitState {
        if self.state == CircuitState::Open {
            if let Some(opened_at) = self.opened_at {
                if now.saturating_duration_since(opened_at) >= self.config.cooldown {
                    self.state = CircuitState::HalfOpen;
                    self.probe_dispatched = false;
                }
            }
        }
        self.state
    }

    /// Checks whether an event may be delivered right now.
    /// In `HalfOpen`, admits exactly one probe event until `record_success` or `record_failure`.
    pub fn allow_delivery(&mut self, now: Instant) -> bool {
        match self.effective_state(now) {
            CircuitState::Closed => true,
            CircuitState::Open => false,
            CircuitState::HalfOpen => {
                if !self.probe_dispatched {
                    self.probe_dispatched = true;
                    true
                } else {
                    false
                }
            }
        }
    }

    /// Records a delivery/processing failure. Returns `true` if this caused a trip to `Open`.
    pub fn record_failure(&mut self, now: Instant) -> bool {
        let current = self.effective_state(now);
        match current {
            CircuitState::Closed => {
                self.consecutive_failures = self.consecutive_failures.saturating_add(1);
                if self.config.failure_threshold > 0
                    && self.consecutive_failures >= self.config.failure_threshold
                {
                    self.trip_open(now);
                    return true;
                }
                false
            }
            CircuitState::HalfOpen => {
                self.consecutive_failures = self.consecutive_failures.saturating_add(1);
                self.trip_open(now);
                true
            }
            CircuitState::Open => {
                self.consecutive_failures = self.consecutive_failures.saturating_add(1);
                false
            }
        }
    }

    /// Records a successful delivery/probe, resetting consecutive failures and closing the breaker.
    pub fn record_success(&mut self) {
        self.consecutive_failures = 0;
        self.probe_dispatched = false;
        self.opened_at = None;
        self.state = CircuitState::Closed;
    }

    fn trip_open(&mut self, now: Instant) {
        self.state = CircuitState::Open;
        self.opened_at = Some(now);
        self.probe_dispatched = false;
        self.trips = self.trips.saturating_add(1);
    }
}
