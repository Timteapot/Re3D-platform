import { useEffect, useState } from "react";

import "./photo-selection.css";

const pageSize = 4;

function Thumbnail({ file }: { file: File }) {
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return preview?.file === file ? (
    <img alt="" src={preview.url} decoding="async" onError={() => setPreview(undefined)} />
  ) : (
    <span className="photo-unavailable">无预览</span>
  );
}

interface PhotoSelectionProps {
  files: File[];
  onRemove: (index: number) => void;
  disabled: boolean;
}

export function PhotoSelection({ files, onRemove, disabled }: PhotoSelectionProps) {
  const [page, setPage] = useState(0);
  if (!files.length) return null;
  const pages = Math.ceil(files.length / pageSize);
  const current = Math.min(page, pages - 1);
  const offset = current * pageSize;
  const visible = files.slice(offset, offset + pageSize);
  return (
    <>
      <ul className="photo-selection" aria-label="待上传照片">
        {visible.map((file, slot) => (
          <li key={slot}>
            <Thumbnail file={file} />
            <div>
              <span title={file.name}>{file.name}</span>
              <small>{file.size < 1048576
                ? `${(file.size / 1024).toFixed(1)} KB`
                : `${(file.size / 1048576).toFixed(1)} MB`}</small>
            </div>
            <button type="button" aria-label={`移除 ${file.name}`} disabled={disabled}
              onClick={() => onRemove(offset + slot)}>
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3 3l10 10M3 13 13 3" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <div className="photo-pages">
          <span>另有 {files.length - visible.length} 张图片</span>
          <button type="button" aria-label="上一组照片" disabled={current === 0}
            onClick={() => setPage(current - 1)}>←</button>
          <span>{current + 1} / {pages}</span>
          <button type="button" aria-label="下一组照片" disabled={current + 1 === pages}
            onClick={() => setPage(current + 1)}>→</button>
        </div>
      )}
    </>
  );
}
