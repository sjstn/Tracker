import { unzip } from "fflate";

/* Ausgewählte Dateien zu einzelnen .fit-Dateien auspacken: .fit direkt, .zip (auch verschachtelt, wie in Garmins Export). */

export interface NamedBytes { name: string; bytes: Uint8Array }

const isFit = (n: string) => /\.fit$/i.test(n);
const isZip = (n: string) => /\.zip$/i.test(n);

function unzipAsync(data: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    // Nur .fit und innere .zip entpacken, alles andere (Fotos, JSON) bleibt liegen
    unzip(data, { filter: (f) => isFit(f.name) || isZip(f.name) }, (err, out) => (err ? reject(err) : resolve(out)));
  });
}

export async function expandArchive(name: string, bytes: Uint8Array, depth = 0): Promise<NamedBytes[]> {
  if (isFit(name)) return [{ name, bytes }];
  if (!isZip(name) || depth > 2) return [];
  const entries = await unzipAsync(bytes);
  const out: NamedBytes[] = [];
  for (const [inner, data] of Object.entries(entries)) out.push(...await expandArchive(inner.split("/").pop() ?? inner, data, depth + 1));
  return out;
}

export async function collectFitFiles(files: File[]): Promise<{ fits: NamedBytes[]; failed: string[] }> {
  const fits: NamedBytes[] = [];
  const failed: string[] = [];
  for (const f of files) {
    try { fits.push(...await expandArchive(f.name, new Uint8Array(await f.arrayBuffer()))); }
    catch { failed.push(f.name); }
  }
  return { fits, failed };
}
