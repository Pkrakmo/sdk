# Proton Drive CLI

Command-line interface for **Proton Drive**. Use it to script backups, uploads, downloads, and sharing workflows against your cloud Drive, with machine-readable output for automation.

The CLI is built with [Bun](https://bun.sh) and uses the Drive SDK under the hood integrating all required dependencies (such as HTTP client, crypto library, caching, etc.).

## Requirements

- [Bun](https://bun.sh) 1.3.14 or newer (for development builds from this repository)
- A Proton account and browser access for sign-in
- A secret store provided by your OS:
    - Windows: Windows Credential Manager
    - macOS: Keychain Services
    - Linux: libsecret (e.g., GNOME Keyring, KWallet), or `pass` on headless systems

## Download the CLI

Download the latest release from [proton.me/download/drive/cli](https://proton.me/download/drive/cli/index.html).

## Install and build (from source)

From the `cli` directory:

```bash
bun install
bun run build
```

This produces a standalone executable at **`release/proton-drive`** with embedded Bun. Add that directory to your `PATH`, or invoke it with a full path.

### Application identification (`x-pm-appversion`)

Every application using the Proton Drive service must set the `x-pm-appversion` header. See [top-level README](../README.md#operational-requirements) for more details.

Running `bun run build` embeds a value `external-drive-sdkclijs` by default. If you fork the CLI, customize this value by setting the `CLI_APP_VERSION_NAME` environment variable when you build.

Official release builds use `cli-drive`. Unmodified CLI repackaged for a distribution may use `cli-drive-<distro>`. Do not use this identifier for any other purpose.

## Authentication

Sign-in uses the browser (no password on the command line):

```bash
./release/proton-drive auth login
```

After a successful login, the CLI stores the session in the **OS secret store** (see [Where data is stored](#where-data-is-stored)). Log out with `auth logout`.

### Headless Linux servers

By default, Linux credentials use the Secret Service/libsecret backend, which usually requires a desktop secret service such as GNOME Keyring or KWallet. On headless servers, you can use the standard Unix password store (`pass`) instead:

```bash
PROTON_DRIVE_CLI_SECRET_BACKEND=pass ./release/proton-drive auth login
PROTON_DRIVE_CLI_SECRET_BACKEND=pass ./release/proton-drive filesystem list /my-files
```

The `pass` store must already be installed and initialized with `pass init <gpg-key-id>`. Scripts, cron jobs, and systemd units must set the same `PROTON_DRIVE_CLI_SECRET_BACKEND=pass` environment variable so they read the same stored session.

## Usage

**Interactive shell** (no arguments):

```bash
./release/proton-drive
```

**One-shot commands** (good for scripts):

```bash
./release/proton-drive filesystem list /my-files
./release/proton-drive filesystem upload ./local-folder /my-files/parent
./release/proton-drive sharing status /my-files/shared-folder
```

**Discover commands and their usage:**

```bash
./release/proton-drive help
./release/proton-drive filesystem upload --help
```

**Version:** (to verify the CLI and SDK versions)

```bash
./release/proton-drive version
```

**Automation-friendly output**: pass **`--json`** (`-j`) for structured results.

**Verbose output**: Use **`--verbose`** (`-v`) for logs directly in the console. Log level is configured separately, see [Environment variables](#environment-variables)).

## CLI behavior examples

### Help and version

Print the full command list:

```bash
./release/proton-drive help
./release/proton-drive --help
./release/proton-drive -h
```

Print command-specific help, including required arguments, command options, and path examples:

```bash
./release/proton-drive filesystem upload --help
./release/proton-drive sharing invite -h
```

Print the CLI and SDK versions:

```bash
./release/proton-drive version
./release/proton-drive --version
```

### Command shortcuts

The `filesystem` group can be shortened to `fs`:

```bash
./release/proton-drive fs list /my-files
./release/proton-drive fs upload ./backup /my-files/backups
```

Group and command names can also be abbreviated when the abbreviation matches only one command:

```bash
./release/proton-drive file list /my-files
./release/proton-drive sharing stat /my-files/shared-folder
```

If an abbreviation is unknown or ambiguous, the CLI prints the command list and exits with an error.

### Interactive shell

Running the executable without arguments starts an interactive prompt and reuses the same authenticated SDK session for each command:

```bash
./release/proton-drive
proton-drive> filesystem list /
proton-drive> filesystem list /my-files
proton-drive> filesystem info "/my-files/Project Plan.pdf"
proton-drive> quit
```

Use `exit` or `quit` to leave the shell. Empty lines are ignored.

Interactive commands support double quotes for arguments with spaces:

```bash
proton-drive> filesystem create-folder /my-files "Quarterly Reports"
proton-drive> filesystem upload "./local folder" "/my-files/Quarterly Reports"
```

Inside double quotes, escape a literal quote or backslash with `\"` or `\\`.

### Remote paths

Remote paths always use POSIX-style `/` separators, even on Windows. List `/` to see the supported top-level sections:

```bash
./release/proton-drive filesystem list /
```

Common roots include:

```text
/my-files
/devices
/shared-by-me
/shared-with-me
/trash
/albums
/photos
/photos-shared-by-me
/photos-shared-with-me
/photos-trash
```

Examples:

```bash
./release/proton-drive filesystem list /my-files
./release/proton-drive filesystem list /shared-with-me
./release/proton-drive filesystem list /trash
./release/proton-drive filesystem info /photos/IMG_0001.jpg
./release/proton-drive filesystem info /albums/Vacation
```

If a remote item name contains a slash, escape it as `\/`:

```bash
./release/proton-drive filesystem info "/my-files/Invoices/ACME \/ Contoso.pdf"
```

When a node name cannot be decrypted, or when names conflict, use the node UID in the path instead of the display name:

```bash
./release/proton-drive filesystem info "/my-files/NODE-UID"
./release/proton-drive filesystem list "/shared-with-me/NODE-UID"
```

### Output formats

By default, list commands print human-readable rows:

```bash
./release/proton-drive filesystem list /my-files
```

Use JSON for scripts:

```bash
./release/proton-drive filesystem list /my-files --json
./release/proton-drive filesystem info /my-files/report.pdf -j
```

Iterable results are written as a JSON array, so they can be piped into tools such as `jq`:

```bash
./release/proton-drive filesystem list /my-files --json | jq '.[].uid'
```

Enable console logs for troubleshooting:

```bash
PROTON_DRIVE_LOG_LEVEL=INFO ./release/proton-drive filesystem list /my-files --verbose
```

### Authentication errors

Commands that access Drive data require a stored login session. If no session is available, the CLI exits with:

```text
You need to login first
```

Sign in and rerun the command:

```bash
./release/proton-drive auth login
./release/proton-drive filesystem list /my-files
```

## Thumbnails

On upload, the CLI generates WebP thumbnails for common image types (JPEG, PNG, GIF, BMP, TIFF, WebP) using [Bun's built-in image API](https://bun.com/docs/runtime/image) (requires Bun 1.3.14+). Use **`--skip-thumbnails`** (**`-t`**) on `filesystem upload` when you do not need previews or your system doesn't support Bun's image API.

## Environment variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `PROTON_DRIVE_CACHE_DIR` | If set, **cache**, **app data**, and **logs** all use this single directory (portable installs, explicit data root). | Unset — OS-specific paths below |
| `PROTON_DRIVE_CLI_SECRET_BACKEND` | Secret backend for CLI credentials. Use `native` for the OS secret store or `pass` for the Unix password store. | `native` |
| `PROTON_DRIVE_LOG_LEVEL` | Minimum log level written by the telemetry stack: `DEBUG`, `INFO`, `WARNING`, `ERROR`. | `DEBUG` |

## Where data is stored

Unless `PROTON_DRIVE_CACHE_DIR` is set:

| Purpose | macOS | Windows | Linux / Unix |
|---------|--------|---------|----------------|
| **Cache** (`cache-crypto.sqlite`, `cache-entities.sqlite`) | `~/Library/Caches/proton-drive-cli` | `%LOCALAPPDATA%\proton-drive-cli\Cache` | `$XDG_CACHE_HOME/proton-drive-cli` or `~/.cache/proton-drive-cli` |
| **App data** (`clientUid.json`, `config.json`, `events.json`) | `~/Library/Application Support/proton-drive-cli` | `%LOCALAPPDATA%\proton-drive-cli\Data` | `$XDG_DATA_HOME/proton-drive-cli` or `~/.local/share/proton-drive-cli` |
| **Logs** (`proton-drive.log`) | `~/Library/Logs/proton-drive-cli` | `%LOCALAPPDATA%\proton-drive-cli\Logs` | `$XDG_STATE_HOME/proton-drive-cli` or `~/.local/state/proton-drive-cli` |

**Credentials** are stored in the OS secret store (see [Requirements](#requirements)) under the service `ch.proton.drive/drive-sdk-cli`. When `PROTON_DRIVE_CLI_SECRET_BACKEND=pass` is set, credentials are stored under `ch.proton.drive/drive-sdk-cli/auth-session` in `pass`.

To reset local state for troubleshooting, stop the CLI, then remove the relevant directories (or the single override directory).
