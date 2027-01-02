import { Upload } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClass } from "./button";

/**
 * A button that opens the file picker. The real file input is hidden, and the label is drawn as a
 * secondary button, so it looks like every other button and works with the keyboard. It gives back
 * the chosen file and then clears the input, so the same file can be chosen twice.
 */
export function FileButton({
  id,
  accept,
  onFile,
  children,
}: {
  id: string;
  accept: string;
  onFile: (file: File | undefined) => void;
  children: ReactNode;
}) {
  return (
    <>
      <input
        id={id}
        type="file"
        accept={accept}
        className="peer sr-only"
        onChange={(event) => {
          onFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
      <label
        htmlFor={id}
        className={`${buttonClass({ size: "sm" })} cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent`}
      >
        <Upload size={16} aria-hidden />
        {children}
      </label>
    </>
  );
}
