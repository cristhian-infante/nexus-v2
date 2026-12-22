/** El robot de mantenimiento detrás de su valla: la pantalla de "se está actualizando". Hecho para fondo oscuro. */
export function DibujoRobot({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 400" className={className} aria-hidden>
      <defs>
        <clipPath id="robot-valla-alta">
          <rect x="70" y="236" width="300" height="62" rx="8" />
        </clipPath>
        <clipPath id="robot-valla-baja">
          <rect x="70" y="316" width="300" height="26" rx="6" />
        </clipPath>
      </defs>

      <ellipse cx="270" cy="378" rx="230" ry="12" fill="#12304A" />

      <g className="robot-flota">
        {/* Propulsor */}
        <path className="robot-llama" d="M346 300 L366 366 L386 300 Z" fill="#5FD0E3" />
        <path className="robot-llama" d="M355 300 L366 340 L377 300 Z" fill="#EAF3FA" />
        {/* Brazo de atrás, con la llave */}
        <path
          d="M428 196 Q468 206 462 156"
          fill="none"
          stroke="#8AA5B8"
          strokeWidth="20"
          strokeLinecap="round"
        />
        <g className="robot-llave">
          <rect x="455" y="66" width="14" height="86" rx="7" fill="#F2B544" />
          <path
            d="M446 42 a20 20 0 1 0 32 0 l-7 13 h-18 z"
            fill="#FFD27A"
            stroke="#C98F2A"
            strokeWidth="2"
          />
        </g>
        <circle cx="462" cy="150" r="15" fill="#E8F2F8" />
        {/* Cuerpo */}
        <path
          d="M300 178 h132 q8 0 7 9 l-10 80 q-6 44 -63 44 t-63 -44 l-10 -80 q-1 -9 7 -9 z"
          fill="#E8F2F8"
        />
        <path d="M400 178 h32 q8 0 7 9 l-10 80 q-6 44 -63 44 q44 -30 34 -133 z" fill="#C6D8E4" />
        <rect x="334" y="208" width="64" height="34" rx="9" fill="#12304A" />
        <circle className="robot-luz" cx="350" cy="225" r="5" fill="#5FD0E3" />
        <circle className="robot-luz robot-luz-2" cx="366" cy="225" r="5" fill="#5FD0E3" />
        <circle className="robot-luz robot-luz-3" cx="382" cy="225" r="5" fill="#5FD0E3" />
        {/* Cabeza y casco */}
        <rect x="348" y="160" width="36" height="22" rx="8" fill="#6F8BA0" />
        <rect x="292" y="72" width="148" height="96" rx="38" fill="#E8F2F8" />
        <path
          d="M402 72 h0 a38 38 0 0 1 38 38 v20 a38 38 0 0 1 -38 38 q22 -48 0 -96 z"
          fill="#C6D8E4"
        />
        <rect x="308" y="96" width="116" height="58" rx="24" fill="#0B2036" />
        <g className="robot-ojos" fill="#8BE3F0">
          <rect x="336" y="114" width="12" height="18" rx="6" />
          <rect x="384" y="114" width="12" height="18" rx="6" />
        </g>
        <path
          d="M357 137 q9 6 18 0"
          fill="none"
          stroke="#8BE3F0"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path d="M304 76 q6 -50 62 -50 t62 50 z" fill="#F2B544" />
        <path d="M352 28 h28 v48 h-28 z" fill="#FFD27A" />
        <rect x="290" y="70" width="152" height="13" rx="6.5" fill="#C98F2A" />
      </g>

      {/* Valla */}
      <rect x="104" y="230" width="14" height="148" rx="4" fill="#6F8BA0" />
      <rect x="322" y="230" width="14" height="148" rx="4" fill="#6F8BA0" />
      {[
        { corte: 'robot-valla-alta', y: 236, alto: 62, paso: 46 },
        { corte: 'robot-valla-baja', y: 316, alto: 26, paso: 32 },
      ].map(({ corte, y, alto, paso }) => (
        <g key={corte} clipPath={`url(#${corte})`}>
          <rect x="70" y={y} width="300" height={alto} fill="#F2B544" />
          {Array.from({ length: 12 }, (_, i) => {
            const x = 40 + i * paso
            return (
              <path
                key={i}
                d={`M${x} ${y + alto} l${alto * 0.6} ${-alto} h${paso / 2} l${-alto * 0.6} ${alto} z`}
                fill="#0B2036"
              />
            )
          })}
        </g>
      ))}

      {/* La mano que se apoya en la valla, por delante */}
      <g className="robot-flota">
        <path
          d="M306 198 Q268 204 268 232"
          fill="none"
          stroke="#A9C0D0"
          strokeWidth="20"
          strokeLinecap="round"
        />
        <rect x="250" y="226" width="36" height="28" rx="13" fill="#E8F2F8" />
      </g>

      {/* Conos */}
      <path d="M36 376 l16 -48 h10 l16 48 z" fill="#5FD0E3" />
      <path d="M46 347 h22 l4 12 h-30 z" fill="#EAF3FA" />
      <rect x="28" y="372" width="58" height="8" rx="4" fill="#2FA3B9" />
    </svg>
  )
}
