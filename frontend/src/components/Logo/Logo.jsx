import { Link } from "react-router-dom";
import logo from "../../assets/klk-logo.png";

function Logo() {
  return (
    <Link to="/" className="logo-link" aria-label="KLK Solar">
      <img className="klk-logo" src={logo} alt="KLK Solar" />
    </Link>
  );
}

export default Logo;
