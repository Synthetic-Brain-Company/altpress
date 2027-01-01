import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader, X } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { authClient } from "../lib/auth-client";
import {
  canMakeCategories,
  categoriesApi,
  categoryToSend,
  categoryValue,
  cleanCategoryName,
  MAX_CATEGORY_LENGTH,
} from "../lib/categories";
import { NOT_A_PICTURE, PICTURE_ACCEPT, pictureApi, pictureFiles } from "../lib/images";
import {
  authorToSend,
  authorValue,
  cleanAddress,
  EMAIL_PREVIEW_HINT,
  EMAIL_SUBJECT_HINT,
  emailLengthHint,
  lengthHint,
  postSettingsApi,
  SEO_DESCRIPTION_HINT,
  SEO_TITLE_HINT,
  type SeoField,
  saveSeoField,
} from "../lib/post-settings";
import type { PostItem } from "../lib/posts";
import { ApiProblem } from "../lib/settings-api";
import { addTag, MAX_TAG_LENGTH, MAX_TAGS, removeTag, tagsApi, tagsLeft } from "../lib/tags";
import { PictureGrid } from "./picture-grid";

const BUTTON =
  "flex h-8 shrink-0 items-center whitespace-nowrap rounded-md border border-control bg-raised px-3 text-[13px] font-medium text-ink hover:bg-hover disabled:opacity-50";
const FIELD =
  "h-8 w-full rounded-md border border-control bg-raised px-2 text-[13px] text-ink disabled:opacity-50";

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * The post's settings in a drawer on the right: tags, cover picture and author. Each change is
 * saved at once, so the server's answer can undo a choice it refuses. It stays mounted while
 * closed, so what it holds is kept. More sections (categories, SEO) can be added below.
 */
export function PostSettings({
  post,
  status,
  title,
  open,
  onClose,
  returnFocus,
}: {
  post: Pick<
    PostItem,
    | "id"
    | "tags"
    | "category"
    | "cover"
    | "author"
    | "seoTitle"
    | "seoDescription"
    | "emailSubject"
    | "emailPreview"
    | "slug"
  >;
  /** The post's state now: a live post keeps its address. */
  status: PostItem["status"];
  /** The title as typed, shown as what the search title falls back to. */
  title: string;
  open: boolean;
  onClose: () => void;
  /** The button that opened the drawer. It gets the focus back on close. */
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const queryClient = useQueryClient();
  const [tagNames, setTagNames] = useState(post.tags.map((tag) => tag.name));
  const [tagText, setTagText] = useState("");
  const [cover, setCover] = useState(post.cover);
  const [author, setAuthor] = useState(post.author);
  const [category, setCategory] = useState(post.category);
  const [newCategory, setNewCategory] = useState("");
  // What is in the search boxes, and what the server last saved.
  const [seo, setSeo] = useState({
    seoTitle: post.seoTitle,
    seoDescription: post.seoDescription,
    emailSubject: post.emailSubject,
    emailPreview: post.emailPreview,
    slug: post.slug,
  });
  const savedSeo = useRef({ ...seo });
  // The server gives a draft an address from its title (D-156). Show it, unless the writer is
  // typing in the box.
  useEffect(() => {
    const before = savedSeo.current.slug;
    if (post.slug === before) return;
    savedSeo.current = { ...savedSeo.current, slug: post.slug };
    setSeo((now) => (now.slug === before ? { ...now, slug: post.slug } : now));
  }, [post.slug]);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [busy, setBusy] = useState<"tags" | "category" | "cover" | "author" | "seo" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);

  const team = useQuery({
    queryKey: ["authors"],
    queryFn: () => postSettingsApi.authors(),
    enabled: open,
  });
  const categoryList = useQuery({
    queryKey: ["categories"],
    queryFn: () => categoriesApi.list(),
    enabled: open,
  });
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => (await authClient().getSession()).data,
    enabled: open,
  });
  const mayMakeCategories = canMakeCategories(
    (session.data?.user as { role?: unknown } | undefined)?.role,
  );
  const suggestions = useQuery({
    queryKey: ["tags"],
    queryFn: () => tagsApi.list(),
    enabled: open,
  });

  // Focus goes into the drawer when it opens and back to its button when it closes.
  useEffect(() => {
    if (open) closeButton.current?.focus();
    else if (wasOpen.current) returnFocus.current?.focus();
    wasOpen.current = open;
  }, [open, returnFocus]);

  // Leaving a box saves it. Closing the drawer takes the focus out of the box first, so what was
  // typed is saved and not lost.
  const close = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  }, [onClose]);

  // Escape closes. Tab stays inside the drawer.
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  function done() {
    void queryClient.invalidateQueries({ queryKey: ["posts"] });
    setSaved(true);
  }

  async function changeTags(next: string[]) {
    const before = tagNames;
    setTagNames(next);
    setBusy("tags");
    setProblem(null);
    setSaved(false);
    try {
      const result = await tagsApi.save(post.id, next);
      setTagNames(result.tags.map((tag) => tag.name));
      void queryClient.invalidateQueries({ queryKey: ["tags"] });
      done();
    } catch (error) {
      setTagNames(before);
      setProblem(problemText(error));
    }
    setBusy(null);
  }

  function submitTag(value: string) {
    const result = addTag(tagNames, value);
    if ("problem" in result) {
      setProblem(result.problem);
      return;
    }
    setTagText("");
    if (result.tags.length !== tagNames.length) void changeTags(result.tags);
  }

  /** A new file to upload, the ID of a picture already in the library, or null to take it away. */
  async function changeCover(source: File | string | null) {
    setBusy("cover");
    setProblem(null);
    setSaved(false);
    try {
      if (source instanceof File && pictureFiles([source]).length === 0) {
        setProblem(NOT_A_PICTURE);
      } else {
        const id = source instanceof File ? (await pictureApi.upload(source)).id : source;
        // A new upload is now in the library.
        if (source instanceof File) void queryClient.invalidateQueries({ queryKey: ["media"] });
        const result = await postSettingsApi.saveCover(post.id, id);
        setCover(result.cover);
        setLibraryOpen(false);
        done();
      }
    } catch (error) {
      setProblem(problemText(error));
    }
    setBusy(null);
  }

  async function changeCategory(value: string) {
    const before = category;
    setCategory(categoryList.data?.data.find((item) => item.id === value) ?? null);
    setBusy("category");
    setProblem(null);
    setSaved(false);
    try {
      const result = await categoriesApi.save(post.id, categoryToSend(value));
      setCategory(result.category);
      done();
    } catch (error) {
      setCategory(before);
      setProblem(problemText(error));
    }
    setBusy(null);
  }

  async function addCategory() {
    const name = cleanCategoryName(newCategory);
    if (name === "") return;
    setBusy("category");
    setProblem(null);
    setSaved(false);
    try {
      const made = await categoriesApi.create(name);
      await queryClient.invalidateQueries({ queryKey: ["categories"] });
      const result = await categoriesApi.save(post.id, made.id);
      setCategory(result.category);
      setNewCategory("");
      done();
    } catch (error) {
      setProblem(problemText(error));
    }
    setBusy(null);
  }

  async function changeAuthor(value: string) {
    const before = author;
    const person = team.data?.data.find((item) => item.id === value) ?? null;
    setAuthor(person);
    setBusy("author");
    setProblem(null);
    setSaved(false);
    try {
      const result = await postSettingsApi.saveAuthor(post.id, authorToSend(value));
      setAuthor(result.author);
      done();
    } catch (error) {
      setAuthor(before);
      setProblem(problemText(error));
    }
    setBusy(null);
  }

  // Saved when the writer leaves the box, if the text changed. A refusal puts the old text back.
  async function saveSeo(field: SeoField) {
    const value = field === "slug" ? cleanAddress(seo[field]) : seo[field].trim();
    if (value !== seo[field]) setSeo((now) => ({ ...now, [field]: value }));
    if (value === savedSeo.current[field]) return;
    setBusy("seo");
    setProblem(null);
    setSaved(false);
    try {
      const result = await saveSeoField(post.id, field, value);
      savedSeo.current = {
        seoTitle: result.seoTitle,
        seoDescription: result.seoDescription,
        emailSubject: result.emailSubject,
        emailPreview: result.emailPreview,
        slug: result.slug,
      };
      setSeo({ ...savedSeo.current });
      done();
    } catch (error) {
      setSeo((now) => ({ ...now, [field]: savedSeo.current[field] }));
      setProblem(problemText(error));
    }
    setBusy(null);
  }

  if (!open) return null;
  const live = status === "published";
  const waiting = busy !== null;
  // The search boxes stay usable while one of them saves, so the focus is not lost on a click.
  const othersBusy = busy !== null && busy !== "seo";

  return (
    <>
      <div aria-hidden className="fixed inset-0 z-30 bg-black/20" onClick={close} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="post-settings-title"
        className="fixed top-0 right-0 z-40 flex h-full w-full max-w-sm flex-col overflow-y-auto border-l border-subtle bg-raised shadow-lg"
      >
        <div className="flex items-center gap-2 border-b border-subtle px-5 py-3">
          <h2 id="post-settings-title" className="flex-1 text-base font-semibold text-ink">
            Post settings
          </h2>
          <span role="status" className="text-xs text-muted">
            {waiting ? "Saving…" : saved ? "Saved" : ""}
          </span>
          <button
            ref={closeButton}
            type="button"
            aria-label="Close post settings"
            onClick={close}
            className="flex size-8 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="flex flex-col gap-6 px-5 py-4">
          {problem ? (
            <p role="alert" className="text-xs text-danger-ink">
              {problem}
            </p>
          ) : null}

          <section aria-labelledby="settings-address" className="flex flex-col gap-3">
            <h3 id="settings-address" className="text-[13px] font-semibold text-ink">
              Address
            </h3>

            <div>
              <div className="mt-1 flex items-center gap-1">
                <span aria-hidden className="text-[13px] text-muted">
                  /
                </span>
                <input
                  id="seo-address"
                  value={seo.slug}
                  disabled={othersBusy || live}
                  maxLength={60}
                  aria-labelledby="settings-address"
                  aria-describedby="seo-address-hint"
                  onChange={(event) => setSeo((now) => ({ ...now, slug: event.target.value }))}
                  onBlur={() => void saveSeo("slug")}
                  className={FIELD}
                />
              </div>
              <p id="seo-address-hint" className="mt-1 text-xs text-muted">
                {live
                  ? "A live post keeps its address so links to it keep working. Take the post down to change it."
                  : "It follows your title until you type your own. Lower case letters, numbers and dashes. It is fixed once the post is live."}
              </p>
            </div>
          </section>

          <section aria-labelledby="settings-organise" className="flex flex-col gap-3">
            <h3 id="settings-organise" className="text-[13px] font-semibold text-ink">
              Organise
            </h3>
            <div>
              <label htmlFor="post-tags" className="text-xs font-medium text-ink">
                Tags
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {tagNames.map((name) => (
                  <span
                    key={name}
                    className="inline-flex items-center gap-1 rounded-full border border-subtle bg-element py-0.5 pr-1 pl-2.5 text-xs text-ink"
                  >
                    {name}
                    <button
                      type="button"
                      aria-label={`Remove the tag ${name}`}
                      disabled={waiting}
                      onClick={() => void changeTags(removeTag(tagNames, name))}
                      className="flex size-5 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-ink disabled:opacity-50"
                    >
                      <X size={12} aria-hidden />
                    </button>
                  </span>
                ))}
              </div>
              <input
                id="post-tags"
                list="known-tags"
                value={tagText}
                maxLength={MAX_TAG_LENGTH + 1}
                disabled={waiting || tagNames.length >= MAX_TAGS}
                placeholder={tagNames.length >= MAX_TAGS ? "" : "Add a tag"}
                aria-describedby="post-tags-hint"
                onChange={(event) => {
                  const value = event.target.value;
                  // A comma ends the tag, as Enter does.
                  if (value.includes(",")) submitTag(value);
                  else setTagText(value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitTag(tagText);
                  }
                }}
                onBlur={() => {
                  if (tagText.trim() !== "") submitTag(tagText);
                }}
                className={`mt-2 ${FIELD}`}
              />
              <datalist id="known-tags">
                {(suggestions.data?.data ?? [])
                  .filter((tag) => !tagNames.includes(tag.name))
                  .map((tag) => (
                    <option key={tag.id} value={tag.name} />
                  ))}
              </datalist>
              <p id="post-tags-hint" className="mt-1 text-xs text-muted">
                {tagsLeft(tagNames.length)}
                {tagNames.length < MAX_TAGS ? " Press Enter or a comma to add one." : ""}
              </p>
            </div>

            <div>
              <label htmlFor="post-category" className="text-xs font-medium text-ink">
                Category
              </label>
              <select
                id="post-category"
                value={categoryValue(category)}
                disabled={waiting || categoryList.isPending}
                onChange={(event) => void changeCategory(event.target.value)}
                aria-describedby="post-category-hint"
                className={`mt-1 ${FIELD}`}
              >
                <option value="">No category</option>
                {(categoryList.data?.data ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
                {category && !categoryList.data?.data.some((item) => item.id === category.id) ? (
                  <option value={category.id}>{category.name}</option>
                ) : null}
              </select>
              {mayMakeCategories ? (
                <div className="mt-2 flex gap-2">
                  <input
                    id="new-category"
                    aria-label="New category name"
                    value={newCategory}
                    maxLength={MAX_CATEGORY_LENGTH + 1}
                    disabled={waiting}
                    placeholder="New category"
                    onChange={(event) => setNewCategory(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void addCategory();
                      }
                    }}
                    className={FIELD}
                  />
                  <button
                    type="button"
                    disabled={waiting || cleanCategoryName(newCategory) === ""}
                    onClick={() => void addCategory()}
                    className={BUTTON}
                  >
                    Add
                  </button>
                </div>
              ) : null}
              <p id="post-category-hint" className="mt-1 text-xs text-muted">
                {categoryList.isError
                  ? "The category list did not load. Close this and open it again."
                  : "One category for each post. It has its own page on your site."}
              </p>
            </div>
          </section>

          <section aria-labelledby="settings-details" className="flex flex-col gap-4">
            <h3 id="settings-details" className="text-[13px] font-semibold text-ink">
              Details
            </h3>

            <div>
              <p className="text-xs font-medium text-ink">Cover picture</p>
              {cover ? (
                <img
                  src={cover.url}
                  width={cover.width}
                  height={cover.height}
                  alt="The cover of this post"
                  className="mt-2 max-h-40 w-full rounded-md border border-subtle object-cover"
                />
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={waiting}
                  onClick={() => fileInput.current?.click()}
                  className={BUTTON}
                >
                  {busy === "cover" ? (
                    <Loader size={14} aria-hidden className="mr-1.5" />
                  ) : (
                    <ImagePlus size={14} aria-hidden className="mr-1.5" />
                  )}
                  {cover ? "Change picture" : "Choose a picture"}
                </button>
                <button
                  type="button"
                  disabled={waiting}
                  aria-expanded={libraryOpen}
                  onClick={() => setLibraryOpen((open) => !open)}
                  className={BUTTON}
                >
                  Your pictures
                </button>
                {cover ? (
                  <button
                    type="button"
                    disabled={waiting}
                    onClick={() => void changeCover(null)}
                    className={BUTTON}
                  >
                    Remove
                  </button>
                ) : null}
                <input
                  ref={fileInput}
                  type="file"
                  accept={PICTURE_ACCEPT}
                  hidden
                  aria-label="Choose a cover picture"
                  onChange={(event) => {
                    const chosen = event.target.files?.[0] ?? null;
                    event.target.value = "";
                    if (chosen) void changeCover(chosen);
                  }}
                />
              </div>
              {libraryOpen ? (
                <div className="mt-3 max-h-72 overflow-y-auto rounded-md border border-subtle p-2">
                  <PictureGrid
                    pageSize={12}
                    columns="grid-cols-3"
                    selectedId={cover?.id}
                    disabled={waiting}
                    onPick={(picture) => void changeCover(picture.id)}
                    emptyText="No pictures yet. Use Choose a picture to add one."
                  />
                </div>
              ) : null}
              <p className="mt-1 text-xs text-muted">Shown at the top of the post on your site.</p>
            </div>

            <div>
              <label htmlFor="post-author" className="text-xs font-medium text-ink">
                Author
              </label>
              <select
                id="post-author"
                value={authorValue(author)}
                disabled={waiting || team.isPending}
                onChange={(event) => void changeAuthor(event.target.value)}
                aria-describedby="post-author-hint"
                className={`mt-1 ${FIELD}`}
              >
                <option value="">No author shown</option>
                {(team.data?.data ?? []).map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
                {author && !team.data?.data.some((person) => person.id === author.id) ? (
                  <option value={author.id}>{author.name}</option>
                ) : null}
              </select>
              <p id="post-author-hint" className="mt-1 text-xs text-muted">
                {team.isError
                  ? "The team list did not load. Close this and open it again."
                  : "The name is shown with the date on your site."}
              </p>
            </div>
          </section>

          <section aria-labelledby="settings-email" className="flex flex-col gap-4">
            <h3 id="settings-email" className="text-[13px] font-semibold text-ink">
              Email
            </h3>

            <div>
              <label htmlFor="email-subject" className="text-xs font-medium text-ink">
                Subject line
              </label>
              <input
                id="email-subject"
                value={seo.emailSubject}
                disabled={othersBusy}
                maxLength={150}
                placeholder={title.trim() === "" ? "Uses the post title" : title}
                aria-describedby="email-subject-hint"
                onChange={(event) =>
                  setSeo((now) => ({ ...now, emailSubject: event.target.value }))
                }
                onBlur={() => void saveSeo("emailSubject")}
                className={`mt-1 ${FIELD}`}
              />
              <p id="email-subject-hint" className="mt-1 text-xs text-muted">
                {emailLengthHint(seo.emailSubject.length, EMAIL_SUBJECT_HINT)} Empty uses the post
                title.
              </p>
            </div>

            <div>
              <label htmlFor="email-preview" className="text-xs font-medium text-ink">
                Preview text
              </label>
              <input
                id="email-preview"
                value={seo.emailPreview}
                disabled={othersBusy}
                maxLength={200}
                placeholder="Uses the start of your text"
                aria-describedby="email-preview-hint"
                onChange={(event) =>
                  setSeo((now) => ({ ...now, emailPreview: event.target.value }))
                }
                onBlur={() => void saveSeo("emailPreview")}
                className={`mt-1 ${FIELD}`}
              />
              <p id="email-preview-hint" className="mt-1 text-xs text-muted">
                {emailLengthHint(seo.emailPreview.length, EMAIL_PREVIEW_HINT)} Empty uses the start
                of your text.
              </p>
            </div>
          </section>

          <section aria-labelledby="settings-seo" className="flex flex-col gap-4">
            <h3 id="settings-seo" className="text-[13px] font-semibold text-ink">
              SEO
            </h3>

            <div>
              <label htmlFor="seo-title" className="text-xs font-medium text-ink">
                Search title
              </label>
              <input
                id="seo-title"
                value={seo.seoTitle}
                disabled={othersBusy}
                maxLength={120}
                placeholder={title.trim() === "" ? "Uses the post title" : title}
                aria-describedby="seo-title-hint"
                onChange={(event) => setSeo((now) => ({ ...now, seoTitle: event.target.value }))}
                onBlur={() => void saveSeo("seoTitle")}
                className={`mt-1 ${FIELD}`}
              />
              <p id="seo-title-hint" className="mt-1 text-xs text-muted">
                {lengthHint(seo.seoTitle.length, SEO_TITLE_HINT)} Empty uses the post title.
              </p>
            </div>

            <div>
              <label htmlFor="seo-description" className="text-xs font-medium text-ink">
                Search description
              </label>
              <textarea
                id="seo-description"
                value={seo.seoDescription}
                disabled={othersBusy}
                maxLength={320}
                rows={3}
                placeholder="Uses the start of your text"
                aria-describedby="seo-description-hint"
                onChange={(event) =>
                  setSeo((now) => ({ ...now, seoDescription: event.target.value }))
                }
                onBlur={() => void saveSeo("seoDescription")}
                className="mt-1 w-full rounded-md border border-control bg-raised px-2 py-1.5 text-[13px] text-ink disabled:opacity-50"
              />
              <p id="seo-description-hint" className="mt-1 text-xs text-muted">
                {lengthHint(seo.seoDescription.length, SEO_DESCRIPTION_HINT)} Empty uses the start
                of your text.
              </p>
            </div>

            <p className="text-xs text-muted">
              {cover
                ? "Shared links show the cover picture."
                : "Add a cover picture to show a picture when this post is shared."}
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
