import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  if (!/^[a-f0-9-]+\.wav$/i.test(filename)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const root = path.resolve(process.env.AUDIO_STORAGE_DIR || "./uploads");
  const full = path.resolve(root, filename);
  if (!full.startsWith(root + path.sep)) {
    return new NextResponse("Not found", { status: 404 });
  }

  let handle: fs.FileHandle | null = null;
  try {
    const stat = await fs.stat(full);
    const total = stat.size;
    const range = req.headers.get("range");

    if (range) {
      const match = /bytes=(\d*)-(\d*)/.exec(range);
      if (!match) {
        return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
      }
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
        return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
      }

      const chunkLength = end - start + 1;
      const buffer = Buffer.allocUnsafe(chunkLength);
      handle = await fs.open(full, "r");
      const { bytesRead } = await handle.read(buffer, 0, chunkLength, start);
      const slice = buffer.subarray(0, bytesRead);

      return new NextResponse(new Uint8Array(slice), {
        status: 206,
        headers: {
          "Content-Type": "audio/wav",
          "Content-Range": `bytes ${start}-${start + bytesRead - 1}/${total}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(bytesRead),
        },
      });
    }

    const data = await fs.readFile(full);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": "audio/wav",
        "Accept-Ranges": "bytes",
        "Content-Length": String(data.length),
      },
    });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  } finally {
    if (handle) {
      await handle.close().catch(() => {});
    }
  }
}
