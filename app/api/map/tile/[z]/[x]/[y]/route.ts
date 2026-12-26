import { NextRequest, NextResponse } from "next/server";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ z: string; x: string; y: string }> },
) {
  const { z, x, y } = await context.params;
  if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
    return NextResponse.json({ error: "Invalid tile coordinates." }, { status: 400 });
  }

  const layer = request.nextUrl.searchParams.get("layer") ?? "basic";
  const theme = request.nextUrl.searchParams.get("theme") === "dark" ? "night" : "main";

  let targetUrl: string;
  if (config.tomtomApiKey) {
    if (layer === "traffic") {
      targetUrl = `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/${z}/${x}/${y}.png?key=${encodeURIComponent(config.tomtomApiKey)}`;
    } else {
      targetUrl = `https://api.tomtom.com/map/1/tile/basic/${theme}/${z}/${x}/${y}.png?key=${encodeURIComponent(config.tomtomApiKey)}`;
    }
  } else {
    if (layer === "traffic") {
      return new NextResponse(null, { status: 204 });
    }
    targetUrl = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  }

  try {
    const upstream = await fetch(targetUrl, {
      headers: config.tomtomApiKey
        ? undefined
        : { "User-Agent": "GreenCommute/1.0 (sustainable-mobility)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!upstream.ok) {
      return new NextResponse(null, { status: upstream.status });
    }
    const buffer = await upstream.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "image/png",
        "Cache-Control": layer === "traffic" ? "public, max-age=60" : "public, max-age=3600",
      },
    });
  } catch {
    return new NextResponse(null, { status: 502 });
  }
}
