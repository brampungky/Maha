"use client";

import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, X, RefreshCw } from "lucide-react";

interface Barcode128ScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (decodedText: string) => void;
}

export default function Barcode128ScannerModal({
  isOpen,
  onClose,
  onScanSuccess,
}: Barcode128ScannerModalProps) {
  const scannerContainerId = "maha-code128-reader";
  const html5QrCodeRef = useRef<Html5Qrcode | null>(null);
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [isStarting, setIsStarting] = useState<boolean>(false);

  const stopScanner = async () => {
    const instance = html5QrCodeRef.current;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        await instance.clear();
      } catch {
        // Abaikan error pembersihan saat unmount/close
      }
      html5QrCodeRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      return;
    }

    let cancelled = false;
    setErrorMsg("");

    Html5Qrcode.getCameras()
      .then((devices) => {
        if (cancelled) return;
        if (!devices || devices.length === 0) {
          setErrorMsg("Kamera tidak terdeteksi. Pastikan izin kamera sudah diberikan di browser.");
          return;
        }

        const formatted = devices.map((d, idx) => ({
          id: d.id,
          label: d.label || `Kamera ${idx + 1}`,
        }));
        setCameras(formatted);

        // Prioritaskan kamera belakang (environment) untuk HP, atau kamera pertama untuk laptop
        const backCamera = formatted.find((c) =>
          /back|rear|environment|belakang/i.test(c.label)
        );
        setSelectedCameraId((prev) => prev || (backCamera ? backCamera.id : formatted[0].id));
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg("Gagal mengakses kamera. Periksa izin kamera pada browser HP atau laptop.");
        }
      });

    return () => {
      cancelled = true;
      stopScanner();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !selectedCameraId) return;

    let cancelled = false;

    const startScanner = async () => {
      await stopScanner();
      if (cancelled) return;

      setIsStarting(true);
      setErrorMsg("");

      try {
        const qrCode = new Html5Qrcode(scannerContainerId, { verbose: false });
        html5QrCodeRef.current = qrCode;

        await qrCode.start(
          selectedCameraId,
          {
            fps: 15,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const boxWidth = Math.min(Math.floor(viewfinderWidth * 0.85), 360);
              const boxHeight = Math.min(Math.floor(viewfinderHeight * 0.45), 140);
              return { width: boxWidth, height: boxHeight };
            },
          },
          (decodedText) => {
            const cleanCode = decodedText.trim();
            if (!cleanCode) return;
            stopScanner().finally(() => {
              onScanSuccess(cleanCode);
              onClose();
            });
          },
          () => {}
        );
      } catch (err: any) {
        if (!cancelled) {
          setErrorMsg(
            err?.message ||
              "Tidak dapat menyalakan kamera. Pastikan situs diakses via HTTPS atau localhost."
          );
        }
      } finally {
        if (!cancelled) {
          setIsStarting(false);
        }
      }
    };

    startScanner();

    return () => {
      cancelled = true;
      stopScanner();
    };
  }, [isOpen, selectedCameraId]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-[#0f172a]/90 backdrop-blur-sm z-[600] flex items-center justify-center p-4">
      <div className="bg-[#1e293b] border border-slate-700 rounded-[2rem] w-full max-w-md p-6 text-white space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera size={18} className="text-blue-400" />
            <h3 className="font-black text-xs uppercase tracking-wider">
              Scan Barcode Code 128
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopScanner().finally(onClose);
            }}
            className="text-slate-400 hover:text-white p-1"
          >
            <X size={20} />
          </button>
        </div>

        {cameras.length > 1 && (
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-slate-400">
              Pilih Kamera
            </label>
            <select
              value={selectedCameraId}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="w-full bg-[#0f172a] border border-slate-700 rounded-xl p-2.5 text-xs text-white outline-none focus:border-blue-500"
            >
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="relative rounded-2xl overflow-hidden bg-black border border-slate-800 min-h-[240px] flex items-center justify-center">
          <div id={scannerContainerId} className="w-full" />
          {isStarting && (
            <div className="absolute inset-0 bg-slate-950/70 flex items-center justify-center gap-2 text-xs text-slate-300">
              <RefreshCw size={16} className="animate-spin text-blue-400" />
              <span>Menyiapkan kamera...</span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs">
            {errorMsg}
          </div>
        )}

        <p className="text-[11px] text-slate-400 text-center">
          Arahkan garis barcode Code 128 secara horizontal ke dalam area kotak dengan pencahayaan cukup.
        </p>
      </div>
    </div>
  );
}