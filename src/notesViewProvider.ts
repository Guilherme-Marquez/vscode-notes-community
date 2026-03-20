import * as vscode from 'vscode';
import * as fs from 'fs';
import * as gl from 'glob';
import * as path from 'path';
import { Note } from './note';

export class NotesViewProvider implements vscode.TreeDataProvider<Note> {

    private _onDidChangeTreeData: vscode.EventEmitter<Note | undefined> = new vscode.EventEmitter<Note | undefined>();
    readonly onDidChangeTreeData: vscode.Event<Note | undefined> = this._onDidChangeTreeData.event;
    private activeTagFilter: string[] = [];

    private isNote(value: Note | null): value is Note {
        return value !== null;
    }

    // constructor for NotesViewProvider
    constructor(
        private notesLocation: string,
        private notesExtensions: string) {
    };

    // initialize NotesViewProvider
    public init(): NotesViewProvider {
        this.refresh();
        return this;
    }

    // refresh the tree view
    refresh(): void {
        this._onDidChangeTreeData.fire(undefined);
    }

    setTagFilter(tags: string[]): void {
        this.activeTagFilter = tags.map(tag => tag.toLowerCase());
        this.refresh();
    }

    clearTagFilter(): void {
        this.activeTagFilter = [];
        this.refresh();
    }

    // get the parent of a note
    getTreeItem(note: Note): vscode.TreeItem {
        return note;
    }

    // get the children of a note
    getChildren(note?: Note): Thenable<Note[]> {
        // if there is no notes location return an empty list
        if (!this.notesLocation) {
            return Promise.resolve([]);
        }

        // if there is a parent note and it's a folder
        if (note && note.isFolder) {
            // Return the children of this folder
            return Promise.resolve(this.getNotes(note.fullPath, this.notesExtensions));
        }
        // if there is a note but it's not a folder, return empty list
        else if (note) {
            return Promise.resolve([]);
        }
        // else return the list of notes at the root level
        else {
            return Promise.resolve(this.getNotes(this.notesLocation, this.notesExtensions));
        }
    }

    // get the notes in the notes location
    getNotes(notesLocation: string, notesExtensions: string): Note[] {
        // if the notes location exists
        if (this.pathExists(notesLocation)) {
            const result: Note[] = [];

            // First, add all folders
            try {
                const items = fs.readdirSync(notesLocation, { withFileTypes: true });

                // Add folders first
                for (const item of items) {
                    if (item.isDirectory()) {
                        const folderNote = new Note(
                            item.name,
                            notesLocation,
                            '',
                            [],
                            true // isDirectory
                        );
                        result.push(folderNote);
                    }
                }

                // Then add notes
                const listOfNotes = (note: string): Note | null => {
                    const metadata = this.parseNoteMetadata(path.join(notesLocation, note));

                    if (this.activeTagFilter.length > 0) {
                        const noteTags = metadata.tags.map(tag => tag.toLowerCase());
                        const matchesFilter = this.activeTagFilter.every(filterTag => noteTags.includes(filterTag));
                        if (!matchesFilter) {
                            return null;
                        }
                    }

                    return new Note(
                        path.basename(note),
                        notesLocation,
                        metadata.category,
                        metadata.tags,
                        false, // isDirectory
                        {
                            command: 'Notes.openNote',
                            title: '',
                            arguments: [path.join(notesLocation, note)]
                        });
                };

                // get the list of notes in the notes location
                let notes;
                if (notesExtensions === '*') {
                    // If '*' is specified, get all files (excluding directories)
                    notes = gl.sync('*', { cwd: notesLocation, nodir: true, nocase: true }).map(listOfNotes).filter(this.isNote);
                } else {
                    // Otherwise, filter by the specified extensions
                    notes = gl.sync(`*.{${notesExtensions}}`, { cwd: notesLocation, nodir: true, nocase: true }).map(listOfNotes).filter(this.isNote);
                }
                result.push(...notes);
            } catch (err) {
                console.error('Error reading directory:', err);
            }

            // Sort: folders first, then notes alphabetically
            result.sort((a, b) => {
                if (a.isFolder && !b.isFolder) {
                    return -1;
                }
                if (!a.isFolder && b.isFolder) {
                    return 1;
                }
                return a.name.localeCompare(b.name);
            });

            return result;
        }
        // else if the notes location does not exist
        else {
            // return an empty list
            return [];
        }
    }

    // check if a path exists
    private pathExists(p: string): boolean {
        // try to access the given location
        try {
            fs.accessSync(p);
            // return false if location does not exist
        } catch (err) {
            return false;
        }
        // return true if location exists
        return true;
    }

    parseNoteMetadata(notePath: string): { category: string; tags: string[] } {
        const empty = { category: '', tags: [] as string[] };
        try {
            const content = fs.readFileSync(notePath, 'utf8');
            const frontMatterMatch = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
            if (!frontMatterMatch) {
                return empty;
            }

            const frontMatter = frontMatterMatch[1];
            const lines = frontMatter.split(/\r?\n/);
            let category = '';
            let tags: string[] = [];

            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const categoryMatch = line.match(/^\s*category\s*:\s*(.+?)\s*$/i);
                if (categoryMatch) {
                    category = this.stripQuotes(categoryMatch[1].trim());
                    continue;
                }

                const tagsMatch = line.match(/^\s*tags\s*:\s*(.*)$/i);
                if (!tagsMatch) {
                    continue;
                }

                const rawValue = tagsMatch[1].trim();
                if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
                    tags = rawValue
                        .slice(1, -1)
                        .split(',')
                        .map((tag: string) => this.normalizeTag(tag))
                        .filter(Boolean);
                } else if (rawValue.length > 0) {
                    tags = rawValue
                        .split(',')
                        .map((tag: string) => this.normalizeTag(tag))
                        .filter(Boolean);
                } else {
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
                    i = j - 1;
                    tags = listTags.filter(Boolean);
                }
            }

            return { category, tags: Array.from(new Set(tags)) };
        } catch (err) {
            return empty;
        }
    }

    private stripQuotes(value: string): string {
        return value.replace(/^['\"](.*)['\"]$/, '$1').trim();
    }

    private normalizeTag(value: string): string {
        return this.stripQuotes(value.trim()).replace(/^#/, '').toLowerCase();
    }

}
