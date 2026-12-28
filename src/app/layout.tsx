import type { Metadata } from "next";
import "./globals.css";
import { ErpShell } from "@/components/ErpShell";

export const metadata: Metadata = {
  title: "Apex Trade ERP — WhatsApp Order Bot",
  description:
    "Custom Order-to-Cash ERP with integrated Meta WhatsApp Cloud API order bot and live simulator.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <ErpShell>{children}</ErpShell>
      </body>
    </html>
  );
}
