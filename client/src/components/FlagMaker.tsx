import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Eraser, PaintBucket, Undo2 } from 'lucide-react';

export type FlagTool = 'draw' | 'rectangle' | 'circle' | 'triangle' | 'text';

export interface FlagMakerHandle {
  isDirty: () => boolean;
  exportBlob: () => Promise<Blob | null>;
  reset: () => void;
}

interface FlagMakerProps {
  disabled?: boolean;
}

const FLAG_WIDTH = 960;
const FLAG_HEIGHT = 600;

function hexToRgb(value: string): { r: number; g: number; b: number } {
  const clean = value.replace('#', '');
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

export const FlagMaker = forwardRef<FlagMakerHandle, FlagMakerProps>(function FlagMaker(
  { disabled = false },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<FlagTool>('draw');
  const [background, setBackground] = useState('#ffffff');
  const [color, setColor] = useState('#c13a3a');
  const [brushSize, setBrushSize] = useState(10);
  const [textValue, setTextValue] = useState('');
  const [canUndo, setCanUndo] = useState(false);

  const isDrawingRef = useRef(false);
  const dirtyRef = useRef(false);
  const appliedBackgroundRef = useRef('#ffffff');
  const dragRef = useRef<{ tool: FlagTool; x: number; y: number } | null>(null);
  const snapshotRef = useRef<ImageData | null>(null);
  const historyRef = useRef<ImageData[]>([]);

  const getCtx = () => canvasRef.current?.getContext('2d') ?? null;

  const snapshotCanvas = () => {
    const ctx = getCtx();
    if (!ctx) return null;
    return ctx.getImageData(0, 0, FLAG_WIDTH, FLAG_HEIGHT);
  };

  const restoreCanvas = (snap: ImageData | null) => {
    const ctx = getCtx();
    if (!ctx || !snap) return;
    ctx.putImageData(snap, 0, 0);
  };

  const pushHistory = () => {
    const snap = snapshotCanvas();
    if (!snap) return;
    historyRef.current.push(snap);
    if (historyRef.current.length > 30) {
      historyRef.current.shift();
    }
    setCanUndo(historyRef.current.length > 0);
  };

  const recomputeDirty = () => {
    const ctx = getCtx();
    if (!ctx) return;
    const pixels = ctx.getImageData(0, 0, FLAG_WIDTH, FLAG_HEIGHT).data;
    const bg = hexToRgb(appliedBackgroundRef.current);
    let dirty = false;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] !== bg.r || pixels[i + 1] !== bg.g || pixels[i + 2] !== bg.b || pixels[i + 3] !== 255) {
        dirty = true;
        break;
      }
    }
    dirtyRef.current = dirty;
  };

  const resetCanvas = useCallback(
    (bgColor = background) => {
      const ctx = getCtx();
      if (!ctx) return;
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, FLAG_WIDTH, FLAG_HEIGHT);
      appliedBackgroundRef.current = bgColor;
      dirtyRef.current = false;
      isDrawingRef.current = false;
      dragRef.current = null;
      snapshotRef.current = null;
      historyRef.current = [];
      setCanUndo(false);
    },
    [background],
  );

  useEffect(() => {
    resetCanvas('#ffffff');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    isDirty: () => dirtyRef.current,
    exportBlob: () =>
      new Promise<Blob | null>((resolve) => {
        const canvas = canvasRef.current;
        if (!canvas) {
          resolve(null);
          return;
        }
        canvas.toBlob((blob) => resolve(blob), 'image/png');
      }),
    reset: () => resetCanvas('#ffffff'),
  }));

  const canvasPosition = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * FLAG_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * FLAG_HEIGHT,
    };
  };

  const drawShape = (shapeTool: FlagTool, x: number, y: number) => {
    const ctx = getCtx();
    if (!ctx) return;
    const size = brushSize * 4;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;

    if (shapeTool === 'rectangle') {
      ctx.fillRect(x - size, y - size * 0.6, size * 2, size * 1.2);
    } else if (shapeTool === 'circle') {
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    } else if (shapeTool === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(x, y - size);
      ctx.lineTo(x + size, y + size);
      ctx.lineTo(x - size, y + size);
      ctx.closePath();
      ctx.fill();
    } else if (shapeTool === 'text') {
      const value = textValue.trim() || 'TEAM';
      ctx.font = `700 ${Math.max(28, size * 1.2)}px "Space Grotesk", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(value, x, y);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const ctx = getCtx();
    const canvas = canvasRef.current;
    if (!ctx || !canvas) return;
    const { x, y } = canvasPosition(e);

    if (tool !== 'draw') {
      dragRef.current = { tool, x, y };
      snapshotRef.current = snapshotCanvas();
      drawShape(tool, x, y);
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    isDrawingRef.current = true;
    pushHistory();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.lineWidth = brushSize;
    canvas.setPointerCapture(e.pointerId);
    dirtyRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const ctx = getCtx();
    if (!ctx) return;

    if (tool !== 'draw' && dragRef.current) {
      const { x, y } = canvasPosition(e);
      dragRef.current.x = x;
      dragRef.current.y = y;
      restoreCanvas(snapshotRef.current);
      drawShape(dragRef.current.tool, x, y);
      return;
    }

    if (!isDrawingRef.current || tool !== 'draw') return;
    const { x, y } = canvasPosition(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = getCtx();
    const canvas = canvasRef.current;

    if (dragRef.current && tool !== 'draw') {
      restoreCanvas(snapshotRef.current);
      pushHistory();
      drawShape(dragRef.current.tool, dragRef.current.x, dragRef.current.y);
      dirtyRef.current = true;
      dragRef.current = null;
      snapshotRef.current = null;
    }

    if (isDrawingRef.current && tool === 'draw' && ctx) {
      ctx.closePath();
    }
    isDrawingRef.current = false;

    if (canvas && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };

  const handleFillBackground = () => {
    const ctx = getCtx();
    if (!ctx || disabled) return;
    pushHistory();
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, FLAG_WIDTH, FLAG_HEIGHT);
    dirtyRef.current = true;
  };

  const handleUndo = () => {
    if (!historyRef.current.length || disabled) return;
    const prev = historyRef.current.pop() ?? null;
    restoreCanvas(prev);
    recomputeDirty();
    setCanUndo(historyRef.current.length > 0);
  };

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-2xl text-slate-900">Flag Maker</h3>
        <span className="text-xs font-medium text-slate-500">
          Draw or drag shapes onto the canvas — if used, this replaces any uploaded file.
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
          Tool
          <select
            id="flagTool"
            disabled={disabled}
            value={tool}
            onChange={(e) => setTool(e.target.value as FlagTool)}
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-slate-900"
          >
            <option value="draw">Draw</option>
            <option value="rectangle">Rectangle</option>
            <option value="circle">Circle</option>
            <option value="triangle">Triangle</option>
            <option value="text">Text</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
          Background
          <input
            id="flagBackground"
            type="color"
            disabled={disabled}
            value={background}
            onChange={(e) => setBackground(e.target.value)}
            className="h-10 w-full cursor-pointer rounded-lg border border-stone-300 bg-white p-1"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
          Colour
          <input
            id="flagColor"
            type="color"
            disabled={disabled}
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-10 w-full cursor-pointer rounded-lg border border-stone-300 bg-white p-1"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
          Size ({brushSize}px)
          <input
            id="flagBrushSize"
            type="range"
            min={2}
            max={28}
            step={1}
            disabled={disabled}
            value={brushSize}
            onChange={(e) => setBrushSize(Number(e.target.value))}
            className="my-auto h-10 w-full accent-teal-700"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-xs font-semibold text-slate-700">
          Flag Text (when using Text tool)
          <input
            id="flagText"
            type="text"
            maxLength={20}
            disabled={disabled}
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            placeholder="Add text to the flag"
            className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </label>

        <button
          id="undoFlagBtn"
          type="button"
          disabled={disabled || !canUndo}
          onClick={handleUndo}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Undo2 className="h-4 w-4" />
          Undo
        </button>

        <button
          id="fillBackgroundBtn"
          type="button"
          disabled={disabled}
          onClick={handleFillBackground}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <PaintBucket className="h-4 w-4" />
          Fill Background
        </button>

        <button
          id="clearFlagBtn"
          type="button"
          disabled={disabled}
          onClick={() => resetCanvas(background)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Eraser className="h-4 w-4" />
          Clear
        </button>
      </div>

      <canvas
        id="flagCanvas"
        ref={canvasRef}
        width={FLAG_WIDTH}
        height={FLAG_HEIGHT}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className="aspect-[16/10] w-full touch-none rounded-xl border-2 border-stone-300 bg-white shadow-inner"
      />
    </div>
  );
});
