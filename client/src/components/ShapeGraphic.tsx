import { useState } from 'react';
import type { Shape, ShapeKind } from '@shared/types';

function resolveShapeKey(shape: Shape): ShapeKind {
  if (shape.kind) return shape.kind;
  const n = (shape.name || '').toLowerCase();
  if (n.includes('rectangle') || n.includes('square')) return 'square';
  if (n.includes('semi') && n.includes('circle')) return 'semi_circle';
  if (n.includes('equilateral')) return 'equilateral_triangle';
  if (n.includes('isosceles')) return 'isosceles_triangle';
  if (n.includes('circle')) return 'circle';
  if (n.includes('triangle')) return 'equilateral_triangle';
  return 'square';
}

const IMAGE_MAP: Record<ShapeKind, string> = {
  square: '/images/square.png',
  circle: '/images/circle.png',
  equilateral_triangle: '/images/etriangle.png',
  isosceles_triangle: '/images/itriangle.png',
  semi_circle: '/images/semi.png',
};

function FallbackSvg({ kind }: { kind: ShapeKind }) {
  const stroke = 'rgba(255,255,255,0.95)';
  return (
    <svg viewBox="0 0 100 100" className="h-20 w-20" aria-hidden="true">
      {kind === 'square' && (
        <rect x="16" y="28" width="68" height="44" fill="none" stroke={stroke} strokeWidth="6" />
      )}
      {kind === 'circle' && (
        <circle cx="50" cy="50" r="28" fill="none" stroke={stroke} strokeWidth="6" />
      )}
      {kind === 'equilateral_triangle' && (
        <polygon points="50,14 84,72 16,72" fill="none" stroke={stroke} strokeWidth="6" />
      )}
      {kind === 'isosceles_triangle' && (
        <polygon points="50,20 84,76 16,76" fill="none" stroke={stroke} strokeWidth="6" />
      )}
      {kind === 'semi_circle' && (
        <>
          <path d="M18,68 A32,32 0 0 1 82,68" fill="none" stroke={stroke} strokeWidth="6" />
          <line x1="18" y1="68" x2="82" y2="68" stroke={stroke} strokeWidth="6" />
        </>
      )}
    </svg>
  );
}

export function ShapeGraphic({ shape }: { shape: Shape }) {
  const key = resolveShapeKey(shape);
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return <FallbackSvg kind={key} />;
  }

  return (
    <img
      src={IMAGE_MAP[key]}
      alt={shape.name}
      onError={() => setImgFailed(true)}
      className="h-20 w-20 object-contain drop-shadow-sm"
    />
  );
}
