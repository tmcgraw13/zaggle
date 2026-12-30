import type { Metadata } from "next";
import GetApp from "./GetApp";

export const metadata: Metadata = {
  title: "Get the app · Zaggle",
  description: "Zaggle for iPhone and Android.",
};

export default function GetAppPage() {
  return <GetApp />;
}
