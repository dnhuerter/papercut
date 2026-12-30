const test = require("node:test");
const assert = require("node:assert/strict");
const { playbackGain } = require("../../src/audio/loudness.ts");
function tone(rate, amp, channels = 1) {
  const data = Float32Array.from({ length: rate * 2 }, (_, i) => (i < rate ? amp * Math.sin((i * 2 * Math.PI * 1000) / rate) : 0));
  return { sampleRate: rate, length: data.length, numberOfChannels: channels, getChannelData: () => data };
}
test("a 1 kHz reference reaches -16 LUFS at either level and sample rate", () => {
  for (const rate of [44100, 48000])
    for (const amp of [0.05, 0.55])
      for (const channels of [1, 2]) {
        const input = tone(rate, amp, channels);
        const gain = playbackGain(input, 0, 1);
        const level = 20 * Math.log10(gain * amp) + 10 * Math.log10(channels) - 3.01;
        assert.ok(Math.abs(level + 16) < 0.1, String(level));
        assert.equal(playbackGain(input, 1, 1), 1);
        assert.ok(Math.abs(playbackGain(input, 0, 2) / gain - 1) < 0.1);
      }
});
test("silent audio stays silent and a transient limits gain", () => {
  const input = tone(48000, 0);
  assert.equal(playbackGain(input, 0, 2), 1);
  input.getChannelData()[4000] = 1;
  assert.ok(playbackGain(input, 0, 1) < 0.9);
});
