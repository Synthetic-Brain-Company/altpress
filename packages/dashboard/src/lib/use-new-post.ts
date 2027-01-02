import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { editorApi } from "./editor";

/** Starts a draft page and opens it in the editor. Used by "New page" on the Posts list. */
export function useNewPage() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: editorApi.createPage,
    onSuccess: (post) => navigate({ to: "/posts/$id", params: { id: post.id } }),
  });
}

/** Starts a draft and opens it in the editor. Used by "New post" and "Write a post". */
export function useNewPost() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: editorApi.create,
    onSuccess: (post) => navigate({ to: "/posts/$id", params: { id: post.id } }),
  });
}
