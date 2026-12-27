//! Tests of the arena, run against the wasm files that get deployed. Build those first:
//!
//!     stellar contract build --locked && cargo test --locked
mod deployed;
mod hostile;
mod opening;
mod oz_vault;
mod paying;
mod records;
mod rehearsing;
mod scenes;
mod sealing;
mod withdrawing;
mod world;
