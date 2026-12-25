Stereo microscope bench: a static page. How to install it.

Copy this whole folder, unchanged, to the site as play/stereo-microscope/ (any other sub-path works
too: every address inside is relative). The entry page is index.html. Nothing runs on the server.

Files: 26, about 2.6 MB in all.

The server must send these types:
  .html  text/html
  .css   text/css
  .js    text/javascript          (the page is made of ES modules: a wrong type stops it loading)
  .glb   model/gltf-binary        (application/octet-stream also works)
  .woff2 font/woff2
  .png   image/png
There is no .wasm file. The model decoder carries its WebAssembly inside a .js file and compiles it in
the browser, so if the site sets a Content-Security-Policy, script-src needs 'wasm-unsafe-eval'
(and 'self'); without it the 3D model cannot be decoded and the page shows plain boxes instead.
An import map sits inline in index.html, so a policy that forbids inline scripts must allow it.

The link "chain designer" on the page points to ../chain-designer/ (the folder beside this one).

Link previews: index.html has og: and twitter: tags whose image is the relative address preview.png
(1200 x 630). Many link-preview fetchers want an absolute address: if previews matter, set
og:image and twitter:image to the full address of preview.png on the site. That is the only edit
the page may need.

The page opens with setup_block.glb; setup.glb is fetched only when "Hanging from tweezers" is chosen. Models are fetched with
cache revalidation, so a replaced file is picked up; ordinary caching headers are fine.

Third-party licences are in LICENSES.txt. Keep that file with the folder.

Not checked before hand-off: the folder has only been loaded from disk (file://), in a headless
Chromium, never over HTTP from a web server.
