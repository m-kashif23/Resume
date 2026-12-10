const levels = [12, 18, 27, 17, 38, 52, 32, 71, 46, 25, 43, 66, 94, 64, 39, 58, 81, 48, 32, 52, 77, 60,
  30, 19, 36, 55, 41, 24, 14, 22, 34, 20, 10];

export function Waveform({ live, className = "" }: { live?: number[]; className?: string }) {
  return (
    <div className={"waveform " + className} aria-hidden="true">
      {(live ?? levels).map((height, index) => <i key={index} style={{ height: Math.max(5, height) + "%" }} />)}
    </div>
  );
}
