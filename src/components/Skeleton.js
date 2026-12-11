export default function Skeleton({ className = "", style }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded bg-gray-200 ${className}`}
      style={style}
    />
  );
}

export function TableBodySkeleton({
  rows = 5,
  columns = 6,
  className = "divide-y",
  cellClassName = "px-3 py-3.5 sm:px-6",
}) {
  return (
    <tbody aria-busy="true" aria-label="Loading data" className={className}>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <tr key={rowIndex}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <td key={columnIndex} className={cellClassName}>
              <Skeleton className="h-4 w-full" />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}
