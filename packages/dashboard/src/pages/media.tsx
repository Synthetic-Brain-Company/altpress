import { Button, InlineError, Page, PageHeader } from "@altpress/ui";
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
    <Page>
      <PageHeader
        title="Media"
        description="Every picture you added to a post or a cover. Pictures are public once they are on your site."
        actions={
          <>
            <Button
              kind="primary"
              size="sm"
              icon={ImagePlus}
              disabled={upload.isPending}
              onClick={() => input.current?.click()}
            >
              Add pictures
            </Button>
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
          </>
        }
      />

      {upload.isPending ? (
        <p role="status" className="text-body-sm text-muted">
          {uploadingLabel(count)}
        </p>
      ) : null}
      {problem ? <InlineError>{problem}</InlineError> : null}

      <div className="mt-5">
        <PictureGrid
          pageSize={LIBRARY_PAGE_SIZE}
          emptyText="No pictures yet. Add one here, or put one in a post."
        />
      </div>
    </Page>
  );
}
