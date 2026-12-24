use std::time::Instant;

#[derive(Debug, Clone)]
pub struct PlaybackClock {
    /// The total actual time the user has spent listening in this session
    pub listened_ms: u64,
    /// When the playback most recently transitioned to Playing
    last_started: Option<Instant>,
    /// The media timeline position at the last update
    pub base_media_position_ms: u64,
    pub playback_rate: f64,
}

impl PlaybackClock {
    pub fn new() -> Self {
        Self {
            listened_ms: 0,
            last_started: None,
            base_media_position_ms: 0,
            playback_rate: 1.0,
        }
    }

    /// Extrapolates the current media position based on wall-clock time
    pub fn current_position_ms(&self) -> u64 {
        if let Some(start) = self.last_started {
            let elapsed_ms = start.elapsed().as_millis() as u64;
            self.base_media_position_ms + (elapsed_ms as f64 * self.playback_rate) as u64
        } else {
            self.base_media_position_ms
        }
    }

    /// Call this when playback transitions to Playing
    pub fn play(&mut self, current_media_position_ms: u64) {
        if self.last_started.is_none() {
            self.last_started = Some(Instant::now());
        }
        self.base_media_position_ms = current_media_position_ms;
    }

    /// Call this when playback transitions to Paused or Stopped
    pub fn pause(&mut self, current_media_position_ms: u64) {
        if let Some(start) = self.last_started.take() {
            let elapsed_ms = start.elapsed().as_millis() as u64;
            self.listened_ms += elapsed_ms;
        }
        self.base_media_position_ms = current_media_position_ms;
    }

    /// Call this when the OS reports a timeline property change
    pub fn update_timeline(&mut self, new_media_position_ms: u64, is_playing: bool) -> bool {
        let mut seek_detected = false;

        // Check if there was a seek
        if is_playing {
            let expected_position = self.current_position_ms();
            // Allow a 1000ms tolerance for OS timing drift
            let diff = if expected_position > new_media_position_ms {
                expected_position - new_media_position_ms
            } else {
                new_media_position_ms - expected_position
            };

            if diff > 1000 {
                // Seek detected! 
                // We need to commit the listened time up to this point
                if let Some(start) = self.last_started {
                    let elapsed_ms = start.elapsed().as_millis() as u64;
                    self.listened_ms += elapsed_ms;
                }
                
                // Reset the clock for the new position
                self.last_started = Some(Instant::now());
                seek_detected = true;
            }
        }

        self.base_media_position_ms = new_media_position_ms;
        seek_detected
    }
}
