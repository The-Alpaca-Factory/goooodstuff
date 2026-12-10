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

interface IllustrationProps {
  className?: string;
}

// Illustration art: a token adds no value
export function CatRunningIllustration({
  className = 'w-64 h-auto',
}: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 320 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Adventurous cat running with a backpack and red bandana"
    >
      <line
        x1="46"
        y1="114"
        x2="66"
        y2="114"
        stroke="#111111"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <line
        x1="28"
        y1="126"
        x2="58"
        y2="126"
        stroke="#111111"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <line
        x1="40"
        y1="138"
        x2="55"
        y2="138"
        stroke="#111111"
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      <path
        d="M118 82 C96 66, 66 66, 64 80 C62 92, 84 95, 108 98"
        fill="#FFFFFF"
        stroke="#111111"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M210 118 C224 114, 238 116, 240 125 C242 134, 226 140, 206 141"
        fill="#FFFFFF"
        stroke="#111111"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M114 96
           C102 108, 92 122, 76 130
           C64 136, 62 150, 74 155
           C86 160, 102 146, 114 148
           C132 151, 152 150, 168 148
           C180 154, 194 166, 206 165
           C218 164, 222 153, 214 145
           C206 137, 200 130, 198 118
           C196 102, 180 86, 158 84
           C138 82, 124 88, 114 96 Z"
        fill="#FFFFFF"
        stroke="#111111"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M108 148 C110 156, 120 158, 128 151"
        fill="#FFFFFF"
        stroke="#111111"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <g>
        <path
          d="M116 95 C106 102, 104 118, 114 125 C124 132, 144 124, 152 110 C156 102, 150 86, 138 82 C128 79, 121 88, 116 95 Z"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M116 95 C124 103, 138 102, 149 94"
          stroke="#111111"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <path
          d="M114 112 C120 118, 132 117, 138 111"
          stroke="#111111"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <path
          d="M126 83 C132 74, 148 76, 153 84"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      <path
        d="M150 96 C158 114, 186 126, 212 120 C216 119, 222 126, 216 131 C198 139, 162 132, 146 110 C142 104, 145 96, 150 96 Z"
        fill="#E62626"
        stroke="#111111"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M196 128 C191 138, 182 146, 175 144 C172 142, 177 132, 186 125"
        fill="#E62626"
        stroke="#111111"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M201 128 C207 136, 212 144, 206 146 C200 148, 195 140, 194 131"
        fill="#E62626"
        stroke="#111111"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="196"
        cy="128"
        r="5.5"
        fill="#E62626"
        stroke="#111111"
        strokeWidth="3.8"
      />

      <path
        d="M161 73
           L164 46
           C165 40, 173 40, 178 46
           L188 58
           C196 57, 204 58, 211 60
           L221 48
           C226 42, 234 44, 234 51
           L233 74
           C242 84, 242 102, 232 112
           C221 123, 196 126, 176 118
           C157 110, 148 92, 161 73 Z"
        fill="#FFFFFF"
        stroke="#111111"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M184 82 C188 76, 195 77, 195 83"
        stroke="#111111"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M214 84 C218 78, 224 80, 223 86"
        stroke="#111111"
        strokeWidth="4"
        strokeLinecap="round"
      />

      <path
        d="M203 91 L208 91 L205.5 94.5 Z"
        fill="#111111"
        stroke="#111111"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M196 97 C198 102, 204 102, 205.5 97 C207 102, 213 102, 215 97"
        stroke="#111111"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M174 91 L164 90 M174 98 L165 100"
        stroke="#111111"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M227 95 L236 95 M226 102 L234 104"
        stroke="#111111"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

// Illustration art: a token adds no value
export function CatOnHillIllustration({
  className = 'w-72 h-auto',
}: IllustrationProps) {
  return (
    <svg
      viewBox="0 0 320 260"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Adventurous cat standing on a hill waving a flag"
    >
      <g>
        <path
          d="M36 238
             C50 226, 62 216, 80 212
             C94 202, 114 188, 134 185
             C152 178, 174 176, 192 184
             C208 184, 224 196, 236 212
             C252 218, 266 226, 276 240"
          stroke="#111111"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M108 214 C122 204, 136 200, 152 200"
          stroke="#111111"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M178 196 C192 202, 206 216, 216 232"
          stroke="#111111"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M158 228 C164 234, 170 238, 176 244"
          stroke="#111111"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M72 238 C78 232, 84 228, 92 227"
          stroke="#111111"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>

      <g className="animate-hill-breathe">
        <path
          d="M224 44 L211 190"
          stroke="#111111"
          strokeWidth="9.5"
          strokeLinecap="round"
        />
        <path
          d="M224 44 L211 190"
          stroke="#FFFFFF"
          strokeWidth="3.4"
          strokeLinecap="round"
        />
        <circle cx="224" cy="40" r="5" fill="#111111" />

        <g className="animate-flag-wave">
          <path
            d="M226 48
               C244 50, 266 56, 286 60
               C268 72, 248 80, 223 82 Z"
            fill="#FFFFFF"
            stroke="#111111"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        <path
          d="M104 114 C82 114, 70 132, 68 154 C66 168, 76 176, 92 174"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M74 142 C82 142, 92 145, 96 150"
          stroke="#111111"
          strokeWidth="3.4"
          strokeLinecap="round"
        />

        <path
          d="M106 122
             C94 140, 86 164, 86 184
             C86 198, 86 208, 92 214
             C100 220, 114 214, 118 202
             C124 190, 148 180, 164 182
             C170 192, 182 198, 192 190
             C202 182, 196 164, 186 152
             L186 144
             C200 144, 214 140, 222 132
             C228 126, 228 116, 220 112
             C212 108, 198 116, 184 118
             C166 106, 126 106, 106 122 Z"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M102 142 C96 154, 100 166, 110 166 C118 166, 122 156, 118 148"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M214 113 C224 112, 229 122, 222 130 C217 135, 211 133, 210 128"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M100 116 C118 134, 158 136, 186 118 C188 128, 182 136, 168 140 C144 146, 114 142, 98 128 Z"
          fill="#E62626"
          stroke="#111111"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M138 138 C130 146, 124 156, 130 160 C136 163, 144 154, 146 142"
          fill="#E62626"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M150 139 C158 146, 166 154, 160 158 C154 162, 146 153, 145 142"
          fill="#E62626"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx="144"
          cy="138"
          r="5.5"
          fill="#E62626"
          stroke="#111111"
          strokeWidth="3.8"
        />

        <path
          d="M90 78 C78 72, 70 72, 66 80 C68 88, 78 88, 88 86"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M88 86 C78 90, 72 96, 74 104 C80 106, 88 98, 92 92"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M96 76
             L98 48
             C99 42, 107 42, 112 48
             L122 58
             C132 56, 144 56, 152 58
             L162 46
             C167 40, 174 42, 175 49
             L178 76
             C188 88, 188 108, 174 118
             C158 130, 120 130, 102 118
             C86 107, 86 88, 96 76 Z"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M93 74 C118 65, 154 64, 178 74 L181 86 C155 77, 118 77, 90 86 Z"
          fill="#FFFFFF"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M120 96 C122 90, 128 90, 128 96"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M150 96 C152 90, 158 90, 158 96"
          stroke="#111111"
          strokeWidth="4"
          strokeLinecap="round"
        />

        <path
          d="M137 103 L143 103 L140 107 Z"
          fill="#111111"
          stroke="#111111"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path
          d="M131 110 C133 114, 138 114, 140 110 C142 114, 147 114, 149 110"
          stroke="#111111"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M136 113 C136 119, 144 119, 144 113"
          fill="#E62626"
          stroke="#111111"
          strokeWidth="2.8"
          strokeLinecap="round"
        />

        <path
          d="M110 103 L100 102 M110 109 L101 111"
          stroke="#111111"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M168 103 L177 102 M168 109 L176 111"
          stroke="#111111"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
