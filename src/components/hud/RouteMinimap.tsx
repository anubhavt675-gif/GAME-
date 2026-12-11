import { useEffect, useMemo, useRef } from 'react';
import type { RouteMinimapData } from '@core/GameEngine';

interface RouteMinimapProps {
  routeData: RouteMinimapData | null;
  vehicleX: number;
  vehicleZ: number;
  headingDeg: number;
  roadDistanceM: number;
  elevationM: number;
  onRoad: boolean;
}

interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function computeRouteBounds(points: Array<{ x: number; z: number }>): Bounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  if (!Number.isFinite(minX)) {
    return { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
  }
  const pad = 160;
  return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
}

export function RouteMinimap({
  routeData,
  vehicleX,
  vehicleZ,
  headingDeg,
  roadDistanceM,
  elevationM,
  onRoad,
}: RouteMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const bounds = useMemo(
    () => (routeData ? computeRouteBounds(routeData.points) : null),
    [routeData],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !routeData || !bounds) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background grid
    ctx.fillStyle = '#0c1117';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 28; x < w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 28; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
    const scale = Math.min((w - 18) / spanX, (h - 18) / spanZ);
    const offsetX = (w - spanX * scale) * 0.5;
    const offsetY = (h - spanZ * scale) * 0.5;

    const toPxX = (wx: number) => offsetX + (wx - bounds.minX) * scale;
    const toPxY = (wz: number) => offsetY + (wz - bounds.minZ) * scale;

    // Route polyline from procedural mountain RoadPath
    const pts = routeData.points;
    if (pts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(toPxX(pts[0]!.x), toPxY(pts[0]!.z));
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(toPxX(pts[i]!.x), toPxY(pts[i]!.z));
      }
      ctx.strokeStyle = 'rgba(246, 161, 43, 0.34)';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#f6a12b';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Start & Summit markers
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(toPxX(routeData.start.x), toPxY(routeData.start.z), 3.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.arc(toPxX(routeData.summit.x), toPxY(routeData.summit.z), 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Vehicle chevron marker oriented to headingDeg
    const vx = Math.max(6, Math.min(w - 6, toPxX(vehicleX)));
    const vy = Math.max(6, Math.min(h - 6, toPxY(vehicleZ)));
    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate((headingDeg * Math.PI) / 180);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0c1117';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.6, 5.2);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-4.6, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [routeData, bounds, vehicleX, vehicleZ, headingDeg]);

  const kmDone = (roadDistanceM / 1000).toFixed(2);
  const kmTotal = routeData ? (routeData.totalLengthM / 1000).toFixed(1) : '7.5';

  return (
    <div className="hud-minimap" data-testid="hud-minimap">
      <div className="hud-minimap-header">
        <span className="hud-label">ROUTE MAP · {headingDeg}°</span>
        <span className={`hud-minimap-road ${onRoad ? 'hud-minimap-road--on' : ''}`}>
          {onRoad ? 'ON ROAD' : 'OFF ROAD'}
        </span>
      </div>
      <canvas ref={canvasRef} width={164} height={118} className="hud-minimap-canvas" />
      <div className="hud-minimap-footer">
        <span>
          {kmDone} / {kmTotal} km
        </span>
        <span>{elevationM} m ASL</span>
      </div>
    </div>
  );
}
