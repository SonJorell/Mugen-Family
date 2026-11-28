import { writeFile } from 'node:fs/promises';

// Original synthesized foley, synchronized to PaiTankSequence's 6.2-second clock.
const rate = 44100, duration = 6.2, samples = new Float32Array(Math.ceil(rate * duration));
let seed = 170, peak = 0;
const env = (age, speed) => age < 0 ? 0 : Math.exp(-age * speed);
for (let i = 0; i < samples.length; i++) {
  const t = i / rate;
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const noise = seed / 2147483648 - 1;
  let v = 0;
  // Low, sputtering tank engine that starts when the vehicle enters and fades away.
  const engine = t - 1.48;
  if (engine >= 0 && t < 5.05) {
    const speed = 48 + 46 * Math.min(1, engine / 1.25);
    const fade = Math.min(1, engine / 0.18, (5.05 - t) / 0.65);
    const rattle = Math.sin(t * 2 * Math.PI * 12) * 0.15 + 0.85;
    v += fade * rattle * (Math.sin(2 * Math.PI * speed * t) * 0.36 + Math.sin(2 * Math.PI * speed * 1.93 * t) * 0.12 + noise * 0.12);
  }
  // Short slide whoosh and soft tackle impact at the beginning.
  const tackle = t - 0.72;
  v += (noise * 0.55 + Math.sin(2 * Math.PI * 76 * tackle) * 0.42) * env(tackle, 13) * 0.42;
  v += Math.sin(2 * Math.PI * (95 * tackle - 26 * tackle * tackle)) * env(tackle, 10) * 0.35;
  const contact = t - 1.08;
  v += (noise * 0.62 + Math.sin(2 * Math.PI * 68 * contact) * 0.52) * env(contact, 18) * 0.48;
  // Cannon report, moving shell whistle and a layered, non-graphic cartoon explosion.
  const cannon = t - 2.84;
  v += (noise * 0.6 + Math.sin(2 * Math.PI * 52 * cannon) * 0.55) * env(cannon, 16) * 0.64;
  v += Math.sin(2 * Math.PI * (720 * cannon - 140 * cannon * cannon)) * env(cannon, 4.2) * 0.16;
  const blast = t - 3.22;
  v += (noise * 0.72 + Math.sin(2 * Math.PI * (48 * blast - 19 * blast * blast)) * 0.52) * env(blast, 5.6) * 0.75;
  v += Math.sin(2 * Math.PI * (115 * blast - 42 * blast * blast)) * env(blast, 9) * 0.32;
  v += noise * env(blast, 12) * 0.23;
  const metallic = t - 3.28;
  v += (Math.sin(2 * Math.PI * 930 * metallic) + Math.sin(2 * Math.PI * 1460 * metallic) * 0.5) * env(metallic, 18) * 0.09;
  const can = t - 5.56;
  v += (Math.sin(2 * Math.PI * 920 * can) + Math.sin(2 * Math.PI * 1380 * can) * 0.42) * env(can, 14) * 0.08;
  const edge = Math.max(0, Math.min(1, t / 0.006, (duration - t) / 0.05));
  samples[i] = v * edge;
  peak = Math.max(peak, Math.abs(samples[i]));
}

const wav = Buffer.alloc(44 + samples.length * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(samples.length * 2, 40);
for (let i = 0; i < samples.length; i++) wav.writeInt16LE(Math.round(samples[i] / peak * 0.82 * 32767), 44 + i * 2);
await writeFile('public/assets/audio/super-tank.wav', wav);
console.log('super-tank.wav: ' + duration + 's, ' + wav.length + ' bytes');
