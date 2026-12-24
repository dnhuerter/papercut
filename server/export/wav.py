"""Reading, copying and comparing 48 kHz / 24-bit WAVs, the one format of the rough cut."""

from __future__ import annotations

import hashlib
import struct
import sys
import wave
from pathlib import Path

RATE = 48000
WIDTH = 3  # bytes per sample (24-bit)


class _WavRead(wave.Wave_read):
    """wave.Wave_read that also reads WAVE_FORMAT_EXTENSIBLE PCM, which ffmpeg writes for
    24-bit audio. Python reads that itself from 3.12 on; the Whisper venv may be 3.11."""

    def _read_fmt_chunk(self, chunk):
        head = chunk.read(16)
        try:
            tag, self._nchannels, self._framerate, _, _, bits = struct.unpack_from("<HHLLHH", head)
        except struct.error:
            raise EOFError from None
        if tag == 0xFFFE:  # extensible: the real format is the first two bytes of the sub-format GUID
            ext = chunk.read(24)
            if len(ext) < 10:
                raise EOFError
            tag = struct.unpack_from("<H", ext, 8)[0]
        if tag != 1:
            raise wave.Error(f"unknown format: {tag!r}")
        self._sampwidth = (bits + 7) // 8
        if not self._sampwidth or not self._nchannels:
            raise wave.Error("bad sample width or channel count")
        self._framesize = self._nchannels * self._sampwidth
        self._comptype = "NONE"
        self._compname = "not compressed"


def open_wav(path) -> wave.Wave_read:
    return wave.open(str(path), "rb") if sys.version_info >= (3, 12) else _WavRead(str(path))


def wav_params(path: Path):
    try:
        with open_wav(path) as w:
            return w.getframerate(), w.getsampwidth(), w.getnchannels(), w.getnframes()
    except (wave.Error, EOFError, OSError):
        return None


def pcm_hash(path: Path) -> str:
    h = hashlib.sha1()
    with open_wav(path) as w:
        while True:
            b = w.readframes(RATE * 10)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def to_stereo(data: bytes) -> bytes:
    out = bytearray(len(data) * 2)
    for b in range(WIDTH):
        out[b :: 2 * WIDTH] = data[b::WIDTH]
        out[WIDTH + b :: 2 * WIDTH] = data[b::WIDTH]
    return bytes(out)


def silence(w, samples: int) -> None:
    while samples > 0:
        n = min(samples, RATE * 2)
        w.writeframesraw(bytes(n * WIDTH))
        samples -= n


def copy(r, w, start: int, length: int, stereo: bool = False) -> None:
    r.setpos(start)
    left = length
    while left > 0:
        data = r.readframes(min(left, RATE * 10))
        if not data:
            raise ValueError("A recording ended early while copying.")
        left -= len(data) // (WIDTH * r.getnchannels())
        w.writeframesraw(to_stereo(data) if stereo else data)
