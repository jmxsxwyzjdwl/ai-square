interface AiSquareMascotProps {
  className?: string;
  compact?: boolean;
}

export default function AiSquareMascot({ className = '', compact = false }: AiSquareMascotProps) {
  return (
    <svg className={className} viewBox="0 0 240 220" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="aiSquareBodyGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(86 50) rotate(58) scale(142 134)">
          <stop stopColor="#FFFFFF" />
          <stop offset="0.35" stopColor="#BFD9FF" />
          <stop offset="0.72" stopColor="#579BFF" />
          <stop offset="1" stopColor="#6256F6" />
        </radialGradient>
        <linearGradient id="aiSquareBodyShade" x1="55" y1="32" x2="180" y2="162" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F9F3FF" />
          <stop offset="0.45" stopColor="#9DD8FF" stopOpacity="0.2" />
          <stop offset="1" stopColor="#263CFF" stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id="aiSquareOrbit" x1="31" y1="150" x2="213" y2="122" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.1" />
          <stop offset="0.25" stopColor="#E8D8FF" />
          <stop offset="0.56" stopColor="#79F3FF" />
          <stop offset="0.82" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#BA9BFF" stopOpacity="0.2" />
        </linearGradient>
        <linearGradient id="aiSquareEar" x1="177" y1="70" x2="215" y2="126" gradientUnits="userSpaceOnUse">
          <stop stopColor="#D7F0FF" />
          <stop offset="0.44" stopColor="#678BFF" />
          <stop offset="1" stopColor="#5637E8" />
        </linearGradient>
        <filter id="aiSquareShadow" x="25" y="10" width="198" height="190" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha" />
          <feOffset dy="16" />
          <feGaussianBlur stdDeviation="18" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.26 0 0 0 0 0.36 0 0 0 0 0.98 0 0 0 0.38 0" />
          <feBlend mode="normal" in2="BackgroundImageFix" result="effect1_dropShadow" />
          <feBlend mode="normal" in="SourceGraphic" in2="effect1_dropShadow" result="shape" />
        </filter>
      </defs>

      {!compact && (
        <g opacity="0.95">
          <path d="M31 156C64 117 152 102 216 121" stroke="url(#aiSquareOrbit)" strokeWidth="7" strokeLinecap="round" />
          <path d="M214 121C171 164 80 183 31 156" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
          <path d="M41 74L50 56L60 74L78 83L60 92L50 110L41 92L23 83L41 74Z" fill="#FFDD66" />
          <path d="M42 76L50 61L58 76L73 83L58 90L50 105L42 90L27 83L42 76Z" fill="#FFF3A5" />
          <path d="M193 74C193 61 209 55 216 66C222 57 238 62 238 76C238 92 216 102 216 102C216 102 193 91 193 74Z" fill="#FF7AD9" opacity="0.82" />
          <path d="M18 129C18 120 26 113 36 113H61C71 113 79 120 79 129C79 138 71 145 61 145H48L37 156V145H36C26 145 18 138 18 129Z" fill="#8D7CFF" opacity="0.78" />
          <circle cx="36" cy="129" r="4" fill="white" />
          <circle cx="49" cy="129" r="4" fill="white" opacity="0.82" />
          <circle cx="62" cy="129" r="4" fill="white" opacity="0.65" />
        </g>
      )}

      <g filter="url(#aiSquareShadow)">
        <path d="M110 26C111 15 119 8 130 7" stroke="#5662E8" strokeWidth="8" strokeLinecap="round" />
        <circle cx="134" cy="8" r="10" fill="#A36CFF" />
        <circle cx="130" cy="5" r="4" fill="#FFD7FF" opacity="0.85" />

        <path d="M49 89C37 93 29 105 30 118C31 130 40 138 51 139L63 120L49 89Z" fill="#E8EEFF" />
        <path d="M190 78C204 79 215 91 215 106C215 121 204 133 190 134L174 106L190 78Z" fill="#EAF3FF" />
        <circle cx="194" cy="106" r="28" fill="url(#aiSquareEar)" />
        <circle cx="194" cy="106" r="18" fill="#6D7DFF" opacity="0.95" />
        <path d="M190 98V114M198 94V118" stroke="white" strokeWidth="3" strokeLinecap="round" opacity="0.8" />

        <path d="M55 64C58 35 85 18 118 23L152 28C181 32 201 58 196 88L188 135C183 165 156 184 124 179L89 173C59 168 39 142 44 112L55 64Z" fill="url(#aiSquareBodyGlow)" />
        <path d="M55 64C58 35 85 18 118 23L152 28C181 32 201 58 196 88L188 135C183 165 156 184 124 179L89 173C59 168 39 142 44 112L55 64Z" fill="url(#aiSquareBodyShade)" />
        <path d="M65 67C68 43 89 31 115 35L150 40C174 44 188 63 184 87L180 111C176 134 155 148 130 144L95 139C70 136 56 116 60 92L65 67Z" fill="#0D1426" />
        <path d="M70 69C73 49 91 39 114 42L148 47C168 50 180 66 177 85" stroke="white" strokeWidth="5" strokeLinecap="round" opacity="0.12" />

        <ellipse cx="91" cy="88" rx="10" ry="18" transform="rotate(8 91 88)" fill="#4FF6FF" />
        <path d="M139 84L154 76" stroke="#45F5FF" strokeWidth="8" strokeLinecap="round" />
        <path d="M140 84L153 95" stroke="#45F5FF" strokeWidth="8" strokeLinecap="round" />
        <path d="M107 113C114 126 133 128 142 116" stroke="white" strokeWidth="9" strokeLinecap="round" />
        <circle cx="74" cy="107" r="6" fill="#FF83DA" opacity="0.92" />
        <circle cx="160" cy="112" r="6" fill="#FF83DA" opacity="0.92" />

        <path d="M68 137C72 127 81 122 93 124L144 131C156 133 162 142 160 153L159 156C156 168 147 174 134 172L83 165C71 163 65 154 67 143L68 137Z" fill="#BDEAFF" opacity="0.95" />
        <path d="M76 138C81 132 89 130 99 131L143 137" stroke="white" strokeWidth="3" strokeLinecap="round" opacity="0.72" />
        <path d="M139 141L145 145L152 143L149 150L153 156L146 155L141 160L140 153L134 149L141 147L139 141Z" fill="#FFD84E" />

        <path d="M67 123C53 125 44 135 43 149" stroke="#AFC7FF" strokeWidth="18" strokeLinecap="round" />
        <path d="M181 126C194 130 200 141 197 154" stroke="#AFC7FF" strokeWidth="18" strokeLinecap="round" />
        <path d="M102 175L99 196" stroke="#7595FF" strokeWidth="18" strokeLinecap="round" />
        <path d="M145 177L143 199" stroke="#7595FF" strokeWidth="18" strokeLinecap="round" />
      </g>
    </svg>
  );
}
