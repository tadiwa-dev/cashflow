// Sends a receipt photo to /api/scan-receipt and returns { merchant, total, currency, date }

// Kept apart from the finance data so it never ends up in backups
const PASSCODE_KEY = 'fundflow-scan-passcode';
const MAX_EDGE = 1800;

const MESSAGES = {
  not_configured: "Receipt scanning isn't set up on the server yet.",
  bad_image: "That photo couldn't be used. Try another.",
  unreadable: "Couldn't read a receipt in that photo. Try a flatter, brighter shot.",
  offline: "You're offline. Scanning needs internet, so enter this one by hand.",
  busy: 'The scanner is busy. Try again in a minute.'
};

export class ReceiptError extends Error {
  constructor(code) {
    super(MESSAGES[code] || "Couldn't scan that receipt. Try again, or enter it by hand.");
    this.code = code;
  }
}

export const savePasscode = (passcode) => {
  try {
    localStorage.setItem(PASSCODE_KEY, passcode);
  } catch (e) {
    console.error('Failed to save passcode:', e);
  }
};

// Phone photos are several MB; shrink to a JPEG that still has legible print
const toJpeg = async (file) => {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  } catch {
    throw new ReceiptError('bad_image');
  } finally {
    URL.revokeObjectURL(url);
  }
};

export const scanReceipt = async (file) => {
  if (!navigator.onLine) throw new ReceiptError('offline');
  const passcode = localStorage.getItem(PASSCODE_KEY);
  if (!passcode) throw new ReceiptError('passcode');

  const image = await toJpeg(file);
  let result, ok;
  try {
    const response = await fetch('/api/scan-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Scan-Passcode': encodeURIComponent(passcode) },
      body: JSON.stringify({ image }),
      signal: AbortSignal.timeout(65_000)
    });
    ok = response.ok;
    result = await response.json();
  } catch {
    throw new ReceiptError('failed');
  }
  if (!ok) throw new ReceiptError(result.error);
  return result;
};
