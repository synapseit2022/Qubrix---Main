import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, Upload } from 'lucide-react';
import { sanitizeSignatureDataUrl } from '../types/documents.ts';

interface SignaturePadInputProps {
  value: string;
  onChange: (dataUrl: string) => void;
  label?: string;
  height?: number;
}

const PEN_COLORS = [
  { label: 'Obsidian Ink', hex: '#0F172A' },
  { label: 'Executive Navy', hex: '#1E3A8A' },
];

export const SignaturePadInput: React.FC<SignaturePadInputProps> = ({
  value,
  onChange,
  label = 'Handwritten Signature (Draw or Upload PNG)',
  height = 124,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [penColor, setPenColor] = useState('#0F172A');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const safeValue = sanitizeSignatureDataUrl(value);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (safeValue) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const ratio = Math.min(canvas.width / img.width, canvas.height / img.height);
        const dw = img.width * ratio;
        const dh = img.height * ratio;
        ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      };
      img.src = safeValue;
    }
  }, [safeValue]);

  const getLocalCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height,
    };
  };

  const commitCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    onChange(sanitizeSignatureDataUrl(dataUrl));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setUploadError(null);
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getLocalCoords(e);
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = penColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const prev = lastPointRef.current;
    if (!canvas || !ctx || !prev) return;

    const pt = getLocalCoords(e);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    commitCanvas();
  };

  const handleClear = () => {
    setUploadError(null);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    onChange('');
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setUploadError('Please upload a PNG or JPEG signature image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        setUploadError('Could not read image file.');
        return;
      }
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const padding = 10;
        const ratio = Math.min(
          (canvas.width - padding * 2) / img.width,
          (canvas.height - padding * 2) / img.height
        );
        const dw = img.width * ratio;
        const dh = img.height * ratio;
        ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
        const out = sanitizeSignatureDataUrl(canvas.toDataURL('image/png'));
        if (!out) {
          setUploadError('Signature image exceeds size limit after encoding.');
          return;
        }
        onChange(out);
      };
      img.onerror = () => setUploadError('Invalid image format.');
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
          <PenTool className="w-3 h-3 text-sky-500" />
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          {PEN_COLORS.map((c) => (
            <button
              key={c.hex}
              type="button"
              onClick={() => setPenColor(c.hex)}
              title={c.label}
              className={`w-4 h-4 rounded-full border ${
                penColor === c.hex ? 'ring-2 ring-sky-400 border-white' : 'border-slate-400/50'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          ))}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-white/[0.15] text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            Upload PNG
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-white/[0.15] text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:bg-rose-500/10 hover:text-rose-500 whitespace-nowrap"
          >
            <Eraser className="w-3 h-3" />
            Clear
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleUploadFile}
            className="hidden"
          />
        </div>
      </div>

      <div className="relative rounded-lg border border-dashed border-slate-300 dark:border-white/[0.16] bg-white overflow-hidden">
        <canvas
          ref={canvasRef}
          width={460}
          height={height}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full touch-none cursor-crosshair block"
          style={{ height: `${height}px` }}
        />
        {!safeValue && (
          <div className="pointer-events-none absolute inset-0 flex items-end justify-center pb-2.5 text-[10px] text-slate-400 select-none">
            Sign directly on this pad with mouse or touch, or upload a PNG signature
          </div>
        )}
      </div>

      {uploadError && <p className="text-[11px] text-rose-500">{uploadError}</p>}
    </div>
  );
};
