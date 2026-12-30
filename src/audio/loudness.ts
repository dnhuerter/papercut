// BS.1770 K weighting and gated blocks, for the short decoded mono/stereo pieces in the script.
// A constant gain per piece keeps the dynamics. No scan of the recording or changes to its samples.
function filter(rate: number, frequency: number, q: number, shelf = false) {
  const k = Math.tan((Math.PI * frequency) / rate);
  const a = 1 + k / q + k * k;
  const a1 = (2 * (k * k - 1)) / a,
    a2 = (1 - k / q + k * k) / a;
  const h = 10 ** (3.99984385397 / 20),
    b = h ** 0.499666774155;
  const b0 = shelf ? (h + (b * k) / q + k * k) / a : 1;
  const b1 = shelf ? (2 * (k * k - h)) / a : -2;
  const b2 = shelf ? (h - (b * k) / q + k * k) / a : 1;
  let u = 0,
    v = 0;
  return (x: number) => {
    const y = x * b0 + u;
    u = x * b1 - y * a1 + v;
    v = x * b2 - y * a2;
    return y;
  };
}

function average(energy: number[], floor: number) {
  let sum = 0,
    count = 0;
  for (const x of energy)
    if (x >= floor) {
      sum += x;
      count++;
    }
  return count ? sum / count : 0;
}

export function playbackGain(buffer: AudioBuffer, offset: number, seconds: number) {
  const rate = buffer.sampleRate;
  const start = Math.max(0, Math.round(offset * rate));
  const end = Math.min(buffer.length, Math.round((offset + seconds) * rate));
  const hop = Math.round(rate / 10);
  if (end <= start || buffer.numberOfChannels > 2) return 1;
  const blocks = new Float64Array(Math.max(1, Math.floor((end - start) / hop)));
  let peak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    const shelf = filter(rate, 1681.9744509555, 0.70717523695542, true);
    const highpass = filter(rate, 38.135470876, 0.500327037323877);
    let sum = 0,
      block = 0;
    for (let i = start; i < end; i++) {
      peak = Math.max(peak, Math.abs(data[i]));
      const y = highpass(shelf(data[i]));
      sum += y * y;
      if (i + 1 === start + (block + 1) * hop || i + 1 === end) {
        if (block < blocks.length) blocks[block] += sum / (i + 1 - start - block * hop);
        block++;
        sum = 0;
      }
    }
  }
  return gainForBlocks(blocks, peak);
}

function gainForBlocks(blocks: Float64Array, peak: number) {
  const energy: number[] = [];
  const size = Math.min(4, blocks.length);
  for (let i = 0; i + size <= blocks.length; i++) {
    let total = 0;
    for (let j = 0; j < size; j++) total += blocks[i + j];
    energy.push(total / size);
  }
  const absolute = 10 ** ((-70 + 0.691) / 10);
  const gated = average(energy, Math.max(absolute, average(energy, absolute) / 10));
  if (!gated || !peak) return 1;
  // Target -16 LUFS, leave 1 dB sample headroom, never raise room tone by more than 18 dB.
  return Math.min(10 ** (18 / 20), 10 ** (-1 / 20) / peak, Math.sqrt(10 ** ((-16 + 0.691) / 10) / gated));
}
