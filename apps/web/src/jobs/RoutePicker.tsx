import { defaultSelection, MODE_LABELS, ROUTES, type RouteSelection, type TaskMode } from "./branches";

interface Props {
  value: RouteSelection;
  disabled: boolean;
  onChange: (value: RouteSelection) => void;
}

export function RoutePicker({ value, disabled, onChange }: Props) {
  return (
    <div className="route-picker">
      <fieldset disabled={disabled}>
        <legend>任务类型</legend>
        <div className="mode-options">
          {(["standard", "selection"] as TaskMode[]).map((mode) => (
            <label key={mode} className="mode-option">
              <input type="radio" name="task-mode" value={mode} checked={value.task_mode === mode}
                onChange={() => onChange(defaultSelection(mode))} />
              <span>{MODE_LABELS[mode]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={disabled} aria-describedby="route-help">
        <legend>执行路线</legend>
        <div className="route-options">
          {ROUTES.map((name) => (
            <label className="route-option" key={name}>
              <input type="checkbox" checked={value.branches.includes(name)} onChange={(event) => {
                const selected = ROUTES.filter((route) => route === name ? event.target.checked : value.branches.includes(route));
                onChange({ ...value, branches: selected });
              }} />
              <span>{name}</span>
            </label>
          ))}
        </div>
        <p id="route-help" aria-live="polite">
          {value.branches.length > 0 ? `已选 ${value.branches.length} 条路线` : "请至少选择一条执行路线。"}
        </p>
      </fieldset>
    </div>
  );
}
