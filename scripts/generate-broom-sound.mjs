import { writeFile } from 'node:fs/promises';

// Brush strokes, rising spoon resonance and a low wooden impact on the cinematic clock.
const rate = 22050, seconds = 4.5, count = Math.round(rate * seconds);
const wav = Buffer.alloc(44 + count * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(count * 2, 40);
let seed = 180, slow = 0, fast = 0;
const tau = 2 * Math.PI;
for (let i = 0; i < count; i++) {
  const t = i / rate;
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const noise = seed / 2147483648 - 1;
  slow += .095 * (noise - slow); fast += .62 * (noise - fast);
  let v = 0;
  const clang = t - .825;
  if (clang >= 0) {
    v += .36*Math.exp(-clang*7)*Math.sin(tau*430*clang) +
      .22*Math.exp(-clang*11)*Math.sin(tau*981*clang) +
      .14*Math.exp(-clang*18)*Math.sin(tau*1645*clang);
  }
  if (t >= 2.37 && t < 2.99) {
    const p = (t - 2.37) / .62;
    v += Math.sin(Math.PI*p)*(.13*Math.sin(tau*(178*p+96*p*p))+.22*(fast-slow)*p);
  }
  if (t >= 2.99) {
    const dt = t - 2.99;
    v += .72*Math.exp(-dt*10)*Math.sin(tau*(54*dt+1.8*(1-Math.exp(-22*dt)))) +
      .45*Math.exp(-dt*19)*Math.sin(tau*189*dt) + .60*Math.exp(-dt*7)*slow;
  }
  for (const hit of [1.72, 2.99]) {
    const age = t - hit, brush = Math.max(0, 1 - Math.abs(age + .06) / .22);
    v += (fast - slow) * brush * brush * .82;
    if (age >= 0) v += Math.exp(-age * 21) * (.45 * Math.sin(tau * 103 * age) +
      .19 * Math.sin(tau * 343 * age) + .28 * slow) * (hit === 2.99 ? 1.25 : .76);
  }
  for (const [at, hz] of [[3.91, 880], [4.04, 1320]]) if (t >= at)
    v += .15 * Math.exp(-(t - at) * 10) * Math.sin((t - at) * tau * hz);
  const edge = Math.min(1, t / .006, (seconds - t) / .045);
  wav.writeInt16LE(Math.round(Math.tanh(v) * edge * 30000), 44 + i * 2);
}
await writeFile('public/assets/audio/super-broom.wav', wav);
