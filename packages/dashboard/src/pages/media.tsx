import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import { useRef, useState } from "react";
import {
  NOT_A_PICTURE,
  PICTURE_ACCEPT,
  pictureApi,
  pictureFiles,
  uploadingLabel,
} from "../lib/images";
import { LIBRARY_PAGE_SIZE } from "../lib/library";
import { ApiProblem } from "../lib/settings-api";
import { PictureGrid } from "./picture-grid";

/** The Media page: every picture that was uploaded, and a way to add more. */
export function Media() {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [count, setCount] = useState(0);

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      // One at a time, in the order chosen. A refused file stops the rest, and the ones before it stay.
      for (const file of files) await pictureApi.upload(file);
    },
    onMutate: (files) => {
      setProblem(null);
      setCount(files.length);
    },
    onError: (error) =>
      setProblem(
        error instanceof ApiProblem
          ? error.message
          : "Something went wrong. Reload the page and try again.",
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["media"] }),
  });

  function choose(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    const pictures = pictureFiles(chosen);
    if (pictures.length < chosen.length) setProblem(NOT_A_PICTURE);
    if (pictures.length > 0) upload.mutate(pictures);
  }

  return (
    <div className="px-8 py-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl leading-8 font-semibold tracking-[-0.01em]">Media</h1>
        <button
          type="button"
          disabled={upload.isPending}
          onClick={() => input.current?.click()}
          className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[13px] font-medium text-on-accent hover:bg-accent-hover disabled:opacity-50"
        >
          <ImagePlus size={14} aria-hidden />
          Add pictures
        </button>
        <input
          ref={input}
          type="file"
          accept={PICTURE_ACCEPT}
          multiple
          hidden
          aria-label="Add pictures"
          onChange={(event) => {
            choose(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      <p className="mt-2 text-[13px] text-muted">
        Every picture you added to a post or a cover. Pictures are public once they are on your
        site.
      </p>

      {upload.isPending ? (
        <p role="status" className="mt-3 text-[13px] text-muted">
          {uploadingLabel(count)}
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="mt-3 text-xs text-danger-ink">
          {problem}
        </p>
      ) : null}

      <div className="mt-5">
        <PictureGrid
          pageSize={LIBRARY_PAGE_SIZE}
          emptyText="No pictures yet. Add one here, or put one in a post."
        />
      </div>
    </div>
  );
}
