import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';

interface UploadDropzoneProps {
  accept: string;
  acceptLabel: string;
  multiple?: boolean;
  onFilesSelected: (files: File[]) => void;
  compact?: boolean;
}

export function UploadDropzone({
  accept,
  acceptLabel,
  multiple = false,
  onFilesSelected,
  compact = false,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onFilesSelected(Array.from(fileList));
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`group flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ts-accent)] ${
          compact ? 'px-6 py-9' : 'min-h-[340px] px-6 py-16 sm:min-h-[390px]'
        } ${
          isDragging
            ? 'border-[var(--ts-accent)] bg-[var(--ts-accent-tint)]'
            : 'border-[var(--ts-border-strong)] bg-[var(--ts-bg-surface)] hover:border-[var(--ts-accent-soft)] hover:bg-[var(--ts-bg-surface-hover)]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
          aria-label="Select files to process"
        />

        <Upload
          className="mb-4 h-7 w-7 text-[var(--ts-text-muted)] transition-colors group-hover:text-[var(--ts-accent-soft)]"
          strokeWidth={1.75}
          aria-hidden="true"
        />

        <p className="text-sm text-[var(--ts-text-secondary)] sm:text-base">
          <span className="font-semibold text-[var(--ts-text-heading)]">Click to select a file</span> or drag and drop
        </p>

        <p className="mt-2.5 text-xs text-[var(--ts-text-faint)]">{acceptLabel}</p>
      </div>
    </div>
  );
}
