#!/usr/bin/env node
// ============================================================
// generate-fighter-voices.mjs — Voces provisionales por síntesis formántica
// ============================================================
// Genera archivos WAV mono 16 kHz / 16 bits para los luchadores que todavía no
// tienen grabaciones reales (César, Joako, Jorell, Tata, Pai y Mai). Tilin
// conserva sus grabaciones reales de Voicebox.
//
// Cada luchador recibe un timbre vocal propio (tono fundamental, escala de
// formantes, aspereza y vibrato) y sílabas expresivas para cada evento de
// combate. Cuando existan grabaciones reales, basta reemplazar los .wav en
// public/assets/characters/<id>/voice/.
//
// Uso: node scripts/generate-fighter-voices.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RATE = 16000;

/** Formantes vocálicos en español (Hz) y anchos de banda (Hz). */
const VOWELS = {
  a: [730, 1220, 2600],
  e: [480, 1980, 2650],
  i: [310, 2350, 3050],
  o: [490, 920, 2450],
  u: [340, 780, 2320],
  h: [600, 1450, 2500], // aspiración abierta
};
const BANDWIDTHS = [85, 120, 175];

/**
 * Perfil vocal por personaje:
 * - baseHz: frecuencia fundamental promedio (Hz)
 * - formantScale: desplazamiento del tracto vocal (<1 más grande/grave, >1 más agudo/brillante)
 * - grit: aspereza glotal (0..0.35)
 * - breath: aire aspirado (0.04..0.22)
 * - vibratoHz / vibratoDepth: vibrato en gritos largos
 * - tempo: velocidad de articulación (>1 más rápido)
 */
const PROFILES = {
  cesar:  { baseHz: 108, formantScale: 0.88, grit: 0.24, breath: 0.12, vibratoHz: 5.2, vibratoDepth: 0.018, tempo: 0.92, seed: 11 },
  joako:  { baseHz: 184, formantScale: 1.07, grit: 0.06, breath: 0.11, vibratoHz: 6.2, vibratoDepth: 0.022, tempo: 1.18, seed: 23 },
  jorell: { baseHz: 136, formantScale: 0.96, grit: 0.14, breath: 0.10, vibratoHz: 5.6, vibratoDepth: 0.020, tempo: 1.00, seed: 37 },
  tata:   { baseHz: 98,  formantScale: 0.84, grit: 0.30, breath: 0.16, vibratoHz: 4.8, vibratoDepth: 0.028, tempo: 0.88, seed: 53 },
  pai:    { baseHz: 215, formantScale: 1.15, grit: 0.08, breath: 0.13, vibratoHz: 6.0, vibratoDepth: 0.024, tempo: 1.10, seed: 71 },
  mai:    { baseHz: 248, formantScale: 1.22, grit: 0.04, breath: 0.14, vibratoHz: 6.4, vibratoDepth: 0.026, tempo: 1.08, seed: 89 },
};

/**
 * Patrones silábicos por archivo: cada sílaba define vocal de inicio/fin, duración (s),
 * factor de tono inicial/final, pausa posterior (s) y si tiene consonante plosiva/fricativa al ataque.
 */
const PATTERNS = {
  'light-1':     [{ v0: 'a', v1: 'a', dur: 0.15, p0: 1.12, p1: 0.92, burst: 'p', gain: 0.88 }],
  'light-2':     [{ v0: 'e', v1: 'a', dur: 0.16, p0: 1.18, p1: 0.95, burst: 't', gain: 0.86 }],
  'heavy-1':     [
    { v0: 'o', v1: 'a', dur: 0.14, p0: 1.04, p1: 1.22, burst: 'k', gain: 0.92, gap: 0.03 },
    { v0: 'a', v1: 'o', dur: 0.24, p0: 1.28, p1: 0.84, burst: 'h', gain: 1.00 },
  ],
  'heavy-2':     [
    { v0: 'a', v1: 'e', dur: 0.13, p0: 1.08, p1: 1.26, burst: 'h', gain: 0.90, gap: 0.025 },
    { v0: 'o', v1: 'a', dur: 0.23, p0: 1.24, p1: 0.82, burst: 't', gain: 1.00 },
  ],
  'kick-1':      [
    { v0: 'i', v1: 'a', dur: 0.21, p0: 1.32, p1: 0.96, burst: 's', gain: 0.96 },
  ],
  'hurt-1':      [
    { v0: 'u', v1: 'o', dur: 0.16, p0: 1.22, p1: 0.72, burst: 'h', gain: 0.90 },
  ],
  'hurt-2':      [
    { v0: 'a', v1: 'u', dur: 0.19, p0: 1.28, p1: 0.74, burst: 'h', gain: 0.92 },
  ],
  'knockdown-1': [
    { v0: 'o', v1: 'a', dur: 0.16, p0: 1.16, p1: 0.92, burst: 'h', gain: 0.88, gap: 0.04 },
    { v0: 'a', v1: 'u', dur: 0.34, p0: 0.96, p1: 0.56, burst: 'h', gain: 0.94 },
  ],
  'taunt-1':     [
    { v0: 'e', v1: 'a', dur: 0.14, p0: 1.02, p1: 1.22, burst: 'h', gain: 0.82, gap: 0.045 },
    { v0: 'a', v1: 'o', dur: 0.15, p0: 1.14, p1: 1.28, burst: 't', gain: 0.88, gap: 0.04 },
    { v0: 'a', v1: 'a', dur: 0.22, p0: 1.26, p1: 0.94, burst: 'h', gain: 0.92 },
  ],
  'special-1':   [
    { v0: 'e', v1: 'a', dur: 0.14, p0: 1.08, p1: 1.34, burst: 'k', gain: 0.94, gap: 0.03 },
    { v0: 'a', v1: 'a', dur: 0.32, p0: 1.38, p1: 1.04, burst: 'h', gain: 1.00 },
  ],
  'super-1':     [
    { v0: 'o', v1: 'a', dur: 0.15, p0: 1.05, p1: 1.24, burst: 'k', gain: 0.92, gap: 0.035 },
    { v0: 'e', v1: 'a', dur: 0.16, p0: 1.22, p1: 1.40, burst: 'h', gain: 0.96, gap: 0.035 },
    { v0: 'a', v1: 'o', dur: 0.48, p0: 1.46, p1: 1.08, burst: 'h', gain: 1.00 },
  ],
  'round-1':     [
    { v0: 'a', v1: 'e', dur: 0.14, p0: 1.04, p1: 1.18, burst: 'h', gain: 0.86, gap: 0.04 },
    { v0: 'i', v1: 'a', dur: 0.18, p0: 1.16, p1: 1.30, burst: 't', gain: 0.92, gap: 0.035 },
    { v0: 'o', v1: 'a', dur: 0.24, p0: 1.24, p1: 0.96, burst: 'h', gain: 0.94 },
  ],
  'victory-1':   [
    { v0: 'i', v1: 'a', dur: 0.15, p0: 1.06, p1: 1.24, burst: 'h', gain: 0.86, gap: 0.04 },
    { v0: 'a', v1: 'o', dur: 0.18, p0: 1.20, p1: 1.36, burst: 'p', gain: 0.94, gap: 0.04 },
    { v0: 'a', v1: 'e', dur: 0.30, p0: 1.32, p1: 1.06, burst: 'h', gain: 0.96 },
  ],
  'defeat-1':    [
    { v0: 'u', v1: 'o', dur: 0.20, p0: 0.96, p1: 0.78, burst: 'h', gain: 0.82, gap: 0.05 },
    { v0: 'o', v1: 'u', dur: 0.36, p0: 0.82, p1: 0.54, burst: 'h', gain: 0.84 },
  ],
};

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return (s / 0xffffffff) * 2 - 1;
  };
}

/** Resonador pasabanda de 2 polos para formantes vocales. */
class FormantFilter {
  constructor() { this.y1 = 0; this.y2 = 0; }
  process(x, freq, bw) {
    const r = Math.exp((-Math.PI * bw) / RATE);
    const cosW = Math.cos((2 * Math.PI * Math.min(freq, RATE * 0.44)) / RATE);
    const a1 = -2 * r * cosW;
    const a2 = r * r;
    const gain = 1 - r;
    const y = gain * x - a1 * this.y1 - a2 * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Onda glotal tipo Rosenberg (suave y armónica, sin filo metálico). */
function glottalPulse(phase, grit) {
  const open = 0.58 - grit * 0.18;
  const close = 0.16;
  if (phase < open) {
    return 0.5 * (1 - Math.cos((Math.PI * phase) / open));
  }
  if (phase < open + close) {
    return Math.cos((Math.PI * (phase - open)) / (2 * close));
  }
  return 0;
}

function renderUtterance(profile, syllables, seedOffset) {
  const rand = makeRng(profile.seed * 97 + seedOffset);
  const tempo = profile.tempo;
  const totalSec = syllables.reduce((acc, s) => acc + (s.dur + (s.gap ?? 0)) / tempo, 0) + 0.07;
  const n = Math.ceil(totalSec * RATE);
  const raw = new Float32Array(n);

  const f1 = new FormantFilter();
  const f2 = new FormantFilter();
  const f3 = new FormantFilter();
  let phase = 0;
  let cursor = Math.floor(0.015 * RATE);
  let lpNoise = 0;

  for (const syl of syllables) {
    const durSamples = Math.max(1, Math.floor((syl.dur / tempo) * RATE));
    const v0 = VOWELS[syl.v0] ?? VOWELS.a;
    const v1 = VOWELS[syl.v1] ?? v0;
    const burstLen = syl.burst === 's' ? Math.floor(0.042 * RATE)
      : (syl.burst === 'p' || syl.burst === 't' || syl.burst === 'k') ? Math.floor(0.022 * RATE)
      : Math.floor(0.018 * RATE);

    for (let i = 0; i < durSamples && cursor + i < n; i++) {
      const t = i / durSamples;
      // Envolvente rápida pero sin clics.
      const attack = Math.min(1, i / (0.018 * RATE));
      const release = Math.min(1, (durSamples - 1 - i) / (0.036 * RATE));
      const env = attack * release * syl.gain;

      // Frecuencia fundamental con contorno + vibrato en vocales sostenidas.
      const vib = durSamples > 0.22 * RATE
        ? Math.sin(2 * Math.PI * profile.vibratoHz * (i / RATE)) * profile.vibratoDepth * Math.min(1, t * 2)
        : 0;
      const jitter = rand() * profile.grit * 0.016;
      const pitch = profile.baseHz * (syl.p0 + (syl.p1 - syl.p0) * Math.pow(t, 0.85)) * (1 + vib + jitter);

      phase = (phase + pitch / RATE) % 1;
      const pulse = glottalPulse(phase, profile.grit) - 0.35;
      // Subarmónico sutil en voces más graves/rasposas (César, Tata).
      const rasp = profile.grit * Math.sin(2 * Math.PI * (pitch * 0.5) * (i / RATE)) * 0.35;

      const white = rand();
      lpNoise = lpNoise * 0.72 + white * 0.28;
      const noise = syl.burst === 's' ? (white - lpNoise) : lpNoise;

      let burstAmt = profile.breath;
      if (i < burstLen) {
        const bEnv = 1 - i / burstLen;
        burstAmt += (syl.burst === 's' ? 0.85 : syl.burst === 'h' ? 0.45 : 0.65) * bEnv;
      }
      const voicedFade = (syl.burst === 'p' || syl.burst === 't' || syl.burst === 'k') && i < burstLen * 0.55 ? 0.15 : 1;
      const source = (pulse + rasp) * voicedFade + noise * burstAmt;

      const fr1 = (v0[0] + (v1[0] - v0[0]) * t) * profile.formantScale;
      const fr2 = (v0[1] + (v1[1] - v0[1]) * t) * profile.formantScale;
      const fr3 = (v0[2] + (v1[2] - v0[2]) * t) * profile.formantScale;

      const out = f1.process(source, fr1, BANDWIDTHS[0]) * 0.72
        + f2.process(source, fr2, BANDWIDTHS[1]) * 0.48
        + f3.process(source, fr3, BANDWIDTHS[2]) * 0.22;

      raw[cursor + i] += out * env;
    }
    cursor += durSamples + Math.floor(((syl.gap ?? 0) / tempo) * RATE);
  }

  // Pequeña reverberación de sala (slapback corto) + saturación cálida + normalización.
  const out = new Float32Array(n);
  const d1 = Math.floor(0.017 * RATE);
  const d2 = Math.floor(0.031 * RATE);
  let prev = 0;
  let peak = 1e-6;
  for (let i = 0; i < n; i++) {
    let s = raw[i];
    if (i >= d1) s += raw[i - d1] * 0.18;
    if (i >= d2) s += raw[i - d2] * 0.10;
    // Ligero realce de presencia (pre-emphasis suave) para claridad en celular.
    const crisp = s - 0.18 * prev;
    prev = s;
    const warm = Math.tanh(crisp * 1.45);
    out[i] = warm;
    const abs = Math.abs(warm);
    if (abs > peak) peak = abs;
  }

  const norm = 0.84 / peak;
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    pcm[i] = Math.max(-32767, Math.min(32767, Math.round(out[i] * norm * 32767)));
  }
  return pcm;
}

function encodeWav(pcm) {
  const dataSize = pcm.length * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);      // PCM
  buf.writeUInt16LE(1, 22);      // mono
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < pcm.length; i++) buf.writeInt16LE(pcm[i], 44 + i * 2);
  return buf;
}

let totalFiles = 0;
let totalBytes = 0;

for (const [id, profile] of Object.entries(PROFILES)) {
  const jsonPath = path.join(ROOT, 'src', 'config', 'voices', `${id}.json`);
  const spec = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const outDir = path.join(ROOT, 'public', 'assets', 'characters', id, 'voice');
  fs.mkdirSync(outDir, { recursive: true });

  let idx = 0;
  for (const lines of Object.values(spec.events)) {
    for (const line of lines) {
      const pattern = PATTERNS[line.file];
      if (!pattern) throw new Error(`Patrón faltante para ${id}/${line.file}`);
      const pcm = renderUtterance(profile, pattern, ++idx);
      const wav = encodeWav(pcm);
      const dest = path.join(outDir, `${line.file}.wav`);
      fs.writeFileSync(dest, wav);
      totalFiles++;
      totalBytes += wav.length;
    }
  }
  console.log(`  ✓ ${id}: ${idx} archivos generados en ${path.relative(ROOT, outDir)}`);
}

console.log(`Listo: ${totalFiles} voces provisionales (${(totalBytes / 1024).toFixed(0)} KB).`);
