import { SetupError } from "./setup.ts";

export interface Flags {
  dryRun: boolean;
  version?: string;
  /** Copy the app from this local folder instead of downloading a release. */
  from?: string;
  dir: string;
}

export function parseFlags(args: string[]): Flags {
  const flags: Flags = { dryRun: false, dir: "." };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--dry-run") flags.dryRun = true;
    else if (arg === "--version") flags.version = args[++index];
    else if (arg === "--from") flags.from = args[++index] ?? "";
    else if (arg && !arg.startsWith("-")) flags.dir = arg;
    else
      throw new SetupError(
        `Unknown option "${arg}". Use --dry-run, --version <number>, --from <folder>, or a folder name.`,
      );
  }
  if (flags.from !== undefined && (!flags.from || flags.from.startsWith("-")))
    throw new SetupError("--from needs a folder name, for example --from ../altpress.");
  if (flags.from !== undefined && flags.version !== undefined)
    throw new SetupError("Use --from or --version, not both.");
  return flags;
}
