import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ServiceOS", template: "%s · ServiceOS" },
  description: "Service operations workspace",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
