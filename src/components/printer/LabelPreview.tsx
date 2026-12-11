'use client';

import {
  LabelDesignItem,
  LabelFieldKey,
  LabelPositions,
  LabelStyles,
  LABEL_DOTS,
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
  const scale = physicalSize ? (50 / 25.4 * 96) / LABEL_DOTS.width : width / LABEL_DOTS.width;
  const height = physicalSize ? '25mm' : `${Math.round(LABEL_DOTS.height * scale)}px`;
  const elements = buildCanvasElements(item, enabledFields, styles);

  return (
    /* Outer wrapper enforces exact 2:1 aspect ratio (50mm x 25mm) */
    <div
      style={{ width: physicalSize ? '50mm' : `${width}px`, height }}
      className={`relative overflow-hidden select-none ${
        physicalSize ? 'bg-white' : 'rounded border border-gray-300 bg-white shadow-sm'
      }`}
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
