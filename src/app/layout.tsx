import type { Metadata, Viewport } from "next";
import { Inter, Barlow_Condensed, Cairo } from "next/font/google";
import { I18nProvider } from "@/components/i18n-client";
import { getI18n } from "@/lib/i18n-server";
import { isRtl } from "@/lib/i18n";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const barlow = Barlow_Condensed({ variable: "--font-barlow", subsets: ["latin"], weight: ["500", "600", "700", "800"] });
// Arabic glyphs fall back to Cairo; Latin team codes and numbers keep Barlow / Inter.
const cairo = Cairo({ variable: "--font-cairo", subsets: ["arabic", "latin"], weight: ["400", "600", "700", "800", "900"] });

export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: "#040a18" };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: "XI Libyan Fantasy", template: "%s · XI Libyan Fantasy" },
    description: t("brand.tagline"),
    appleWebApp: { capable: true, title: "XI Fantasy", statusBarStyle: "black-translucent" },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { locale } = await getI18n();
  return (
    <html lang={locale} dir={isRtl(locale) ? "rtl" : "ltr"} className={`${inter.variable} ${barlow.variable} ${cairo.variable} h-full antialiased`}>
      {/* Browser extensions inject attributes on <body> before hydration (e.g. __processed_…__). */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <I18nProvider locale={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
