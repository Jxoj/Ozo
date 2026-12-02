# Ozo face packs

The built-in **Ozo Classic** pack is in [`ozo-classic/`](./ozo-classic/). Its faces are CSS-drawn on a responsive 16:9 stage; the reference PNGs are not displayed in the chat. Selecting a face changes both Ozo's expression and the app background to match the pack.

## Import a pack

In Ozo, open **Settings → Face pack** and select exactly two files together: the pack's JSON manifest and the CSS file named by its `styles` field. The selected pack controls the available `[Face]` tags, captions, CSS expressions, and per-face app backgrounds. Use **Restore Ozo Classic** to switch back.

## Make a pack

1. Copy `ozo-classic/pack.json` and `ozo-classic/faces.css`.
2. Give the manifest a unique lowercase, hyphenated `id`, a `name`, and the CSS filename in `styles`.
3. Add one `faces` entry per tag. Each entry needs a unique `tag` and a CSS-safe `expression`. `caption` and `background` are optional; `background` accepts a CSS color or gradient.
4. In the CSS file, scope expression selectors to both the pack and its face, for example:

   ```css
   .ozo-face[data-face-pack="my-pack"][data-expression="joy"] .face-eye {
     transform: translateY(-2px);
   }
   ```

5. Select the JSON and CSS files together in Ozo Settings to preview the pack.

Available face elements are `.face-eye-left`, `.face-eye-right`, `.face-mouth`, `.face-sweat`, `.face-glitch`, and `.face-symbol`. The stage is a size container, so `cqw` and `cqh` units keep details proportional across sizes. Use CSS transitions for expression changes and `alternate` keyframe animations for multi-frame faces. External CSS imports and URL resources are disabled for imported packs.
