import { Box, Button, Stack } from '@mui/material';
import { useEffect, useRef, useState } from 'react';

type Point = { x: number; y: number };

function getPos(e: PointerEvent, rect: DOMRect): Point {
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

export function AssinaturaCanvas(props: { onChange: (base64Png: string) => void; height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const last = useRef<Point | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#111';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const onPointerDown = (e: PointerEvent) => {
      drawing.current = true;
      canvas.setPointerCapture(e.pointerId);
      const rect = canvas.getBoundingClientRect();
      last.current = getPos(e, rect);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!drawing.current) return;
      const rect = canvas.getBoundingClientRect();
      const p = getPos(e, rect);
      const prev = last.current;
      if (!prev) return;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last.current = p;
      if (!dirty) setDirty(true);
    };

    const end = () => {
      drawing.current = false;
      last.current = null;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', end);
      canvas.removeEventListener('pointercancel', end);
    };
  }, [dirty]);

  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setDirty(false);
  };

  const exportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    props.onChange(canvas.toDataURL('image/png'));
  };

  return (
    <Stack spacing={1}>
      <Box sx={{ border: (t) => `1px solid ${t.palette.divider}`, borderRadius: 2, overflow: 'hidden' }}>
        <canvas ref={canvasRef} width={720} height={props.height ?? 220} style={{ width: '100%', height: props.height ?? 220, touchAction: 'none' }} />
      </Box>
      <Stack direction="row" spacing={1} justifyContent="flex-end">
        <Button size="small" variant="outlined" onClick={clear}>
          Limpar
        </Button>
        <Button size="small" variant="contained" onClick={exportPng} disabled={!dirty}>
          Salvar assinatura
        </Button>
      </Stack>
    </Stack>
  );
}

