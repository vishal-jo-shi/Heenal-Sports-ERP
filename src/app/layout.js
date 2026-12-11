import "@/app/globals.css";
import { PrinterProvider } from "@/lib/printer/PrinterContext";

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-dvh w-full max-w-[100vw] overflow-x-hidden bg-gray-50 font-sans text-gray-900 antialiased">
        <PrinterProvider>{children}</PrinterProvider>
      </body>
    </html>
  );
}
