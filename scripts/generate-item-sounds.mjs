import { mkdir, writeFile } from 'node:fs/promises';

// Deterministic PCM WAV foley for Pet Assists, Mai's frying pan, Olla steam burst, and Trompo spin.
// 22.05 kHz mono 16-bit keeps each clip tiny (~11–15 KB) while sounding crisp across WebAudio & HTML5 Audio.
const rate = 22050;
await mkdir('public/assets/audio', { recursive: true });

function writeWav(samples) {
  let peak = 1e-6;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    wav.writeInt16LE(Math.round((samples[i] / peak) * 0.84 * 32767), 44 + i * 2);
  }
  return wav;
}

// 1. sfx-pet-bark: energetic double bark / pounce ("yip-WOOF!")
{
  const dur = 0.25, n = Math.ceil(dur * rate), s = new Float32Array(n);
  let phase = 0, seed = 1337;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const syl1 = t < 0.085 ? Math.sin(Math.PI * (t / 0.085)) : 0;
    const syl2 = t >= 0.095 ? Math.sin(Math.PI * Math.min(1, (t - 0.095) / 0.155)) * Math.exp(-(t - 0.095) * 9) : 0;
    const env = syl1 * 0.72 + syl2;
    const f0 = t < 0.09 ? 390 - t * 900 : 320 - (t - 0.095) * 620;
    phase += (2 * Math.PI * Math.max(140, f0)) / rate;
    const voice = Math.sin(phase) * 0.65 + Math.sin(phase * 2.02) * 0.42 + Math.sin(phase * 3.05) * 0.22;
    s[i] = (voice + noise * 0.16) * env;
  }
  const buf = writeWav(s);
  await writeFile('public/assets/audio/sfx-pet-bark.wav', buf);
  console.log(`sfx-pet-bark: ${buf.length} bytes`);
}

// 2. sfx-pan-clang: iconic cast-iron frying pan metallic ring ("CLANG!")
{
  const dur = 0.30, n = Math.ceil(dur * rate), s = new Float32Array(n);
  const partials = [
    [587, 1.0, 13],
    [932, 0.78, 16],
    [1445, 0.56, 21],
    [2190, 0.40, 28],
    [3120, 0.24, 36],
  ];
  let seed = 4242;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const attack = Math.min(1, t / 0.0012);
    const tail = Math.min(1, (dur - t) / 0.03);
    let metal = 0;
    for (const [freq, amp, dec] of partials) {
      metal += Math.sin(2 * Math.PI * freq * t * (1 - 0.012 * Math.exp(-t * 40))) * amp * Math.exp(-t * dec);
    }
    const smack = noise * Math.exp(-t * 95) * 0.75;
    s[i] = (metal + smack) * attack * tail;
  }
  const buf = writeWav(s);
  await writeFile('public/assets/audio/sfx-pan-clang.wav', buf);
  console.log(`sfx-pan-clang: ${buf.length} bytes`);
}

// 3. sfx-olla-steam: pressure-cooker pot burst ("THUMP-PSSSHH!")
{
  const dur = 0.32, n = Math.ceil(dur * rate), s = new Float32Array(n);
  let seed = 9001, lp = 0, hp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = seed / 2147483648 - 1;
    lp += 0.36 * (white - lp);
    hp = white - lp;
    const attack = Math.min(1, t / 0.004);
    const tail = Math.min(1, (dur - t) / 0.04);
    const pop = Math.sin(2 * Math.PI * (128 * Math.exp(-t * 14)) * t) * Math.exp(-t * 18) * 0.9;
    const hiss = hp * Math.exp(-t * 7.5) * (0.65 + 0.2 * Math.sin(2 * Math.PI * 26 * t));
    s[i] = (pop + hiss) * attack * tail;
  }
  const buf = writeWav(s);
  await writeFile('public/assets/audio/sfx-olla-steam.wav', buf);
  console.log(`sfx-olla-steam: ${buf.length} bytes`);
}

// 4. sfx-trompo-whir: wooden top cord-whip launch & gyroscopic hum
{
  const dur = 0.26, n = Math.ceil(dur * rate), s = new Float32Array(n);
  let phase = 0, seed = 7777;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const sweep = 210 + 340 * Math.sin(Math.PI * Math.min(1, t / dur));
    phase += (2 * Math.PI * sweep) / rate;
    const whip = noise * Math.exp(-t * 55) * 0.55;
    const spin = (Math.sin(phase) * 0.65 + Math.sin(phase * 2) * 0.28) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 34 * t));
    const env = Math.min(1, t / 0.008) * Math.min(1, (dur - t) / 0.035);
    s[i] = (whip + spin) * env;
  }
  const buf = writeWav(s);
  await writeFile('public/assets/audio/sfx-trompo-whir.wav', buf);
  console.log(`sfx-trompo-whir: ${buf.length} bytes`);
}
