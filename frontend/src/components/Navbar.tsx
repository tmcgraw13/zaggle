import Link from "next/link";
import Logo from "./Logo";
import AccountButton from "./AccountButton";
import NavLinks from "./social/NavLinks";

const Navbar: React.FC = () => {
  return (
    <nav className="flex items-center justify-between max-w-5xl mx-auto h-14 px-4 max-[379px]:px-3">
      <Link href="/" className="flex shrink-0 items-center active:scale-95 transition" aria-label="Zaggle home">
        <Logo size="sm" />
      </Link>
      <div className="flex shrink-0 items-center gap-2">
        <NavLinks />
        <AccountButton />
      </div>
    </nav>
  );
};

export default Navbar;
