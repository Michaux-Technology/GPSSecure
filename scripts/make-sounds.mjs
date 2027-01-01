// Génère les sons d'alerte : node scripts/make-sounds.mjs
import { writeFileSync } from 'node:fs';

const RATE = 22050;

function wav(path, seconds, sample) {
  const n = Math.round(RATE * seconds);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(sample(i / RATE) * 32767), 44 + i * 2);
  writeFileSync(path, b);
}

// Bip court et discret.
wav('assets/beep.wav', 0.25, (t) => 0.5 * Math.sin(2 * Math.PI * 1000 * t) * Math.min(1, t * 200, (0.25 - t) * 200));
// Sirène : deux tons saturés, à pleine puissance.
wav('assets/alarm.wav', 1.0, (t) => {
  const f = Math.floor(t * 6) % 2 ? 1900 : 1400;
  return Math.max(-1, Math.min(1, 3 * Math.sin(2 * Math.PI * f * t))) * Math.min(1, t * 100, (1 - t) * 100);
});
// Zone de danger : trois notes montantes, différentes du bip et de la sirène.
wav('assets/danger.wav', 0.9, (t) => {
  const i = Math.floor(t / 0.3);
  const local = t - i * 0.3;
  return 0.8 * Math.sin(2 * Math.PI * [660, 880, 1175][i] * t) * Math.min(1, local * 100, Math.max(0, 0.27 - local) * 60);
});
