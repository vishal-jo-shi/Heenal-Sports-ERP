'use client';

import {
  LabelDesignItem,
  LabelFieldKey,
  LabelPositions,
  LabelStyles,
  LABEL_DOTS,
  LABEL_SIZE_MM,
  LABEL_FIELD_ORDER,
} from '@/lib/printer/types';
import { buildCanvasElements } from './LabelDesigner';

interface LabelPreviewProps {
  item: LabelDesignItem;
  enabledFields?: LabelFieldKey[];
  positions?: LabelPositions;
  styles?: LabelStyles;
  /** Target preview width in pixels (height automatically scales to 2:1 aspect ratio) */
  width?: number;
  physicalSize?: boolean;
}

export default function LabelPreview({
  item,
  enabledFields = [...LABEL_FIELD_ORDER],
  positions = {},
  styles,
  width = 280,
  physicalSize = false,
}: LabelPreviewProps) {
  const scale = physicalSize ? (2 * 96) / LABEL_DOTS.width : width / LABEL_DOTS.width;
  const height = physicalSize ? `${LABEL_SIZE_MM.height}mm` : `${Math.round(LABEL_DOTS.height * scale)}px`;
  const elements = buildCanvasElements(item, enabledFields, styles, positions);

  return (
    /* Physical preview uses the same 2 x 1 inch stock size as TSPL output. */
    <div
      style={{ width: physicalSize ? `${LABEL_SIZE_MM.width}mm` : `${width}px`, height }}
      className={`relative overflow-hidden select-none ${
        physicalSize ? 'bg-white' : 'rounded border border-gray-300 bg-white shadow-sm'
      }`}
    >
      {/* Inner printer-dot canvas scales proportionally; positions stay in print dots. */}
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
              className="absolute border-0 text-black pointer-events-none"
              style={{ left: p.x, top: p.y, padding: el.style.padding }}
            >
              {el.content}
            </div>
          );
        })}
      </div>
    </div>
  );
}
