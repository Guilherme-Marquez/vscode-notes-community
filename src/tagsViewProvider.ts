import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export const TAG_COLORS = [
    'charts.blue',
    'charts.green',
    'charts.yellow',
    'charts.orange',
    'charts.red',
    'charts.purple',
    'charts.foreground',
    'terminal.ansiBlue',
    'terminal.ansiBrightBlue',
    'terminal.ansiGreen',
    'terminal.ansiBrightGreen',
    'terminal.ansiYellow',
    'terminal.ansiBrightYellow',
    'terminal.ansiMagenta',
    'terminal.ansiBrightMagenta',
    'terminal.ansiCyan',
    'terminal.ansiBrightCyan',
    'terminal.ansiRed',
    'terminal.ansiBrightRed',
    'terminal.ansiWhite'
];

export const TAG_COLOR_OPTIONS: Array<{ id: string; name: string }> = [
    { id: 'charts.blue', name: 'Blue' },
    { id: 'charts.green', name: 'Green' },
    { id: 'charts.yellow', name: 'Yellow' },
    { id: 'charts.orange', name: 'Orange' },
    { id: 'charts.red', name: 'Red' },
    { id: 'charts.purple', name: 'Purple' },
    { id: 'charts.foreground', name: 'Neutral' },
    { id: 'terminal.ansiBlue', name: 'Deep Blue' },
    { id: 'terminal.ansiBrightBlue', name: 'Bright Blue' },
    { id: 'terminal.ansiGreen', name: 'Forest Green' },
    { id: 'terminal.ansiBrightGreen', name: 'Bright Green' },
    { id: 'terminal.ansiYellow', name: 'Gold' },
    { id: 'terminal.ansiBrightYellow', name: 'Bright Yellow' },
    { id: 'terminal.ansiMagenta', name: 'Magenta' },
    { id: 'terminal.ansiBrightMagenta', name: 'Bright Magenta' },
    { id: 'terminal.ansiCyan', name: 'Cyan' },
    { id: 'terminal.ansiBrightCyan', name: 'Bright Cyan' },
    { id: 'terminal.ansiRed', name: 'Crimson' },
    { id: 'terminal.ansiBrightRed', name: 'Bright Red' },
    { id: 'terminal.ansiWhite', name: 'White' }
];

export class TagItem extends vscode.TreeItem {
    constructor(
        public readonly tag: string,
        public readonly count: number,
        public readonly isActive: boolean,
        public readonly colorId: string
    ) {
        super(`${tag} (${count})`, vscode.TreeItemCollapsibleState.None);

        this.iconPath = new vscode.ThemeIcon('circle-filled', new vscode.ThemeColor(colorId));
        this.description = isActive ? 'active' : '';
        this.tooltip = `#${tag} (${count} note${count === 1 ? '' : 's'})`;
        this.contextValue = 'tagFilterItem';
        this.command = {
            command: 'Notes.toggleTagFilter',
            title: 'Toggle Tag Filter',
            arguments: [this]
        };
    }
}

export class TagsViewProvider implements vscode.TreeDataProvider<TagItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<TagItem | undefined> = new vscode.EventEmitter<TagItem | undefined>();
    readonly onDidChangeTreeData: vscode.Event<TagItem | undefined> = this._onDidChangeTreeData.event;

    constructor(
        private notesLocation: string,
        private notesExtensions: string,
        private selectedTags: Set<string>,
        private getTagColorMap: () => Record<string, string>
    ) { }

    refresh(): void {
        this._onDidChangeTreeData.fire(undefined);
    }

    getTreeItem(item: TagItem): vscode.TreeItem {
        return item;
    }

    getChildren(): Thenable<TagItem[]> {
        if (!this.notesLocation || !this.pathExists(this.notesLocation)) {
            return Promise.resolve([]);
        }

        const files = this.getAllNoteFiles(this.notesLocation).filter(filePath => this.isAllowedNoteFile(filePath));
        const tagCounts = new Map<string, number>();

        for (const filePath of files) {
            const tags = this.parseTagsFromFrontMatter(filePath);
            for (const tag of tags) {
                tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
            }
        }

        const items = Array.from(tagCounts.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([tag, count]) => {
                const configuredColors = this.getTagColorMap();
                const colorId = configuredColors[tag] || TAG_COLORS[Math.abs(hashString(tag)) % TAG_COLORS.length];
                return new TagItem(tag, count, this.selectedTags.has(tag), colorId);
            });

        return Promise.resolve(items);
    }

    private getAllNoteFiles(dirPath: string): string[] {
        let results: string[] = [];
        let items: fs.Dirent[] = [];

        try {
            items = fs.readdirSync(dirPath, { withFileTypes: true });
        } catch (err) {
            return results;
        }

        for (const item of items) {
            const fullPath = path.join(dirPath, item.name);
            if (item.isDirectory()) {
                results = results.concat(this.getAllNoteFiles(fullPath));
            } else {
                results.push(fullPath);
            }
        }

        return results;
    }

    private isAllowedNoteFile(filePath: string): boolean {
        const extensions = String(this.notesExtensions || '*').trim().toLowerCase();
        if (extensions === '*') {
            return true;
        }

        const allowed = extensions
            .split(',')
            .map(ext => ext.trim().toLowerCase())
            .filter(Boolean);

        const extension = path.extname(filePath).replace('.', '').toLowerCase();
        return allowed.includes(extension);
    }

    private parseTagsFromFrontMatter(filePath: string): string[] {
        try {
            const content = fs.readFileSync(filePath, 'utf8');
            const frontMatterMatch = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
            if (!frontMatterMatch) {
                return [];
            }

            const frontMatter = frontMatterMatch[1];
            const lines = frontMatter.split(/\r?\n/);

            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const tagsMatch = line.match(/^\s*tags\s*:\s*(.*)$/i);
                if (!tagsMatch) {
                    continue;
                }

                const rawValue = tagsMatch[1].trim();
                if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
                    return rawValue
                        .slice(1, -1)
                        .split(',')
                        .map(value => this.normalizeTag(value))
                        .filter(Boolean);
                }

                if (rawValue.length > 0) {
                    return rawValue
                        .split(',')
                        .map(value => this.normalizeTag(value))
                        .filter(Boolean);
                }

                const listTags: string[] = [];
                let j = i + 1;
                while (j < lines.length) {
                    const listMatch = lines[j].match(/^\s*-\s+(.+?)\s*$/);
                    if (!listMatch) {
                        break;
                    }
                    listTags.push(this.normalizeTag(listMatch[1]));
                    j++;
                }
                return listTags.filter(Boolean);
            }

            return [];
        } catch (err) {
            return [];
        }
    }

    private normalizeTag(value: string): string {
        return value.trim().replace(/^['\"](.*)['\"]$/, '$1').replace(/^#/, '').toLowerCase();
    }

    private pathExists(p: string): boolean {
        try {
            fs.accessSync(p);
        } catch (err) {
            return false;
        }
        return true;
    }
}

function hashString(value: string): number {
    let hash = 0;
    for (let i = 0; i < value.length; i++) {
        hash = ((hash << 5) - hash) + value.charCodeAt(i);
        hash |= 0;
    }
    return hash;
}
