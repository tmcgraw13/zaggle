import Link from "next/link";
import Logo from "./Logo";
import AccountButton from "./AccountButton";

const Navbar: React.FC = () => {
  return (
    <nav className="flex items-center justify-between h-14 px-4">
      <Link href="/" className="flex items-center active:scale-95 transition" aria-label="Zaggle home">
        <Logo size="sm" />
      </Link>
      <AccountButton />
    </nav>
  );
};

export default Navbar;
