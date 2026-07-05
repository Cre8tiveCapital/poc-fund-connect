import brandAsset from "@/assets/cosign-brand.png.asset.json";

interface CrownLogoProps {
  className?: string;
  showWordmark?: boolean;
}

export function CrownLogo({ className = "h-7 w-7", showWordmark = false }: CrownLogoProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <img
        src={brandAsset.url}
        alt="Cosign"
        className={`${className} object-contain`}
      />
      {showWordmark && (
        <span className="text-xl font-semibold tracking-tight text-foreground">Cosign</span>
      )}
    </span>
  );
}
