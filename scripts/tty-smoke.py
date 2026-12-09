#!/usr/bin/env python3
"""
TTY regression check for interactive prompts.

Runs packages/cli/tty-smoke-prompt.ts in a pseudo-terminal, presses Down and Enter,
and asserts that the first bytes the program writes after Enter are clack's
cursor-restore sequence (ESC[999D). Bun >= 1.4.0 writes a stray "\\r\\n" there,
which shifts every following redraw by one line and leaves duplicated lists on
screen. Usage: python3 scripts/tty-smoke.py [bun-binary]
"""
import os
import pty
import select
import struct
import sys
import termios
import fcntl
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUN = sys.argv[1] if len(sys.argv) > 1 else "bun"


def main() -> int:
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir(ROOT)
        os.environ["TERM"] = "xterm-256color"
        os.execvp(BUN, [BUN, "packages/cli/tty-smoke-prompt.ts"])
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", 24, 80, 0, 0))
    out = bytearray()

    def pump(seconds: float) -> None:
        end = time.time() + seconds
        while time.time() < end:
            ready, _, _ = select.select([fd], [], [], 0.05)
            if ready:
                try:
                    out.extend(os.read(fd, 65536))
                except OSError:
                    return

    pump(3)
    if not out:
        print("tty-smoke FAILED — prompt produced no output")
        return 1
    failures = []
    for key in (b"\x1b[B", b"\r", b"\r"):
        start = len(out)
        os.write(fd, key)
        pump(1)
        after = bytes(out[start:])
        if after and not after.startswith(b"\x1b[999D"):
            failures.append(f"after {key!r}: {after[:16]!r}")
    try:
        os.kill(pid, 9)
    except ProcessLookupError:
        pass

    if failures:
        print("tty-smoke FAILED — runtime writes output before clack's redraw:")
        for f in failures:
            print("  ", f)
        return 1
    print("tty-smoke ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
