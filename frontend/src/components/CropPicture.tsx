import React, { useState } from 'react';
import { getCropVisual, CropVisualAsset } from '../data/crop_assets';

interface CropPictureProps {
  cropName: string;
  rank?: number;
  className?: string;
  imageClassName?: string;
  showBadge?: boolean;
  altText?: string;
}

export const CropPicture: React.FC<CropPictureProps> = ({
  cropName,
  rank,
  className = 'w-16 h-16 sm:w-20 sm:h-20',
  imageClassName = 'w-full h-full object-cover',
  showBadge = true,
  altText,
}) => {
  const visual: CropVisualAsset = getCropVisual(cropName);
  const [imgError, setImgError] = useState<boolean>(false);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);

  // If image fails to load (offline or CORS), fallback to embedded SVG vector
  const currentSource = !imgError && visual.imageUrl ? visual.imageUrl : visual.svgDataUri;

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border border-stone-200/90 shadow-2xs shrink-0 flex items-center justify-center bg-stone-100 ${className}`}
      aria-label={`${cropName} visual representation`}
    >
      {/* Background SVG Vector / Color Glow */}
      <img
        src={visual.svgDataUri}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover opacity-80"
      />

      {/* Main Crop Photography with Fallback */}
      <img
        src={currentSource}
        alt={altText || `${cropName} crop`}
        loading="lazy"
        onLoad={() => setIsLoaded(true)}
        onError={() => setImgError(true)}
        className={`absolute inset-0 transition-opacity duration-300 ${
          isLoaded ? 'opacity-100' : 'opacity-90'
        } ${imageClassName}`}
      />

      {/* Rank Badge (#1, #2, etc.) */}
      {showBadge && rank !== undefined && (
        <span className="absolute -top-1 -left-1 w-6 h-6 rounded-full bg-emerald-800 text-white font-extrabold text-[11px] flex items-center justify-center shadow-md border border-white/80 z-10">
          #{rank}
        </span>
      )}

      {/* Subtle bottom shadow overlay for contrast */}
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/40 to-transparent pointer-events-none" />

      {/* Emoji pill indicator */}
      <span
        className="absolute bottom-1 right-1 text-xs drop-shadow-sm pointer-events-none select-none"
        title={visual.name}
      >
        {visual.emoji}
      </span>
    </div>
  );
};
