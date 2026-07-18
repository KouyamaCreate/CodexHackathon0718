import type { HTMLAttributes, ReactElement } from "react";

type IconProps = HTMLAttributes<HTMLSpanElement>;
type IconComponent = (props: IconProps) => ReactElement;

const icon = (glyph: string): IconComponent => function Icon({ className = "", ...props }) {
  return <span aria-hidden="true" className={`icon-glyph ${className}`} {...props}>{glyph}</span>;
};

export const ArrowLeft = icon("←");
export const ArrowRight = icon("→");
export const Camera = icon("◉");
export const Check = icon("✓");
export const ChevronDown = icon("⌄");
export const ChevronRight = icon("›");
export const Clock3 = icon("◷");
export const Heart = icon("♥");
export const Home = icon("⌂");
export const Image = icon("▣");
export const Info = icon("i");
export const LocateFixed = icon("◎");
export const MapPin = icon("⌖");
export const Sparkles = icon("✦");
export const Star = icon("★");
export const Utensils = icon("♨");
export const WandSparkles = icon("✧");
export const X = icon("×");
