# Forever Addons

Desktop app for browsing CurseForge and installing World of Warcraft addons.
Forever (`_forever_`), Retail, Classic, and Classic Era are detected automatically.
You can also pick a game folder yourself.

The library of installed addons is stored in SQLite with Drizzle.
Backups can be the database alone, or a zip of the database plus the addon folders.

## CurseForge API key

Create a key in the [CurseForge for Studios console](https://console.curseforge.com/) and paste it in Settings.
The key is saved in `secrets.yaml` next to the database and is not part of a backup.

## Data locations

- Linux database: `~/.local/share/forever-addons/forever-addons.db`
- Linux API key: `~/.local/share/forever-addons/secrets.yaml`
- macOS: `~/Library/Application Support/forever-addons/`
- Windows: `%LOCALAPPDATA%\forever-addons\`

## Develop

```bash
bun install
bun run dev
bun test
```
