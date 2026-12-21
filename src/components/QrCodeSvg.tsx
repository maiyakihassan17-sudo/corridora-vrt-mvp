interface QrCodeSvgProps {
  value: string;
  size?: number;
}

/**
 * Deterministic crisp inline SVG QR-style boarding token matrix (offline-first, zero deps).
 * Uses theme-safe warm ivory/alabaster surface — zero pure #FFFFFF.
 */
export function QrCodeSvg({ value, size = 104 }: QrCodeSvgProps) {
  const grid = 21;

  const isFinder = (r: number, c: number) => {
    const topLeft = r < 7 && c < 7;
    const topRight = r < 7 && c >= grid - 7;
    const bottomLeft = r >= grid - 7 && c < 7;
    return topLeft || topRight || bottomLeft;
  };

  const finderFilled = (r: number, c: number) => {
    const lr = r >= grid - 7 ? r - (grid - 7) : r;
    const lc = c >= grid - 7 ? c - (grid - 7) : c;
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
  };

  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const cells: { r: number; c: number }[] = [];
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      if (isFinder(r, c)) {
        if (finderFilled(r, c)) cells.push({ r, c });
        continue;
      }
      if (r === 6 || c === 6) {
        if ((r + c) % 2 === 0) cells.push({ r, c });
        continue;
      }
      const mix = Math.imul(hash ^ (r * 31 + c * 17 + r * c * 7), 2654435761) >>> 0;
      if (mix % 11 < 5) cells.push({ r, c });
    }
  }

  return (
    <div
      className="rounded-lg border border-hairline p-2 inline-flex items-center justify-center shrink-0"
      style={{
        width: size + 16,
        height: size + 16,
        backgroundColor: 'var(--qr-bg)',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${grid} ${grid}`}
        role="img"
        aria-label={`Offline QR boarding code for ${value}`}
      >
        <rect width={grid} height={grid} fill="var(--qr-bg)" />
        {cells.map((cell) => (
          <rect
            key={`${cell.r}-${cell.c}`}
            x={cell.c}
            y={cell.r}
            width="1"
            height="1"
            fill="var(--qr-fg)"
          />
        ))}
      </svg>
    </div>
  );
}
