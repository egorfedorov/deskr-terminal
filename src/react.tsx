/** Thin React wrapper. `react` is a peer dependency; the core has no dependencies at all. */
import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from "react";
import { Terminal, type TerminalOptions } from "./chart";
import type { Drawing } from "./types";
import "./toolbar";

export interface DeskrTerminalProps extends TerminalOptions {
  className?: string;
  style?: CSSProperties;
  onReady?: (t: Terminal) => void;
  onDrawings?: (d: Drawing[]) => void;
}

/**
 * `<DeskrTerminal feed={binanceFeed()} symbol="BTCUSDT" interval="1h" style={{ height: 480 }} />`
 * The instance is created once; symbol, interval, chart type, scale and theme props are applied live. Use the ref for everything else.
 */
export const DeskrTerminal = forwardRef<Terminal | null, DeskrTerminalProps>(function DeskrTerminal(props, ref) {
  const host = useRef<HTMLDivElement>(null); const inst = useRef<Terminal | null>(null);
  const { className, style, onReady, onDrawings, ...opts } = props;
  const cb = useRef({ onReady, onDrawings }); cb.current = { onReady, onDrawings };
  useImperativeHandle(ref, () => inst.current as Terminal, []);
  useEffect(() => {
    const t = new Terminal(host.current!, opts); inst.current = t;
    const off = t.on("drawings", (d) => cb.current.onDrawings?.(d));
    cb.current.onReady?.(t);
    return () => { off(); t.destroy(); inst.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (opts.symbol) void inst.current?.setSymbol(opts.symbol); }, [opts.symbol]);
  useEffect(() => { if (opts.interval) void inst.current?.setInterval(opts.interval); }, [opts.interval]);
  useEffect(() => { if (opts.chartType) inst.current?.setChartType(opts.chartType); }, [opts.chartType]);
  useEffect(() => { if (opts.scale) inst.current?.setScale(opts.scale); }, [opts.scale]);
  useEffect(() => { if (opts.theme) inst.current?.setTheme(opts.theme); }, [typeof opts.theme === "string" ? opts.theme : JSON.stringify(opts.theme)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (opts.bars && inst.current && inst.current.bars !== opts.bars) inst.current.setData(opts.bars); }, [opts.bars]);
  return <div ref={host} className={className} style={{ position: "relative", width: "100%", height: 420, ...style }} />;
});
export default DeskrTerminal;
