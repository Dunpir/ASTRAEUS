export function NasaInsignia({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <circle
        cx="32"
        cy="32"
        r="29"
        fill="#0b3d91"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.5"
      />
      <circle cx="20" cy="20" r="1.4" fill="#ffffff" opacity="0.85" />
      <circle cx="44" cy="18" r="1.2" fill="#ffffff" opacity="0.85" />
      <circle cx="47" cy="40" r="1.4" fill="#ffffff" opacity="0.85" />
      <ellipse
        cx="32"
        cy="32"
        rx="26"
        ry="10"
        transform="rotate(-24 32 32)"
        stroke="#ffffff"
        strokeWidth="1.8"
        opacity="0.92"
      />
      <path
        d="M14 43 L34 15 L44 45 L33 34 L14 43 Z"
        fill="#e4002b"
        stroke="#ffffff"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}
