import type { Metadata } from "next";
import "./globals.css";
import VisualEditsMessenger from "../visual-edits/VisualEditsMessenger";
import ErrorReporter from "@/components/ErrorReporter";
import Script from "next/script";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { AppSettingsProvider } from "@/components/providers/app-settings-provider";
import { AppShell } from "@/components/layout/app-shell";

export const metadata: Metadata = {
  title: "Asset, Package & Booking Operations",
  description: "Fixed assets, consumables, packages, booking operations, payments, and customers",
};

const ENABLE_VISUAL_EDIT_SCRIPT = process.env.NEXT_PUBLIC_ENABLE_VISUAL_EDIT_SCRIPT === "true";
const VISUAL_EDIT_TARGET_ORIGIN =
  process.env.NEXT_PUBLIC_VISUAL_EDIT_TARGET_ORIGIN?.trim() || "";
const hasValidTargetOrigin =
  VISUAL_EDIT_TARGET_ORIGIN.length > 0 && VISUAL_EDIT_TARGET_ORIGIN !== "*";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <AppSettingsProvider>
            <ErrorReporter />
            {ENABLE_VISUAL_EDIT_SCRIPT && hasValidTargetOrigin ? (
              <Script
                src="https://slelguoygbfzlpylpxfs.supabase.co/storage/v1/object/public/scripts//route-messenger.js"
                strategy="afterInteractive"
                data-target-origin={VISUAL_EDIT_TARGET_ORIGIN}
                data-message-type="ROUTE_CHANGE"
                data-include-search-params="true"
                data-only-in-iframe="true"
                data-debug="false"
                data-custom-data='{"appName": "YourApp", "version": "1.0.0"}'
              />
            ) : null}
            <AppShell>{children}</AppShell>
            <Toaster />
            {ENABLE_VISUAL_EDIT_SCRIPT && hasValidTargetOrigin ? (
              <VisualEditsMessenger />
            ) : null}
          </AppSettingsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
