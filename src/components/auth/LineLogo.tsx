import icon from '../../assets/sign-in/line-icon.png';

// LINE's white icon from its official button download, unmodified
export function LineLogo({ className = '' }: { className?: string }) {
  return (
    <img
      src={icon}
      alt=""
      width={44}
      height={44}
      className={`shrink-0 ${className}`}
    />
  );
}
