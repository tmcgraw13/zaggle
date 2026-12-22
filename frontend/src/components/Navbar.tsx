import Link from "next/link";
import Logo from "./Logo";
import AccountButton from "./AccountButton";
import NavLinks from "./social/NavLinks";

const Navbar: React.FC = () => {
  return (
    <nav className="flex items-center justify-between h-14 px-4">
      <Link href="/" className="flex items-center active:scale-95 transition" aria-label="Zaggle home">
        <Logo size="sm" />
      </Link>
      <div className="flex items-center gap-2">
        <NavLinks />
        <AccountButton />
      </div>
    </nav>
  );
};

export default Navbar;
