// Reading a WAV header and wrapping a piece of it as its own file.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readWavHeader, wrapWav } = require("../../src/audio/wav.ts");

const DEMO = path.resolve(__dirname, "../../examples/demo/audio/Voxpop_Market.wav");
const toBuffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);

test("a wrapped piece is a WAV with the same format and exactly its samples", () => {
  const file = toBuffer(fs.readFileSync(DEMO));
  const wav = readWavHeader(file);
  const piece = file.slice(wav.offset, wav.offset + 100 * wav.align);
  const wrapped = wrapWav(wav.format, piece);
  const again = readWavHeader(wrapped);
  assert.deepEqual([again.rate, again.align, again.frames], [wav.rate, wav.align, 100]);
  assert.deepEqual(new Uint8Array(wrapped.slice(again.offset)), new Uint8Array(piece));
});

test("other files are null, a broken header is an error", () => {
  assert.equal(readWavHeader(toBuffer(Buffer.from("ID3 this is an mp3 file"))), null);
  assert.throws(() => readWavHeader(toBuffer(Buffer.from("RIFF0000WAVEfmt "))), /incomplete/);
});
