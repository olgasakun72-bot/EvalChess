# Chess Board Sound Effects (`public/sounds/`)

Drop custom `.mp3`, `.ogg`, or `.wav` files into this folder to override the built-in procedural Web Audio API sounds automatically:

- `move.mp3` — standard piece move
- `capture.mp3` — piece capture
- `castle.mp3` — kingside / queenside castling
- `check.mp3` — check to the king
- `game-end.mp3` — checkmate, stalemate, draw, resignation, or timeout
- `illegal.mp3` — attempted illegal move
- `premove.mp3` — premove queued
- `clock-tick.mp3` — clock tick during the last 10 seconds

When audio files are not present, `SoundManager` (`src/lib/sounds.ts`) synthesizes low-latency procedural Web Audio sounds automatically.
