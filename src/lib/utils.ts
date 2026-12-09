/**
 * Menghasilkan Document ID Firestore yang aman (hanya huruf, angka, '-' dan '_')
 * dan bebas tabrakan meskipun kode SKU/Barcode/Lokasi mengandung '/', spasi, atau titik.
 */
export function toSafeId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'EMPTY';
  if (/^[a-zA-Z0-9-]+$/.test(trimmed) && trimmed.length <= 100) {
    return trimmed;
  }
  const bytes = new TextEncoder().encode(trimmed);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `enc_${b64}`.slice(0, 120);
}

/**
 * Menghindari formula injection saat export CSV/Excel.
 */
export function sanitizeSpreadsheetText(value: string): string {
  const str = String(value ?? '').trim();
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Format timestamp (ms) menjadi tanggal YYYY-MM-DD (waktu lokal).
 */
export function formatDateISO(ts: number): string {
  const d = new Date(ts);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format timestamp (ms) menjadi tanggal lokal Indonesia (DD/MM/YYYY).
 */
export function formatDateID(ts: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(ts));
}

/**
 * Format timestamp (ms) menjadi jam lokal HH:mm:ss.
 */
export function formatTimeID(ts: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(ts));
}

/**
 * Format timestamp (ms) menjadi tanggal + jam ringkas.
 */
export function formatDateTimeID(ts: number): string {
  return `${formatDateID(ts)} ${formatTimeID(ts)}`;
}

/**
 * Bunyi beep singkat via Web Audio API saat scan atau simpan berhasil.
 */
let audioCtx: AudioContext | null = null;

export function playBeep(type: 'success' | 'error' = 'success'): void {
  try {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type === 'success' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(type === 'success' ? 1046.5 : 310, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.14, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (type === 'success' ? 0.13 : 0.22));
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + (type === 'success' ? 0.14 : 0.23));
  } catch {
    // Abaikan jika browser memblokir audio
  }
}

/**
 * Getar perangkat mobile jika didukung.
 */
export function triggerVibrate(pattern: number | number[] = 90): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Abaikan jika tidak didukung
  }
}

/**
 * Deteksi apakah perangkat saat ini berukuran mobile/tablet kecil.
 */
export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}
