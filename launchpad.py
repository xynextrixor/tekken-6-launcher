import json
import os
import subprocess
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk


APP_NAME = "ISO Launchpad"
BACKGROUND = "#10121b"
SURFACE = "#191c29"
SURFACE_LIGHT = "#222638"
TEXT = "#f4f5fb"
MUTED = "#9ba3b9"
ACCENT = "#9a7bff"
ACCENT_HOVER = "#ad95ff"


def settings_path():
    app_data = os.environ.get("APPDATA")
    base = Path(app_data) if app_data else Path.home() / ".config"
    return base / "ISO Launchpad" / "settings.json"


def build_command(emulator_path, iso_path):
    return [str(Path(emulator_path)), str(Path(iso_path))]


class Launchpad:
    def __init__(self, root):
        self.root = root
        self.root.title(APP_NAME)
        self.root.configure(bg=BACKGROUND)
        self.root.geometry("860x610")
        self.root.minsize(720, 540)

        settings = self.load_settings()
        self.iso_path = tk.StringVar(value=self.find_default_iso())
        self.emulator_path = tk.StringVar(value=settings.get("emulator_path", ""))
        self.status_text = tk.StringVar(value="READY WHEN YOU ARE")

        self.setup_styles()
        self.build_ui()
        self.update_game_info()

    def load_settings(self):
        path = settings_path()
        if not path.exists():
            return {}
        try:
            with path.open("r", encoding="utf-8") as settings_file:
                data = json.load(settings_file)
        except (OSError, json.JSONDecodeError) as error:
            messagebox.showwarning(
                APP_NAME,
                "Could not read saved settings. You can choose your emulator again.\n\n"
                + str(error),
            )
            return {}
        return data if isinstance(data, dict) else {}

    def save_settings(self):
        path = settings_path()
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("w", encoding="utf-8") as settings_file:
                json.dump({"emulator_path": self.emulator_path.get()}, settings_file, indent=2)
        except OSError as error:
            messagebox.showerror(APP_NAME, "Could not save settings.\n\n" + str(error))

    def find_default_iso(self):
        candidates = sorted(Path(__file__).resolve().parent.glob("*.iso"))
        return str(candidates[0]) if len(candidates) == 1 else ""

    def setup_styles(self):
        style = ttk.Style()
        style.theme_use("clam")
        style.configure(
            "TEntry",
            fieldbackground=SURFACE_LIGHT,
            foreground=TEXT,
            insertcolor=TEXT,
            bordercolor=SURFACE_LIGHT,
            lightcolor=SURFACE_LIGHT,
            darkcolor=SURFACE_LIGHT,
            padding=10,
        )
        style.configure(
            "Browse.TButton",
            background=SURFACE_LIGHT,
            foreground=TEXT,
            borderwidth=0,
            padding=(14, 10),
            font=("Segoe UI", 9, "bold"),
        )
        style.map("Browse.TButton", background=[("active", "#30364c")])

    def build_ui(self):
        self.root.grid_columnconfigure(0, weight=1)
        self.root.grid_rowconfigure(0, weight=1)

        page = tk.Frame(self.root, bg=BACKGROUND, padx=54, pady=38)
        page.grid(row=0, column=0, sticky="nsew")
        page.grid_columnconfigure(0, weight=1)

        header = tk.Frame(page, bg=BACKGROUND)
        header.grid(row=0, column=0, sticky="ew", pady=(0, 30))
        tk.Label(
            header,
            text="ISO  /  LAUNCHPAD",
            bg=BACKGROUND,
            fg=ACCENT,
            font=("Segoe UI", 10, "bold"),
        ).pack(anchor="w")
        tk.Label(
            header,
            text="Your game. One click away.",
            bg=BACKGROUND,
            fg=TEXT,
            font=("Segoe UI", 25, "bold"),
        ).pack(anchor="w", pady=(8, 3))
        tk.Label(
            header,
            text="A simple local launcher for your own ISO files and emulator.",
            bg=BACKGROUND,
            fg=MUTED,
            font=("Segoe UI", 10),
        ).pack(anchor="w")

        card = tk.Frame(page, bg=SURFACE, padx=25, pady=24)
        card.grid(row=1, column=0, sticky="ew")
        card.grid_columnconfigure(1, weight=1)

        badge = tk.Frame(card, bg="#30284f", width=104, height=116)
        badge.grid(row=0, column=0, rowspan=3, sticky="nsw", padx=(0, 22))
        badge.grid_propagate(False)
        tk.Label(
            badge,
            text="ISO",
            bg="#30284f",
            fg="#d8cdff",
            font=("Segoe UI", 24, "bold"),
        ).place(relx=0.5, rely=0.44, anchor="center")
        tk.Label(
            badge,
            text="DISC IMAGE",
            bg="#30284f",
            fg="#b7a8ef",
            font=("Segoe UI", 7, "bold"),
        ).place(relx=0.5, rely=0.76, anchor="center")

        tk.Label(
            card,
            text="SELECTED GAME IMAGE",
            bg=SURFACE,
            fg=MUTED,
            font=("Segoe UI", 8, "bold"),
        ).grid(row=0, column=1, sticky="w")
        self.game_name = tk.Label(
            card,
            text="No ISO selected",
            bg=SURFACE,
            fg=TEXT,
            font=("Segoe UI", 14, "bold"),
            anchor="w",
        )
        self.game_name.grid(row=1, column=1, sticky="ew", pady=(7, 3))
        self.game_details = tk.Label(
            card,
            text="Choose an ISO file to get started",
            bg=SURFACE,
            fg=MUTED,
            font=("Segoe UI", 9),
            anchor="w",
        )
        self.game_details.grid(row=2, column=1, sticky="ew")

        iso_row = tk.Frame(page, bg=BACKGROUND)
        iso_row.grid(row=2, column=0, sticky="ew", pady=(24, 18))
        iso_row.grid_columnconfigure(0, weight=1)
        tk.Label(
            iso_row,
            text="GAME IMAGE",
            bg=BACKGROUND,
            fg=MUTED,
            font=("Segoe UI", 8, "bold"),
        ).grid(row=0, column=0, columnspan=2, sticky="w", pady=(0, 8))
        self.iso_entry = ttk.Entry(iso_row, textvariable=self.iso_path)
        self.iso_entry.grid(row=1, column=0, sticky="ew", padx=(0, 10))
        ttk.Button(iso_row, text="Browse", style="Browse.TButton", command=self.choose_iso).grid(
            row=1, column=1
        )

        emulator_row = tk.Frame(page, bg=BACKGROUND)
        emulator_row.grid(row=3, column=0, sticky="ew")
        emulator_row.grid_columnconfigure(0, weight=1)
        tk.Label(
            emulator_row,
            text="EMULATOR APPLICATION",
            bg=BACKGROUND,
            fg=MUTED,
            font=("Segoe UI", 8, "bold"),
        ).grid(row=0, column=0, columnspan=2, sticky="w", pady=(0, 8))
        self.emulator_entry = ttk.Entry(emulator_row, textvariable=self.emulator_path)
        self.emulator_entry.grid(row=1, column=0, sticky="ew", padx=(0, 10))
        ttk.Button(
            emulator_row, text="Browse", style="Browse.TButton", command=self.choose_emulator
        ).grid(row=1, column=1)
        tk.Label(
            page,
            text="Select the emulator's .exe file. ISO Launchpad does not include games or emulators.",
            bg=BACKGROUND,
            fg=MUTED,
            font=("Segoe UI", 8),
        ).grid(row=4, column=0, sticky="w", pady=(9, 0))

        footer = tk.Frame(page, bg=BACKGROUND)
        footer.grid(row=5, column=0, sticky="ew", pady=(32, 0))
        footer.grid_columnconfigure(0, weight=1)
        tk.Label(
            footer,
            textvariable=self.status_text,
            bg=BACKGROUND,
            fg="#78d8b0",
            font=("Segoe UI", 8, "bold"),
        ).grid(row=0, column=0, sticky="w")
        self.launch_button = tk.Button(
            footer,
            text="LAUNCH GAME   →",
            command=self.launch_game,
            bg=ACCENT,
            fg="#ffffff",
            activebackground=ACCENT_HOVER,
            activeforeground="#ffffff",
            relief="flat",
            borderwidth=0,
            cursor="hand2",
            padx=24,
            pady=13,
            font=("Segoe UI", 9, "bold"),
        )
        self.launch_button.grid(row=0, column=1, sticky="e")

    def update_game_info(self):
        path = Path(self.iso_path.get().strip())
        if not self.iso_path.get().strip():
            self.game_name.configure(text="No ISO selected")
            self.game_details.configure(text="Choose an ISO file to get started")
            return
        self.game_name.configure(text=path.name)
        if path.is_file():
            size_mb = path.stat().st_size / (1024 * 1024)
            self.game_details.configure(text="ISO image  ·  {:.1f} MB".format(size_mb))
        else:
            self.game_details.configure(text="File not found — check the selected path")

    def choose_iso(self):
        selected = filedialog.askopenfilename(
            title="Choose a game ISO",
            filetypes=[("ISO images", "*.iso"), ("All files", "*.*")],
        )
        if selected:
            self.iso_path.set(selected)
            self.update_game_info()

    def choose_emulator(self):
        selected = filedialog.askopenfilename(
            title="Choose an emulator application",
            filetypes=[("Applications", "*.exe"), ("All files", "*.*")],
        )
        if selected:
            self.emulator_path.set(selected)
            self.save_settings()

    def launch_game(self):
        iso = Path(self.iso_path.get().strip())
        emulator = Path(self.emulator_path.get().strip())
        if not iso.is_file():
            messagebox.showerror(APP_NAME, "Choose an existing ISO file before launching.")
            return
        if not emulator.is_file():
            messagebox.showerror(APP_NAME, "Choose an existing emulator application (.exe).")
            return
        try:
            subprocess.Popen(build_command(emulator, iso))
        except OSError as error:
            messagebox.showerror(APP_NAME, "Could not start the emulator.\n\n" + str(error))
            return
        self.save_settings()
        self.status_text.set("EMULATOR STARTED")


if __name__ == "__main__":
    root = tk.Tk()
    Launchpad(root)
    root.mainloop()
