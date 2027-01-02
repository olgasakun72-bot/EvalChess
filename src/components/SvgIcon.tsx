import { ICON_URLS, type IconName } from '../lib/icons';

interface SvgIconProps {
  name: IconName;
  size?: number;
  className?: string;
  alt?: string;
}

export default function SvgIcon({ name, size = 16, className = '', alt = '' }: SvgIconProps) {
  return (
    <img
      src={ICON_URLS[name]}
      width={size}
      height={size}
      alt={alt}
      draggable={false}
      className={`svg-icon ${className}`.trim()}
    />
  );
}
