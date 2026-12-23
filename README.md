**English** · [Русский](./README.ru.md)

# Roscherk · Sign PDFs offline

[![Build and tests](https://github.com/transkrim/roscherk/actions/workflows/build.yml/badge.svg)](https://github.com/transkrim/roscherk/actions/workflows/build.yml)
[![Latest release](https://img.shields.io/github/v/release/transkrim/roscherk)](https://github.com/transkrim/roscherk/releases/latest)

Add a handwritten signature or stamp to a PDF. Start with a photo, remove the paper background, and place the signature on one or more pages. You can also draw a signature with your mouse. Roscherk processes your documents and photos on your computer. No account or internet connection is required.

## Download

| Platform | Download | Getting started |
| --- | --- | --- |
| Windows 10 or 11, x64 | [Windows x64](https://github.com/transkrim/roscherk/releases/latest/download/Roscherk-Windows-x64.zip) | Extract the entire archive and open **Росчерк.exe**. Keep the three DLL files in the same folder. |
| macOS 14 or later, Apple M-series chip | [Mac · Apple Silicon](https://github.com/transkrim/roscherk/releases/latest/download/Roscherk-macOS-Apple-Silicon.zip) | Unzip the archive and drag **Росчерк.app** to Applications. |
| macOS 14 or later, Intel processor | [Mac · Intel](https://github.com/transkrim/roscherk/releases/latest/download/Roscherk-macOS-Intel.zip) | Unzip the archive and drag **Росчерк.app** to Applications. |
| Web browser | [Offline HTML](https://github.com/transkrim/roscherk/releases/latest/download/Roscherk-Offline-HTML.zip) | Unzip the archive and open **Росчерк.html** in a current version of Chrome or Edge. Your browser saves the finished PDF as a download. |

**Which Mac version should I choose?** Open the Apple menu → **About This Mac**. If the chip is an Apple M1 or a later M-series model, choose Apple Silicon. If the processor is Intel, choose Intel.

**First launch.** The Windows build requires Microsoft Edge WebView2 and .NET Framework 4.8. The desktop builds ship without commercial code-signing certificates. The macOS apps use ad hoc signatures and have not been notarized by Apple. If your system blocks the app, you can use the offline HTML version.

![Roscherk editor showing a sample signature positioned on a PDF form](docs/editor.png)

## How to sign a PDF

The app interface is in Russian. The steps below include the button labels you’ll see on screen.

1. **Open a PDF.** Click **Выбрать PDF** (Choose PDF) or drag a document into the window. To try the editor with a sample document, click **Попробовать на примере** (Try an example).
2. **Add a signature or stamp.** Select a page, then click **Из файла** (From file) in the right panel. You can also drop an image into the editor or paste it with Ctrl+V or ⌘V. Supported formats include JPG, PNG, BMP, and WebP. To draw a signature, click **Нарисовать** (Draw).
3. **Clean up the photo.** Drag a rectangle around the part you want to keep. Increase **Очистка бумаги** (Background cleanup) to remove shadows, or lower it if thin strokes disappear. The checkerboard shows transparent areas. For a PNG that already has a transparent background, leave **Убрать фон** (Remove background) off.
4. **Position the signature.** Click **Добавить на страницу** (Add to page) and drag the signature into place. Drag a corner to resize it proportionally or the top handle to rotate it. The right panel lets you set the width in millimeters and the angle in degrees.
5. **Reuse the signature.** Click its thumbnail in the right panel to add another copy. Choose **На другие страницы** (Copy to other pages) to place it at the same relative position on selected pages. You can enter ranges such as `2, 4–6, 9`. Check the placement on pages of different sizes.
6. **Save a copy.** Click **Сохранить PDF** (Save PDF). On Windows and macOS, choose a new filename. In the browser, keep the downloaded copy separate from the original.

## Privacy and limitations

Signatures and stamps remain available for other documents while the window is open. To reuse one later, click the download arrow beside its thumbnail to save it as a PNG. Store that file securely. Anyone with the finished PDF may be able to extract the signature image.

Roscherk adds a visible image. It does not create a cryptographic digital signature. Editing a digitally signed PDF may invalidate the existing signature in the saved copy. Keep the original file.

The editor cannot open encrypted or password-protected PDFs for editing. If you place an image over an interactive form field, check the result in a PDF viewer. The field may cover the image.

## Keyboard shortcuts

| Windows | macOS | Action |
| --- | --- | --- |
| Ctrl+O / Ctrl+S | ⌘O / ⌘S | Open a PDF / save a copy |
| Ctrl+V | ⌘V | Paste an image |
| Ctrl+Z / Ctrl+Y | ⌘Z / ⇧⌘Z | Undo / redo |
| Ctrl+D / Delete | ⌘D / ⌫ | Duplicate / delete the selected signature |
| Arrow keys / Shift + arrow keys | Arrow keys / ⇧ + arrow keys | Move the signature / move in larger steps |
| Page Up / Page Down | Page Up / Page Down | Previous / next page |

## Build and test

The editor source is in `src`. PDF.js renders the pages, and pdf-lib embeds images in a copy of the document. The standalone HTML file bundles the libraries, fonts, and a two-page sample PDF.

Install Node.js 24 and npm. You’ll need an internet connection to download dependencies. Run these commands from the repository root.

```sh
npm ci
npm run build
```

### Windows

Run `.\build.ps1 -Package` in PowerShell 7. The script uses the .NET Framework compiler and verifies the checksum of the WebView2 package when it downloads it. The application appears in `app` and the Windows and HTML archives in `dist`.

To run the tests, install Python 3.13 and Chrome, then run the following commands from the repository root.

```powershell
python -m pip install -r tests/requirements.txt
python tests/fixtures.py
.\build.ps1 -Test
npm test
python tests/verify.py
```

The tests use synthetic data to check background removal, repeated exports, preservation of text and scans, and signature placement on cropped pages rotated by 0°, 90°, 180°, and 270°.

### macOS

Install the Xcode developer tools, including the Swift compiler and macOS SDK. After `npm ci`, run the command for your target architecture.

```sh
bash macos/build.sh arm64     # Apple Silicon
bash macos/build.sh x86_64    # Intel
```

The archives appear in `dist`. When the target architecture matches the build machine, the script runs a WebKit self-test. It adds a signature to the sample PDF, saves a copy, and verifies it with PDFKit. [GitHub Actions](https://github.com/transkrim/roscherk/actions) builds and tests the Mac versions on separate machines.
