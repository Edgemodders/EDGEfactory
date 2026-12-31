// How an assistant's requests come to the open EDGEfactory. The MCP server (src/mcp-server.ts) is a program of its own,
// outside VS Code, so each window listens on a named pipe and says which in a small file under
// %LOCALAPPDATA%\EDGEfactory\windows, in the person's own user folder, with a token made new for the window. No network
// port is opened, and a request without the token is refused. One request a connection, a line of JSON each way.
// Both ends are here. No VS Code in here.
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";

/** The longest request, in letters: a pipeline of thousands of blocks is far below. */
const LONGEST = 4 * 1024 * 1024;

export const doorsFolder = (): string => path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "EDGEfactory", "windows");

interface Door {
  pipe: string;
  token: string;
  pid: number;
}

export type Answers = Record<string, (args: any) => unknown>;

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
};

/** The windows open now, by their files. One left by a window that crashed is of a process that is gone. */
function doors(folder: string): { file: string; door?: Door; gone: boolean }[] {
  let names: string[] = [];
  try {
    names = fs.readdirSync(folder).filter((f) => /^\d+-[0-9a-f]+\.json$/.test(f));
  } catch {
    return []; // none was ever open
  }
  return names.map((f) => {
    const file = path.join(folder, f);
    try {
      const door = JSON.parse(fs.readFileSync(file, "utf8")) as Door;
      const whole = typeof door.pipe === "string" && typeof door.token === "string";
      return { file, ...(whole ? { door } : {}), gone: !alive(Number(f.split("-")[0])) };
    } catch {
      return { file, gone: !alive(Number(f.split("-")[0])) };
    }
  });
}

/** Opens this window's door; what it gives closes it. */
export async function openDoor(answers: Answers, folder = doorsFolder()): Promise<() => void> {
  const token = crypto.randomBytes(32).toString("hex");
  const name = crypto.randomBytes(8).toString("hex");
  const pipe = process.platform === "win32" ? `\\\\.\\pipe\\edgefactory-${name}` : path.join(os.tmpdir(), `edgefactory-${name}.sock`);
  const right = Buffer.from(token);
  const server = net.createServer((socket) => {
    let text = "";
    socket.setEncoding("utf8");
    socket.on("error", () => undefined); // the asker is gone
    socket.on("data", (d: string) => {
      text += d;
      const end = text.indexOf("\n");
      if (end < 0) {
        if (text.length > LONGEST) socket.destroy();
        return;
      }
      socket.pause();
      void reply(text.slice(0, end)).then((a) => socket.end(`${JSON.stringify(a)}\n`));
    });
  });
  const reply = async (line: string): Promise<{ ok: boolean; result?: unknown; error?: string }> => {
    try {
      const { token: given, call, args } = JSON.parse(line) as { token?: unknown; call?: unknown; args?: unknown };
      const said = Buffer.from(String(given ?? ""));
      if (said.length !== right.length || !crypto.timingSafeEqual(said, right)) return { ok: false, error: "Not allowed" };
      const answer = typeof call === "string" && Object.prototype.hasOwnProperty.call(answers, call) ? answers[call] : undefined;
      if (!answer) return { ok: false, error: `This EDGEfactory does not know "${String(call)}". Update EDGEfactory, or connect the assistant again` };
      return { ok: true, result: await answer(args ?? {}) };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  };
  await new Promise<void>((done, no) => server.once("error", no).listen(pipe, done));
  server.on("error", () => undefined);

  fs.mkdirSync(folder, { recursive: true });
  for (const d of doors(folder)) if (d.gone) fs.rmSync(d.file, { force: true });
  const file = path.join(folder, `${process.pid}-${name}.json`);
  fs.writeFileSync(file, JSON.stringify({ pipe, token, pid: process.pid } satisfies Door), { mode: 0o600 });
  return () => {
    server.close();
    fs.rmSync(file, { force: true });
  };
}

function ask(door: Door, call: string, args: unknown, timeout: number): Promise<any> {
  return new Promise((done, no) => {
    const socket = net.connect(door.pipe);
    let text = "";
    const timer = setTimeout(() => socket.destroy(new Error(`EDGEfactory did not answer in ${Math.round(timeout / 1000)} s`)), timeout);
    socket.setEncoding("utf8");
    socket.on("connect", () => socket.write(`${JSON.stringify({ token: door.token, call, args })}\n`));
    socket.on("data", (d: string) => (text += d));
    socket.on("error", no);
    socket.on("close", () => {
      clearTimeout(timer);
      try {
        const a = JSON.parse(text);
        if (a.ok) done(a.result);
        else no(new Error(a.error));
      } catch {
        no(new Error("EDGEfactory closed before it answered"));
      }
    });
  });
}

/** What a window says of itself: when it was last in front, and the pipelines open in it. */
export interface Hello {
  used: number;
  open: { name: string; file: string }[];
}

export const NOT_OPEN = "EDGEfactory is not open. Ask the person to open VS Code (or EDGEkit) with EDGEfactory in it, then try again. The pipelines are read and changed there, so that the person sees it and can undo it";

/** Asks the window that has the pipeline open, else the one last in front. */
export async function askWindow(call: string, args: { pipeline?: string }, timeout = 60_000, folder = doorsFolder()): Promise<any> {
  const open = doors(folder).filter((d) => d.door && !d.gone).map((d) => d.door!);
  const said = await Promise.all(open.map(async (door) => ({ door, hello: (await ask(door, "hello", {}, 5000).catch(() => undefined)) as Hello | undefined })));
  const here = said.filter((s): s is { door: Door; hello: Hello } => !!s.hello).sort((a, b) => b.hello.used - a.hello.used);
  if (!here.length) throw new Error(NOT_OPEN);
  const has = args.pipeline === undefined ? undefined : here.find((h) => h.hello.open.some((o) => isNamed(o, args.pipeline!)));
  return ask((has ?? here[0]).door, call, args, timeout);
}

/** Whether a pipeline is the one meant, by its name or its file. */
export function isNamed(p: { name: string; file: string }, said: string): boolean {
  const s = said.trim().toLowerCase();
  return p.name.toLowerCase() === s || p.file.toLowerCase() === s.replace(/\//g, path.sep);
}
