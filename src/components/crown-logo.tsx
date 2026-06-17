interface CrownLogoProps {
  className?: string;
  showWordmark?: boolean;
}

export function CrownLogo({ className = "h-7 w-7", showWordmark = false }: CrownLogoProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg
        viewBox="0 0 64 56"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        {/* Crown outline */}
        <path
          d="M6 12 L18 32 L26 10 L32 28 L38 10 L46 32 L58 12 L52 42 L12 42 Z"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinejoin="round"
          strokeLinecap="round"
          fill="none"
        />
        {/* Base bar */}
        <path
          d="M8 50 L56 50"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
        />
      </svg>
      {showWordmark && (
        <span className="text-xl font-semibold tracking-tight text-foreground">Cosign</span>
      )}
    </span>
  );
}
