import { Action, ActionPanel, List, closeMainWindow, showToast, Toast, getPreferenceValues } from "@raycast/api";
import * as fs from "node:fs/promises";
import * as crypto from "node:crypto";
import { exec } from "node:child_process";
import { join } from "path";
import { useEffect, useState } from "react";
import { useLazyState } from "./hooks";
import { showFailureToast } from "@raycast/utils";
import { promisify } from "node:util";

const execAsync = promisify(exec);

type Project = {
  id: string;
  name: string;
  fullPath: string;
};

const EXCLUDED_DIRS = [".git", ".github", ".vscode", "node_modules"];

async function scanDirectory(dir: string, basePath: string = "") {
  const getIsDir = async (dir: string) => {
    const stat = await fs.stat(dir).catch(() => null);

    return stat?.isDirectory();
  };

  const isDir = await getIsDir(dir);
  if (!isDir) return [];

  const items = await fs.readdir(dir, {
    encoding: "utf8",
    recursive: false,
  });

  const withIsDir = await Promise.all(
    items.map(async (path) => ({
      name: path,
      fullPath: join(dir, path),
      relativePath: basePath ? `${basePath}/${path}` : path,
      isDir: await getIsDir(join(dir, path)),
    })),
  );

  return withIsDir.filter((item) => !EXCLUDED_DIRS.includes(item.name)).filter((item) => item.isDir);
}

async function getProjects(searchPath: string) {
  const directFolders = await scanDirectory(searchPath);

  const monorepoAppsFolders = await Promise.all(
    directFolders.map(({ fullPath, relativePath }) => scanDirectory(join(fullPath, "/apps"), relativePath)),
  ).then((items) => items.flat());

  const monorepoPackagesFolders = await Promise.all(
    directFolders.flatMap((item) => scanDirectory(join(item.fullPath, "/apps"), item.relativePath)),
  ).then((items) => items.flat());

  const items: Project[] = [...directFolders, ...monorepoAppsFolders, ...monorepoPackagesFolders].map((item) => ({
    id: crypto.randomUUID(),
    fullPath: item.fullPath,
    name: item.relativePath,
  }));

  return items;
}

type OpenIn = "ghostty";

const OPEN_TEMPLATES: Record<OpenIn, string> = {
  ghostty: `osascript <<EOF
tell application "Ghostty"
        if it is running then
                activate
                delay 0.3
                tell application "System Events" to keystroke "n" using command down
        else
                activate
        end if
end tell

tell application "System Events"
    delay 0.3
    keystroke "cd {{path}} && clear"
    key code 36
end tell
EOF`,
};

async function openner(openIn: OpenIn, path: string) {
  const commandValue = OPEN_TEMPLATES[openIn];
  if (!commandValue) {
    throw new Error(`Command for ${openIn} not found`);
  }

  const command = commandValue.replaceAll("{{path}}", path);

  await execAsync(command);
}

function Index() {
  const [isPending, projects, setProjects] = useLazyState<Project[] | null>(null);
  const [openIn] = useState<OpenIn>("ghostty");

  useEffect(() => {
    const { searchPath } = getPreferenceValues<Preferences.BrowseProjects>();

    setProjects(getProjects(searchPath));
  }, []);

  return (
    <List isLoading={isPending} searchBarPlaceholder="Search Folders">
      {projects?.map(({ id, fullPath, name }) => (
        <List.Item
          key={id}
          icon="📁"
          title={name}
          subtitle={fullPath}
          actions={
            <ActionPanel>
              <Action
                title="Open"
                onAction={async () => {
                  await showToast({ style: Toast.Style.Animated, title: "Opening Session" });
                  try {
                    await closeMainWindow();
                    await openner(openIn, fullPath);
                    await showToast({ style: Toast.Style.Success, title: "Opened" });
                  } catch (err) {
                    await showFailureToast(err, { title: "Failed to open" });
                  }
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export default Index;
