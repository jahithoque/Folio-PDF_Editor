# Folio — Browser-Based PDF Editor

Folio lets you combine PDFs, organize pages, and make visual edits without leaving your browser. There’s no account or backend, and your files are never uploaded.

## Features

- **Import and combine PDFs:** Choose multiple files or drag them into the editor.
- **Organize pages:** Add blank pages, drag thumbnails to reorder them, and rotate, duplicate, or remove individual pages.
- **Edit the page:** Add text or PNG/JPEG images, highlight areas, draw freehand, or cover content with whiteout.
- **Review and export:** Preview changes, zoom in or fit the page, undo or redo edits, and download the result as a single PDF.

## Run locally

Requires Node.js 22.13 or later and npm. Run these commands from the project folder:

```bash
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Select **Try a sample** to explore the editor, or choose **Import PDF** to open your own files.

## Build for production

```bash
npm run build
npm run preview
```

The build is written to `dist/`. You can deploy that folder to a static web host. `npm run preview` serves the production build locally for testing.

## Current limitations

- **Existing text isn’t edited in place.** For a visual replacement, cover the original text with **Whiteout**, then place new text over it. The original content remains in the PDF and may still be selectable or extractable. Whiteout is not secure redaction.
- Password-protected PDFs aren’t supported. Added text uses Helvetica and is limited to the characters that font can encode.
- Edits are held in the current browser session. Export your PDF before refreshing or closing the tab.

## Built with

- [PDF.js](https://mozilla.github.io/pdf.js/) for page previews and thumbnails
- [pdf-lib](https://pdf-lib.js.org/) for assembling and exporting PDFs
- [Vite](https://vite.dev/) for local development and production builds
