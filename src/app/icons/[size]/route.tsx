import { appIcon } from "@/lib/app-icon";

/** PNG app icons for the web app manifest: /icons/192 and /icons/512, drawn once at build time. */
export const dynamic = "force-static";
export const generateStaticParams = () => [{ size: "192" }, { size: "512" }];

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = (await params).size === "512" ? 512 : 192;
  const res = appIcon(size);
  res.headers.set("Cache-Control", "public, max-age=604800");
  return res;
}
