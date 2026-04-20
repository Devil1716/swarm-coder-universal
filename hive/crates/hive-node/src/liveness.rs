use std::collections::HashMap;
use std::time::{Duration, Instant};

pub struct LivenessTracker {
    heartbeats: HashMap<String, Instant>,
    timeout: Duration,
}

impl LivenessTracker {
    pub fn new() -> Self {
        Self {
            heartbeats: HashMap::new(),
            timeout: Duration::from_secs(5), // 5 second timeout
        }
    }

    pub fn update_heartbeat(&mut self, agent_id: String) {
        self.heartbeats.insert(agent_id, Instant::now());
    }

    pub fn get_alive_agents(&self) -> Vec<String> {
        let now = Instant::now();
        self.heartbeats
            .iter()
            .filter(|(_, &time)| now.duration_since(time) < self.timeout)
            .map(|(id, _)| id.clone())
            .collect()
    }

    pub fn is_alive(&self, agent_id: &str) -> bool {
        self.heartbeats
            .get(agent_id)
            .map(|&time| Instant::now().duration_since(time) < self.timeout)
            .unwrap_or(false)
    }
}
