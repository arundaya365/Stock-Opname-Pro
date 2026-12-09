import { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, X, AlertCircle } from 'lucide-react';
import { playBeep, triggerVibrate } from '../lib/utils';

interface BarcodeScannerModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onScan: (decodedText: string) => void;
  onClose: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export function BarcodeScannerModal({
  open,
  title,
  subtitle,
  onScan,
  onClose,
}: BarcodeScannerModalProps) {
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const containerId = `qr-reader-${rawId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const runningRef = useRef(false);
  const scannedLockRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    scannedLockRef.current = false;
    setErrorMsg(null);
    setStarting(true);

    const startScanner = async () => {
      try {
        // Beri jeda singkat agar DOM containerId terpasang sempurna
        await new Promise((r) => window.setTimeout(r, 120));
        if (cancelled) return;

        const scanner = new Html5Qrcode(containerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 12,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const w = Math.min(280, Math.floor(viewfinderWidth * 0.8));
              const h = Math.min(180, Math.floor(viewfinderHeight * 0.55));
              return { width: Math.max(180, w), height: Math.max(120, h) };
            },
            aspectRatio: 1.333,
          },
          (decodedText) => {
            if (scannedLockRef.current || cancelled) return;
            scannedLockRef.current = true;
            playBeep('success');
            triggerVibrate(80);
            onScan(decodedText.trim());
          },
          () => {
            // Abaikan frame yang belum terbaca
          },
        );
        if (!cancelled) {
          runningRef.current = true;
          setStarting(false);
        } else {
          await scanner.stop().catch(() => undefined);
          scanner.clear();
        }
      } catch (err) {
        if (!cancelled) {
          setStarting(false);
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
            setErrorMsg(
              'Izin kamera ditolak. Aktifkan izin kamera pada pengaturan browser lalu coba lagi.',
            );
          } else {
            setErrorMsg(
              'Kamera belakang tidak dapat diakses pada perangkat ini. Gunakan input manual atau scanner fisik.',
            );
          }
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      const sc = scannerRef.current;
      scannerRef.current = null;
      if (sc && runningRef.current) {
        runningRef.current = false;
        sc.stop()
          .then(() => {
            try {
              sc.clear();
            } catch {
              // ignore
            }
          })
          .catch(() => undefined);
      }
    };
  }, [open, containerId, onScan]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl border border-slate-200 overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 truncate">{title}</h3>
              {subtitle && <p className="text-xs text-slate-500 truncate">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Tutup kamera"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-4 bg-slate-900 relative min-h-[280px] flex items-center justify-center">
          <div id={containerId} className="w-full overflow-hidden rounded-xl" />

          {starting && !errorMsg && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white bg-slate-900/90">
              <div className="w-8 h-8 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-medium">Menyiapkan kamera belakang...</p>
            </div>
          )}

          {errorMsg && (
            <div className="absolute inset-4 bg-white rounded-xl p-5 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-slate-800 leading-relaxed">{errorMsg}</p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] px-5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm transition-colors"
              >
                Kembali ke Input Manual
              </button>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Mendukung EAN-13, EAN-8, UPC, Code128, Code39, ITF & QR Code
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}
