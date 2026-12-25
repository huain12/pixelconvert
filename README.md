# PixelConvert — Free Online Image Tools

Production-ready static image-tools website for GitHub Pages: pure HTML, CSS and vanilla JavaScript. No backend, no login, no paid APIs. **All image processing happens locally in the user's browser (Canvas)** — files are never uploaded.

Live URL (after deploy): https://huain12.github.io/pixelconvert/

## Tools (12)
1. Image Compressor — JPG/PNG/WebP output, quality + max-width controls
2. JPG to PNG
3. PNG to JPG (white background for transparency)
4. JPG to WebP
5. WebP to JPG
6. Image Resizer — pixels/percentage, aspect-ratio lock
7. Image Cropper — draggable crop box, aspect presets (1:1, 4:3, 16:9, 9:16, 4:5)
8. Image Size Reducer in KB — binary-searches quality (then dimensions) to hit a target KB
9. Image to Base64 — encode + copy + download .txt, and Base64-to-image decode
10. Batch Image Converter — up to 50 images, individual downloads or one ZIP (vanilla store-only ZIP writer, no CDN)
11. Image Quality Adjuster — live preview/size as the slider moves
12. Image Metadata Remover — inspects JPEG EXIF / PNG chunks, strips metadata by re-encoding

Every tool: drag-and-drop + file picker, before/after preview, original/output sizes, percentage saved, real progress bar, clear errors, download, reset/process-another.

## Structure
```
index.html                  homepage (searchable cards, popular + latest)
<tool-slug>/index.html      one indexable page per tool (12)
about.html contact.html privacy-policy.html terms.html disclaimer.html
404.html  sitemap.xml  robots.txt  favicon.svg
assets/style.css            light/dark, mobile-first, light animations only
assets/app.js               all tool logic (Canvas, ZIP, EXIF/PNG parsing)
assets/ads-config.js        Adsterra config (10 iframe-isolated banners + Popunder + Social Bar)
```

## Monetization & analytics
- Adsterra only (existing publisher codes reused from huain12 sites). 10 banner slots per page, each in its own isolated iframe (srcdoc) so duplicate size keys cannot collide; lower slots lazy-load on scroll. Plus 1 Popunder + 1 Social Bar. Ads sit between content sections, never over upload/process/download controls. Disable anytime via `enabled:false` in `assets/ads-config.js`.
- Google Analytics 4: `G-EQZFM4MF0B` on every page.

## Deployment (GitHub Pages)
1. Create a public repo named `pixelconvert` under `huain12`.
2. Add `.github/workflows/extract.yml` (unzip-on-push workflow) to the repo.
3. Upload `pixelconvert.zip` to the repo root and commit to `main`; the workflow extracts the site to the root and deletes the zip.
4. Repo Settings → Pages → Deploy from branch `main`, folder `/ (root)`.
5. Verify https://huain12.github.io/pixelconvert/ and one tool page load, then test a real image conversion and download.

## Google Search Console verification
1. Search Console → Add property → URL prefix: `https://huain12.github.io/pixelconvert/`
2. Choose the HTML-file method, download the `googleXXXX.html` file, add it to the repo root (keep it forever), then click Verify. (Meta-tag method also works: paste the tag into `index.html` `<head>`.)
3. Sitemaps → submit `sitemap.xml`.

## Bing Webmaster Tools verification
1. Bing Webmaster Tools → Import from Google Search Console (fastest), select the PixelConvert property.
2. Or add the site manually and verify with the XML file / meta tag Bing provides, placed in the repo root / homepage head.
3. Sitemaps → submit `https://huain12.github.io/pixelconvert/sitemap.xml`.

## Notes & limitations
- Output formats are JPG/PNG/WebP (browser Canvas limits). Animated GIF input becomes a still first frame.
- Very large images (>40 MB) are rejected with a clear message to protect low-end phones.
- Metadata inspection parses JPEG EXIF presence/camera/date/GPS hints and PNG chunk names; stripping works for every format via re-encode.
- ZIP download uses the store method (no compression) — converted images are already compressed, so this loses nothing meaningful.
- Contact email on the site is a demo address (hello@example.com) — replace before promoting.
