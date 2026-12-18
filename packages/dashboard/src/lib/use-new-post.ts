import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { editorApi } from "./editor";

/** Starts a draft and opens it in the editor. Used by "New post" and "Write a post". */
export function useNewPost() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: editorApi.create,
    onSuccess: (post) => navigate({ to: "/posts/$id", params: { id: post.id } }),
  });
}
