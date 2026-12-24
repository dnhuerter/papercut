// How speakers are named and coloured everywhere: transcript, overview and clips.

const COLORS = ["#8fa3b8", "#5b7356", "#b39a5e", "#cfaeb0", "#7d7f9e", "#9a9a7f"];

/** Number of an unnamed speaker ("SPEAKER_00" is 0), or null when the speaker has a name. */
const speakerNumber = (id: string) => {
  const m = /^SPEAKER_(\d+)$/.exec(id);
  return m ? Number(m[1]) : null;
};

export const isNamed = (id: string) => speakerNumber(id) === null;

export function speakerLabel(id: string) {
  const n = speakerNumber(id);
  return n === null ? id : `Speaker ${n + 1}`;
}

/** One fixed colour each: unnamed speakers in order, named ones by their name. */
export function speakerColor(id: string) {
  let n = speakerNumber(id);
  if (n === null) {
    n = 0;
    for (const c of id.toLowerCase()) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  }
  return COLORS[n % COLORS.length];
}
