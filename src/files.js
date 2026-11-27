// Saves a file: normal download in browser/desktop, share sheet ("Save to Files") in the native iPhone app.
import { Capacitor } from '@capacitor/core';

const b64 = blob => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob);
});

export async function saveFile(name, blob) {
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const f = await Filesystem.writeFile({ path: name, data: await b64(blob), directory: Directory.Cache });
    await Share.share({ title: name, url: f.uri });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
