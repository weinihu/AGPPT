const supportedUploadExtensions = new Set(["docx", "pdf", "md", "markdown", "txt", "text"]);

export function getFirstSupportedUploadFile(files: Iterable<File> | ArrayLike<File> | null | undefined): File | null {
  if (!files) {
    return null;
  }

  for (const file of Array.from(files)) {
    if (isSupportedUploadFile(file)) {
      return file;
    }
  }

  return null;
}

export function isSupportedUploadFile(file: File): boolean {
  const extension = getFileExtension(file.name);
  return supportedUploadExtensions.has(extension);
}

export function isTextPreviewable(file: File): boolean {
  const name = file.name.toLowerCase();
  return file.type.startsWith("text/") || name.endsWith(".txt") || name.endsWith(".md") || name.endsWith(".markdown");
}

export function formatFileSize(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }

  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }

  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function getFileExtension(fileName: string): string {
  const lastSegment = fileName.toLowerCase().split(".").pop();
  return lastSegment ?? "";
}
