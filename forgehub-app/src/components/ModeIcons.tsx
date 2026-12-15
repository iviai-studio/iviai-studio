import { Film, Layers, Scissors, Wrench } from "lucide-react";

interface IconProps {
  size?: number;
  className?: string;
}

export function VideoEditorIcon({ size = 19, className }: IconProps) {
  const badgeSize = Math.round(size * 0.54);
  return (
    <span
      className={`relative inline-flex items-center justify-center ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      <Film size={size} />
      <span className="absolute -bottom-1 -right-1 flex items-center justify-center rounded-full bg-bg-elev p-[1.5px] ring-1 ring-bg-elev">
        <Scissors size={badgeSize} />
      </span>
    </span>
  );
}

export function WorkflowStudioIcon({ size = 19, className }: IconProps) {
  const badgeSize = Math.round(size * 0.54);
  return (
    <span
      className={`relative inline-flex items-center justify-center ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      <Layers size={size} />
      <span className="absolute -bottom-1 -right-1 flex items-center justify-center rounded-full bg-bg-elev p-[1.5px] ring-1 ring-bg-elev">
        <Wrench size={badgeSize} />
      </span>
    </span>
  );
}
