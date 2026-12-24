interface GooodStuffLogoProps {
  color?: 'brand' | 'white' | 'ink';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

const COLOR_MAP: Record<NonNullable<GooodStuffLogoProps['color']>, string> = {
  brand: 'var(--brand)',
  white: 'var(--background)',
  ink: 'var(--ink)',
};

const SIZE_MAP: Record<
  NonNullable<GooodStuffLogoProps['size']>,
  { width: number; height: number; taglineClass: string }
> = {
  sm: { width: 108, height: 68, taglineClass: 'text-[11px] tracking-[0.14em]' },
  md: { width: 152, height: 96, taglineClass: 'text-[14px] tracking-[0.12em]' },
  lg: { width: 184, height: 116, taglineClass: 'text-[18px] tracking-[0.1em]' },
};

export function GooodStuffLogo({
  color = 'brand',
  size = 'md',
  showTagline = false,
  className = '',
}: GooodStuffLogoProps) {
  const fill = COLOR_MAP[color];
  const dims = SIZE_MAP[size];

  return (
    <div
      className={`inline-flex flex-col items-center select-none ${className}`}
      role="img"
      aria-label="Goooodstuff"
    >
      <svg
        width={dims.width}
        height={dims.height}
        viewBox="0 0 220 136"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-hidden="true"
      >
        <g
          fill={fill}
          stroke={fill}
          strokeWidth="4.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          style={{
            fontFamily: 'var(--font-logo)',
            fontWeight: 700,
            paintOrder: 'stroke fill',
          }}
        >
          <text x="20" y="64" fontSize="62" transform="rotate(-8 32 50)">
            G
          </text>
          <text x="58" y="54" fontSize="54" transform="rotate(6 70 46)">
            o
          </text>
          <text x="84" y="66" fontSize="54" transform="rotate(-7 96 56)">
            o
          </text>
          <text x="110" y="53" fontSize="54" transform="rotate(5 122 45)">
            o
          </text>
          <text x="135" y="65" fontSize="54" transform="rotate(-6 146 56)">
            o
          </text>
          <text x="160" y="61" fontSize="62" transform="rotate(8 174 48)">
            d
          </text>

          <text x="34" y="118" fontSize="64" transform="rotate(-3 108 106)">
            stuff
          </text>
        </g>
      </svg>

      {showTagline && (
        <p
          className={`mt-1 font-display uppercase leading-none ${dims.taglineClass}`}
          style={{ color: fill }}
        >
          GO OUT.&nbsp;&nbsp;FIND OUT.
        </p>
      )}
    </div>
  );
}
