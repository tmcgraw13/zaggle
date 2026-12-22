import { getRandomIcon, ICON_SRC, IconType } from "@/utils/randomIcon";
import React from "react";

interface PlayerIconProps {
  icon?: string;
  size?: number;
  className?: string;
}

const PlayerIcon: React.FC<PlayerIconProps> = ({ icon, size, className = "" }) => {
  // If no icon is passed or invalid, use a random icon
  const selectedIcon = (icon && icon in ICON_SRC ? icon : getRandomIcon()) as IconType;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={ICON_SRC[selectedIcon]}
      alt={selectedIcon}
      className={`object-contain ${className}`}
      style={size ? { width: size, height: size } : { width: "100%", height: "100%" }}
    />
  );
};

export default PlayerIcon;
