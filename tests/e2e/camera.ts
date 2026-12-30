import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encode } from "uqr";

mkdirSync(join(tmpdir(), "backin"), { recursive: true });
export const CAMERA = join(tmpdir(), "backin", "camera.y4m");

/** Puts a QR code in front of the test browser's fake camera. The camera reads it the next time it is turned on. */
export function point(text: string) {
  const [w, h] = [640, 480];
  const luma = Buffer.alloc(w * h, 200);
  if (text) {
    const { data, size } = encode(text, { border: 4 });
    const cell = Math.floor(400 / size);
    const [x0, y0] = [(w - size * cell) >> 1, (h - size * cell) >> 1];
    for (let y = 0; y < size * cell; y++)
      for (let x = 0; x < size * cell; x++) luma[(y + y0) * w + x + x0] = data[Math.floor(y / cell)]![Math.floor(x / cell)] ? 16 : 235;
  }
  const frame = Buffer.concat([Buffer.from("FRAME\n"), luma, Buffer.alloc((w * h) / 2, 128)]);
  writeFileSync(CAMERA, Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`), frame, frame, frame]));
}
