/**
 * Generates `assets/audio/offer-ring.wav` — the tone that plays when a
 * delivery request comes in.
 *
 * The asset is **generated, not downloaded**. A ringtone pulled off the web
 * carries a licence this project cannot audit, and a tone drawn by hand can be
 * tuned to the one thing it has to do: be heard over an engine, through a
 * helmet, in a pocket, without being the kind of sound a rider silences on
 * their second shift.
 *
 * ## It is not a phone ring, and that was a real complaint
 *
 * The first version of this file played the classic double ring — a perfect
 * fifth trilled at 18 Hz, two bursts and a rest. That is a *telephone*, and
 * riders read it as one: the phone appeared to be ringing, so the thing to do
 * appeared to be answer it. A delivery request is not a call. Nobody is
 * waiting on the other end, there is nothing to pick up, and a rider who
 * fumbles for the green button has spent part of a 45-second window learning
 * that the sound meant something else.
 *
 * So this is an **alert**, in the vocabulary every delivery app already shares:
 * a short struck-bell motif, three notes rising, played twice. Rising says
 * *something has arrived*; falling would say *something has finished*, which
 * is the wrong end of the job.
 *
 * ## How the bell is made
 *
 * Each note is a sum of partials under its own exponential decay, which is
 * what a struck bar does and what a held oscillator cannot fake:
 *
 * | Partial | Amplitude | Half-life |
 * |---|---|---|
 * | 1 × f | 1.00 | long |
 * | 2 × f | 0.42 | short |
 * | 3.01 × f | 0.16 | shortest |
 *
 * The high partials dying first is the whole effect — it is why a marimba
 * sounds struck and a sine sounds switched on. The third partial is pulled
 * 1% sharp of a true harmonic on purpose: exact integers ring like an organ,
 * and the small detune is the glassy edge that cuts through road noise.
 *
 * The notes **overlap**: each is still sounding when the next is struck, so
 * the motif reads as one phrase rather than three beeps. A 4 ms attack keeps
 * the strike from clicking — on a phone speaker the click is the part that
 * sounds cheap.
 *
 * Fundamentals are an A major triad, 880–1319 Hz, with partials reaching
 * ~4 kHz. That band is where a phone speaker is loudest and where engine and
 * traffic noise is thinnest; below ~500 Hz a small speaker simply does not
 * move enough air to be heard at a junction.
 *
 * ## Why WAV, and why 22 050 Hz
 *
 * WAV decodes natively on both platforms with no codec in the way, so the
 * first note starts on the first frame rather than after a decoder warms up —
 * an offer rings for seconds, not minutes, and a late tone is a missed job.
 * 22 050 Hz puts Nyquist at 11 kHz, well above the highest partial here, and
 * halves the file. 16-bit mono, 3 s: about 130 KB.
 *
 * Run: `npm run assets:ringtone`
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const RATE = 22_050;

/**
 * One loop: phrase · phrase · rest.
 *
 * The rest is the longest single span in the loop and is doing work. An alert
 * with no gap is an alarm, and an alarm is what a rider turns off; the breath
 * is what lets the same three notes repeat for 45 seconds and still be
 * information rather than pressure.
 */
const TOTAL = 2.6;
const PHRASE_AT = [0, 0.85];

/**
 * The last 150 ms ramp to silence.
 *
 * `loop` is true on the player, so the final frame is followed immediately by
 * the first. A bell tail is still sounding at −36 dBFS when the loop comes
 * round, and splicing that onto a fresh strike is a step discontinuity —
 * which is broadband, so it reads as a *click* far louder than the −36 dBFS
 * it is made of. The ramp is long enough to be the tail dying rather than a
 * gate closing, and it is what makes the gap between phrases a real silence
 * instead of a hum.
 */
const FADE = 0.15;

/** A major, rising: A5 · C♯6 · E6. */
const NOTES = [880.0, 1108.73, 1318.51];
/** Struck one after another, fast enough to be a phrase and not a sequence. */
const NOTE_GAP = 0.13;

/** `[ratio, amplitude, half-life in seconds]` — highs die first. */
const PARTIALS = [
  [1.0, 1.0, 0.28],
  [2.0, 0.42, 0.16],
  [3.01, 0.16, 0.09],
];

/** Seconds. Short enough to read as a strike, long enough not to click. */
const ATTACK = 0.004;
/** Target peak: −2.9 dBFS, left after normalising the summed phrase. */
const PEAK = 0.72;

/** One struck note, `age` seconds after it was struck. */
function strike(fundamental, age) {
  if (age < 0) return 0;
  const attack = age < ATTACK ? age / ATTACK : 1;
  let value = 0;
  for (const [ratio, amplitude, halfLife] of PARTIALS) {
    const decay = Math.pow(0.5, age / halfLife);
    // Below a thousandth of full scale the partial is inaudible and only
    // costs arithmetic — 16-bit cannot represent it in the first place.
    if (decay * amplitude < 0.001) continue;
    value += amplitude * decay * Math.sin(2 * Math.PI * fundamental * ratio * age);
  }
  return attack * value;
}

function sampleAt(t) {
  let value = 0;
  for (const phrase of PHRASE_AT) {
    for (let n = 0; n < NOTES.length; n += 1) {
      value += strike(NOTES[n], t - phrase - n * NOTE_GAP);
    }
  }
  const fade = t > TOTAL - FADE ? Math.max(0, (TOTAL - t) / FADE) : 1;
  return fade * value;
}

const frames = Math.round(TOTAL * RATE);
const raw = new Float64Array(frames);
let loudest = 0;
for (let i = 0; i < frames; i += 1) {
  raw[i] = sampleAt(i / RATE);
  loudest = Math.max(loudest, Math.abs(raw[i]));
}

/*
  Normalised rather than scaled by a guessed constant. Three overlapping notes
  of three partials each sum to a peak that depends on how their phases happen
  to land, so any hand-picked gain is either clipping or quiet — and clipping
  is what makes an alert sound broken rather than loud.
*/
const gain = loudest > 0 ? PEAK / loudest : 0;
const data = Buffer.alloc(frames * 2);
for (let i = 0; i < frames; i += 1) {
  const value = Math.max(-1, Math.min(1, raw[i] * gain));
  data.writeInt16LE(Math.round(value * 32_767), i * 2);
}

const header = Buffer.alloc(44);
header.write("RIFF", 0, "ascii");
header.writeUInt32LE(36 + data.length, 4);
header.write("WAVE", 8, "ascii");
header.write("fmt ", 12, "ascii");
header.writeUInt32LE(16, 16); // PCM chunk size
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 2, 28); // byte rate
header.writeUInt16LE(2, 32); // block align
header.writeUInt16LE(16, 34); // bits
header.write("data", 36, "ascii");
header.writeUInt32LE(data.length, 40);

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "audio", "offer-ring.wav");
writeFileSync(out, Buffer.concat([header, data]));
process.stdout.write(
  `${out} · ${frames} frames · ${TOTAL.toFixed(2)}s · ${((header.length + data.length) / 1024) | 0} KB\n`,
);
