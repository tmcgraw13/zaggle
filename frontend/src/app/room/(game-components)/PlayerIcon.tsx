import { getIconLabel, getRandomIcon, iconSrc, IconType } from "@/utils/randomIcon";
import React from "react";

interface PlayerIconProps {
  icon?: string;
  size?: number;
  className?: string;
}

const PlayerIcon: React.FC<PlayerIconProps> = ({ icon, size, className = "" }) => {
  // If no icon is passed or invalid, use a random icon
  const selectedIcon = (icon && iconSrc(icon) ? icon : getRandomIcon()) as IconType;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={iconSrc(selectedIcon)}
      alt={getIconLabel(selectedIcon)}
      className={`object-contain ${className}`}
      style={size ? { width: size, height: size } : { width: "100%", height: "100%" }}
    />
  );
};

export default PlayerIcon;
