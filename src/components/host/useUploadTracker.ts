import { useRef, useState } from 'react';

/** Call when an upload starts, then call the result when it ends. Null: a save is running, so refuse the file. */
export type StartUpload = () => (() => void) | null;

export const FILE_REFUSED_MESSAGE =
  'Your workshop is saving. Choose the file again after the save.';

export function useUploadTracker() {
  // A ref too: the submit handler runs after async validation, with values from an older render
  const runningRef = useRef(0);
  const [isUploading, setIsUploading] = useState(false);
  const startUpload = () => {
    runningRef.current += 1;
    setIsUploading(true);
    return () => {
      runningRef.current -= 1;
      setIsUploading(runningRef.current > 0);
    };
  };
  return { isUploading, runningRef, startUpload };
}
