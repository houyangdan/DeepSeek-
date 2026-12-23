interface BrandMarkProps {
  size?: number
  className?: string
}

export function BrandMark({ size = 32, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id="brand-mark-gradient"
          x1="6"
          y1="8"
          x2="42"
          y2="40"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#6b85ff" />
          <stop offset="100%" stopColor="#4d6bfe" />
        </linearGradient>
      </defs>
      <path
        d="M6 27.5c0-7.6 6.5-13.2 14.8-13.2 7.6 0 13.4 4.2 15.4 10.2 1.3-.3 2.5-1.1 3.3-2.3l2.3-3.1c.6-.8 1.9-.3 1.8.7l-.6 6.2c-.2 2.1-1.1 4-2.9 5.2-1.7 1.2-3.9 1.5-5.9 1.1-2.7 4.1-7.6 6.7-13.4 6.7C12.2 39.5 6 33.9 6 27.5Z"
        fill="url(#brand-mark-gradient)"
      />
      <path
        d="M14 28.5c2.9 2.3 6.9 3.3 11.2 2.9 2.8-.3 5.2-1.3 7.1-2.9"
        stroke="#ffffff"
        strokeOpacity="0.75"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="20" cy="23.5" r="1.8" fill="#ffffff" />
      <path
        d="M17 9.8c1.5-2 3.9-3 6.2-2.6M27 7.5c1.9-.2 3.7.4 5.1 1.6"
        stroke="#8fa6ff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}
