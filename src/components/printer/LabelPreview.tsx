'use client';

import {
  LabelDesignItem,
  LabelFieldKey,
  LabelPositions,
  LABEL_DOTS,
  LABEL_FIELD_ORDER,
} from '@/lib/printer/types';
import { buildCanvasElements } from './LabelDesigner';

interface LabelPreviewProps {
  item: LabelDesignItem;
  enabledFields?: LabelFieldKey[];
  positions?: LabelPositions;
  /** Target preview width in pixels (height automatically scales to 2:1 aspect ratio) */
  width?: number;
}

export default function LabelPreview({
  item,
  enabledFields = [...LABEL_FIELD_ORDER],
  positions = {},
  width = 280,
}: LabelPreviewProps) {
  const scale = width / LABEL_DOTS.width;
  const height = Math.round(LABEL_DOTS.height * scale);
  const elements = buildCanvasElements(item, enabledFields);

  return (
    /* Outer wrapper enforces exact 2:1 aspect ratio (50mm x 25mm) */
    <div
      style={{ width: `${width}px`, height: `${height}px` }}
      className="relative overflow-hidden rounded border border-gray-300 bg-white shadow-sm select-none"
    >
      {/* Inner 400x200 dot canvas scaled down proportionally so coordinates match 1:1 */}
      <div
        style={{
          width: `${LABEL_DOTS.width}px`,
          height: `${LABEL_DOTS.height}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        className="relative bg-white text-black"
      >
        {elements.map((el) => {
          const p = positions[el.key] || el.fallback;
          return (
            <div
              key={el.key}
              className="absolute border border-transparent px-1 text-black pointer-events-none"
              style={{ left: p.x, top: p.y }}
            >
              {el.content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
