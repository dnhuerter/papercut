// Reads a WAV header and wraps a piece of the samples as its own small WAV, so the browser can decode only that piece.

const PCM_FORMATS = [1, 3, 65534]; // integer, float, extensible

export interface WavInfo {
  format: ArrayBuffer; // the "fmt " chunk as it is in the file
  rate: number;
  align: number; // bytes per frame
  offset: number; // where the samples start
  frames: number;
}

const tagAt = (bytes: ArrayBuffer, at: number) => String.fromCharCode(...new Uint8Array(bytes, at, 4));

/** The header from the first bytes of a file, or null when it is not a WAV. */
export function readWavHeader(bytes: ArrayBuffer): WavInfo | null {
  if (bytes.byteLength < 12 || tagAt(bytes, 0) !== "RIFF" || tagAt(bytes, 8) !== "WAVE") return null;
  const view = new DataView(bytes);
  let format: ArrayBuffer | undefined;
  for (let at = 12; at + 8 <= bytes.byteLength; ) {
    const name = tagAt(bytes, at);
    const size = view.getUint32(at + 4, true);
    if (name === "data" && format) return wavInfo(format, at + 8, size);
    if (at + 8 + size > bytes.byteLength) break;
    if (name === "fmt ") format = bytes.slice(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
  }
  throw Error("WAV header exceeds supported size or is incomplete");
}

function wavInfo(format: ArrayBuffer, offset: number, size: number): WavInfo {
  const view = new DataView(format);
  const kind = view.getUint16(0, true);
  const rate = view.getUint32(4, true);
  const align = view.getUint16(12, true);
  if (!PCM_FORMATS.includes(kind) || !rate || !align) throw Error("Unsupported WAV format");
  return { format, rate, align, offset, frames: Math.floor(size / align) };
}

/** A complete WAV file from a format chunk and samples. */
export function wrapWav(format: ArrayBuffer, samples: ArrayBuffer) {
  const offset = 28 + format.byteLength + (format.byteLength % 2);
  const file = new Uint8Array(offset + samples.byteLength);
  const view = new DataView(file.buffer);
  const tag = (at: number, name: string) => file.set(new TextEncoder().encode(name), at);
  tag(0, "RIFF");
  view.setUint32(4, file.byteLength - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, format.byteLength, true);
  file.set(new Uint8Array(format), 20);
  tag(offset - 8, "data");
  view.setUint32(offset - 4, samples.byteLength, true);
  file.set(new Uint8Array(samples), offset);
  return file.buffer;
}
