/** The freelancer's own logo, kept in this browser and used on every brief. */
const KEY = "briefready.logo.v1";
const SAFE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const MOST_BYTES = 10 * 1024 * 1024;

export function readLogo(): string | null {
  try {
    const saved = localStorage.getItem(KEY);
    return saved && SAFE.test(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** False when the browser refuses; the logo then lasts until the page closes. */
export function keepLogo(logo: string | null): boolean {
  try {
    if (logo) localStorage.setItem(KEY, logo);
    else localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}

/** Draws the picture again at a small size, so nothing but its pixels is kept. */
export async function logoFrom(file: File): Promise<string | null> {
  if (!/^image\/(?:png|jpeg|webp)$/.test(file.type) || file.size > MOST_BYTES) return null;
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, 480 / picture.width, 200 / picture.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const url = canvas.toDataURL("image/png");
    return SAFE.test(url) ? url : null;
  } catch {
    return null;
  }
}
