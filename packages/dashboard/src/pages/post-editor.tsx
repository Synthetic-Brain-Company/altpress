import { Alert, Button, Field, IconButton, Input, Pill, Skeleton } from "@altpress/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { type Editor, EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import {
  AlertCircle,
  ArrowLeft,
  Bold,
  CalendarClock,
  Check,
  Code,
  Heading2,
  Heading3,
  History,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader,
  type LucideIcon,
  Mail,
  Minus,
  Pencil,
  Quote,
  Redo2,
  RemoveFormatting,
  Search,
  Settings2,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalloutControls, TableControls } from "../components/block-controls";
import { LinkBar } from "../components/link-bar";
import { SlashMenu } from "../components/slash-menu";
import {
  AGENT_INSERT_META,
  AgentText,
  acceptAgentText,
  agentBlockPosition,
  countAgentBlocks,
  showFirstAgentBlock,
  showNeighbourAgentBlock,
} from "../lib/agent-text";
import { CALLOUT_TONES, Callout, type CalloutTone } from "../lib/callout-extension";
import {
  type Draft,
  defaultScheduleValue,
  editableContent,
  editorApi,
  factsPosition,
  type PostDetail,
  publishView,
  readScheduleValue,
  SAVE_DELAY_MS,
  type SaveState,
  sameDraft,
  saveLabel,
  scheduleLabel,
  toLocalInput,
} from "../lib/editor";
import { Picture } from "../lib/image-extension";
import {
  NOT_A_PICTURE,
  PICTURE_ACCEPT,
  pictureApi,
  pictureFiles,
  pictureNode,
  uploadingLabel,
} from "../lib/images";
import { originalDateLabel, postsApi } from "../lib/posts";
import { ApiProblem } from "../lib/settings-api";
import { type Block, filterBlocks, slashQuery } from "../lib/slash-menu";
import { countWords, wordStats } from "../lib/word-count";
import { AgentTextNote } from "./agent-text-note";
import { EditorPanel, type PanelTab } from "./editor-panel";
import { EmailPost } from "./email-post";
import { PostSettings } from "./post-settings";
import { PublishDrawer } from "./publish-drawer";
import { ResearchDrawer } from "./research-drawer";

const SAVE_ICONS: Record<SaveState, LucideIcon> = {
  saved: Check,
  unsaved: Pencil,
  saving: Loader,
  failed: AlertCircle,
};

/** An ISO time as the value of a `datetime-local` box, in the writer's own time zone. */
function toInputValue(iso: string): string {
  return toLocalInput(new Date(iso));
}

function problemText(error: unknown): string {
  return error instanceof ApiProblem
    ? error.message
    : "Something went wrong. Reload the page and try again.";
}

/** Where the "/" menu sits, and what was typed after the slash. */
interface SlashState {
  from: number;
  to: number;
  query: string;
  x: number;
  y: number;
}

/** The "/" menu is open while the cursor sits at the end of a line that holds only "/" and a name. */
function readSlash(current: Editor): SlashState | null {
  const { selection } = current.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if ($from.parent.type.name !== "paragraph") return null;
  const text = $from.parent.textContent;
  const query = slashQuery(text);
  if (query === null || $from.parentOffset !== text.length) return null;
  const at = current.view.coordsAtPos(selection.from);
  return {
    from: $from.start(),
    to: selection.from,
    query,
    x: Math.max(8, Math.min(at.left, window.innerWidth - 272)),
    y: at.bottom,
  };
}

/** The buttons that also show in the small menu over selected words. */
const BUBBLE_TOOLS = ["Bold", "Italic", "Underline", "Strikethrough", "Code", "Link"];

/** Loads one post, then hands it to the editor. The editor starts once, from this first copy. */
export function PostEditor({ id }: { id: string }) {
  const post = useQuery({ queryKey: ["post", id], queryFn: () => editorApi.get(id), gcTime: 0 });
  if (post.isError) {
    return (
      <div className="px-4 py-6 lg:px-8">
        <Alert kind="danger">
          {problemText(post.error)}{" "}
          <Link to="/posts" className="underline">
            Back to posts
          </Link>
        </Alert>
      </div>
    );
  }
  if (!post.data) {
    return (
      <div className="px-4 py-6 lg:px-8">
        <p role="status" className="sr-only">
          Loading the post…
        </p>
        <Skeleton rows={3} />
      </div>
    );
  }
  return <EditorBody key={id} post={post.data} />;
}

function EditorBody({ post }: { post: PostDetail }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState(post.title);
  // A draft's address follows its title, so each save can bring a new one (D-156).
  const [slug, setSlug] = useState(post.slug);
  const [subtitle, setSubtitle] = useState(post.subtitle);
  const [status, setStatus] = useState(post.status);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [problem, setProblem] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [scheduledAt, setScheduledAt] = useState(post.scheduledAt);
  const [scheduling, setScheduling] = useState(false);
  const [when, setWhen] = useState("");
  // How many pictures are on their way to the server, and the words of the selected picture.
  const [adding, setAdding] = useState(0);
  const [pictureAlt, setPictureAlt] = useState<string | null>(null);
  // The settings drawer. It keeps its own state, so it can be closed and opened again.
  // The side panel (D-165): open or shut, and the tab it shows. The button that opened it gets the
  // focus back when it closes.
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>("post");
  const panelOpener = useRef<HTMLElement | null>(null);
  const settingsButton = useRef<HTMLSpanElement>(null);
  // The publish drawer: where the post goes, who gets the email and when. The email fields live
  // here too, so the settings drawer shows what the publish drawer saved.
  const [publishOpen, setPublishOpen] = useState<"now" | "later" | null>(null);
  const publishButton = useRef<HTMLSpanElement>(null);
  // True after "Show it" in the drawer, so the next and previous buttons stay while the writer reads.
  const [reviewingAgent, setReviewingAgent] = useState(false);
  const [emailFields, setEmailFields] = useState({
    subject: post.emailSubject,
    preview: post.emailPreview,
  });
  // The research drawer: the writer adds a pack's confirmed facts to the text.
  const researchButton = useRef<HTMLSpanElement>(null);
  const cursorPlaced = useRef(false);
  // True while the text holds words that an agent wrote and no person has edited yet (D-126).
  const [agentBlocks, setAgentBlocks] = useState(0);
  // The review ends when no agent text is left, or when the drawer opens again.
  useEffect(() => {
    if (agentBlocks === 0 || publishOpen !== null) setReviewingAgent(false);
  }, [agentBlocks, publishOpen]);
  // Which of those parts holds the cursor, 0 when none does (D-135).
  const [agentPosition, setAgentPosition] = useState(0);
  // The box under the toolbar for the address of a link (Link button, or Ctrl K).
  const [linkOpen, setLinkOpen] = useState(false);
  // The "/" block menu: where it is, which block is marked, and a copy the key handler can read.
  const [slash, setSlash] = useState<SlashState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const slashRef = useRef<SlashState | null>(null);
  const slashIndexRef = useRef(0);
  const slashDismissed = useRef(false);
  const chooseBlockRef = useRef<(block: Block) => void>(() => {});
  const fileInput = useRef<HTMLInputElement>(null);
  const addPicturesRef = useRef<(files: File[], at?: number) => void>(() => {});

  function syncSlash(current: Editor) {
    const next = readSlash(current);
    // After Escape the menu stays shut until the line stops being a slash command.
    if (next === null) slashDismissed.current = false;
    const shown = next !== null && !slashDismissed.current ? next : null;
    if (shown?.query !== slashRef.current?.query) {
      slashIndexRef.current = 0;
      setSlashIndex(0);
    }
    slashRef.current = shown;
    setSlash(shown);
  }

  const editor = useEditor({
    extensions: [
      // A click on a link inside the editor must not leave the page. Links made by typing an
      // address and a space get https:// in front.
      StarterKit.configure({ link: { openOnClick: false, defaultProtocol: "https" } }),
      // Task lists, tables and callouts (D-160). A table cannot be dragged wider: its columns share
      // the width of the page, so it reads the same on the site and in an email.
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: false } }),
      Callout,
      Picture,
      AgentText,
      Placeholder.configure({ placeholder: "Start writing. Press / for blocks." }),
    ],
    content: editableContent(post.content),
    editorProps: {
      attributes: { class: "post-text", "aria-label": "Post text", role: "textbox" },
      handleKeyDown: (_view, event) => {
        const open = slashRef.current;
        if (open) {
          const blocks = filterBlocks(open.query);
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && blocks.length > 0) {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : blocks.length - 1;
            slashIndexRef.current = (slashIndexRef.current + step) % blocks.length;
            setSlashIndex(slashIndexRef.current);
            return true;
          }
          const block = blocks[slashIndexRef.current];
          if (event.key === "Enter" && block) {
            event.preventDefault();
            chooseBlockRef.current(block);
            return true;
          }
          if (event.key === "Escape") {
            slashDismissed.current = true;
            slashRef.current = null;
            setSlash(null);
            return true;
          }
        }
        if (
          (event.ctrlKey || event.metaKey) &&
          !event.shiftKey &&
          event.key.toLowerCase() === "k"
        ) {
          event.preventDefault();
          setLinkOpen(true);
          return true;
        }
        return false;
      },
      // A picture dropped or pasted into the text is uploaded and put where it landed. A file that
      // is not a picture is refused here, so the browser does not leave the page to open it.
      handleDrop: (view, event, _slice, moved) => {
        const files = event.dataTransfer?.files;
        if (moved || !files || files.length === 0) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        addPicturesRef.current(Array.from(files), at);
        return true;
      },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (!files || pictureFiles(files).length === 0) return false;
        event.preventDefault();
        addPicturesRef.current(Array.from(files));
        return true;
      },
    },
    onCreate: ({ editor: current }) => {
      setAgentBlocks(countAgentBlocks(current.schema, current.state.doc));
      setAgentPosition(
        agentBlockPosition(current.schema, current.state.doc, current.state.selection.from),
      );
    },
    onUpdate: ({ editor: current }) => {
      syncSlash(current);
      setAgentBlocks(countAgentBlocks(current.schema, current.state.doc));
      setAgentPosition(
        agentBlockPosition(current.schema, current.state.doc, current.state.selection.from),
      );
      changed();
    },
    // The writer has put the cursor in the text, so research facts go there and not at the end.
    onFocus: () => {
      cursorPlaced.current = true;
    },
    onSelectionUpdate: ({ editor: current }) => {
      syncSlash(current);
      setAgentPosition(
        agentBlockPosition(current.schema, current.state.doc, current.state.selection.from),
      );
      const selected = current.state.selection;
      const node =
        "node" in selected
          ? (selected.node as { type: { name: string }; attrs: { alt?: unknown } })
          : null;
      setPictureAlt(
        node?.type.name === "image" && typeof node.attrs.alt === "string" ? node.attrs.alt : null,
      );
    },
  });

  // Text that the editor does not know (a block type from an import or an agent) must never be
  // dropped by a save. Such a post opens read-only, and nothing is written back.
  const unsupported = useMemo(() => {
    if (!editor) return false;
    try {
      editor.schema.nodeFromJSON(editableContent(post.content)).check();
      return false;
    } catch {
      return true;
    }
  }, [editor, post.content]);
  useEffect(() => {
    if (unsupported) editor?.setEditable(false);
  }, [editor, unsupported]);

  const draftRef = useRef<Draft>({
    title: post.title,
    subtitle: post.subtitle,
    content: JSON.stringify(post.content),
  });
  const savedRef = useRef<Draft>({ ...draftRef.current });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<void> | null>(null);

  const flush = useCallback(async (): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    // One save at a time. A save that is running finishes first, then this one checks again.
    if (running.current) {
      await running.current;
    }
    const sending = draftRef.current;
    if (sameDraft(sending, savedRef.current)) {
      setSaveState("saved");
      return;
    }
    setSaveState("saving");
    const run = (async () => {
      try {
        const saved = await editorApi.save(post.id, sending);
        setSlug(saved.slug);
        savedRef.current = sending;
        setProblem(null);
        void queryClient.invalidateQueries({ queryKey: ["posts"] });
        // The writer kept typing while this saved: save again soon.
        if (sameDraft(draftRef.current, sending)) setSaveState("saved");
        else schedule();
      } catch (error) {
        setProblem(problemText(error));
        setSaveState("failed");
      }
    })();
    running.current = run;
    await run;
    running.current = null;
  }, [post.id, queryClient]);

  function schedule() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }

  function changed() {
    if (!editor) return;
    draftRef.current = { ...draftRef.current, content: JSON.stringify(editor.getJSON()) };
    setSaveState("unsaved");
    schedule();
  }

  function edit(field: "title" | "subtitle", value: string) {
    draftRef.current = { ...draftRef.current, [field]: value };
    if (field === "title") setTitle(value);
    else setSubtitle(value);
    setSaveState("unsaved");
    schedule();
  }

  // Save what is left when the writer leaves the page, and warn if a save has not finished.
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (!sameDraft(draftRef.current, savedRef.current)) event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (!sameDraft(draftRef.current, savedRef.current)) void flush();
    };
  }, [flush]);

  function acceptAgent() {
    const accepted = editor ? acceptAgentText(editor.state) : null;
    if (editor && accepted) editor.view.dispatch(accepted);
  }

  function showFirstAgent() {
    const shown = editor ? showFirstAgentBlock(editor.state) : null;
    if (editor && shown) {
      editor.view.dispatch(shown);
      editor.view.focus();
    }
  }

  // The email preview is built from the saved post, so the text is saved first.
  async function openEmailPreview() {
    await flush();
    if (!sameDraft(draftRef.current, savedRef.current)) {
      setProblem("The post could not be saved, so the preview would be out of date. Try again.");
      return;
    }
    void navigate({ to: "/posts/$id/email", params: { id: post.id } });
  }

  // Saves the text for the publish drawer. A sentence comes back when the post cannot go out yet.
  async function saveForPublish(): Promise<string | null> {
    if (adding > 0) return "A picture is still being added. Wait a moment, then try again.";
    await flush();
    return sameDraft(draftRef.current, savedRef.current)
      ? null
      : "The post could not be saved, so it was not published. Try again in a moment.";
  }

  // Saves the text first, then runs `work`. A post that could not be saved is never published.
  async function afterSaving(work: () => Promise<void>) {
    if (adding > 0) {
      setProblem("A picture is still being added. Wait a moment, then try again.");
      return;
    }
    setPublishing(true);
    setProblem(null);
    await flush();
    if (sameDraft(draftRef.current, savedRef.current)) {
      try {
        await work();
        void queryClient.invalidateQueries({ queryKey: ["posts"] });
      } catch (error) {
        setProblem(problemText(error));
      }
    }
    setPublishing(false);
    setScheduling(false);
  }

  const choice = readScheduleValue(when);

  function submitSchedule() {
    if (!choice.ok) {
      setProblem(choice.message);
      return;
    }
    void afterSaving(async () => {
      const result = await postsApi.schedule(post.id, choice.iso);
      setStatus(result.status);
      setScheduledAt(result.scheduledAt);
    });
  }

  function backToDraft() {
    void afterSaving(async () => {
      const result = await postsApi.unschedule(post.id);
      setStatus(result.status);
      setScheduledAt(null);
    });
  }

  function openScheduling() {
    setWhen(scheduledAt ? toInputValue(scheduledAt) : defaultScheduleValue());
    setProblem(null);
    setScheduling(true);
  }

  // Uploads the pictures one after another and puts each in the text. A refused file says why, and
  // the others go on. The text is saved by the usual autosave.
  async function addPictures(files: File[], at?: number) {
    if (!editor || unsupported) return;
    const pictures = pictureFiles(files);
    if (pictures.length < files.length) setProblem(NOT_A_PICTURE);
    else setProblem(null);
    let position = at ?? editor.state.selection.to;
    setAdding((count) => count + pictures.length);
    for (const file of pictures) {
      try {
        const saved = await pictureApi.upload(file);
        const place = Math.min(position, editor.state.doc.content.size);
        editor.chain().insertContentAt(place, pictureNode(saved)).run();
        selectPicture(saved.url);
        position = place + 1;
      } catch (error) {
        setProblem(problemText(error));
      }
      setAdding((count) => count - 1);
    }
  }
  addPicturesRef.current = (files, at) => void addPictures(files, at);

  // Selects the picture with this address, so its description box shows at once.
  function selectPicture(url: string) {
    if (!editor) return;
    let found: number | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (found === null && node.type.name === "image" && node.attrs.src === url) found = pos;
    });
    if (found !== null) editor.commands.setNodeSelection(found);
  }

  function describePicture(alt: string) {
    setPictureAlt(alt);
    editor?.commands.updateAttributes("image", { alt });
  }

  // The word count for the Post tab. It is worked out only while the panel is open.
  const words = useEditorState({
    editor,
    selector: ({ editor: current }) => (panelOpen ? countWords(current?.getText() ?? "") : 0),
  });

  // Which buttons are on, and whether undo and redo can do anything. Only a change in these
  // redraws the page, not every key the writer types.
  const on = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current?.isActive("bold") ?? false,
      italic: current?.isActive("italic") ?? false,
      underline: current?.isActive("underline") ?? false,
      strike: current?.isActive("strike") ?? false,
      code: current?.isActive("code") ?? false,
      link: current?.isActive("link") ?? false,
      h2: current?.isActive("heading", { level: 2 }) ?? false,
      h3: current?.isActive("heading", { level: 3 }) ?? false,
      bullets: current?.isActive("bulletList") ?? false,
      numbers: current?.isActive("orderedList") ?? false,
      quote: current?.isActive("blockquote") ?? false,
      inTable: current?.isActive("table") ?? false,
      callout: current?.isActive("callout")
        ? (CALLOUT_TONES.find((tone) => tone === current.getAttributes("callout").tone) ?? "note")
        : null,
      canUndo: current?.can().undo() ?? false,
      canRedo: current?.can().redo() ?? false,
    }),
  });

  // One button of the toolbar. The small menu over selected words draws the same buttons.
  function toolButton({ label, icon, active, disabled, run }: (typeof tools)[number]) {
    return (
      <IconButton
        key={label}
        label={label}
        icon={icon}
        pressed={active}
        disabled={disabled}
        // A click must not take focus from the text, or the selection is lost.
        onMouseDown={(event) => event.preventDefault()}
        onClick={run}
      />
    );
  }

  // Takes the typed "/name" out of the line and turns that line into the chosen block.
  function chooseBlock(block: Block) {
    const open = slashRef.current;
    if (!editor || !open) return;
    const chain = editor.chain().focus().deleteRange({ from: open.from, to: open.to });
    switch (block.id) {
      case "heading":
        chain.setNode("heading", { level: 2 });
        break;
      case "small-heading":
        chain.setNode("heading", { level: 3 });
        break;
      case "bullets":
        chain.toggleBulletList();
        break;
      case "numbers":
        chain.toggleOrderedList();
        break;
      case "quote":
        chain.toggleBlockquote();
        break;
      case "task-list":
        chain.toggleTaskList();
        break;
      case "table":
        chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true });
        break;
      case "callout":
        chain.wrapIn("callout", { tone: "note" });
        break;
      case "code-block":
        chain.toggleCodeBlock();
        break;
      case "divider":
        chain.setHorizontalRule();
        break;
      default:
        break;
    }
    chain.run();
    if (block.id === "picture") fileInput.current?.click();
    slashRef.current = null;
    setSlash(null);
  }
  chooseBlockRef.current = chooseBlock;

  const view = publishView(status);
  const SaveIcon = SAVE_ICONS[saveState];
  const tools: {
    label: string;
    icon: LucideIcon;
    active: boolean;
    disabled?: boolean;
    run: () => void;
  }[] = editor
    ? [
        {
          label: "Undo",
          icon: Undo2,
          active: false,
          disabled: !on.canUndo,
          run: () => editor.chain().focus().undo().run(),
        },
        {
          label: "Redo",
          icon: Redo2,
          active: false,
          disabled: !on.canRedo,
          run: () => editor.chain().focus().redo().run(),
        },
        {
          label: "Bold",
          icon: Bold,
          active: on.bold,
          run: () => editor.chain().focus().toggleBold().run(),
        },
        {
          label: "Italic",
          icon: Italic,
          active: on.italic,
          run: () => editor.chain().focus().toggleItalic().run(),
        },
        {
          label: "Underline",
          icon: UnderlineIcon,
          active: on.underline,
          run: () => editor.chain().focus().toggleUnderline().run(),
        },
        {
          label: "Strikethrough",
          icon: Strikethrough,
          active: on.strike,
          run: () => editor.chain().focus().toggleStrike().run(),
        },
        {
          label: "Code",
          icon: Code,
          active: on.code,
          run: () => editor.chain().focus().toggleCode().run(),
        },
        {
          label: "Link",
          icon: Link2,
          active: on.link,
          run: () => setLinkOpen(true),
        },
        {
          label: "Heading",
          icon: Heading2,
          active: on.h2,
          run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
        },
        {
          label: "Small heading",
          icon: Heading3,
          active: on.h3,
          run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
        },
        {
          label: "Bulleted list",
          icon: List,
          active: on.bullets,
          run: () => editor.chain().focus().toggleBulletList().run(),
        },
        {
          label: "Numbered list",
          icon: ListOrdered,
          active: on.numbers,
          run: () => editor.chain().focus().toggleOrderedList().run(),
        },
        {
          label: "Quote",
          icon: Quote,
          active: on.quote,
          run: () => editor.chain().focus().toggleBlockquote().run(),
        },
        {
          label: "Divider",
          icon: Minus,
          active: false,
          run: () => editor.chain().focus().setHorizontalRule().run(),
        },
        {
          label: "Clear formatting",
          icon: RemoveFormatting,
          active: false,
          run: () => editor.chain().focus().unsetAllMarks().clearNodes().run(),
        },
      ]
    : [];

  // A top bar button opens the panel on its tab, and closes the panel when that tab is showing.
  function togglePanel(tab: PanelTab, opener: HTMLElement | null) {
    const showing =
      panelOpen && (tab === "research" ? panelTab === "research" : panelTab !== "research");
    if (showing) {
      closePanel();
      return;
    }
    panelOpener.current = opener;
    setPanelTab(tab);
    setPanelOpen(true);
  }

  function closePanel() {
    setPanelOpen(false);
    panelOpener.current?.focus();
  }

  return (
    <div className="flex h-full">
      {/* The text scrolls in its own column, so the side panel beside it fills the page area
          without any window height (no vh units). */}
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-editor px-4 py-6 lg:px-8">
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <Link
                to="/posts"
                className="flex items-center gap-1 text-body-sm text-muted hover:text-ink"
              >
                <ArrowLeft size={14} aria-hidden />
                Posts
              </Link>
              <span className="flex-1" />
              {unsupported ? null : (
                <span
                  aria-live="polite"
                  className="flex items-center gap-1 text-caption text-muted"
                >
                  <SaveIcon size={12} aria-hidden />
                  {saveLabel(saveState)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {unsupported ? null : (
                <span ref={researchButton}>
                  <Button
                    size="sm"
                    icon={Search}
                    aria-expanded={panelOpen && panelTab === "research"}
                    onClick={() =>
                      togglePanel(
                        "research",
                        researchButton.current?.firstElementChild as HTMLElement | null,
                      )
                    }
                  >
                    Research
                  </Button>
                </span>
              )}
              {unsupported ? null : (
                <Button size="sm" icon={Mail} onClick={() => void openEmailPreview()}>
                  Email preview
                </Button>
              )}
              <span ref={settingsButton}>
                <Button
                  size="sm"
                  icon={Settings2}
                  aria-expanded={panelOpen && panelTab !== "research"}
                  onClick={() =>
                    togglePanel(
                      "post",
                      settingsButton.current?.firstElementChild as HTMLElement | null,
                    )
                  }
                >
                  Settings
                </Button>
              </span>
              <span className="flex-1" />
              {unsupported ? null : scheduling ? (
                <span className="flex shrink-0 items-center gap-2">
                  <Input
                    type="datetime-local"
                    aria-label="Publish at"
                    value={when}
                    onChange={(event) => setWhen(event.target.value)}
                  />
                  <Button
                    size="sm"
                    kind="primary"
                    disabled={publishing || !choice.ok}
                    onClick={submitSchedule}
                  >
                    {choice.ok ? `Schedule for ${choice.label}` : "Schedule"}
                  </Button>
                  <Button size="sm" disabled={publishing} onClick={() => setScheduling(false)}>
                    Cancel
                  </Button>
                </span>
              ) : view.kind === "publish" ? (
                <span className="flex gap-2">
                  <Button size="sm" onClick={() => setPublishOpen("later")}>
                    Schedule
                  </Button>
                  <span ref={publishButton}>
                    <Button
                      size="sm"
                      kind="primary"
                      aria-haspopup="dialog"
                      aria-expanded={publishOpen !== null}
                      onClick={() => setPublishOpen("now")}
                    >
                      {view.label}
                    </Button>
                  </span>
                </span>
              ) : view.kind === "scheduled" ? (
                <span className="flex items-center gap-2">
                  <Pill tone="indigo" icon={CalendarClock}>
                    {scheduledAt ? `Scheduled for ${scheduleLabel(scheduledAt)}` : "Scheduled"}
                  </Pill>
                  <Button size="sm" disabled={publishing} onClick={openScheduling}>
                    Change time
                  </Button>
                  <Button size="sm" disabled={publishing} onClick={backToDraft}>
                    Back to draft
                  </Button>
                </span>
              ) : (
                <span className="flex items-center gap-2">
                  <EmailPost postId={post.id} />
                  <Pill tone="success" icon={Check}>
                    Published
                  </Pill>
                </span>
              )}
            </div>
          </div>

          {post.status !== "published" && originalDateLabel(post.originalPublishedAt) ? (
            <p className="mt-3 flex items-center gap-1.5 text-caption text-muted">
              <History size={12} aria-hidden />
              Imported post. When it goes live, it keeps its old date:{" "}
              {originalDateLabel(post.originalPublishedAt)}.
            </p>
          ) : null}

          {unsupported ? (
            <p role="status" className="mt-3 text-body-sm text-muted">
              This post has content that the editor cannot show yet, so it is read-only. Nothing was
              changed.
            </p>
          ) : null}

          {problem ? (
            <div className="mt-3">
              <Alert
                kind="danger"
                actions={
                  saveState === "failed" ? (
                    <Button size="sm" onClick={() => void flush()}>
                      Try again
                    </Button>
                  ) : undefined
                }
              >
                {problem}
              </Alert>
            </div>
          ) : null}

          <input
            aria-label="Title"
            value={title}
            readOnly={unsupported}
            placeholder="Title"
            onChange={(event) => edit("title", event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                editor?.commands.focus();
              }
            }}
            className="mt-8 w-full bg-transparent text-editor-title text-ink placeholder:text-placeholder focus:outline-none"
          />
          <input
            aria-label="Subtitle"
            value={subtitle}
            readOnly={unsupported}
            placeholder="Add a subtitle"
            onChange={(event) => edit("subtitle", event.target.value)}
            className="mt-2 w-full bg-transparent text-heading-md text-muted placeholder:text-placeholder focus:outline-none"
          />

          <div
            role="toolbar"
            aria-label="Text formatting"
            className={`mt-6 flex-wrap gap-1 border-y border-subtle py-1.5 ${unsupported ? "hidden" : "flex"}`}
          >
            {tools.map(toolButton)}
            <IconButton
              label="Picture"
              icon={ImagePlus}
              onClick={() => fileInput.current?.click()}
            />
            <input
              ref={fileInput}
              type="file"
              accept={PICTURE_ACCEPT}
              multiple
              hidden
              aria-label="Choose pictures"
              onChange={(event) => {
                const chosen = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (chosen.length > 0) void addPictures(chosen);
              }}
            />
            {adding > 0 ? (
              <span role="status" className="ml-2 flex items-center gap-1 text-caption text-muted">
                <Loader size={12} aria-hidden />
                {uploadingLabel(adding)}
              </span>
            ) : null}
          </div>

          {linkOpen && editor && !unsupported ? (
            <LinkBar editor={editor} onClose={() => setLinkOpen(false)} />
          ) : null}
          {on.inTable && editor && !unsupported ? <TableControls editor={editor} /> : null}
          {on.callout && editor && !unsupported ? (
            <CalloutControls editor={editor} tone={on.callout satisfies CalloutTone} />
          ) : null}

          {pictureAlt !== null && !unsupported ? (
            <div className="mt-2">
              <Field
                label="Describe this picture for people who cannot see it"
                htmlFor="picture-alt"
                help="Leave this empty if the picture is only decoration."
              >
                <Input
                  id="picture-alt"
                  value={pictureAlt}
                  maxLength={500}
                  onChange={(event) => describePicture(event.target.value)}
                />
              </Field>
            </div>
          ) : null}

          {agentBlocks > 0 && !unsupported ? (
            <AgentTextNote
              blocks={agentBlocks}
              position={agentPosition}
              onShowFirst={showFirstAgent}
              onNext={() => {
                const moved = editor ? showNeighbourAgentBlock(editor.state, "next") : null;
                if (editor && moved) {
                  editor.view.dispatch(moved);
                  editor.view.focus();
                }
              }}
              onPrevious={() => {
                const moved = editor ? showNeighbourAgentBlock(editor.state, "previous") : null;
                if (editor && moved) {
                  editor.view.dispatch(moved);
                  editor.view.focus();
                }
              }}
              publishing={scheduling || reviewingAgent}
              onAccept={acceptAgent}
            />
          ) : null}

          {unsupported ? null : (
            <div className="mt-6">
              <EditorContent editor={editor} />
              {editor ? (
                <BubbleMenu
                  editor={editor}
                  role="toolbar"
                  aria-label="Selected text"
                  options={{ placement: "top" }}
                  className="flex gap-0.5 rounded-lg border border-subtle bg-raised p-1 shadow-2"
                >
                  {tools.filter((tool) => BUBBLE_TOOLS.includes(tool.label)).map(toolButton)}
                </BubbleMenu>
              ) : null}
              {slash ? (
                <SlashMenu
                  blocks={filterBlocks(slash.query)}
                  selected={slashIndex}
                  x={slash.x}
                  y={slash.y}
                  onChoose={chooseBlock}
                />
              ) : null}
            </div>
          )}

          <PublishDrawer
            post={{
              id: post.id,
              emailSubject: emailFields.subject,
              emailPreview: emailFields.preview,
            }}
            title={title}
            hasText={editor ? !editor.isEmpty : false}
            initialWhen={publishOpen === "later" ? "later" : "now"}
            open={publishOpen !== null}
            onClose={() => setPublishOpen(null)}
            save={saveForPublish}
            agentBlocks={agentBlocks}
            onShowAgent={() => {
              setPublishOpen(null);
              setReviewingAgent(true);
              showFirstAgent();
            }}
            onAcceptAgent={acceptAgent}
            onDone={(result, fields) => {
              setStatus(result.post.status);
              setScheduledAt(result.post.scheduledAt);
              setEmailFields(fields);
              void queryClient.invalidateQueries({ queryKey: ["posts"] });
              void queryClient.invalidateQueries({ queryKey: ["issues"] });
            }}
          />
        </div>
      </div>
      <EditorPanel
        open={panelOpen}
        tab={panelTab}
        onTab={setPanelTab}
        onClose={closePanel}
        stats={wordStats(words)}
      >
        <ResearchDrawer
          open={panelOpen && panelTab === "research"}
          onInsert={(nodes) => {
            if (!editor) return "end";
            const to = editor.state.selection.$to;
            const { position, at } = factsPosition({
              placed: cursorPlaced.current,
              to: to.pos,
              depth: to.depth,
              afterTopBlock: to.depth >= 1 ? to.after(1) : to.pos,
              docSize: editor.state.doc.content.size,
            });
            editor
              .chain()
              .setMeta(AGENT_INSERT_META, true)
              .insertContentAt(position, nodes)
              .scrollIntoView()
              .run();
            return at;
          }}
        />

        <PostSettings
          key={`${emailFields.subject}\u0000${emailFields.preview}`}
          post={{
            ...post,
            slug,
            emailSubject: emailFields.subject,
            emailPreview: emailFields.preview,
          }}
          status={status}
          title={title}
          open={panelOpen && panelTab !== "research"}
          view={panelTab === "seo" ? "seo" : "post"}
        />
      </EditorPanel>
    </div>
  );
}
