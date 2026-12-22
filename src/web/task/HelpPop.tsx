import { RAIL_HELP, type RailHelpKey } from "./railHelp.ts";

// 右欄每一列右邊的問號，與點開之後的說明框。class 是 rail-q、rail-pop，樣式隨 InfoRail 接上時加進 styles.css。
// 說明框與列同寬，不用 position: absolute，開在被點那一列的正下方（由呼叫的人放位置）。

export function HelpButton({
  helpKey,
  open,
  onToggle,
}: {
  helpKey: RailHelpKey;
  open: boolean;
  onToggle: (key: RailHelpKey) => void;
}) {
  return (
    <button
      type="button"
      className="rail-q"
      aria-label="說明"
      aria-expanded={open}
      data-help={helpKey}
      onClick={() => onToggle(helpKey)}
    >
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <circle cx="8" cy="8" r="6.3" />
        <path d="M6.2 6.3a1.9 1.9 0 1 1 2.6 1.75c-.5.22-.8.6-.8 1.1v.35" strokeLinecap="round" />
        <circle cx="8" cy="11.4" r=".5" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}

// current：現在的值的文字。名字對得上的那一項標成現在；空的或對不上就一項都不標。
export function HelpPop({ helpKey, current }: { helpKey: RailHelpKey; current: readonly string[] }) {
  const help = RAIL_HELP[helpKey];
  return (
    <div className="rail-pop" role="note">
      <p>{help.p}</p>
      <ul>
        {help.v.map((v) => (
          <li key={v.name} data-now={current.includes(v.name) ? "true" : undefined}>
            <b>{v.name}</b>
            <span>{v.means}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
