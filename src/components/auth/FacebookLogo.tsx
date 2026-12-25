import logo from '../../assets/sign-in/facebook-logo.png';

// Meta's primary logo from its brand asset pack, only scaled down
export function FacebookLogo() {
  return <img src={logo} alt="" width={20} height={20} className="shrink-0" />;
}
