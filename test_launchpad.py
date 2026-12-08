import unittest
from pathlib import Path

from launchpad import build_command


class BuildCommandTests(unittest.TestCase):
    def test_builds_argument_list_without_shell_parsing(self):
        command = build_command(
            r"C:\Emulators\My Emulator\emulator.exe",
            r"D:\Games\My Game.iso",
        )

        self.assertEqual(
            command,
            [
                str(Path(r"C:\Emulators\My Emulator\emulator.exe")),
                str(Path(r"D:\Games\My Game.iso")),
            ],
        )


if __name__ == "__main__":
    unittest.main()
