import "./workbench.css";

const paths = {
  add: "M8 3v10 M3 8h10",
  next: "M2.5 8h10 M8 3.5 12.5 8 8 12.5",
  refresh: "M13 6.5a5.2 5.2 0 1 0-.8 4.5 M13 2.8v3.9H9.1",
  download: "M8 2v8 M4.8 7 8 10.3 11.2 7 M3 11v2.5h10V11",
  upload: "M8 10.5V2 M4.8 5.3 8 2l3.2 3.3 M3 11v2.5h10V11",
};

export function WorkbenchIcon({ kind }: { kind: keyof typeof paths }) {
  return (
    <svg className="workbench-icon" viewBox="0 0 16 16" width="16" height="16"
      fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[kind]} />
    </svg>
  );
}
