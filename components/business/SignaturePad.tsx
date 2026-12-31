"use client";
import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";

// חתימה בעכבר או באצבע. מחזיר PNG (data URL), או null כשריק.
export default function SignaturePad({ onChange }: { onChange: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const length = useRef(0);
  const last = useRef<[number, number]>([0, 0]);
  const [empty, setEmpty] = useState(true);

  useEffect(() => clear(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function clear() {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    length.current = 0;
    setEmpty(true);
    onChange(null);
  }
  function pos(e: React.PointerEvent): [number, number] {
    const c = ref.current!;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height];
  }
  function down(e: React.PointerEvent) {
    e.preventDefault();
    ref.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = pos(e);
  }
  function move(e: React.PointerEvent) {
    if (!drawing.current) return;
    const ctx = ref.current!.getContext("2d")!;
    const p = pos(e);
    ctx.strokeStyle = "#14213d";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(...last.current);
    ctx.lineTo(...p);
    ctx.stroke();
    length.current += Math.hypot(p[0] - last.current[0], p[1] - last.current[1]);
    last.current = p;
  }
  function up() {
    if (!drawing.current) return;
    drawing.current = false;
    // נקודה או קו קצרצר אינם חתימה
    if (length.current < 80) return;
    setEmpty(false);
    onChange(ref.current!.toDataURL("image/png"));
  }

  return (
    <div className="flex flex-col gap-2">
      <canvas
        ref={ref}
        width={700}
        height={220}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        aria-label="אזור לחתימה בעכבר או באצבע"
        className="h-40 w-full cursor-crosshair touch-none rounded-xl border border-border bg-[#fff]"
      />
      <div className="flex items-center justify-between text-xs text-gray-500">
        <span>{empty ? "חתמו כאן בעכבר או באצבע" : "החתימה נקלטה"}</span>
        <button type="button" onClick={clear} className="inline-flex items-center gap-1 hover:text-white"><Eraser className="h-3.5 w-3.5" /> ניקוי</button>
      </div>
    </div>
  );
}
