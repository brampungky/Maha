"use client";

import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Camera, X, RefreshCw, SwitchCamera } from "lucide-react";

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
  const transitionLockRef = useRef<Promise<void>>(Promise.resolve());
  const isMountedRef = useRef<boolean>(false);

  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [isStarting, setIsStarting] = useState<boolean>(false);

  const runExclusive = async (task: () => Promise<void>) => {
    const next = transitionLockRef.current.then(task, task);
    transitionLockRef.current = next.catch(() => {});
    return next;
  };

  const stopScannerInternal = async () => {
    const instance = html5QrCodeRef.current;
    html5QrCodeRef.current = null;

    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
      } catch {
        // Abaikan error saat stop
      }
      try {
        await instance.clear();
      } catch {
        // Abaikan error saat clear
      }
    }

    const container = document.getElementById(scannerContainerId);
    if (container) {
      container.innerHTML = "";
    }
  };

  const startCameraWithId = async (cameraId: string) => {
    if (!isMountedRef.current || !isOpen || !cameraId) return;

    setSelectedCameraId(cameraId);
    setIsStarting(true);
    setErrorMsg("");

    try {
      await stopScannerInternal();
      await new Promise((resolve) => setTimeout(resolve, 250));

      if (!isMountedRef.current || !isOpen) return;

      const qrCode = new Html5Qrcode(scannerContainerId, {
        verbose: false,
      });
      html5QrCodeRef.current = qrCode;

      await qrCode.start(
        cameraId,
        {
          fps: 15,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            const boxWidth = Math.max(Math.floor(viewfinderWidth * 0.9), 250);
            const boxHeight = Math.max(Math.floor(viewfinderHeight * 0.7), Math.floor(minEdge * 0.5));
            return { width: boxWidth, height: boxHeight };
          },
        },
        (decodedText) => {
          const cleanCode = decodedText.trim();
          if (!cleanCode) return;
          runExclusive(async () => {
            await stopScannerInternal();
            onScanSuccess(cleanCode);
            onClose();
          });
        },
        () => {}
      );
    } catch (err: any) {
      if (isMountedRef.current) {
        setErrorMsg(
          err?.message ||
            "Gagal mengganti/menyalakan kamera. Coba tutup modal lalu buka lagi jika kamera HP terkunci."
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsStarting(false);
      }
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      runExclusive(stopScannerInternal);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setSelectedCameraId("");
      setErrorMsg("");
      setIsStarting(false);
      runExclusive(stopScannerInternal);
      return;
    }

    let cancelled = false;
    setErrorMsg("");

    Html5Qrcode.getCameras()
      .then((devices) => {
        if (cancelled || !isMountedRef.current) return;
        if (!devices || devices.length === 0) {
          setErrorMsg("Kamera tidak terdeteksi. Pastikan izin kamera sudah diberikan di browser.");
          return;
        }

        const formatted = devices.map((d, idx) => ({
          id: d.id,
          label: d.label || `Kamera ${idx + 1}`,
        }));
        setCameras(formatted);

        const backCamera = formatted.find((c) =>
          /back|rear|environment|belakang/i.test(c.label)
        );
        const initialCamId = backCamera ? backCamera.id : formatted[0].id;
        runExclusive(() => startCameraWithId(initialCamId));
      })
      .catch(() => {
        if (!cancelled && isMountedRef.current) {
          setErrorMsg("Gagal mengakses kamera. Periksa izin kamera pada browser HP atau laptop.");
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSwitchCamera = () => {
    if (cameras.length < 2 || isStarting) return;
    const currentIndex = cameras.findIndex((c) => c.id === selectedCameraId);
    const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % cameras.length : 0;
    runExclusive(() => startCameraWithId(cameras[nextIndex].id));
  };

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const nextId = e.target.value;
    if (!nextId || isStarting) return;
    runExclusive(() => startCameraWithId(nextId));
  };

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
              runExclusive(async () => {
                await stopScannerInternal();
                onClose();
              });
            }}
            className="text-slate-400 hover:text-white p-1"
          >
            <X size={20} />
          </button>
        </div>

        {cameras.length > 1 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-bold uppercase text-slate-400">
                Pilih Kamera
              </label>
              <button
                type="button"
                onClick={handleSwitchCamera}
                disabled={isStarting}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-[10px] font-black uppercase tracking-wide text-white transition-colors"
              >
                <SwitchCamera size={13} />
                <span>Ganti Kamera</span>
              </button>
            </div>
            <select
              value={selectedCameraId}
              disabled={isStarting}
              onChange={handleSelectChange}
              className="w-full bg-[#0f172a] border border-slate-700 rounded-xl p-2.5 text-xs text-white outline-none focus:border-blue-500 disabled:opacity-50"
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