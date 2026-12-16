import { useRef, useState } from 'react';
import { Upload, FilePlus2 } from 'lucide-react';

interface UploadDropzoneProps {
  accept: string;
  acceptLabel: string;
  multiple?: boolean;
  onFilesSelected: (files: File[]) => void;
  onLoadSample?: () => void;
  loadingSample?: boolean;
  compact?: boolean;
}

export function UploadDropzone({
  accept,
  acceptLabel,
  multiple = false,
  onFilesSelected,
  onLoadSample,
  loadingSample = false,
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
        className={`group flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6366F1] ${
          compact ? 'px-6 py-9' : 'min-h-[340px] px-6 py-16 sm:min-h-[390px]'
        } ${
          isDragging
            ? 'border-[#6366F1] bg-[#6366F1]/12'
            : 'border-[#4D4D4D] bg-[#222222] hover:border-[#A5B4FC] hover:bg-[#262626]'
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
          className="mb-4 h-7 w-7 text-[#A3A3A3] transition-colors group-hover:text-[#A5B4FC]"
          strokeWidth={1.75}
          aria-hidden="true"
        />

        <p className="text-sm text-[#B3B3B3] sm:text-base">
          <span className="font-semibold text-white">Click to select a file</span> or drag and drop
        </p>

        <p className="mt-2.5 text-xs text-[#888888]">{acceptLabel}</p>
      </div>

      {onLoadSample && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A3A3A3]">
          <span>No file handy right now? Test immediately with a local sample PDF.</span>
          <button
            type="button"
            disabled={loadingSample}
            onClick={onLoadSample}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#3D3D3D] bg-[#222222] px-3 py-1.5 text-xs font-medium text-[#E5E5E5] transition-colors hover:border-[#A5B4FC] hover:text-white disabled:opacity-50"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-[#A5B4FC]" />
            <span>{loadingSample ? 'Creating sample PDF…' : 'Load Sample PDF'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
