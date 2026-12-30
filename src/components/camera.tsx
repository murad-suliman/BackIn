"use client";
import jsQR from "jsqr";
import { useEffect, useRef, useState } from "react";
import { t } from "@/messages/en";

/** Reads QR codes from the back camera, on the phone itself. No picture leaves it. */
export function Camera({ onCode }: { onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onCode);
  const [state, setState] = useState<"starting" | "on" | "denied">("starting");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    found.current = onCode;
  });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true })!;

    const look = () => {
      const v = video.current;
      if (stopped || !v) return;
      if (v.videoWidth && document.visibilityState === "visible") {
        // Smaller frames are read faster, and a code held up to the phone still has plenty of detail.
        const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = v.videoWidth * scale;
        canvas.height = v.videoHeight * scale;
        context.drawImage(v, 0, 0, canvas.width, canvas.height);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
        if (code?.data) return found.current(code.data);
      }
      timer = setTimeout(look, 120);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
        if (stopped) return stream.getTracks().forEach((track) => track.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        setState("on");
        look();
      } catch {
        if (!stopped) setState("denied");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [attempt]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-2xl bg-ink text-center text-white">
        <video ref={video} muted playsInline className="absolute inset-0 size-full object-cover" />
        {state === "on" && <div aria-hidden="true" className="relative size-3/5 rounded-3xl border-4 border-white" />}
        {state === "starting" && <p className="relative p-5">{t.till.starting}</p>}
      </div>
      {state === "denied" ? (
        <>
          <p role="alert">{t.till.denied}</p>
          <button
            type="button"
            className="btn btn-plain"
            onClick={() => {
              setState("starting");
              setAttempt(attempt + 1);
            }}
          >
            {t.till.start}
          </button>
        </>
      ) : (
        <p className="text-center font-semibold">{t.till.point}</p>
      )}
    </div>
  );
}
