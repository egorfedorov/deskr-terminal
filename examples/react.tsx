// React example (works in Vite, Next.js client components, CRA …).
"use client";
import { useRef, useState } from "react";
import { DeskrTerminal } from "deskr-terminal/react";
import { binanceFeed, type Terminal } from "deskr-terminal";

const feed = binanceFeed();

export default function ChartPage() {
  const ref = useRef<Terminal | null>(null);
  const [symbol, setSymbol] = useState("BTCUSDT");
  return (
    <div>
      <select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
        {["BTCUSDT", "ETHUSDT", "SOLUSDT"].map((s) => <option key={s}>{s}</option>)}
      </select>
      <button onClick={() => ref.current?.addIndicator("macd")}>Add MACD</button>
      <DeskrTerminal
        ref={ref}
        feed={feed}
        symbol={symbol}
        interval="1h"
        indicators={["ema", "bb", "rsi"]}
        drawings={JSON.parse(localStorage.getItem("drawings") ?? "[]")}
        onDrawings={(d) => localStorage.setItem("drawings", JSON.stringify(d))}
        style={{ height: 560 }}
      />
    </div>
  );
}
