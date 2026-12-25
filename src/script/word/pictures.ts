// Pictures from Word: mammoth brings the files, this adds size and crop, and makes large ones smaller,
// because they are saved inside the script.
import { all } from "./file";
import { TEXT_WIDTH } from "./tables";

interface Picture {
  alt: string;
  width: number; // px on the page
  height: number;
  crop: Crop;
}
/** What is cut off at each side, from 0 to 1. */
type Crop = Record<"l" | "t" | "r" | "b", number>;

const EMU = 9525; // Word's unit, per px
const TEXT_HEIGHT = 930; // px on one page
const SHARPNESS = 2; // pixels per px, for good screens and prints
const NUMBER = /^picture(\d+)$/;

/** Numbers the pictures: the number stands in for the description. */
export function markPictures(part: Document): Picture[] {
  return all(part, "drawing").map((drawing, i) => {
    const find = (name: string) => drawing.getElementsByTagNameNS("*", name)[0];
    const about = find("docPr");
    const alt = about?.getAttribute("descr") || "";
    about?.setAttribute("descr", `picture${i}`);
    const size = (name: string) => Number(find("extent")?.getAttribute(name)) / EMU || 0;
    const cut = (side: string) => Math.max(0, Number(find("srcRect")?.getAttribute(side)) / 100_000 || 0);
    return { alt, width: size("cx"), height: size("cy"), crop: { l: cut("l"), t: cut("t"), r: cut("r"), b: cut("b") } };
  });
}

export async function applyPictures(body: HTMLElement, pictures: Picture[]) {
  for (const img of body.querySelectorAll("img")) {
    const number = NUMBER.exec(img.alt)?.[1];
    const picture = number === undefined ? undefined : pictures[Number(number)];
    img.alt = picture?.alt ?? img.alt;
    const loaded = await load(img.src);
    if (loaded) finish(img, loaded, picture);
    else img.replaceWith(`[Picture${img.alt ? `: ${img.alt}` : ""}]`); // a format that browsers can't show, such as WMF
  }
}

async function load(src: string) {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

function finish(img: HTMLImageElement, loaded: HTMLImageElement, picture?: Picture) {
  const [width, height] = [picture?.width || loaded.naturalWidth, picture?.height || loaded.naturalHeight];
  const scale = Math.min(1, TEXT_WIDTH / width, TEXT_HEIGHT / height);
  img.width = Math.max(1, Math.round(width * scale));
  img.height = Math.max(1, Math.round(height * scale));
  const { src, pixels } = smaller(loaded, img, picture?.crop ?? { l: 0, t: 0, r: 0, b: 0 });
  img.src = src;
  img.dataset.pixels = String(pixels);
}

/** The picture in the size it needs, and its width in pixels. Stays as it is if that is not smaller and nothing is cut off. */
function smaller(from: HTMLImageElement, { width, height }: HTMLImageElement, { l, t, r, b }: Crop) {
  const [w, h] = [from.naturalWidth * (1 - l - r), from.naturalHeight * (1 - t - b)];
  if (w < 1 || h < 1) return { src: from.src, pixels: from.naturalWidth };
  const scale = Math.min(1, Math.max((width * SHARPNESS) / w, (height * SHARPNESS) / h));
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [Math.ceil(w * scale), Math.ceil(h * scale)];
  const context = canvas.getContext("2d")!;
  context.drawImage(from, from.naturalWidth * l, from.naturalHeight * t, w, h, 0, 0, canvas.width, canvas.height);
  const choices = [{ src: canvas.toDataURL("image/png"), pixels: canvas.width }];
  if (isOpaque(context)) choices.push({ src: canvas.toDataURL("image/jpeg", 0.88), pixels: canvas.width });
  if (!(l || t || r || b)) choices.push({ src: from.src, pixels: from.naturalWidth });
  return choices.reduce((best, next) => (next.src.length < best.src.length ? next : best));
}

function isOpaque(context: CanvasRenderingContext2D) {
  const { data } = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return false;
  return true;
}
