import * as vscode from 'vscode';
import * as path from 'path';

const FOLDER_COLORS = [
	'charts.blue',
	'charts.green',
	'charts.yellow',
	'charts.orange',
	'charts.purple'
];

export class Note extends vscode.TreeItem {
	public readonly isFolder: boolean;
	public readonly fullPath: string;

	constructor(
		public readonly name: string,
		public readonly location: string,
		public readonly category: string,
		public readonly tags: string[],
		public readonly isDirectory: boolean = false,
		public readonly command?: vscode.Command
	) {
		super(name, isDirectory ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
		this.name = name;
		this.location = location;
		this.category = category;
		this.tags = tags;
		this.isFolder = isDirectory;
		this.fullPath = path.join(location, name);
		this.resourceUri = vscode.Uri.file(this.fullPath);

		// Set appropriate icon based on whether this is a folder or file
		if (isDirectory) {
			const color = FOLDER_COLORS[Math.abs(hashString(this.fullPath)) % FOLDER_COLORS.length];
			this.iconPath = new vscode.ThemeIcon('folder', new vscode.ThemeColor(color));
		} else {
			// Let the active file icon theme resolve icon by extension/resource URI.
			this.iconPath = undefined;
		}

		// Set contextValue based on whether this is a folder or note
		this.contextValue = isDirectory ? 'folder' : 'note';
	}

	tooltip = this.name;
}

function hashString(value: string): number {
	let hash = 0;
	for (let i = 0; i < value.length; i++) {
		hash = ((hash << 5) - hash) + value.charCodeAt(i);
		hash |= 0;
	}
	return hash;
}
