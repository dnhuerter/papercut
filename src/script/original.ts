// The Word file a script was imported from. The service keeps a copy, the script only has its key. The file itself is
// never written to.
import { api, health } from "../api";

export interface Original {
  key: string;
  name: string; // of the file: it is read again for the export, and its name can be the title
}

/** Without the service there is no place for it, and the export writes a document of its own. */
export async function keepOriginal(file: File): Promise<Original | undefined> {
  if (!health || !/\.docx$/i.test(file.name)) return undefined;
  const { key } = await api.keepOriginal(await asBase64(file));
  return { key, name: file.name };
}

export async function loadOriginal({ key, name }: Original): Promise<File> {
  const answer = await fetch(api.originalUrl(key));
  if (!answer.ok) throw new Error("The original Word file is missing");
  return new File([await answer.arrayBuffer()], name);
}

/** The export is always a new document. It gets another name than the imported file, so that saving next to it doesn't replace that. */
export function exportName(title: string, original: Original | undefined) {
  const plain = (name: string) => name.normalize("NFC").toLowerCase();
  const name = `${title}.docx`;
  return original && plain(original.name) === plain(name) ? `${title} (Papercut).docx` : name;
}

function asBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
